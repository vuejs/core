import { compile } from '../src'

describe('ssr: components', () => {
  test('basic', () => {
    expect(compile(`<foo id="a" :prop="b" />`).code).toMatchInlineSnapshot(`
      "const { resolveComponent: _resolveComponent, mergeProps: _mergeProps } = require("vue")
      const { ssrRenderComponent: _ssrRenderComponent } = require("vue/server-renderer")

      return function ssrRender(_ctx, _push, _parent, _attrs) {
        const _component_foo = _resolveComponent("foo")

        _push(_ssrRenderComponent(_component_foo, _mergeProps({
          id: "a",
          prop: _ctx.b
        }, _attrs), null, _parent))
      }"
    `)
  })

  test('static style', () => {
    expect(compile(`<div><foo style="color: red" /></div>`).code)
      .toMatchInlineSnapshot(`
      "const { resolveComponent: _resolveComponent } = require("vue")
      const { ssrRenderComponent: _ssrRenderComponent, ssrRenderAttrs: _ssrRenderAttrs } = require("vue/server-renderer")

      return function ssrRender(_ctx, _push, _parent, _attrs) {
        const _component_foo = _resolveComponent("foo")

        _push(\`<div\${_ssrRenderAttrs(_attrs)}>\`)
        _push(_ssrRenderComponent(_component_foo, { style: {"color":"red"} }, null, _parent))
        _push(\`</div>\`)
      }"
    `)
  })

  // event listeners should still be passed
  test('event listeners', () => {
    expect(compile(`<foo @click="bar" />`).code).toMatchInlineSnapshot(`
      "const { resolveComponent: _resolveComponent, mergeProps: _mergeProps } = require("vue")
      const { ssrRenderComponent: _ssrRenderComponent } = require("vue/server-renderer")

      return function ssrRender(_ctx, _push, _parent, _attrs) {
        const _component_foo = _resolveComponent("foo")

        _push(_ssrRenderComponent(_component_foo, _mergeProps({ onClick: _ctx.bar }, _attrs), null, _parent))
      }"
    `)
  })

  test('dynamic component', () => {
    expect(compile(`<component is="foo" prop="b" />`).code)
      .toMatchInlineSnapshot(`
        "const { resolveDynamicComponent: _resolveDynamicComponent, mergeProps: _mergeProps, createVNode: _createVNode } = require("vue")
        const { ssrRenderVNode: _ssrRenderVNode } = require("vue/server-renderer")

        return function ssrRender(_ctx, _push, _parent, _attrs) {
          _ssrRenderVNode(_push, _createVNode(_resolveDynamicComponent("foo"), _mergeProps({ prop: "b" }, _attrs), null), _parent)
        }"
      `)

    expect(compile(`<component :is="foo" prop="b" />`).code)
      .toMatchInlineSnapshot(`
        "const { resolveDynamicComponent: _resolveDynamicComponent, mergeProps: _mergeProps, createVNode: _createVNode } = require("vue")
        const { ssrRenderVNode: _ssrRenderVNode } = require("vue/server-renderer")

        return function ssrRender(_ctx, _push, _parent, _attrs) {
          _ssrRenderVNode(_push, _createVNode(_resolveDynamicComponent(_ctx.foo), _mergeProps({ prop: "b" }, _attrs), null), _parent)
        }"
      `)
  })

  test('dynamic component in a vapor component', () => {
    expect(
      compile(`<component :is="foo"><div/></component>`, { vapor: true }).code,
    ).toMatchInlineSnapshot(`
      "const { resolveDynamicComponent: _resolveDynamicComponent, withCtx: _withCtx, createVNode: _createVNode } = require("vue")
      const { ssrRenderAttrs: _ssrRenderAttrs, ssrRenderDynamicComponent: _ssrRenderDynamicComponent } = require("vue/server-renderer")

      return function ssrRender(_ctx, _push, _parent, _attrs) {
        _ssrRenderDynamicComponent(_push, _resolveDynamicComponent(_ctx.foo), _attrs, {
          default: _withCtx((_, _push, _parent, _scopeId, _slotAttrs) => {
            if (_push) {
              _push(\`<div\${
                _slotAttrs ? _ssrRenderAttrs(_slotAttrs) : \`\`
              }\${
                _scopeId
              }></div>\`)
            } else {
              return [
                _createVNode("div")
              ]
            }
          }),
          _: 1 /* STABLE */
        }, _parent)
      }"
    `)
  })

  describe('slots', () => {
    test('implicit default slot', () => {
      expect(compile(`<foo>hello<div/></foo>`).code).toMatchInlineSnapshot(`
        "const { resolveComponent: _resolveComponent, withCtx: _withCtx, createVNode: _createVNode, createTextVNode: _createTextVNode } = require("vue")
        const { ssrRenderComponent: _ssrRenderComponent } = require("vue/server-renderer")

        return function ssrRender(_ctx, _push, _parent, _attrs) {
          const _component_foo = _resolveComponent("foo")

          _push(_ssrRenderComponent(_component_foo, _attrs, {
            default: _withCtx((_, _push, _parent, _scopeId) => {
              if (_push) {
                _push(\`hello<div\${_scopeId}></div>\`)
              } else {
                return [
                  _createTextVNode("hello"),
                  _createVNode("div")
                ]
              }
            }),
            _: 1 /* STABLE */
          }, _parent))
        }"
      `)
    })

    test('explicit default slot', () => {
      expect(compile(`<foo v-slot="{ msg }">{{ msg + outer }}</foo>`).code)
        .toMatchInlineSnapshot(`
          "const { resolveComponent: _resolveComponent, withCtx: _withCtx, toDisplayString: _toDisplayString, createTextVNode: _createTextVNode } = require("vue")
          const { ssrRenderComponent: _ssrRenderComponent, ssrInterpolate: _ssrInterpolate } = require("vue/server-renderer")

          return function ssrRender(_ctx, _push, _parent, _attrs) {
            const _component_foo = _resolveComponent("foo")

            _push(_ssrRenderComponent(_component_foo, _attrs, {
              default: _withCtx(({ msg }, _push, _parent, _scopeId) => {
                if (_push) {
                  _push(\`\${_ssrInterpolate(msg + _ctx.outer)}\`)
                } else {
                  return [
                    _createTextVNode(_toDisplayString(msg + _ctx.outer), 1 /* TEXT */)
                  ]
                }
              }),
              _: 1 /* STABLE */
            }, _parent))
          }"
        `)
    })

    test('slot prop component', () => {
      const { code } = compile(`<foo v-slot="{ Foo }"><Foo /></foo>`)

      expect(code).toContain(
        `_ssrRenderComponent(Foo, null, null, _parent, _scopeId)`,
      )
      expect(code).toContain(`_createVNode(Foo)`)
      expect(code).not.toContain(`_component_Foo`)
      expect(code).not.toContain(`_resolveComponent("Foo")`)
    })

    test('namespaced slot prop component', () => {
      const { code } = compile(
        `<foo v-slot="slotProps"><slot-props.Foo /></foo>`,
      )

      expect(code).toContain(
        `_ssrRenderComponent(slotProps.Foo, null, null, _parent, _scopeId)`,
      )
      expect(code).toContain(`_createVNode(slotProps.Foo)`)
      expect(code).not.toContain(`_component_slot_props`)
      expect(code).not.toContain(`_resolveComponent("slot-props.Foo")`)
    })

    test('does not resolve v-for binding as slot prop component', () => {
      const { code } = compile(
        `<template v-for="Foo in list"><Foo :value="Foo" /></template>`,
      )

      expect(code).toContain(`const _component_Foo = _resolveComponent("Foo")`)
      expect(code).toContain(`_ssrRenderComponent(_component_Foo`)
      expect(code).toContain(`value: Foo`)
      expect(code).not.toContain(`_ssrRenderComponent(Foo,`)
    })

    test('does not resolve slot prop component when shadowed by v-for', () => {
      const { code } = compile(
        `<foo v-slot="{ Foo }"><template v-for="Foo in list"><Foo /></template></foo>`,
      )

      expect(code).toContain(`const _component_Foo = _resolveComponent("Foo")`)
      expect(code).toContain(`_ssrRenderComponent(_component_Foo`)
      expect(code).toContain(`_createBlock(_component_Foo)`)
      expect(code).not.toContain(`_ssrRenderComponent(Foo, null`)
      expect(code).not.toContain(`_createVNode(Foo)`)
      expect(code).not.toContain(`_createBlock(Foo)`)
    })

    test('empty attribute should not produce syntax error', () => {
      // previously this would produce syntax error `default: _withCtx((, _push, ...)`
      expect(compile(`<foo v-slot="">foo</foo>`).code).not.toMatch(`(,`)
    })

    test('named slots', () => {
      expect(
        compile(`<foo>
        <template v-slot>foo</template>
        <template v-slot:named>bar</template>
      </foo>`).code,
      ).toMatchInlineSnapshot(`
        "const { resolveComponent: _resolveComponent, withCtx: _withCtx, createTextVNode: _createTextVNode } = require("vue")
        const { ssrRenderComponent: _ssrRenderComponent } = require("vue/server-renderer")

        return function ssrRender(_ctx, _push, _parent, _attrs) {
          const _component_foo = _resolveComponent("foo")

          _push(_ssrRenderComponent(_component_foo, _attrs, {
            default: _withCtx((_, _push, _parent, _scopeId) => {
              if (_push) {
                _push(\`foo\`)
              } else {
                return [
                  _createTextVNode("foo")
                ]
              }
            }),
            named: _withCtx((_, _push, _parent, _scopeId) => {
              if (_push) {
                _push(\`bar\`)
              } else {
                return [
                  _createTextVNode("bar")
                ]
              }
            }),
            _: 1 /* STABLE */
          }, _parent))
        }"
      `)
    })

    test('v-if slot', () => {
      expect(
        compile(`<foo>
        <template v-slot:named v-if="ok">foo</template>
      </foo>`).code,
      ).toMatchInlineSnapshot(`
        "const { resolveComponent: _resolveComponent, withCtx: _withCtx, createTextVNode: _createTextVNode, createSlots: _createSlots } = require("vue")
        const { ssrRenderComponent: _ssrRenderComponent } = require("vue/server-renderer")

        return function ssrRender(_ctx, _push, _parent, _attrs) {
          const _component_foo = _resolveComponent("foo")

          _push(_ssrRenderComponent(_component_foo, _attrs, _createSlots({ _: 2 /* DYNAMIC */ }, [
            (_ctx.ok)
              ? {
                  name: "named",
                  fn: _withCtx((_, _push, _parent, _scopeId) => {
                    if (_push) {
                      _push(\`foo\`)
                    } else {
                      return [
                        _createTextVNode("foo")
                      ]
                    }
                  }),
                  key: "0"
                }
              : undefined
          ]), _parent))
        }"
      `)
    })

    test('v-for slot', () => {
      const { code } = compile(`<foo>
      <template v-for="(key, index) in names" v-slot:[key]="{ msg }">{{ msg + key + index + bar }}</template>
    </foo>`)
      expect(code).not.toMatch(`_ctx.msg`)
      expect(code).not.toMatch(`_ctx.key`)
      expect(code).not.toMatch(`_ctx.index`)
      expect(code).toMatch(`_ctx.bar`)
      expect(code).toMatchInlineSnapshot(`
        "const { resolveComponent: _resolveComponent, withCtx: _withCtx, toDisplayString: _toDisplayString, createTextVNode: _createTextVNode, renderList: _renderList, createSlots: _createSlots } = require("vue")
        const { ssrRenderComponent: _ssrRenderComponent, ssrInterpolate: _ssrInterpolate } = require("vue/server-renderer")

        return function ssrRender(_ctx, _push, _parent, _attrs) {
          const _component_foo = _resolveComponent("foo")

          _push(_ssrRenderComponent(_component_foo, _attrs, _createSlots({ _: 2 /* DYNAMIC */ }, [
            _renderList(_ctx.names, (key, index) => {
              return {
                name: key,
                fn: _withCtx(({ msg }, _push, _parent, _scopeId) => {
                  if (_push) {
                    _push(\`\${_ssrInterpolate(msg + key + index + _ctx.bar)}\`)
                  } else {
                    return [
                      _createTextVNode(_toDisplayString(msg + key + index + _ctx.bar), 1 /* TEXT */)
                    ]
                  }
                })
              }
            })
          ]), _parent))
        }"
      `)
    })

    test('nested transform scoping in vnode branch', () => {
      expect(
        compile(`<foo>
        <template v-slot:foo="{ list }">
          <div v-if="ok">
            <span v-for="i in list"></span>
          </div>
        </template>
        <template v-slot:bar="{ ok }">
          <div v-if="ok">
            <span v-for="i in list"></span>
          </div>
        </template>
      </foo>`).code,
      ).toMatchInlineSnapshot(`
        "const { resolveComponent: _resolveComponent, withCtx: _withCtx, renderList: _renderList, Fragment: _Fragment, openBlock: _openBlock, createBlock: _createBlock, createCommentVNode: _createCommentVNode } = require("vue")
        const { ssrRenderComponent: _ssrRenderComponent, ssrRenderList: _ssrRenderList } = require("vue/server-renderer")

        return function ssrRender(_ctx, _push, _parent, _attrs) {
          const _component_foo = _resolveComponent("foo")

          _push(_ssrRenderComponent(_component_foo, _attrs, {
            foo: _withCtx(({ list }, _push, _parent, _scopeId) => {
              if (_push) {
                if (_ctx.ok) {
                  _push(\`<div\${_scopeId}><!--[-->\`)
                  _ssrRenderList(list, (i) => {
                    _push(\`<span\${_scopeId}></span>\`)
                  })
                  _push(\`<!--]--></div>\`)
                } else {
                  _push(\`<!---->\`)
                }
              } else {
                return [
                  (_ctx.ok)
                    ? (_openBlock(), _createBlock("div", { key: 0 }, [
                        (_openBlock(true), _createBlock(_Fragment, null, _renderList(list, (i) => {
                          return (_openBlock(), _createBlock("span"))
                        }), 256 /* UNKEYED_FRAGMENT */))
                      ]))
                    : _createCommentVNode("v-if", true)
                ]
              }
            }),
            bar: _withCtx(({ ok }, _push, _parent, _scopeId) => {
              if (_push) {
                if (ok) {
                  _push(\`<div\${_scopeId}><!--[-->\`)
                  _ssrRenderList(_ctx.list, (i) => {
                    _push(\`<span\${_scopeId}></span>\`)
                  })
                  _push(\`<!--]--></div>\`)
                } else {
                  _push(\`<!---->\`)
                }
              } else {
                return [
                  ok
                    ? (_openBlock(), _createBlock("div", { key: 0 }, [
                        (_openBlock(true), _createBlock(_Fragment, null, _renderList(_ctx.list, (i) => {
                          return (_openBlock(), _createBlock("span"))
                        }), 256 /* UNKEYED_FRAGMENT */))
                      ]))
                    : _createCommentVNode("v-if", true)
                ]
              }
            }),
            _: 1 /* STABLE */
          }, _parent))
        }"
      `)
    })

    // #7644
    test('slot content with v-once', () => {
      const { code } = compile(`<foo><bar v-once /></foo>`)
      expect(code).not.toMatch(`_cache`)
      expect(compile(`<foo><bar v-once /></foo>`).code).toMatchInlineSnapshot(`
        "const { resolveComponent: _resolveComponent, withCtx: _withCtx, createVNode: _createVNode } = require("vue")
        const { ssrRenderComponent: _ssrRenderComponent } = require("vue/server-renderer")

        return function ssrRender(_ctx, _push, _parent, _attrs) {
          const _component_foo = _resolveComponent("foo")
          const _component_bar = _resolveComponent("bar")

          _push(_ssrRenderComponent(_component_foo, _attrs, {
            default: _withCtx((_, _push, _parent, _scopeId) => {
              if (_push) {
                _push(_ssrRenderComponent(_component_bar, null, null, _parent, _scopeId))
              } else {
                return [
                  _createVNode(_component_bar)
                ]
              }
            }),
            _: 1 /* STABLE */
          }, _parent))
        }"
      `)
    })

    // #13724
    test('slot content with v-memo', () => {
      const { code } = compile(`<foo><bar v-memo="[]" /></foo>`)
      expect(code).not.toMatch(`_cache`)
      expect(compile(`<foo><bar v-memo="[]" /></foo>`).code)
        .toMatchInlineSnapshot(`
        "const { resolveComponent: _resolveComponent, withCtx: _withCtx, createVNode: _createVNode } = require("vue")
        const { ssrRenderComponent: _ssrRenderComponent } = require("vue/server-renderer")

        return function ssrRender(_ctx, _push, _parent, _attrs) {
          const _component_foo = _resolveComponent("foo")
          const _component_bar = _resolveComponent("bar")

          _push(_ssrRenderComponent(_component_foo, _attrs, {
            default: _withCtx((_, _push, _parent, _scopeId) => {
              if (_push) {
                _push(_ssrRenderComponent(_component_bar, null, null, _parent, _scopeId))
              } else {
                return [
                  _createVNode(_component_bar)
                ]
              }
            }),
            _: 1 /* STABLE */
          }, _parent))
        }"
      `)
    })

    describe('built-in fallthroughs', () => {
      test('transition', () => {
        expect(compile(`<transition><div/></transition>`).code)
          .toMatchInlineSnapshot(`
            "const { ssrRenderAttrs: _ssrRenderAttrs } = require("vue/server-renderer")

            return function ssrRender(_ctx, _push, _parent, _attrs) {
              _push(\`<div\${_ssrRenderAttrs(_attrs)}></div>\`)
            }"
          `)
      })

      test('keep-alive', () => {
        expect(compile(`<keep-alive><foo/></keep-alive>`).code)
          .toMatchInlineSnapshot(`
            "const { resolveComponent: _resolveComponent } = require("vue")
            const { ssrRenderComponent: _ssrRenderComponent } = require("vue/server-renderer")

            return function ssrRender(_ctx, _push, _parent, _attrs) {
              const _component_foo = _resolveComponent("foo")

              _push(_ssrRenderComponent(_component_foo, _attrs, null, _parent))
            }"
          `)
      })

      // #5352
      test('should push marker string if is slot root', () => {
        expect(
          compile(`<foo><transition><div v-if="false"/></transition></foo>`)
            .code,
        ).toMatchInlineSnapshot(`
          "const { resolveComponent: _resolveComponent, withCtx: _withCtx, openBlock: _openBlock, createBlock: _createBlock, createCommentVNode: _createCommentVNode, Transition: _Transition, createVNode: _createVNode } = require("vue")
          const { ssrRenderComponent: _ssrRenderComponent } = require("vue/server-renderer")

          return function ssrRender(_ctx, _push, _parent, _attrs) {
            const _component_foo = _resolveComponent("foo")

            _push(_ssrRenderComponent(_component_foo, _attrs, {
              default: _withCtx((_, _push, _parent, _scopeId) => {
                if (_push) {
                  _push(\`\`)
                  if (false) {
                    _push(\`<div\${_scopeId}></div>\`)
                  } else {
                    _push(\`<!---->\`)
                  }
                } else {
                  return [
                    _createVNode(_Transition, null, {
                      default: _withCtx(() => [
                        false
                          ? (_openBlock(), _createBlock("div", { key: 0 }))
                          : _createCommentVNode("v-if", true)
                      ]),
                      _: 1 /* STABLE */
                    })
                  ]
                }
              }),
              _: 1 /* STABLE */
            }, _parent))
          }"
        `)
      })
    })
  })

  describe('custom directive', () => {
    test('basic', () => {
      expect(compile(`<foo v-xxx:x.y="z" />`).code).toMatchInlineSnapshot(`
        "const { resolveComponent: _resolveComponent, resolveDirective: _resolveDirective, mergeProps: _mergeProps } = require("vue")
        const { ssrGetDirectiveProps: _ssrGetDirectiveProps, ssrRenderComponent: _ssrRenderComponent } = require("vue/server-renderer")

        return function ssrRender(_ctx, _push, _parent, _attrs) {
          const _component_foo = _resolveComponent("foo")
          const _directive_xxx = _resolveDirective("xxx")

          _push(_ssrRenderComponent(_component_foo, _mergeProps(_attrs, _ssrGetDirectiveProps(_ctx, _directive_xxx, _ctx.z, "x", { y: true })), null, _parent))
        }"
      `)
    })
  })

  // hydration tells a vapor component's own multi-root range from the `[`
  // ranges inside it by its markers
  test('vapor multi-root component', () => {
    const vapor = (src: string) => compile(src, { vapor: true }).code
    const multi = vapor(`<div/><slot/>`)
    expect(multi).toContain('<!--[\\$-->')
    expect(multi).toContain('<!--]-->')
    expect(multi).not.toContain('<!--[-->')
    expect(vapor(`<div/>`)).not.toContain('<!--[\\$-->')
    expect(compile(`<div/><slot/>`).code).toContain('<!--[-->')
  })

  // a sole root opens no range of the component's own: one node, or the
  // range it opens, is its unit, and a component renders in the range the
  // component around it has
  test.each([
    ['an element', `<div/>`],
    ['a component', `<foo/>`],
    ['a dynamic component', `<component :is="foo"/>`],
    ['a Transition', `<Transition><foo/></Transition>`],
    ['an appearing Transition', `<Transition appear><slot/></Transition>`],
    ['a KeepAlive', `<KeepAlive><foo/></KeepAlive>`],
    ['a v-if rendering a component', `<foo v-if="a"/>`],
    ['a v-if chain', `<foo v-if="a"/><div v-else/>`],
    ['a Teleport', `<Teleport to="body"><foo/></Teleport>`],
    ['a TransitionGroup with a tag', `<TransitionGroup tag="ul"/>`],
    ['a v-for', `<div v-for="i in list"/>`],
    ['a slot outlet', `<slot/>`],
    ['a v-if rendering a slot outlet', `<slot v-if="a"/>`],
    ['a KeepAlive rendering a slot outlet', `<KeepAlive><slot/></KeepAlive>`],
    ['a Suspense', `<Suspense><foo/></Suspense>`],
    [
      'a v-if rendering several nodes',
      `<template v-if="a"><i/><b/></template>`,
    ],
    [
      'a v-if rendering a v-for',
      `<template v-if="a"><i v-for="i in list"/></template>`,
    ],
    [
      'a Transition rendering a slot outlet',
      `<Transition><slot/></Transition>`,
    ],
    [
      'a TransitionGroup without a tag',
      `<TransitionGroup><foo/></TransitionGroup>`,
    ],
  ])('vapor sole root without a range: %s', (_, src) => {
    expect(compile(src, { vapor: true }).code).not.toContain('<!--[\\$')
  })

  // comments are roots like any other for the range: the client compiler
  // tells the single root next to them from a sole root
  test('vapor component roots with comments', () => {
    const vapor = (src: string) =>
      compile(src, { vapor: true, comments: true }).code
    expect(vapor(`<!--c--><foo/>`)).toContain('<!--[\\$-->')
    expect(vapor(`<foo/><!--c-->`)).toContain('<!--[\\$-->')
  })

  test('v-for slot without slot props and keyed child', () => {
    const onError = vi.fn()
    const { code } = compile(
      `<foo><template v-for="key in names" v-slot:[key]><bar :key="key" /></template></foo>`,
      { onError },
    )
    expect(onError).not.toHaveBeenCalled()
    expect(code).not.toMatch(`_ctx.key`)
  })

  test('resolveComponent option', () => {
    const resolveComponent = vi.fn((tag: string) =>
      tag === 'Foo' || tag === 'Bar' ? { from: `./${tag}.vue` } : undefined,
    )
    const { code } = compile(`<Foo><Bar/><Baz/></Foo>`, {
      mode: 'module',
      resolveComponent,
    })
    expect(resolveComponent).toHaveBeenCalledWith(
      'Foo',
      expect.objectContaining({ ssr: true }),
    )
    expect(resolveComponent).toHaveBeenCalledWith(
      'Bar',
      expect.objectContaining({ ssr: true }),
    )
    expect(code).toMatchInlineSnapshot(`
      "import { resolveComponent as _resolveComponent, withCtx as _withCtx, createVNode as _createVNode } from "vue"
      import { ssrRenderComponent as _ssrRenderComponent } from "vue/server-renderer"
      import _resolved_component_Foo from './Foo.vue'
      import _resolved_component_Bar from './Bar.vue'


      export function ssrRender(_ctx, _push, _parent, _attrs) {
        const _component_Baz = _resolveComponent("Baz")

        _push(_ssrRenderComponent(_resolved_component_Foo, _attrs, {
          default: _withCtx((_, _push, _parent, _scopeId) => {
            if (_push) {
              _push(_ssrRenderComponent(_resolved_component_Bar, null, null, _parent, _scopeId))
              _push(_ssrRenderComponent(_component_Baz, null, null, _parent, _scopeId))
            } else {
              return [
                _createVNode(_resolved_component_Bar),
                _createVNode(_component_Baz)
              ]
            }
          }),
          _: 1 /* STABLE */
        }, _parent))
      }"
    `)
  })
})
