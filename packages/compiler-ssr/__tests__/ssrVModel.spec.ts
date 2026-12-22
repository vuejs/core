import { type CompilerOptions, DOMErrorCodes } from '@vue/compiler-dom'
import { compile } from '../src'

function compileWithWrapper(src: string, options?: CompilerOptions) {
  return compile(`<div>${src}</div>`, options)
}

describe('ssr: v-model', () => {
  test('<input> (text types)', () => {
    expect(compileWithWrapper(`<input v-model="bar">`).code)
      .toMatchInlineSnapshot(`
        "const { ssrRenderAttr: _ssrRenderAttr, ssrRenderAttrs: _ssrRenderAttrs } = require("vue/server-renderer")

        return function ssrRender(_ctx, _push, _parent, _attrs) {
          _push(\`<div\${
            _ssrRenderAttrs(_attrs)
          }><input\${
            _ssrRenderAttr("value", _ctx.bar)
          }></div>\`)
        }"
      `)

    expect(compileWithWrapper(`<input type="email" v-model="bar">`).code)
      .toMatchInlineSnapshot(`
        "const { ssrRenderAttr: _ssrRenderAttr, ssrRenderAttrs: _ssrRenderAttrs } = require("vue/server-renderer")

        return function ssrRender(_ctx, _push, _parent, _attrs) {
          _push(\`<div\${
            _ssrRenderAttrs(_attrs)
          }><input type="email"\${
            _ssrRenderAttr("value", _ctx.bar)
          }></div>\`)
        }"
      `)
  })

  test('<select v-model>', () => {
    expect(
      compileWithWrapper(
        `<select v-model="model"><option value="1"></option></select>`,
      ).code,
    ).toMatchInlineSnapshot(`
      "const { ssrIncludeBooleanAttr: _ssrIncludeBooleanAttr, ssrLooseContain: _ssrLooseContain, ssrLooseEqual: _ssrLooseEqual, ssrRenderAttrs: _ssrRenderAttrs } = require("vue/server-renderer")

      return function ssrRender(_ctx, _push, _parent, _attrs) {
        _push(\`<div\${
          _ssrRenderAttrs(_attrs)
        }><select><option value="1"\${
          (_ssrIncludeBooleanAttr((Array.isArray(_ctx.model))
            ? _ssrLooseContain(_ctx.model, "1")
            : _ssrLooseEqual(_ctx.model, "1"))) ? " selected" : ""
        }></option></select></div>\`)
      }"
    `)

    expect(
      compileWithWrapper(
        `<select v-model="model"><option v-for="i in items" :value="i"></option></select>`,
      ).code,
    ).toMatchInlineSnapshot(`
      "const { ssrRenderAttr: _ssrRenderAttr, ssrIncludeBooleanAttr: _ssrIncludeBooleanAttr, ssrLooseContain: _ssrLooseContain, ssrLooseEqual: _ssrLooseEqual, ssrRenderAttrs: _ssrRenderAttrs, ssrRenderList: _ssrRenderList } = require("vue/server-renderer")

      return function ssrRender(_ctx, _push, _parent, _attrs) {
        _push(\`<div\${_ssrRenderAttrs(_attrs)}><select><!--[-->\`)
        _ssrRenderList(_ctx.items, (i) => {
          _push(\`<option\${
            _ssrRenderAttr("value", i)
          }\${
            (_ssrIncludeBooleanAttr((Array.isArray(_ctx.model))
              ? _ssrLooseContain(_ctx.model, i)
              : _ssrLooseEqual(_ctx.model, i))) ? " selected" : ""
          }></option>\`)
        })
        _push(\`<!--]--></select></div>\`)
      }"
    `)

    expect(
      compileWithWrapper(
        `<select v-model="model"><option v-if="true" :value="i"></option></select>`,
      ).code,
    ).toMatchInlineSnapshot(`
      "const { ssrRenderAttr: _ssrRenderAttr, ssrIncludeBooleanAttr: _ssrIncludeBooleanAttr, ssrLooseContain: _ssrLooseContain, ssrLooseEqual: _ssrLooseEqual, ssrRenderAttrs: _ssrRenderAttrs } = require("vue/server-renderer")

      return function ssrRender(_ctx, _push, _parent, _attrs) {
        _push(\`<div\${_ssrRenderAttrs(_attrs)}><select>\`)
        if (true) {
          _push(\`<option\${
            _ssrRenderAttr("value", _ctx.i)
          }\${
            (_ssrIncludeBooleanAttr((Array.isArray(_ctx.model))
              ? _ssrLooseContain(_ctx.model, _ctx.i)
              : _ssrLooseEqual(_ctx.model, _ctx.i))) ? " selected" : ""
          }></option>\`)
        } else {
          _push(\`<!---->\`)
        }
        _push(\`</select></div>\`)
      }"
    `)

    expect(
      compileWithWrapper(
        `<select multiple v-model="model"><option value="1" selected></option><option value="2"></option></select>`,
      ).code,
    ).toMatchInlineSnapshot(`
      "const { ssrIncludeBooleanAttr: _ssrIncludeBooleanAttr, ssrLooseContain: _ssrLooseContain, ssrLooseEqual: _ssrLooseEqual, ssrRenderAttrs: _ssrRenderAttrs } = require("vue/server-renderer")

      return function ssrRender(_ctx, _push, _parent, _attrs) {
        _push(\`<div\${
          _ssrRenderAttrs(_attrs)
        }><select multiple><option value="1" selected></option><option value="2"\${
          (_ssrIncludeBooleanAttr((Array.isArray(_ctx.model))
            ? _ssrLooseContain(_ctx.model, "2")
            : _ssrLooseEqual(_ctx.model, "2"))) ? " selected" : ""
        }></option></select></div>\`)
      }"
    `)

    expect(
      compileWithWrapper(`<select multiple v-model="model"><slot/></select>`)
        .code,
    ).toMatchInlineSnapshot(`
      "const { ssrRenderSlot: _ssrRenderSlot, ssrRenderAttrs: _ssrRenderAttrs } = require("vue/server-renderer")

      return function ssrRender(_ctx, _push, _parent, _attrs) {
        _push(\`<div\${_ssrRenderAttrs(_attrs)}><select multiple>\`)
        _ssrRenderSlot(_ctx.$slots, "default", {}, null, _push, _parent)
        _push(\`</select></div>\`)
      }"
    `)

    expect(
      compileWithWrapper(`
        <select multiple v-model="model">
          <optgroup label="foo">
            <option value="bar">bar</option>
          </optgroup>
        </select>`).code,
    ).toMatchInlineSnapshot(`
      "const { ssrIncludeBooleanAttr: _ssrIncludeBooleanAttr, ssrLooseContain: _ssrLooseContain, ssrLooseEqual: _ssrLooseEqual, ssrRenderAttrs: _ssrRenderAttrs } = require("vue/server-renderer")

      return function ssrRender(_ctx, _push, _parent, _attrs) {
        _push(\`<div\${
          _ssrRenderAttrs(_attrs)
        }><select multiple><optgroup label="foo"><option value="bar"\${
          (_ssrIncludeBooleanAttr((Array.isArray(_ctx.model))
            ? _ssrLooseContain(_ctx.model, "bar")
            : _ssrLooseEqual(_ctx.model, "bar"))) ? " selected" : ""
        }>bar</option></optgroup></select></div>\`)
      }"
    `)

    expect(
      compileWithWrapper(`
        <select multiple v-model="model">
          <optgroup label="foo">
            <slot/>
          </optgroup>
        </select>`).code,
    ).toMatchInlineSnapshot(`
      "const { ssrRenderSlot: _ssrRenderSlot, ssrRenderAttrs: _ssrRenderAttrs } = require("vue/server-renderer")

      return function ssrRender(_ctx, _push, _parent, _attrs) {
        _push(\`<div\${_ssrRenderAttrs(_attrs)}><select multiple><optgroup label="foo">\`)
        _ssrRenderSlot(_ctx.$slots, "default", {}, null, _push, _parent)
        _push(\`</optgroup></select></div>\`)
      }"
    `)

    expect(
      compileWithWrapper(`
        <select multiple v-model="model">
          <optgroup>
            <option v-for="item in items" :value="item">{{item}}</option>
          </optgroup>
        </select>`).code,
    ).toMatchInlineSnapshot(`
      "const { ssrRenderAttr: _ssrRenderAttr, ssrIncludeBooleanAttr: _ssrIncludeBooleanAttr, ssrLooseContain: _ssrLooseContain, ssrLooseEqual: _ssrLooseEqual, ssrRenderAttrs: _ssrRenderAttrs, ssrInterpolate: _ssrInterpolate, ssrRenderList: _ssrRenderList } = require("vue/server-renderer")

      return function ssrRender(_ctx, _push, _parent, _attrs) {
        _push(\`<div\${_ssrRenderAttrs(_attrs)}><select multiple><optgroup><!--[-->\`)
        _ssrRenderList(_ctx.items, (item) => {
          _push(\`<option\${
            _ssrRenderAttr("value", item)
          }\${
            (_ssrIncludeBooleanAttr((Array.isArray(_ctx.model))
              ? _ssrLooseContain(_ctx.model, item)
              : _ssrLooseEqual(_ctx.model, item))) ? " selected" : ""
          }>\${
            _ssrInterpolate(item)
          }</option>\`)
        })
        _push(\`<!--]--></optgroup></select></div>\`)
      }"
    `)

    expect(
      compileWithWrapper(`
        <select multiple v-model="model">
          <optgroup>
            <option v-if="true" :value="item">{{item}}</option>
          </optgroup>
        </select>`).code,
    ).toMatchInlineSnapshot(`
      "const { ssrRenderAttr: _ssrRenderAttr, ssrIncludeBooleanAttr: _ssrIncludeBooleanAttr, ssrLooseContain: _ssrLooseContain, ssrLooseEqual: _ssrLooseEqual, ssrRenderAttrs: _ssrRenderAttrs, ssrInterpolate: _ssrInterpolate } = require("vue/server-renderer")

      return function ssrRender(_ctx, _push, _parent, _attrs) {
        _push(\`<div\${_ssrRenderAttrs(_attrs)}><select multiple><optgroup>\`)
        if (true) {
          _push(\`<option\${
            _ssrRenderAttr("value", _ctx.item)
          }\${
            (_ssrIncludeBooleanAttr((Array.isArray(_ctx.model))
              ? _ssrLooseContain(_ctx.model, _ctx.item)
              : _ssrLooseEqual(_ctx.model, _ctx.item))) ? " selected" : ""
          }>\${
            _ssrInterpolate(_ctx.item)
          }</option>\`)
        } else {
          _push(\`<!---->\`)
        }
        _push(\`</optgroup></select></div>\`)
      }"
    `)

    expect(
      compileWithWrapper(`
        <select multiple v-model="model">
          <optgroup>
            <template v-if="ok">
              <option v-for="item in items" :value="item">{{item}}</option>
            </template>
          </optgroup>
        </select>`).code,
    ).toMatchInlineSnapshot(`
      "const { ssrRenderAttr: _ssrRenderAttr, ssrIncludeBooleanAttr: _ssrIncludeBooleanAttr, ssrLooseContain: _ssrLooseContain, ssrLooseEqual: _ssrLooseEqual, ssrRenderAttrs: _ssrRenderAttrs, ssrInterpolate: _ssrInterpolate, ssrRenderList: _ssrRenderList } = require("vue/server-renderer")

      return function ssrRender(_ctx, _push, _parent, _attrs) {
        _push(\`<div\${_ssrRenderAttrs(_attrs)}><select multiple><optgroup>\`)
        if (_ctx.ok) {
          _push(\`<!--[-->\`)
          _ssrRenderList(_ctx.items, (item) => {
            _push(\`<option\${
              _ssrRenderAttr("value", item)
            }\${
              (_ssrIncludeBooleanAttr((Array.isArray(_ctx.model))
                ? _ssrLooseContain(_ctx.model, item)
                : _ssrLooseEqual(_ctx.model, item))) ? " selected" : ""
            }>\${
              _ssrInterpolate(item)
            }</option>\`)
          })
          _push(\`<!--]-->\`)
        } else {
          _push(\`<!---->\`)
        }
        _push(\`</optgroup></select></div>\`)
      }"
    `)

    expect(
      compileWithWrapper(`
        <select multiple v-model="model">
          <optgroup>
            <template v-for="item in items" :value="item">
              <option v-if="item===1" :value="item">{{item}}</option>
            </template>
          </optgroup>
        </select>`).code,
    ).toMatchInlineSnapshot(`
      "const { ssrRenderAttr: _ssrRenderAttr, ssrIncludeBooleanAttr: _ssrIncludeBooleanAttr, ssrLooseContain: _ssrLooseContain, ssrLooseEqual: _ssrLooseEqual, ssrRenderAttrs: _ssrRenderAttrs, ssrInterpolate: _ssrInterpolate, ssrRenderList: _ssrRenderList } = require("vue/server-renderer")

      return function ssrRender(_ctx, _push, _parent, _attrs) {
        _push(\`<div\${_ssrRenderAttrs(_attrs)}><select multiple><optgroup><!--[-->\`)
        _ssrRenderList(_ctx.items, (item) => {
          _push(\`<!--[-->\`)
          if (item===1) {
            _push(\`<option\${
              _ssrRenderAttr("value", item)
            }\${
              (_ssrIncludeBooleanAttr((Array.isArray(_ctx.model))
                ? _ssrLooseContain(_ctx.model, item)
                : _ssrLooseEqual(_ctx.model, item))) ? " selected" : ""
            }>\${
              _ssrInterpolate(item)
            }</option>\`)
          } else {
            _push(\`<!---->\`)
          }
          _push(\`<!--]-->\`)
        })
        _push(\`<!--]--></optgroup></select></div>\`)
      }"
    `)
  })

  test('<input type="radio">', () => {
    expect(
      compileWithWrapper(`<input type="radio" value="foo" v-model="bar">`).code,
    ).toMatchInlineSnapshot(`
      "const { ssrLooseEqual: _ssrLooseEqual, ssrIncludeBooleanAttr: _ssrIncludeBooleanAttr, ssrRenderAttrs: _ssrRenderAttrs } = require("vue/server-renderer")

      return function ssrRender(_ctx, _push, _parent, _attrs) {
        _push(\`<div\${
          _ssrRenderAttrs(_attrs)
        }><input type="radio" value="foo"\${
          (_ssrIncludeBooleanAttr(_ssrLooseEqual(_ctx.bar, "foo"))) ? " checked" : ""
        }></div>\`)
      }"
    `)
  })

  test('<input type="checkbox">', () => {
    expect(compileWithWrapper(`<input type="checkbox" v-model="bar">`).code)
      .toMatchInlineSnapshot(`
        "const { ssrRenderDynamicModel: _ssrRenderDynamicModel, ssrRenderAttrs: _ssrRenderAttrs } = require("vue/server-renderer")

        return function ssrRender(_ctx, _push, _parent, _attrs) {
          _push(\`<div\${
            _ssrRenderAttrs(_attrs)
          }><input type="checkbox"\${
            _ssrRenderDynamicModel("checkbox", _ctx.bar, undefined)
          }></div>\`)
        }"
      `)

    expect(
      compileWithWrapper(`<input type="checkbox" value="foo" v-model="bar">`)
        .code,
    ).toMatchInlineSnapshot(`
      "const { ssrRenderDynamicModel: _ssrRenderDynamicModel, ssrRenderAttrs: _ssrRenderAttrs } = require("vue/server-renderer")

      return function ssrRender(_ctx, _push, _parent, _attrs) {
        _push(\`<div\${
          _ssrRenderAttrs(_attrs)
        }><input type="checkbox" value="foo"\${
          _ssrRenderDynamicModel("checkbox", _ctx.bar, "foo")
        }></div>\`)
      }"
    `)

    expect(
      compileWithWrapper(
        `<input type="checkbox" :true-value="foo" :false-value="bar" v-model="baz">`,
      ).code,
    ).toMatchInlineSnapshot(`
      "const { ssrRenderDynamicModel: _ssrRenderDynamicModel, ssrRenderAttrs: _ssrRenderAttrs } = require("vue/server-renderer")

      return function ssrRender(_ctx, _push, _parent, _attrs) {
        _push(\`<div\${
          _ssrRenderAttrs(_attrs)
        }><input type="checkbox"\${
          _ssrRenderDynamicModel("checkbox", _ctx.baz, undefined, _ctx.foo)
        }></div>\`)
      }"
    `)

    expect(
      compileWithWrapper(
        `<input type="checkbox" true-value="foo" false-value="bar" v-model="baz">`,
      ).code,
    ).toMatchInlineSnapshot(`
      "const { ssrRenderDynamicModel: _ssrRenderDynamicModel, ssrRenderAttrs: _ssrRenderAttrs } = require("vue/server-renderer")

      return function ssrRender(_ctx, _push, _parent, _attrs) {
        _push(\`<div\${
          _ssrRenderAttrs(_attrs)
        }><input type="checkbox"\${
          _ssrRenderDynamicModel("checkbox", _ctx.baz, undefined, "foo")
        }></div>\`)
      }"
    `)
  })

  test('<textarea>', () => {
    expect(compileWithWrapper(`<textarea v-model="foo">bar</textarea>`).code)
      .toMatchInlineSnapshot(`
        "const { ssrRenderAttrs: _ssrRenderAttrs, ssrInterpolate: _ssrInterpolate } = require("vue/server-renderer")

        return function ssrRender(_ctx, _push, _parent, _attrs) {
          _push(\`<div\${
            _ssrRenderAttrs(_attrs)
          }><textarea>\${
            _ssrInterpolate(_ctx.foo)
          }</textarea></div>\`)
        }"
      `)
  })

  test('<input :type="x">', () => {
    expect(compileWithWrapper(`<input :type="x" v-model="foo">`).code)
      .toMatchInlineSnapshot(`
        "const { ssrRenderAttr: _ssrRenderAttr, ssrRenderDynamicModel: _ssrRenderDynamicModel, ssrRenderAttrs: _ssrRenderAttrs } = require("vue/server-renderer")

        return function ssrRender(_ctx, _push, _parent, _attrs) {
          _push(\`<div\${
            _ssrRenderAttrs(_attrs)
          }><input\${
            _ssrRenderAttr("type", _ctx.x)
          }\${
            _ssrRenderDynamicModel(_ctx.x, _ctx.foo, undefined)
          }></div>\`)
        }"
      `)

    expect(
      compileWithWrapper(`<input :type="x" v-model="foo" value="bar">`).code,
    ).toMatchInlineSnapshot(`
      "const { ssrRenderAttr: _ssrRenderAttr, ssrRenderDynamicModel: _ssrRenderDynamicModel, ssrRenderAttrs: _ssrRenderAttrs } = require("vue/server-renderer")

      return function ssrRender(_ctx, _push, _parent, _attrs) {
        _push(\`<div\${
          _ssrRenderAttrs(_attrs)
        }><input\${
          _ssrRenderAttr("type", _ctx.x)
        }\${
          _ssrRenderDynamicModel(_ctx.x, _ctx.foo, "bar")
        } value="bar"></div>\`)
      }"
    `)

    expect(
      compileWithWrapper(`<input :type="x" v-model="foo" :value="bar">`).code,
    ).toMatchInlineSnapshot(`
      "const { ssrRenderAttr: _ssrRenderAttr, ssrRenderDynamicModel: _ssrRenderDynamicModel, ssrRenderAttrs: _ssrRenderAttrs } = require("vue/server-renderer")

      return function ssrRender(_ctx, _push, _parent, _attrs) {
        _push(\`<div\${
          _ssrRenderAttrs(_attrs)
        }><input\${
          _ssrRenderAttr("type", _ctx.x)
        }\${
          _ssrRenderDynamicModel(_ctx.x, _ctx.foo, _ctx.bar)
        }\${
          _ssrRenderAttr("value", _ctx.bar)
        }></div>\`)
      }"
    `)
  })

  test.each([
    ['true-value="yes"', '"yes"'],
    [':true-value="trueValue"', '_ctx.trueValue'],
    [':true-value="undefined"', 'undefined'],
  ])('dynamic type with %s', (binding, value) => {
    expect(
      compileWithWrapper(`<input :type="type" v-model="model" ${binding}>`)
        .code,
    ).toContain(
      `_ssrRenderDynamicModel(_ctx.type, _ctx.model, undefined, ${value})`,
    )
  })

  test('<input v-bind="obj">', () => {
    expect(compileWithWrapper(`<input v-bind="obj" v-model="foo">`).code)
      .toMatchInlineSnapshot(`
        "const { mergeProps: _mergeProps } = require("vue")
        const { ssrRenderAttrs: _ssrRenderAttrs, ssrGetDynamicModelProps: _ssrGetDynamicModelProps } = require("vue/server-renderer")

        return function ssrRender(_ctx, _push, _parent, _attrs) {
          let _temp0

          _push(\`<div\${
            _ssrRenderAttrs(_attrs)
          }><input\${
            _ssrRenderAttrs((_temp0 = _ctx.obj, _mergeProps(_temp0, _ssrGetDynamicModelProps(_temp0, _ctx.foo))))
          }></div>\`)
        }"
      `)

    expect(
      compileWithWrapper(`<input id="x" v-bind="obj" v-model="foo" class="y">`)
        .code,
    ).toMatchInlineSnapshot(`
      "const { mergeProps: _mergeProps } = require("vue")
      const { ssrRenderAttrs: _ssrRenderAttrs, ssrGetDynamicModelProps: _ssrGetDynamicModelProps } = require("vue/server-renderer")

      return function ssrRender(_ctx, _push, _parent, _attrs) {
        let _temp0

        _push(\`<div\${
          _ssrRenderAttrs(_attrs)
        }><input\${
          _ssrRenderAttrs((_temp0 = _mergeProps({ id: "x" }, _ctx.obj, { class: "y" }), _mergeProps(_temp0, _ssrGetDynamicModelProps(_temp0, _ctx.foo))))
        }></div>\`)
      }"
    `)
  })

  describe('custom element', () => {
    const isCustomElement = (tag: string) => tag === 'my-input'

    test('text type', () => {
      const onError = vi.fn()
      const { code } = compileWithWrapper(`<my-input v-model="model"/>`, {
        onError,
        isCustomElement,
      })
      expect(onError).not.toHaveBeenCalled()
      expect(code).toContain(`_ssrRenderAttr("value", _ctx.model)`)
    })

    test('type="checkbox"', () => {
      const onError = vi.fn()
      const { code } = compileWithWrapper(
        `<my-input type="checkbox" v-model="model"/>`,
        { onError, isCustomElement },
      )
      expect(onError).not.toHaveBeenCalled()
      expect(code).toContain(
        `_ssrRenderDynamicModel("checkbox", _ctx.model, undefined)`,
      )
    })

    test(':type="x"', () => {
      const onError = vi.fn()
      const { code } = compileWithWrapper(
        `<my-input :type="x" v-model="model"/>`,
        { onError, isCustomElement },
      )
      expect(onError).not.toHaveBeenCalled()
      expect(code).toContain(
        `_ssrRenderDynamicModel(_ctx.x, _ctx.model, undefined)`,
      )
    })

    test('v-bind="obj"', () => {
      const onError = vi.fn()
      const { code } = compileWithWrapper(
        `<my-input v-bind="obj" v-model="model"/>`,
        { onError, isCustomElement },
      )
      expect(onError).not.toHaveBeenCalled()
      expect(code).toContain(`_ssrGetDynamicModelProps(_temp0, _ctx.model)`)
    })

    // #8112
    test('custom dir without children and without v-model', () => {
      const { code } = compileWithWrapper(`<my-input v-xxx/>`, {
        isCustomElement,
      })
      expect(code).toContain(`"textContent" in _temp0`)
    })

    test('custom dir without children', () => {
      const { code } = compileWithWrapper(`<my-input v-model="model" v-xxx/>`, {
        isCustomElement,
      })
      expect(code).toContain(`_ssrGetDynamicModelProps(_temp0, _ctx.model)`)
      expect(code).toContain(`"textContent" in _temp0`)
    })

    test('custom dir with v-text', () => {
      const { code } = compileWithWrapper(
        `<my-input v-model="model" v-xxx v-text="foo"/>`,
        { isCustomElement },
      )
      expect(code).toContain(`_ssrGetDynamicModelProps(_temp0, _ctx.model)`)
      expect(code).toContain(`_ssrInterpolate(_ctx.foo)`)
      expect(code).not.toContain(`"textContent" in`)
    })

    test('custom dir with children', () => {
      const { code } = compileWithWrapper(
        `<my-input v-model="model" v-xxx>hello</my-input>`,
        { isCustomElement },
      )
      expect(code).toContain(`_ssrGetDynamicModelProps(_temp0, _ctx.model)`)
      expect(code).toContain(`>hello</my-input>`)
      expect(code).not.toContain(`"textContent" in`)
    })

    test('still errors on other native elements', () => {
      const onError = vi.fn()
      compileWithWrapper(`<span v-model="model"></span>`, {
        onError,
        isCustomElement,
      })
      expect(onError).toHaveBeenCalledTimes(1)
      expect(onError.mock.calls[0][0]).toMatchObject({
        code: DOMErrorCodes.X_V_MODEL_ON_INVALID_ELEMENT,
      })
    })
  })
})
