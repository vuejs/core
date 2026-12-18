import { createObjectProperty, createSimpleExpression } from '@vue/compiler-dom'
import { getCompiledString } from './utils'
import { compile } from '../src'

describe('ssr: element', () => {
  test('basic elements', () => {
    expect(getCompiledString(`<div></div>`)).toMatchInlineSnapshot(
      `"\`<div></div>\`"`,
    )
    expect(getCompiledString(`<div/>`)).toMatchInlineSnapshot(
      `"\`<div></div>\`"`,
    )
  })

  test('nested elements', () => {
    expect(
      getCompiledString(`<div><span></span><span></span></div>`),
    ).toMatchInlineSnapshot(`"\`<div><span></span><span></span></div>\`"`)
  })

  test('void element', () => {
    expect(getCompiledString(`<input>`)).toMatchInlineSnapshot(`"\`<input>\`"`)
  })

  describe('children override', () => {
    test('v-html', () => {
      expect(getCompiledString(`<div v-html="foo"/>`)).toMatchInlineSnapshot(`
        "\`<div>\${
            (_ctx.foo) ?? ''
          }</div>\`"
      `)
    })

    test('v-text', () => {
      expect(getCompiledString(`<div v-text="foo"/>`)).toMatchInlineSnapshot(`
        "\`<div>\${
            _ssrInterpolate(_ctx.foo)
          }</div>\`"
      `)
    })

    test('<textarea> with dynamic value', () => {
      expect(getCompiledString(`<textarea :value="foo"/>`))
        .toMatchInlineSnapshot(`
        "\`<textarea>\${
            _ssrInterpolate(_ctx.foo)
          }</textarea>\`"
      `)
    })

    test('<textarea> with static value', () => {
      expect(
        getCompiledString(`<textarea value="fo&gt;o"/>`),
      ).toMatchInlineSnapshot(`"\`<textarea>fo&gt;o</textarea>\`"`)
    })

    test('<textarea> with dynamic v-bind', () => {
      expect(compile(`<textarea v-bind="obj">fallback</textarea>`).code)
        .toMatchInlineSnapshot(`
          "const { mergeProps: _mergeProps } = require("vue")
          const { ssrRenderAttrs: _ssrRenderAttrs, ssrInterpolate: _ssrInterpolate } = require("vue/server-renderer")

          return function ssrRender(_ctx, _push, _parent, _attrs) {
            let _temp0

            _push(\`<textarea\${
              _ssrRenderAttrs(_temp0 = _mergeProps(_ctx.obj, _attrs), "textarea")
            }>\${
              _ssrInterpolate(("value" in _temp0) ? _temp0.value : "fallback")
            }</textarea>\`)
          }"
        `)
    })

    test('multiple _ssrInterpolate at parent and child import dependency once', () => {
      expect(
        compile(`<div>{{ hello }}<textarea v-bind="a"></textarea></div>`).code,
      ).toMatchInlineSnapshot(`
        "const { ssrRenderAttrs: _ssrRenderAttrs, ssrInterpolate: _ssrInterpolate } = require("vue/server-renderer")

        return function ssrRender(_ctx, _push, _parent, _attrs) {
          let _temp0

          _push(\`<div\${
            _ssrRenderAttrs(_attrs)
          }>\${
            _ssrInterpolate(_ctx.hello)
          }<textarea\${
            _ssrRenderAttrs(_temp0 = _ctx.a, "textarea")
          }>\${
            _ssrInterpolate(("value" in _temp0) ? _temp0.value : "")
          }</textarea></div>\`)
        }"
      `)
    })

    test('should pass tag to custom elements w/ dynamic v-bind', () => {
      expect(
        compile(`<my-foo v-bind="obj"></my-foo>`, {
          isCustomElement: () => true,
        }).code,
      ).toMatchInlineSnapshot(`
        "const { mergeProps: _mergeProps } = require("vue")
        const { ssrRenderAttrs: _ssrRenderAttrs } = require("vue/server-renderer")

        return function ssrRender(_ctx, _push, _parent, _attrs) {
          _push(\`<my-foo\${_ssrRenderAttrs(_mergeProps(_ctx.obj, _attrs), "my-foo")}></my-foo>\`)
        }"
      `)
    })
  })

  describe('attrs', () => {
    test('static attrs', () => {
      expect(
        getCompiledString(`<div id="foo" class="bar"></div>`),
      ).toMatchInlineSnapshot(`"\`<div id="foo" class="bar"></div>\`"`)
    })

    test('ignore static key/ref', () => {
      expect(
        getCompiledString(`<div key="1" ref="el"></div>`),
      ).toMatchInlineSnapshot(`"\`<div></div>\`"`)
    })

    test('ignore v-bind key/ref', () => {
      expect(
        getCompiledString(`<div :key="1" :ref="el"></div>`),
      ).toMatchInlineSnapshot(`"\`<div></div>\`"`)
    })

    test('v-bind:class', () => {
      expect(getCompiledString(`<div id="foo" :class="bar"></div>`))
        .toMatchInlineSnapshot(`
          "\`<div id="foo" class="\${
              _ssrRenderClass(_ctx.bar)
            }"></div>\`"
        `)
    })

    test('static class + v-bind:class', () => {
      expect(getCompiledString(`<div class="foo" :class="bar"></div>`))
        .toMatchInlineSnapshot(`
          "\`<div class="\${
              _ssrRenderClass([_ctx.bar, "foo"])
            }"></div>\`"
        `)
    })

    test('v-bind:class + static class', () => {
      expect(getCompiledString(`<div :class="bar" class="foo"></div>`))
        .toMatchInlineSnapshot(`
          "\`<div class="\${
              _ssrRenderClass([_ctx.bar, "foo"])
            }"></div>\`"
        `)
    })

    test('v-bind:style', () => {
      expect(getCompiledString(`<div id="foo" :style="bar"></div>`))
        .toMatchInlineSnapshot(`
          "\`<div id="foo" style="\${
              _ssrRenderStyle(_ctx.bar)
            }"></div>\`"
        `)
    })

    test('static style', () => {
      expect(
        getCompiledString(
          `<div style="color: red; --Custom-Prop: 1px; z-index: 1; font-size: 14px !important"></div>`,
        ),
      ).toMatchInlineSnapshot(
        `"\`<div style="color:red;--Custom-Prop:1px;z-index:1;font-size:14px !important;"></div>\`"`,
      )
    })

    test('static style with escaping', () => {
      expect(
        getCompiledString(
          `<div style="font-family: &quot;A&amp;B&quot;; background: url('a.png?x=1&y=2')"></div>`,
        ),
      ).toMatchInlineSnapshot(
        `"\`<div style="font-family:&quot;A&amp;B&quot;;background:url(&#39;a.png?x=1&amp;y=2&#39;);"></div>\`"`,
      )
    })

    test('v-bind:style + static style', () => {
      expect(getCompiledString(`<div :style="bar" style="color:red;"></div>`))
        .toMatchInlineSnapshot(`
          "\`<div style="\${
              _ssrRenderStyle([_ctx.bar, {"color":"red"}])
            }"></div>\`"
        `)
    })

    test('static style + v-bind:style', () => {
      expect(getCompiledString(`<div style="color:red;" :style="bar"></div>`))
        .toMatchInlineSnapshot(`
          "\`<div style="\${
              _ssrRenderStyle([{"color":"red"}, _ctx.bar])
            }"></div>\`"
        `)
    })

    test('v-bind:arg (boolean)', () => {
      expect(getCompiledString(`<input type="checkbox" :checked="checked">`))
        .toMatchInlineSnapshot(`
          "\`<input type="checkbox"\${
              (_ssrIncludeBooleanAttr(_ctx.checked)) ? " checked" : ""
            }>\`"
        `)
    })

    test('v-bind:arg (non-boolean)', () => {
      expect(getCompiledString(`<div :id="id" class="bar"></div>`))
        .toMatchInlineSnapshot(`
          "\`<div\${
              _ssrRenderAttr("id", _ctx.id)
            } class="bar"></div>\`"
        `)
    })

    test('v-bind:arg (hidden)', () => {
      expect(
        getCompiledString(
          `<div><span :hidden="false"></span><span :hidden="'until-found'"></span></div>`,
        ),
      ).toMatchInlineSnapshot(`
        "\`<div><span\${
            _ssrRenderDynamicAttr("hidden", false)
          }></span><span\${
            _ssrRenderDynamicAttr("hidden", 'until-found')
          }></span></div>\`"
      `)
    })

    test('v-bind:[arg]', () => {
      expect(getCompiledString(`<div v-bind:[key]="value"></div>`))
        .toMatchInlineSnapshot(`
          "\`<div\${
              _ssrRenderAttrs({ [_ctx.key || ""]: _ctx.value })
            }></div>\`"
        `)

      expect(getCompiledString(`<div class="foo" v-bind:[key]="value"></div>`))
        .toMatchInlineSnapshot(`
          "\`<div\${
              _ssrRenderAttrs({
                class: "foo",
                [_ctx.key || ""]: _ctx.value
              })
            }></div>\`"
        `)

      expect(getCompiledString(`<div :id="id" v-bind:[key]="value"></div>`))
        .toMatchInlineSnapshot(`
          "\`<div\${
              _ssrRenderAttrs({
                id: _ctx.id,
                [_ctx.key || ""]: _ctx.value
              })
            }></div>\`"
        `)
    })

    test('v-bind="obj"', () => {
      expect(getCompiledString(`<div v-bind="obj"></div>`))
        .toMatchInlineSnapshot(`
        "\`<div\${
            _ssrRenderAttrs(_ctx.obj)
          }></div>\`"
      `)

      expect(getCompiledString(`<div class="foo" v-bind="obj"></div>`))
        .toMatchInlineSnapshot(`
          "\`<div\${
              _ssrRenderAttrs(_mergeProps({ class: "foo" }, _ctx.obj))
            }></div>\`"
        `)

      expect(getCompiledString(`<div :id="id" v-bind="obj"></div>`))
        .toMatchInlineSnapshot(`
        "\`<div\${
            _ssrRenderAttrs(_mergeProps({ id: _ctx.id }, _ctx.obj))
          }></div>\`"
      `)

      // dynamic key + v-bind="object"
      expect(getCompiledString(`<div :[key]="id" v-bind="obj"></div>`))
        .toMatchInlineSnapshot(`
          "\`<div\${
              _ssrRenderAttrs(_mergeProps({ [_ctx.key || ""]: _ctx.id }, _ctx.obj))
            }></div>\`"
        `)

      // should merge class and :class
      expect(getCompiledString(`<div class="a" :class="b" v-bind="obj"></div>`))
        .toMatchInlineSnapshot(`
          "\`<div\${
              _ssrRenderAttrs(_mergeProps({
                class: ["a", _ctx.b]
              }, _ctx.obj))
            }></div>\`"
        `)

      expect(getCompiledString(`<div style="color:red;" v-bind="obj"></div>`))
        .toMatchInlineSnapshot(`
          "\`<div\${
              _ssrRenderAttrs(_mergeProps({ style: {"color":"red"} }, _ctx.obj))
            }></div>\`"
        `)

      // should merge style and :style
      expect(
        getCompiledString(
          `<div style="color:red;" :style="b" v-bind="obj"></div>`,
        ),
      ).toMatchInlineSnapshot(`
        "\`<div\${
            _ssrRenderAttrs(_mergeProps({
              style: [{"color":"red"}, _ctx.b]
            }, _ctx.obj))
          }></div>\`"
      `)
    })

    test('should ignore v-on', () => {
      expect(
        getCompiledString(`<div id="foo" @click="bar"/>`),
      ).toMatchInlineSnapshot(`"\`<div id="foo"></div>\`"`)
      expect(
        getCompiledString(`<div id="foo" v-on="bar"/>`),
      ).toMatchInlineSnapshot(`"\`<div id="foo"></div>\`"`)
      expect(getCompiledString(`<div v-bind="foo" v-on="bar"/>`))
        .toMatchInlineSnapshot(`
        "\`<div\${
            _ssrRenderAttrs(_ctx.foo)
          }></div>\`"
      `)
    })

    test.each([
      ['<div className="card"/>', '<div class="card"></div>'],
      ['<label htmlFor="field"/>', '<label for="field"></label>'],
      ['<output htmlFor="field"/>', '<output for="field"></output>'],
      ['<form acceptCharset="utf-8"/>', '<form accept-charset="utf-8"></form>'],
      ['<meta httpEquiv="refresh"/>', '<meta http-equiv="refresh">'],
      ['<div htmlFor="field"/>', '<div htmlFor="field"></div>'],
      ['<svg className="icon"/>', '<svg className="icon"></svg>'],
    ])('static DOM prop names in %s', (template, expected) => {
      expect(getCompiledString(template)).toContain(expected)
    })

    test('static DOM prop names alongside bound attributes', () => {
      expect(
        getCompiledString(
          `<span className="old" :class="cls"/><label htmlFor="old" :for="id"/>`,
        ),
      ).toMatchInlineSnapshot(`
        "\`<span className="old" class="\${
            _ssrRenderClass(_ctx.cls)
          }"></span><label htmlFor="old"\${
            _ssrRenderAttr("for", _ctx.id)
          }></label>\`"
      `)
    })

    test('static DOM prop names alongside bare attributes', () => {
      expect(
        getCompiledString(`<label for htmlFor="old"/>`),
      ).toMatchInlineSnapshot(`"\`<label for htmlFor="old"></label>\`"`)
    })

    test('static DOM prop names on custom elements', () => {
      expect(
        compile(`<div><x-field className="card" htmlFor="target"/></div>`, {
          isCustomElement: tag => tag === 'x-field',
        }).code,
      ).toContain('<x-field className="card" htmlFor="target"></x-field>')
    })

    test.each([
      ['<div :className="cls"/>', 'class'],
      ['<label :htmlFor="id"/>', 'for'],
      ['<output :htmlFor="id"/>', 'for'],
      ['<form :acceptCharset="cs"/>', 'accept-charset'],
      ['<meta :httpEquiv="he"/>', 'http-equiv'],
      // props that do not reflect an attribute on the element keep their name
      ['<div :htmlFor="id"/>', 'htmlFor'],
      ['<svg><circle :className="cls"/></svg>', 'className'],
    ])('dynamic DOM prop alias in %s', (template, attr) => {
      expect(getCompiledString(template)).toContain(
        `_ssrRenderAttr("${attr}", `,
      )
    })

    test('dynamic DOM prop names alongside bare attributes', () => {
      expect(getCompiledString(`<label for="old" :htmlFor="id"/>`))
        .toMatchInlineSnapshot(`
        "\`<label for="old"\${
            _ssrRenderAttr("htmlFor", _ctx.id)
          }></label>\`"
      `)
    })

    test('dynamic DOM prop names on custom elements', () => {
      expect(
        compile(`<div><x-field :className="cls" :htmlFor="target"/></div>`, {
          isCustomElement: tag => tag === 'x-field',
        }).code,
      ).toContain('_ssrRenderAttr("className", _ctx.cls)')
    })
  })

  describe('custom directives', () => {
    // #8112 should respect textContent / innerHTML from directive getSSRProps
    // if the element has no children
    test('custom dir without children', () => {
      expect(getCompiledString(`<div v-xxx:x.y="z" />`)).toMatchInlineSnapshot(`
        "\`<div\${
            _ssrRenderAttrs(_temp0 = _ssrGetDirectiveProps(_ctx, _directive_xxx, _ctx.z, "x", { y: true }))
          }>\${
            ("textContent" in _temp0) ? _ssrInterpolate(_temp0.textContent) : _temp0.innerHTML ?? ''
          }</div>\`"
      `)
    })

    test('custom dir with children', () => {
      expect(getCompiledString(`<div v-xxx:x.y="z">hello</div>`))
        .toMatchInlineSnapshot(`
        "\`<div\${
            _ssrRenderAttrs(_ssrGetDirectiveProps(_ctx, _directive_xxx, _ctx.z, "x", { y: true }))
          }>hello</div>\`"
      `)
    })

    test('custom dir with normal attrs', () => {
      expect(getCompiledString(`<div class="foo" v-xxx />`))
        .toMatchInlineSnapshot(`
          "\`<div\${
              _ssrRenderAttrs(_temp0 = _mergeProps({ class: "foo" }, _ssrGetDirectiveProps(_ctx, _directive_xxx)))
            }>\${
              ("textContent" in _temp0) ? _ssrInterpolate(_temp0.textContent) : _temp0.innerHTML ?? ''
            }</div>\`"
        `)
    })

    test('custom dir with v-bind', () => {
      expect(getCompiledString(`<div :title="foo" :class="bar" v-xxx />`))
        .toMatchInlineSnapshot(`
          "\`<div\${
              _ssrRenderAttrs(_temp0 = _mergeProps({
                title: _ctx.foo,
                class: _ctx.bar
              }, _ssrGetDirectiveProps(_ctx, _directive_xxx)))
            }>\${
              ("textContent" in _temp0) ? _ssrInterpolate(_temp0.textContent) : _temp0.innerHTML ?? ''
            }</div>\`"
        `)
    })

    test('custom dir with v-text', () => {
      expect(getCompiledString(`<div v-xxx v-text="foo" />`))
        .toMatchInlineSnapshot(`
          "\`<div\${
              _ssrRenderAttrs(_ssrGetDirectiveProps(_ctx, _directive_xxx))
            }>\${
              _ssrInterpolate(_ctx.foo)
            }</div>\`"
        `)
    })

    test('custom dir with v-text and normal attrs', () => {
      expect(getCompiledString(`<div class="test" v-xxx v-text="foo" />`))
        .toMatchInlineSnapshot(`
          "\`<div\${
              _ssrRenderAttrs(_mergeProps({ class: "test" }, _ssrGetDirectiveProps(_ctx, _directive_xxx)))
            }>\${
              _ssrInterpolate(_ctx.foo)
            }</div>\`"
        `)
    })

    test('mulptiple custom dirs with v-text', () => {
      expect(getCompiledString(`<div v-xxx v-yyy v-text="foo" />`))
        .toMatchInlineSnapshot(`
          "\`<div\${
              _ssrRenderAttrs(_mergeProps(_ssrGetDirectiveProps(_ctx, _directive_xxx), _ssrGetDirectiveProps(_ctx, _directive_yyy)))
            }>\${
              _ssrInterpolate(_ctx.foo)
            }</div>\`"
        `)
    })

    test('custom dir with object v-bind', () => {
      expect(getCompiledString(`<div v-bind="x" v-xxx />`))
        .toMatchInlineSnapshot(`
          "\`<div\${
              _ssrRenderAttrs(_temp0 = _mergeProps(_ctx.x, _ssrGetDirectiveProps(_ctx, _directive_xxx)))
            }>\${
              ("textContent" in _temp0) ? _ssrInterpolate(_temp0.textContent) : _temp0.innerHTML ?? ''
            }</div>\`"
        `)
    })

    test('custom dir with object v-bind + normal bindings', () => {
      expect(
        getCompiledString(`<div v-bind="x" class="foo" v-xxx title="bar" />`),
      ).toMatchInlineSnapshot(`
        "\`<div\${
            _ssrRenderAttrs(_temp0 = _mergeProps(_ctx.x, {
              class: "foo",
              title: "bar"
            }, _ssrGetDirectiveProps(_ctx, _directive_xxx)))
          }>\${
            ("textContent" in _temp0) ? _ssrInterpolate(_temp0.textContent) : _temp0.innerHTML ?? ''
          }</div>\`"
      `)
    })
  })

  test.each(['', '.attr'])(
    'v-bind%s with Object.prototype member names',
    modifier => {
      expect(
        getCompiledString(
          `<span :hasOwnProperty${modifier}="a" :toString${modifier}="b" :valueOf${modifier}="c" :constructor${modifier}="d" :__proto__${modifier}="e" />`,
        ),
      ).toMatchInlineSnapshot(`
        "\`<span\${
            _ssrRenderAttr("hasOwnProperty", _ctx.a)
          }\${
            _ssrRenderAttr("toString", _ctx.b)
          }\${
            _ssrRenderAttr("valueOf", _ctx.c)
          }\${
            _ssrRenderAttr("constructor", _ctx.d)
          }\${
            _ssrRenderAttr("__proto__", _ctx.e)
          }></span>\`"
      `)
    },
  )

  describe('SVG attribute casing', () => {
    test('passes the tag when merging props', () => {
      expect(getCompiledString(`<svg viewBox="0 0 24 24" v-bind="attrs"/>`))
        .toMatchInlineSnapshot(`
          "\`<svg\${
              _ssrRenderAttrs(_mergeProps({ viewBox: "0 0 24 24" }, _ctx.attrs), "svg")
            }></svg>\`"
        `)
    })

    test('passes the tag for title in the SVG namespace', () => {
      expect(getCompiledString(`<svg><title v-bind="attrs">Icon</title></svg>`))
        .toMatchInlineSnapshot(`
          "\`<svg><title\${
              _ssrRenderAttrs(_ctx.attrs, "title")
            }>Icon</title></svg>\`"
        `)
    })

    test('passes the tag for directive transforms with dynamic keys', () => {
      const { code } = compile(`<div><svg :viewBox="value"/></div>`, {
        directiveTransforms: {
          bind: dir => ({
            props: [
              createObjectProperty(
                createSimpleExpression('_ctx.key', false),
                dir.exp!,
              ),
            ],
          }),
        },
      })
      expect(code).toContain(
        `_ssrRenderDynamicAttr(_ctx.key, _ctx.value, "svg")`,
      )
    })
  })
})
