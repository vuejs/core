import { BindingTypes } from '@vue/compiler-dom'
import { compile } from '../src'

describe('ssr: inject <style vars>', () => {
  test('basic', () => {
    expect(
      compile(`<div/>`, {
        ssrCssVars: `{ color }`,
      }).code,
    ).toMatchInlineSnapshot(`
      "const { mergeProps: _mergeProps } = require("vue")
      const { ssrRenderAttrs: _ssrRenderAttrs } = require("vue/server-renderer")

      return function ssrRender(_ctx, _push, _parent, _attrs) {
        const _cssVars = { style: { color: _ctx.color }}
        _push(\`<div\${_ssrRenderAttrs(_mergeProps(_attrs, _cssVars))}></div>\`)
      }"
    `)
  })

  test('fragment', () => {
    expect(
      compile(`<div/><div/>`, {
        ssrCssVars: `{ color }`,
      }).code,
    ).toMatchInlineSnapshot(`
      "const { ssrRenderAttrs: _ssrRenderAttrs } = require("vue/server-renderer")

      return function ssrRender(_ctx, _push, _parent, _attrs) {
        const _cssVars = { style: { color: _ctx.color }}
        _push(\`<!--[--><div\${
          _ssrRenderAttrs(_cssVars)
        }></div><div\${
          _ssrRenderAttrs(_cssVars)
        }></div><!--]-->\`)
      }"
    `)
  })

  // #8706
  test('user component named BaseTransition', () => {
    const { code } = compile(`<BaseTransition><div/></BaseTransition>`, {
      ssrCssVars: `{ color }`,
      bindingMetadata: { BaseTransition: BindingTypes.SETUP_CONST },
    })
    // injected into the component itself instead of its slot content
    expect(code).toContain(
      `_ssrRenderComponent($setup["BaseTransition"], _mergeProps(_attrs, _cssVars)`,
    )
    expect(code).toContain('_push(`<div${_scopeId}></div>`)')
  })

  test('custom element named after a core component', () => {
    const { code } = compile(`<base-transition is><div/></base-transition>`, {
      ssrCssVars: `{ color }`,
      isCustomElement: tag => tag === 'base-transition',
    })
    // stays transparent: injected into its children
    expect(code).toContain('_ssrRenderAttrs(_cssVars)')
  })

  test('should not process `:is` shorthand of nested core components twice', () => {
    const { code } = compile(`<KeepAlive><BaseTransition :is /></KeepAlive>`, {
      ssrCssVars: `{ color }`,
      compatConfig: { MODE: 3, COMPILER_IS_ON_ELEMENT: true },
    })
    expect(code).toContain('_resolveDynamicComponent(_ctx.is)')
  })

  test('user component named BaseTransition with `is="vue:xxx"`', () => {
    const { code } = compile(
      `<BaseTransition is="vue:KeepAlive"><div/></BaseTransition>`,
      {
        ssrCssVars: `{ color }`,
        bindingMetadata: { BaseTransition: BindingTypes.SETUP_CONST },
      },
    )
    // resolves to KeepAlive: injected into its children
    expect(code).toMatch(/_ssrRenderAttrs\([^\n]*_cssVars\)/)
  })

  test('core component with `is="vue:xxx"` resolving to a user component', () => {
    const { code } = compile(
      `<KeepAlive is="vue:BaseTransition"><div/></KeepAlive>`,
      {
        ssrCssVars: `{ color }`,
        bindingMetadata: { BaseTransition: BindingTypes.SETUP_CONST },
      },
    )
    expect(code).toContain(
      `_ssrRenderComponent($setup["BaseTransition"], _cssVars`,
    )
  })

  test('passing on to components', () => {
    expect(
      compile(`<div/><foo/>`, {
        ssrCssVars: `{ color }`,
      }).code,
    ).toMatchInlineSnapshot(`
      "const { resolveComponent: _resolveComponent } = require("vue")
      const { ssrRenderAttrs: _ssrRenderAttrs, ssrRenderComponent: _ssrRenderComponent } = require("vue/server-renderer")

      return function ssrRender(_ctx, _push, _parent, _attrs) {
        const _component_foo = _resolveComponent("foo")

        const _cssVars = { style: { color: _ctx.color }}
        _push(\`<!--[--><div\${_ssrRenderAttrs(_cssVars)}></div>\`)
        _push(_ssrRenderComponent(_component_foo, _cssVars, null, _parent))
        _push(\`<!--]-->\`)
      }"
    `)
  })

  test('v-if branches', () => {
    expect(
      compile(`<div v-if="ok"/><template v-else><div/><div/></template>`, {
        ssrCssVars: `{ color }`,
      }).code,
    ).toMatchInlineSnapshot(`
      "const { mergeProps: _mergeProps } = require("vue")
      const { ssrRenderAttrs: _ssrRenderAttrs } = require("vue/server-renderer")

      return function ssrRender(_ctx, _push, _parent, _attrs) {
        const _cssVars = { style: { color: _ctx.color }}
        if (_ctx.ok) {
          _push(\`<div\${_ssrRenderAttrs(_mergeProps(_attrs, _cssVars))}></div>\`)
        } else {
          _push(\`<!--[--><div\${
            _ssrRenderAttrs(_cssVars)
          }></div><div\${
            _ssrRenderAttrs(_cssVars)
          }></div><!--]-->\`)
        }
      }"
    `)
  })

  test('w/ suspense', () => {
    expect(
      compile(
        `<Suspense>
          <div>ok</div>
          <template #fallback>
            <div>fallback</div>
          </template>
        </Suspense>`,
        {
          ssrCssVars: `{ color }`,
        },
      ).code,
    ).toMatchInlineSnapshot(`
      "const { withCtx: _withCtx } = require("vue")
      const { ssrRenderAttrs: _ssrRenderAttrs, ssrRenderSuspense: _ssrRenderSuspense } = require("vue/server-renderer")

      return function ssrRender(_ctx, _push, _parent, _attrs) {
        const _cssVars = { style: { color: _ctx.color }}
        _ssrRenderSuspense(_push, {
          fallback: () => {
            _push(\`<div\${_ssrRenderAttrs(_cssVars)}>fallback</div>\`)
          },
          default: () => {
            _push(\`<div\${_ssrRenderAttrs(_cssVars)}>ok</div>\`)
          },
          _: 1 /* STABLE */
        })
      }"
    `)
  })

  test('inject helpers', () => {
    const result = compile(`<div/>`, {
      inline: true,
      bindingMetadata: { dynamic: BindingTypes.SETUP_MAYBE_REF },
      ssrCssVars: '{ "--hash": (dynamic) }',
    })

    expect(result.code).toMatchInlineSnapshot(`
      "(_ctx, _push, _parent, _attrs) => {
        const _cssVars = { style: { "--hash": (_unref(dynamic)) }}
        _push(\`<div\${_ssrRenderAttrs(_mergeProps(_attrs, _cssVars))}></div>\`)
      }"
    `)
    expect(result.ast.helpers).toMatchInlineSnapshot(`
      Set {
        Symbol(mergeProps),
        Symbol(unref),
      }
    `)
  })

  test('v-for', () => {
    expect(
      compile(`<div v-for="i in list" :key="i">{{ i }}</div>`, {
        ssrCssVars: `{ color }`,
      }).code,
    ).toMatchInlineSnapshot(`
      "const { mergeProps: _mergeProps } = require("vue")
      const { ssrRenderAttrs: _ssrRenderAttrs, ssrInterpolate: _ssrInterpolate, ssrRenderList: _ssrRenderList } = require("vue/server-renderer")

      return function ssrRender(_ctx, _push, _parent, _attrs) {
        const _cssVars = { style: { color: _ctx.color }}
        _push(\`<!--[-->\`)
        _ssrRenderList(_ctx.list, (i) => {
          _push(\`<div\${
            _ssrRenderAttrs(_mergeProps({ key: i }, { ref_for: true }, _cssVars))
          }>\${
            _ssrInterpolate(i)
          }</div>\`)
        })
        _push(\`<!--]-->\`)
      }"
    `)
  })

  test('template v-for', () => {
    expect(
      compile(`<template v-for="i in list"><div/><div/></template>`, {
        ssrCssVars: `{ color }`,
      }).code,
    ).toMatchInlineSnapshot(`
      "const { mergeProps: _mergeProps } = require("vue")
      const { ssrRenderAttrs: _ssrRenderAttrs, ssrRenderList: _ssrRenderList } = require("vue/server-renderer")

      return function ssrRender(_ctx, _push, _parent, _attrs) {
        const _cssVars = { style: { color: _ctx.color }}
        _push(\`<!--[-->\`)
        _ssrRenderList(_ctx.list, (i) => {
          _push(\`<!--[--><div\${
            _ssrRenderAttrs(_mergeProps({ ref_for: true }, _cssVars))
          }></div><div\${
            _ssrRenderAttrs(_mergeProps({ ref_for: true }, _cssVars))
          }></div><!--]-->\`)
        })
        _push(\`<!--]-->\`)
      }"
    `)
  })

  test('w/ keep-alive', () => {
    expect(
      compile(`<KeepAlive><component :is="view" /></KeepAlive>`, {
        ssrCssVars: `{ color }`,
      }).code,
    ).toMatchInlineSnapshot(`
      "const { resolveDynamicComponent: _resolveDynamicComponent, mergeProps: _mergeProps, createVNode: _createVNode } = require("vue")
      const { ssrRenderVNode: _ssrRenderVNode } = require("vue/server-renderer")

      return function ssrRender(_ctx, _push, _parent, _attrs) {
        const _cssVars = { style: { color: _ctx.color }}
        _ssrRenderVNode(_push, _createVNode(_resolveDynamicComponent(_ctx.view), _mergeProps(_attrs, _cssVars), null), _parent)
      }"
    `)
  })

  test('w/ teleport', () => {
    expect(
      compile(
        `<Teleport to="#target"><div v-if="ok" /><span v-else /></Teleport>`,
        {
          ssrCssVars: `{ color }`,
        },
      ).code,
    ).toMatchInlineSnapshot(`
      "const { ssrRenderAttrs: _ssrRenderAttrs, ssrRenderTeleport: _ssrRenderTeleport } = require("vue/server-renderer")

      return function ssrRender(_ctx, _push, _parent, _attrs) {
        const _cssVars = { style: { color: _ctx.color }}
        _ssrRenderTeleport(_push, (_push) => {
          if (_ctx.ok) {
            _push(\`<div\${_ssrRenderAttrs(_cssVars)}></div>\`)
          } else {
            _push(\`<span\${_ssrRenderAttrs(_cssVars)}></span>\`)
          }
        }, "#target", false, _parent)
      }"
    `)
  })

  test('w/ transition', () => {
    expect(
      compile(`<Transition><div /></Transition>`, {
        ssrCssVars: `{ color }`,
      }).code,
    ).toMatchInlineSnapshot(`
      "const { mergeProps: _mergeProps } = require("vue")
      const { ssrRenderAttrs: _ssrRenderAttrs } = require("vue/server-renderer")

      return function ssrRender(_ctx, _push, _parent, _attrs) {
        const _cssVars = { style: { color: _ctx.color }}
        _push(\`<div\${_ssrRenderAttrs(_mergeProps(_attrs, _cssVars))}></div>\`)
      }"
    `)
  })

  test('w/ transition and v-if branches', () => {
    expect(
      compile(`<Transition><div v-if="ok" /><span v-else /></Transition>`, {
        ssrCssVars: `{ color }`,
      }).code,
    ).toMatchInlineSnapshot(`
      "const { ssrRenderAttrs: _ssrRenderAttrs } = require("vue/server-renderer")

      return function ssrRender(_ctx, _push, _parent, _attrs) {
        const _cssVars = { style: { color: _ctx.color }}
        if (_ctx.ok) {
          _push(\`<div\${_ssrRenderAttrs(_cssVars)}></div>\`)
        } else {
          _push(\`<span\${_ssrRenderAttrs(_cssVars)}></span>\`)
        }
      }"
    `)
  })

  test('w/ transition inside keep-alive', () => {
    expect(
      compile(`<KeepAlive><Transition><div /></Transition></KeepAlive>`, {
        ssrCssVars: `{ color }`,
      }).code,
    ).toMatchInlineSnapshot(`
      "const { ssrRenderAttrs: _ssrRenderAttrs } = require("vue/server-renderer")

      return function ssrRender(_ctx, _push, _parent, _attrs) {
        const _cssVars = { style: { color: _ctx.color }}
        _push(\`<div\${_ssrRenderAttrs(_cssVars)}></div>\`)
      }"
    `)
  })
})
