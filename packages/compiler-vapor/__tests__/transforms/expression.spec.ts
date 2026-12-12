import { BindingTypes } from '@vue/compiler-dom'
import {
  transformChildren,
  transformElement,
  transformText,
  transformVBind,
} from '../../src'
import { makeCompile } from './_utils'

const compileWithExpression = makeCompile({
  nodeTransforms: [transformElement, transformChildren, transformText],
  directiveTransforms: { bind: transformVBind },
})

describe('compiler: expression', () => {
  test('basic', () => {
    const { code } = compileWithExpression(`{{ a }}`)
    expect(code).toMatchSnapshot()
    expect(code).contains(`ctx.a`)
  })

  test('props', () => {
    const { code } = compileWithExpression(`{{ foo }}`, {
      bindingMetadata: { foo: BindingTypes.PROPS },
    })
    expect(code).toMatchSnapshot()
    expect(code).contains(`$props.foo`)
  })

  test('props aliased', () => {
    const { code } = compileWithExpression(`{{ foo }}`, {
      bindingMetadata: {
        foo: BindingTypes.PROPS_ALIASED,
        __propsAliases: { foo: 'bar' } as any,
      },
    })
    expect(code).toMatchSnapshot()
    expect(code).contains(`$props['bar']`)
  })

  test('setup computed (inline mode)', () => {
    const { code } = compileWithExpression(`{{ foo }}`, {
      inline: true,
      bindingMetadata: { foo: BindingTypes.SETUP_COMPUTED },
    })
    expect(code).contains(`_toDisplayString(foo.value)`)
  })

  test('empty interpolation', () => {
    const { code } = compileWithExpression(`{{}}`)
    const { code: code2 } = compileWithExpression(`{{ }}`)
    const { code: code3 } = compileWithExpression(`<div>{{ }}</div>`)
    const { code: code4 } = compileWithExpression(`<div>{{ foo }}{{ }}</div>`)

    expect(code).toMatchSnapshot()
    expect(code).not.toContain(`_toDisplayString`)
    expect(code).not.toContain(`_setText`)

    expect(code2).toMatchSnapshot()
    expect(code2).not.toContain(`_toDisplayString`)
    expect(code2).not.toContain(`_setText`)

    expect(code3).toMatchSnapshot()
    expect(code3).not.toContain(`_toDisplayString`)
    expect(code3).not.toContain(`_setText`)

    expect(code4).toMatchSnapshot()
  })

  describe('cache expressions', () => {
    test('should not cache update expression', () => {
      const { code } = compileWithExpression(`
        <div :id="String(foo.id++)" :foo="foo" :bar="bar++">
          {{ String(foo.id++) }} {{ foo }} {{ bar }}
        </div>
      `)
      expect(code).toMatchSnapshot()
      expect(code).contains(`String(_foo.id++)`)
    })

    test('repeated variables', () => {
      const { code } = compileWithExpression(`
        <div :class="foo"></div>
        <div :class="foo"></div>
      `)
      expect(code).matchSnapshot()
      expect(code).contains('const _foo = _ctx.foo')
      expect(code).contains('setClass(n0, _foo)')
      expect(code).contains('setClass(n1, _foo)')
    })

    test('repeated expressions', () => {
      const { code } = compileWithExpression(`
        <div :id="foo + bar"></div>
        <div :id="foo + bar"></div>
      `)
      expect(code).matchSnapshot()
      expect(code).contains('const _foo_bar = _ctx.foo + _ctx.bar')
      expect(code).contains('_setProp(n0, "id", _foo_bar)')
      expect(code).contains('_setProp(n1, "id", _foo_bar)')
    })

    test('repeated variable in expressions', () => {
      const { code } = compileWithExpression(`
        <div :id="foo + foo + bar"></div>
        <div :id="foo"></div>
      `)
      expect(code).matchSnapshot()
      expect(code).contains('const _foo = _ctx.foo')
      expect(code).contains('_setProp(n0, "id", _foo + _foo + _ctx.bar)')
      expect(code).contains('_setProp(n1, "id", _foo)')
    })

    test('repeated expression in expressions', () => {
      const { code } = compileWithExpression(`
        <div :id="foo + bar"></div>
        <div :id="foo + bar"></div>
        <div :id="foo + foo + bar"></div>
      `)
      expect(code).matchSnapshot()
      expect(code).contains('const _foo_bar = _foo + _ctx.bar')
      expect(code).contains('_setProp(n0, "id", _foo_bar)')
      expect(code).contains('_setProp(n2, "id", _foo + _foo + _ctx.bar)')
    })

    test('repeated expression replacement skips string literals', () => {
      const { code } = compileWithExpression(`
        <div :id="foo + bar"></div>
        <div :id="foo + bar"></div>
        <div :title="'foo + bar' + baz"></div>
      `)
      expect(code).matchSnapshot()
      expect(code).contains('const _foo_bar = _ctx.foo + _ctx.bar')
      expect(code).contains(`_setProp(n2, "title", 'foo + bar' + _ctx.baz)`)
      expect(code).not.contains(`'_foo_bar'`)
    })

    test('repeated expression replacement respects identifier boundaries', () => {
      const { code } = compileWithExpression(`
        <div :id="foo + bar"></div>
        <div :id="foo + bar"></div>
        <div :title="foo + barbaz"></div>
      `)
      expect(code).matchSnapshot()
      expect(code).contains('_setProp(n2, "title", _foo + _ctx.barbaz)')
      expect(code).not.contains('_ctx.foo_barbaz')
    })

    test('repeated expression replacement respects numeric literal boundaries', () => {
      const { code } = compileWithExpression(`
        <div :id="n + 1"></div>
        <div :id="n + 1"></div>
        <div :title="n + 10"></div>
      `)
      expect(code).matchSnapshot()
      expect(code).contains('const _n_1 = _n + 1')
      expect(code).contains('_setProp(n2, "title", _n + 10)')
      expect(code).not.contains('n_10')
    })

    test('repeated expression replacement respects operator precedence', () => {
      const { code } = compileWithExpression(`
        <div :id="a + b"></div>
        <div :id="a + b"></div>
        <div :title="c * a + b"></div>
      `)
      expect(code).matchSnapshot()
      expect(code).contains('const _a_b = _a + _b')
      expect(code).contains('_setProp(n2, "title", _ctx.c * _a + _b)')
      expect(code).not.contains('_ctx.c * _a_b')
    })

    test('repeated expression replacement respects boundaries past an optional chain', () => {
      const { code } = compileWithExpression(`
        <div :id="obj?.k + 1"></div>
        <div :id="obj?.k + 1"></div>
        <div :title="obj?.k + 10"></div>
      `)
      expect(code).matchSnapshot()
      expect(code).contains('const _obj_k_1 = _obj_k + 1')
      expect(code).contains('_setProp(n2, "title", _obj_k + 10)')
      expect(code).not.contains('obj_k_10')
    })

    test('overlapping repeated expressions avoid stale declarations', () => {
      const { code } = compileWithExpression(`
        <div :id="foo + bar"></div>
        <div :id="foo + bar"></div>
        <div :title="foo + bar + baz"></div>
        <div :title="foo + bar + baz"></div>
      `)
      expect(code).matchSnapshot()
      expect(code).contains('const _foo_bar = _foo + _bar')
      expect(code).contains('const _foo_bar_baz = _foo + _bar + _ctx.baz')
      expect(code).contains('_setProp(n2, "title", _foo_bar_baz)')
      expect(code).contains('_setProp(n3, "title", _foo_bar_baz)')
    })

    test('absorbed member expression declaration skips string literals', () => {
      const { code } = compileWithExpression(`
        <div :id="'foo_bar' + foo[bar] + baz"></div>
        <div :id="'foo_bar' + foo[bar] + baz"></div>
      `)
      expect(code).matchSnapshot()
      expect(code).contains(
        `const __foo_bar_foo_bar_baz = 'foo_bar' + _ctx.foo[_ctx.bar] + _ctx.baz`,
      )
      expect(code).not.contains(`'foo[bar]'`)
    })

    test('repeated simple function calls', () => {
      const { code } = compileWithExpression(`
        <div :id="foo()"></div>
        <div :id="foo()"></div>
      `)
      expect(code).matchSnapshot()
      expect(code).contains('const _foo = _ctx.foo()')
    })

    test('repeated simple function calls do not collide with repeated variables', () => {
      const { code } = compileWithExpression(`
        <div :id="foo"></div>
        <div :id="foo"></div>
        <div :id="foo()"></div>
        <div :id="foo()"></div>
      `)
      expect(code).matchSnapshot()
      expect(code).contains('const _foo = _ctx.foo')
      expect(code).toMatch(/const _foo_1 = .*foo\(\)/)
      expect(code).contains('_setProp(n0, "id", _foo)')
      expect(code).contains('_setProp(n2, "id", _foo_1)')
    })

    test('repeated expressions do not collide with existing identifiers', () => {
      const { code } = compileWithExpression(`
        <div :id="foo_bar"></div>
        <div :id="foo + bar"></div>
        <div :id="foo + bar"></div>
      `)
      expect(code).matchSnapshot()
      expect(code).contains('_setProp(n0, "id", _ctx.foo_bar)')
      expect(code).contains('const _foo_bar_1 = _ctx.foo + _ctx.bar')
      expect(code).contains('_setProp(n1, "id", _foo_bar_1)')
      expect(code).contains('_setProp(n2, "id", _foo_bar_1)')
    })

    test('repeated simple function calls with setup-const binding', () => {
      const { code } = compileWithExpression(
        `
        <div :id="foo()"></div>
        <div :id="foo()"></div>
      `,
        { bindingMetadata: { foo: BindingTypes.SETUP_CONST }, inline: true },
      )
      expect(code).matchSnapshot()
      expect(code).contains('const _foo = foo()')
    })

    test('function calls with arguments', () => {
      const { code } = compileWithExpression(`
        <div :id="foo[bar(baz)]"></div>
        <div :id="foo[bar(baz)]"></div>
        <div :id="bar() + foo"></div>
      `)
      expect(code).matchSnapshot()
      expect(code).contains('const _foo_bar_baz = _foo[_bar(_ctx.baz)]')
      expect(code).contains('_setProp(n0, "id", _foo_bar_baz)')
      expect(code).contains('_setProp(n1, "id", _foo_bar_baz)')
      expect(code).contains('_setProp(n2, "id", _bar() + _foo)')
    })

    test('dynamic key bindings with expressions', () => {
      const { code } = compileWithExpression(`
        <div :[key+1]="foo[key+1]()" />
      `)
      expect(code).matchSnapshot()
      expect(code).contains('const _key = _ctx.key')
      expect(code).contains('[{ [(_key+1) || ""]: _ctx.foo[_key+1]() }]')
    })

    test('object property chain access', () => {
      const { code } = compileWithExpression(`
        <div :id="obj['foo']['baz'] + obj.bar"></div>
        <div :id="obj['foo']['baz'] + obj.bar"></div>
      `)
      expect(code).matchSnapshot()
      expect(code).contains(
        "const _obj_foo_baz_obj_bar = _obj['foo']['baz'] + _obj.bar",
      )
      expect(code).contains('_setProp(n0, "id", _obj_foo_baz_obj_bar)')
      expect(code).contains('_setProp(n1, "id", _obj_foo_baz_obj_bar)')
    })

    test('dynamic property access', () => {
      const { code } = compileWithExpression(`
        <div :id="obj[1][baz] + obj.bar"></div>
      `)
      expect(code).matchSnapshot()
      expect(code).contains('const _obj = _ctx.obj')
      expect(code).contains('_setProp(n0, "id", _obj[1][_ctx.baz] + _obj.bar)')
    })

    test('dynamic property access with parentheses', () => {
      const { code } = compileWithExpression(`
        <div :x="(foo[bar]).x" :bar="(foo[bar])"></div>
      `)
      expect(code).matchSnapshot()
      expect(code).contains('const _foo_bar = _ctx.foo[_ctx.bar]')
      expect(code).contains('_setProp(n0, "x", (_foo_bar).x)')
      expect(code).contains('_setProp(n0, "bar", (_foo_bar))')
    })

    test('variable name substring edge cases', () => {
      const { code } = compileWithExpression(
        `<div :id="title + titles + title"></div>`,
      )
      expect(code).matchSnapshot()
      expect(code).contains('const _title = _ctx.title')
      expect(code).contains('_setProp(n0, "id", _title + _ctx.titles + _title)')
    })

    test('object property name substring cases', () => {
      const { code } = compileWithExpression(
        `<div :id="p.title + p.titles + p.title"></div>`,
      )
      expect(code).matchSnapshot()
      expect(code).contains('const _p = _ctx.p')
      expect(code).contains('const _p_title = _p.title')
      expect(code).contains(
        '_setProp(n0, "id", _p_title + _p.titles + _p_title)',
      )
    })

    test('cache variable used in both property shorthand and normal binding', () => {
      const { code } = compileWithExpression(`
        <div :style="{color}" :id="color"/>
      `)
      expect(code).matchSnapshot()
      expect(code).contains('const _color = _ctx.color')
      expect(code).contains('_setStyle(n0, {color: _color})')
    })

    test('optional chaining', () => {
      const { code } = compileWithExpression(
        `<div :id="obj?.foo + obj?.bar"></div>`,
      )
      expect(code).matchSnapshot()
      expect(code).contains('const _obj = _ctx.obj')
      expect(code).contains('_setProp(n0, "id", _obj?.foo + _obj?.bar)')
    })

    test('repeated optional chaining prefix', () => {
      const { code } = compileWithExpression(
        `<div :id="obj?.foo.bar" :title="obj?.foo.baz"></div>`,
      )
      expect(code).contains('const _obj = _ctx.obj')
      expect(code).contains('_setProp(n0, "id", _obj?.foo.bar)')
      expect(code).contains('_setProp(n0, "title", _obj?.foo.baz)')
      expect(code).not.contains('_obj_foo')
    })

    test('repeated optional chaining prefix followed by an optional link', () => {
      const { code } = compileWithExpression(
        `<div :id="obj?.foo?.bar" :title="obj?.foo?.baz"></div>`,
      )
      expect(code).contains('const _obj_foo = _ctx.obj?.foo')
      expect(code).contains('_setProp(n0, "id", _obj_foo?.bar)')
      expect(code).contains('_setProp(n0, "title", _obj_foo?.baz)')
    })

    test('repeated optional chaining prefix with non-null assertion', () => {
      const { code } = compileWithExpression(
        `<div :id="obj?.foo!.bar" :title="obj?.foo!.baz"></div>`,
      )
      expect(code).contains('const _obj = _ctx.obj')
      expect(code).contains('_setProp(n0, "id", _obj?.foo!.bar)')
      expect(code).not.contains('_obj_foo')
    })

    test('repeated optional chaining', () => {
      const { code } = compileWithExpression(
        `<div :id="obj?.foo" :title="obj?.foo"></div>`,
      )
      expect(code).contains('const _obj_foo = _ctx.obj?.foo')
      expect(code).contains('_setProp(n0, "id", _obj_foo)')
      expect(code).contains('_setProp(n0, "title", _obj_foo)')
    })

    test('TSNonNullExpression', () => {
      const { code } = compileWithExpression(
        `<div :id="obj!.foo + obj!.bar"></div>`,
      )
      expect(code).matchSnapshot()
      expect(code).contains('const _obj = _ctx.obj')
      expect(code).contains('_setProp(n0, "id", _obj!.foo + _obj!.bar)')
    })

    test('shared member root', () => {
      const { code } = compileWithExpression(`
        <div :id="foo.bar"></div>
        <div :id="foo.baz"></div>
      `)
      expect(code).matchSnapshot()
      expect(code).contains('const _foo = _ctx.foo')
      expect(code).contains('_setProp(n0, "id", _foo.bar)')
      expect(code).contains('_setProp(n1, "id", _foo.baz)')
    })

    test('shared member root with TSNonNullExpression', () => {
      const { code } = compileWithExpression(`
        <div :id="foo!.bar"></div>
        <div :id="foo!.baz"></div>
      `)
      expect(code).matchSnapshot()
      expect(code).contains('const _foo = _ctx.foo')
      expect(code).contains('_setProp(n0, "id", _foo!.bar)')
      expect(code).contains('_setProp(n1, "id", _foo!.baz)')
    })

    test('not cache variable only used in property shorthand', () => {
      const { code } = compileWithExpression(`
        <div :style="{color}" />
      `)
      expect(code).matchSnapshot()
      expect(code).not.contains('const _color = _ctx.color')
    })

    test('not cache variable and member expression with the same name', () => {
      const { code } = compileWithExpression(`
        <div :id="bar + obj.bar"></div>
      `)
      expect(code).matchSnapshot()
      expect(code).not.contains('const _bar = _ctx.bar')
    })

    test('not cache variable in function expression', () => {
      const { code } = compileWithExpression(`
        <div v-bind="{ foo: bar => foo = bar }"></div>
      `)
      expect(code).matchSnapshot()
      expect(code).not.contains('const _bar = _ctx.bar')
    })

    test('should not cache method call with different arguments', () => {
      const { code } = compileWithExpression(`
        <div :id="msg.replace('1', '2')"></div>
        <div :id="msg.replace('1', '3')"></div>
      `)
      expect(code).matchSnapshot()
      expect(code).contains('const _msg = _ctx.msg')
      expect(code).not.contains('_ctx.msg.replace')
    })

    test('should cache method call with same arguments', () => {
      const { code } = compileWithExpression(`
        <div :id="msg.replace('1', '2')"></div>
        <div :id="msg.replace('1', '2')"></div>
      `)
      expect(code).matchSnapshot()
      expect(code).contains(
        `const _msg_replace_1_2 = _ctx.msg.replace('1', '2')`,
      )
      expect(code).not.contains('const _msg = _ctx.msg')
    })

    test('should cache optional call expression with same arguments', () => {
      const { code } = compileWithExpression(`
        <div :id="obj[foo?.(bar)]"></div>
        <div :id="obj[foo?.(bar)]"></div>
      `)
      expect(code).matchSnapshot()
      expect(code).contains(
        `const _obj_foo_bar = _ctx.obj[_ctx.foo?.(_ctx.bar)]`,
      )
    })

    test('should not cache globally allowed identifier call expressions', () => {
      const { code } = compileWithExpression(`
        <div :id="Math.random()"></div>
        <div :id="Math.random()"></div>
      `)
      expect(code).matchSnapshot()
      expect(code).not.contains('const _Math')
      expect(code).contains('Math.random()')
    })

    test('should not cache Date.now() call expressions', () => {
      const { code } = compileWithExpression(`
        <div :id="Date.now()"></div>
        <div :id="Date.now()"></div>
      `)
      expect(code).matchSnapshot()
      expect(code).not.contains('const _Date')
      expect(code).contains('Date.now()')
    })

    test('should not cache mixed expression with globally allowed call', () => {
      const { code } = compileWithExpression(`
        <div :id="Math.random() + foo"></div>
        <div :id="Math.random() + foo"></div>
      `)
      expect(code).matchSnapshot()
      expect(code).not.contains('const _Math_random')
      expect(code).contains('Math.random()')
    })

    test('should not cache globally allowed identifier as variable', () => {
      const { code } = compileWithExpression(`
        <div :id="String(foo)"></div>
        <div :id="String(bar)"></div>
      `)
      expect(code).matchSnapshot()
      expect(code).not.contains('const _String = String')
    })

    test('should not cache member expression containing globally allowed call', () => {
      const { code } = compileWithExpression(`
        <div :id="obj[Math.random()]"></div>
        <div :id="obj[Math.random()]"></div>
      `)
      expect(code).matchSnapshot()
      expect(code).not.contains('const _obj_Math_random')
      expect(code).contains('Math.random()')
    })

    test('repeated optional chain does not replace a prefix of a longer chain', () => {
      const { code } = compileWithExpression(`
        <input
          :value="user?.profile.name"
          :title="user?.profile.name"
          :data-length="user?.profile.name.length"
        />
      `)
      expect(code).matchSnapshot()
      expect(code).contains('const _user = _ctx.user')
      expect(code).contains('const _user_profile_name = _user?.profile.name')
      expect(code).contains('_setValue(n0, _user_profile_name)')
      expect(code).contains('_setProp(n0, "title", _user_profile_name)')
      expect(code).contains(
        '_setAttr(n0, "data-length", _user?.profile.name.length)',
      )
      expect(code).not.contains('_user_profile_name.length')
    })

    test.each([
      ['(page - 1) * pageSize', '(_ctx.page - 1) * _ctx.pageSize'],
      ['total - (offset - count)', '_ctx.total - (_ctx.offset - _ctx.count)'],
      [
        '(base ** exponent) ** power',
        '(_ctx.base ** _ctx.exponent) ** _ctx.power',
      ],
    ])(
      'cached member expressions preserve binary grouping: %s',
      (key, expected) => {
        const { code } = compileWithExpression(`
          <div :id="items[${key}]" />
          <div :title="items[${key}]" />
        `)
        expect(code.match(/const _items_\w+ = (.*)/)?.[1]).toBe(
          `_ctx.items[${expected}]`,
        )
      },
    )

    test('member expressions with different binary grouping are not merged', () => {
      const { code } = compileWithExpression(`
        <div :id="items[(page - 1) * pageSize]" />
        <div :title="items[page - 1 * pageSize]" />
      `)
      expect(code).contains(
        '_setProp(n0, "id", _items[(_page - 1) * _pageSize])',
      )
      expect(code).contains(
        '_setProp(n1, "title", _items[_page - 1 * _pageSize])',
      )
    })

    test('repeated member expression with a conditional key', () => {
      const { code } = compileWithExpression(`
        <div :id="labels[active ? 'on' : 'off']"></div>
        <div :title="labels[active ? 'on' : 'off']"></div>
      `)
      expect(code).matchSnapshot()
      expect(code).contains(
        `const _labels_active_on_off = _ctx.labels[_ctx.active ? 'on' : 'off']`,
      )
      expect(code).contains('_setProp(n0, "id", _labels_active_on_off)')
      expect(code).contains('_setProp(n1, "title", _labels_active_on_off)')
    })

    test('repeated member expression with a template literal key', () => {
      const { code } = compileWithExpression(`
        <div :id="obj[\`k\${i}\`]"></div>
        <div :title="obj[\`k\${i}\`]"></div>
      `)
      expect(code).matchSnapshot()
      expect(code).contains('const _obj_k_i = _ctx.obj[`k${_ctx.i}`]')
      expect(code).contains('_setProp(n0, "id", _obj_k_i)')
      expect(code).contains('_setProp(n1, "title", _obj_k_i)')
    })

    test('member expressions with different unsupported keys', () => {
      const { code } = compileWithExpression(`
        <div :id="labels[active ? 'on' : 'off']"></div>
        <div :title="labels[status || 'unknown']"></div>
      `)
      expect(code).matchSnapshot()
      expect(code).contains('const _labels = _ctx.labels')
      expect(code).contains(
        `_setProp(n0, "id", _labels[_ctx.active ? 'on' : 'off'])`,
      )
      expect(code).contains(
        `_setProp(n1, "title", _labels[_ctx.status || 'unknown'])`,
      )
    })

    test('member expressions with different array keys', () => {
      const { code } = compileWithExpression(`
        <div :id="obj[[foo][0]]"></div>
        <div :title="obj[[bar][0]]"></div>
      `)
      expect(code).matchSnapshot()
      expect(code).contains('_setProp(n0, "id", _obj[[_ctx.foo][0]])')
      expect(code).contains('_setProp(n1, "title", _obj[[_ctx.bar][0]])')
      expect(code).not.contains('_ctx.obj[[0]]')
    })

    test('repeated member expression with a call key keeps its arguments', () => {
      const { code } = compileWithExpression(`
        <div :id="obj[foo(bar ? 1 : 2)]"></div>
        <div :title="obj[foo(bar ? 1 : 2)]"></div>
      `)
      expect(code).matchSnapshot()
      expect(code).contains(
        'const _obj_foo_bar_1_2 = _ctx.obj[_ctx.foo(_ctx.bar ? 1 : 2)]',
      )
      expect(code).not.contains('_ctx.foo()')
    })

    test('member expression caches do not collide with identifiers after unsupported member objects', () => {
      const { code } = compileWithExpression(`
        <div :id="user.name" :title="user.name" />
        <div :title="labels[active ? 'on' : 'off'][user_name]" />
      `)
      expect(code).contains(
        `_setProp(n1, "title", _ctx.labels[_ctx.active ? 'on' : 'off'][_ctx.user_name])`,
      )
      expect(code).contains('const _user_name_1 = _ctx.user.name')
      expect(code).contains('_setProp(n0, "id", _user_name_1)')
      expect(code).contains('_setProp(n0, "title", _user_name_1)')
    })

    test.each([
      [
        'arguments',
        `getKey(active ? 'on' : 'off', user_name)`,
        `_ctx.getKey(_ctx.active ? 'on' : 'off', _ctx.user_name)`,
      ],
      [
        'callees',
        `(active ? getOn : getOff)?.(user_name)`,
        `(_ctx.active ? _ctx.getOn : _ctx.getOff)?.(_ctx.user_name)`,
      ],
    ])(
      'member expression caches do not collide with identifiers after unsupported call %s',
      (_, key, expectedKey) => {
        const { code } = compileWithExpression(`
          <div :id="user.name" :title="user.name" />
          <div :title="labels[${key}]" />
        `)
        expect(code).contains(
          `_setProp(n1, "title", _ctx.labels[${expectedKey}])`,
        )
        expect(code).contains('const _user_name_1 = _ctx.user.name')
        expect(code).contains('_setProp(n0, "id", _user_name_1)')
        expect(code).contains('_setProp(n0, "title", _user_name_1)')
      },
    )

    test.each([
      "items.map(n => n + 1).join(',')",
      "items.map(function (n) { return n + 1 }).join(',')",
      "items.map(item => { const n = item; return n + 1 }).join(',')",
      '({ map(n) { return n + 1 } }).map(1)',
      '((n, value = n + 1) => value)(1)',
    ])('repeated expression replacement preserves local bindings: %s', expr => {
      const { code } = compileWithExpression(`
        <div :id="n + 1"></div>
        <div :id="n + 1"></div>
        <div :title="${expr}"></div>
      `)
      expect(code).contains('const _n_1 = _ctx.n + 1')
      expect(code).contains(expr)
    })

    test('repeated expression replacement preserves mixed local and outer bindings', () => {
      const { code } = compileWithExpression(`
        <div :id="n + offset"></div>
        <div :id="n + offset"></div>
        <div :title="items.map(n => n + offset).join(',')"></div>
      `)
      expect(code).contains('const _offset = _ctx.offset')
      expect(code).contains('const _n_offset = _ctx.n + _offset')
      expect(code).contains("_ctx.items.map(n => n + _offset).join(',')")
    })

    test('repeated expression replacement still reuses expressions outside local scopes', () => {
      const { code } = compileWithExpression(`
        <div :id="n + 1"></div>
        <div :id="n + 1"></div>
        <div :title="items.map(n => n + 1).join(',') + (n + 1)"></div>
      `)
      expect(code).contains("_ctx.items.map(n => n + 1).join(',') + (_n_1)")
    })

    test('repeated expression replacement reuses parenthesized subexpressions', () => {
      const { code } = compileWithExpression(`
        <div :id="a + b"></div>
        <div :id="a + b"></div>
        <div :title="(a + b) * c"></div>
      `)
      expect(code).contains('_setProp(n2, "title", (_a_b) * _ctx.c)')
    })

    test.each([
      ['`n + 1` + suffix', '`n + 1` + _ctx.suffix'],
      ['`n + 1${n + 1}n + 1`', '`n + 1${_n_1}n + 1`'],
    ])(
      'repeated expression replacement preserves template literal text: %s',
      (expr, expected) => {
        const { code } = compileWithExpression(`
          <div :id="n + 1"></div>
          <div :id="n + 1"></div>
          <div :title="${expr}"></div>
        `)
        expect(code).contains(`_setProp(n2, "title", ${expected})`)
      },
    )

    test.each([
      ['value as a | b', '_ctx.value as a | b'],
      ['(a | b) as a | b', '(_a_b) as a | b'],
    ])(
      'repeated expression replacement preserves type annotations: %s',
      (expr, expected) => {
        const { code } = compileWithExpression(`
          <div :id="a | b"></div>
          <div :id="a | b"></div>
          <div :title="${expr}"></div>
        `)
        expect(code).contains(`_setProp(n2, "title", ${expected})`)
      },
    )

    // #15671 a member expression that every usage reads behind a guard must
    // stay in place: the hoisted read runs on every render, ahead of the guard
    test('should not hoist a member expression that is only read behind a guard', () => {
      const { code } = compileWithExpression(
        `
        <div :id="x === undefined ? '—' : x.y"></div>
        <div :title="x === undefined ? '—' : x.y"></div>
      `,
        { bindingMetadata: { x: BindingTypes.SETUP_REF } },
      )
      expect(code).not.contains('const _x_y')
      expect(code).contains(`_setProp(n0, "id", _x === undefined ? '—' : _x.y)`)
      expect(code).contains(
        `_setProp(n1, "title", _x === undefined ? '—' : _x.y)`,
      )
    })

    test('should not hoist a member expression read on the right of a logical operator', () => {
      const { code } = compileWithExpression(
        `
        <div :id="ok && x.y"></div>
        <div :title="ok ?? x.y"></div>
      `,
        { bindingMetadata: { x: BindingTypes.SETUP_REF } },
      )
      expect(code).not.contains('const _x_y')
      expect(code).contains('_setProp(n0, "id", _ctx.ok && $setup.x.y)')
      expect(code).contains('_setProp(n1, "title", _ctx.ok ?? $setup.x.y)')
    })

    test('should not hoist a member expression read inside an optional chain', () => {
      const { code } = compileWithExpression(
        `
        <div :id="o?.[x.y]"></div>
        <div :title="o?.b[x.y]"></div>
      `,
        { bindingMetadata: { x: BindingTypes.SETUP_REF } },
      )
      expect(code).not.contains('const _x_y')
      expect(code).contains('_setProp(n0, "id", _o?.[_x.y])')
      expect(code).contains('_setProp(n1, "title", _o?.b[_x.y])')
    })

    test('should not hoist a member expression read inside a function body', () => {
      const { code } = compileWithExpression(
        `
        <div :id="items.map(() => x.y)"></div>
        <div :title="({ v() { return x.y } }).v()"></div>
      `,
        { bindingMetadata: { x: BindingTypes.SETUP_REF } },
      )
      expect(code).not.contains('const _x_y')
      expect(code).contains('_setProp(n0, "id", _ctx.items.map(() => _x.y))')
      expect(code).contains(
        '_setProp(n1, "title", ({ v() { return _x.y } }).v())',
      )
    })

    test('should hoist a member expression that some usage reads unconditionally', () => {
      const { code } = compileWithExpression(
        `
        <div :id="x.y"></div>
        <div :title="ok ? x.y : 0"></div>
      `,
        { bindingMetadata: { x: BindingTypes.SETUP_REF } },
      )
      expect(code).contains('const _x_y = _x.y')
      expect(code).contains('_setProp(n0, "id", _x_y)')
      expect(code).contains('_setProp(n1, "title", _ctx.ok ? _x_y : 0)')
    })

    test('repeated member expression nested in another one', () => {
      const { code } = compileWithExpression(`
        <div :id="levels[rungs[i + 1].level].color"></div>
        <div :title="levels[rungs[i + 1].level].label"></div>
        <div :id="x.y + ls[rs[0].l]?.c"></div>
        <div :title="ls[rs[0].l]?.b + x.y"></div>
      `)
      expect(code).contains(
        'const _levels_rungs_i_1_level = _ctx.levels[_ctx.rungs[_ctx.i + 1].level]',
      )
      expect(code).contains('_setProp(n0, "id", _levels_rungs_i_1_level.color)')
      expect(code).contains(
        '_setProp(n1, "title", _levels_rungs_i_1_level.label)',
      )
      expect(code).contains('_setProp(n2, "id", _x_y + _ls_rs_0_l?.c)')
      expect(code).contains('_setProp(n3, "title", _ls_rs_0_l?.b + _x_y)')
    })

    test('nested member expression whose inner one is also used on its own', () => {
      const { code } = compileWithExpression(`
        <div :id="a[b[i].c].d"></div>
        <div :title="a[b[i].c].e"></div>
        <div :class="b[i].c"></div>
      `)
      expect(code).contains('const _a_b_i_c = _ctx.a[_b[_i].c]')
      expect(code).contains('const _b_i = _b[_i]')
      expect(code).contains('_setProp(n0, "id", _a_b_i_c.d)')
      expect(code).contains('_setProp(n1, "title", _a_b_i_c.e)')
      expect(code).contains('_setClass(n2, _b_i.c)')
    })

    test('repeated expression containing a nested member expression', () => {
      const { code } = compileWithExpression(`
        <div :id="a[b[i].c].d"></div>
        <div :title="a[b[i].c].d"></div>
        <div :class="a[b[i].c].d + 1"></div>
      `)
      expect(code).contains('const _a_b_i_c = _ctx.a[_ctx.b[_ctx.i].c]')
      expect(code).contains('const _a_b_i_c_d = _a_b_i_c.d')
      expect(code).contains('_setProp(n0, "id", _a_b_i_c_d)')
      expect(code).contains('_setProp(n1, "title", _a_b_i_c_d)')
      expect(code).contains('_setClass(n2, _a_b_i_c_d + 1)')
    })

    test('repeated expression starting with a number', () => {
      const { code } = compileWithExpression(`
        <div :id="2 * r"></div>
        <div :title="2 * r"></div>
        <div :class="y + 2 * r"></div>
      `)
      expect(code).contains('const __2_r = 2 * _r')
      expect(code).contains('_setProp(n0, "id", __2_r)')
      expect(code).contains('_setProp(n1, "title", __2_r)')
      expect(code).contains('_setClass(n2, _ctx.y + __2_r)')
    })

    test.each([
      ['x', 'items.map(x => x[key])'],
      ['x', 'items.map(({ x }) => x[key])'],
      ['x', 'items.map(function (x) { return x[key] })'],
      ['x', 'items.map(item => { const x = item; return x[key] })'],
      ['x', '(() => { for (const x of items) return x[key] })()'],
      ['x', '(() => { try { return 1 } catch (x) { return x[key] } })()'],
      ['arguments', 'items.map(function () { return arguments[key] })'],
    ])(
      'member expression caching preserves local bindings (%s): %s',
      (local, expr) => {
        const { code } = compileWithExpression(
          `<div :id="${local}[key]" :title="${expr}" />`,
        )
        expect(code).contains('const _key = _ctx.key')
        expect(code).not.contains(`const _${local} =`)
        expect(code).not.contains(`_${local}_key`)
        expect(code).contains(
          expr.replace(/\bitems\b/, '_ctx.items').replace(/\bkey\b/, '_key'),
        )
      },
    )

    test('member expression caching skips local indices, shared params, optional/non-null chains, and isolates root arrows', () => {
      const { code: localIndex } = compileWithExpression(
        `<div :id="a[x]" :title="items.map(x => a[x])" />`,
      )
      expect(localIndex).contains('const _a = _ctx.a')
      expect(localIndex).not.contains('const _x =')
      expect(localIndex).not.contains('_a_x')
      expect(localIndex).contains('_ctx.items.map(x => _a[x])')

      const { code: sharedLocal } = compileWithExpression(
        `<div :id="a.map(x => x[key])" :title="b.map(x => x[key])" />`,
      )
      expect(sharedLocal).contains('const _key = _ctx.key')
      expect(sharedLocal).not.contains('const _x =')
      expect(sharedLocal).not.contains('_x_key')

      const { code: chain } = compileWithExpression(
        `<div :id="x?.[key]" :title="items.map(x => x?.[key])" :class="x![key]" :data-x="items.map(x => x![key])" />`,
      )
      expect(chain).not.contains('_x_key')
      expect(chain).contains('_ctx.items.map(x => x?.[_key])')
      expect(chain).contains('_ctx.items.map(x => x![_key])')

      const { code: rootArrow } = compileWithExpression(
        `<div :fn="x => x[key]" :id="x[key]" :title="x[key]" />`,
      )
      expect(rootArrow).contains('const _x_key = _ctx.x[_key]')
      expect(rootArrow).contains('_setProp(n0, "fn", x => x[_key])')
      expect(rootArrow).contains('_setProp(n0, "id", _x_key)')
      expect(rootArrow).contains('_setProp(n0, "title", _x_key)')
    })

    test('outer identifiers inside local-rooted computed member expressions are still analyzed', () => {
      const { code: bin } = compileWithExpression(
        `<div :id="a[b]" :title="a[b]" :class="items.map(x => x[a_b + 1])" />`,
      )
      expect(bin).contains('const _a_b_1 = _ctx.a[_ctx.b]')
      expect(bin).contains('_ctx.items.map(x => x[_ctx.a_b + 1])')

      const { code: call } = compileWithExpression(
        `<div :id="a[b]" :title="a[b]" :class="items.map(x => x[fn(a_b)])" />`,
      )
      expect(call).contains('const _a_b_1 = _ctx.a[_ctx.b]')
      expect(call).contains('_ctx.items.map(x => x[_ctx.fn(_ctx.a_b)])')

      const { code: updated } = compileWithExpression(
        `<div :id="k" :title="k" :class="items.map(x => x[k++])" />`,
      )
      expect(updated).not.contains('const _k =')
      expect(updated).contains('_setProp(n0, "id", _ctx.k)')
      expect(updated).contains('_ctx.items.map(x => x[_ctx.k++])')

      const { code: cached } = compileWithExpression(
        `<div :id="k" :title="items.map(x => x[k + 1])" />`,
      )
      expect(cached).contains('const _k = _ctx.k')
      expect(cached).contains('_ctx.items.map(x => x[_k + 1])')
    })

    test('compound member expression objects do not double-register identifiers or hoist global calls', () => {
      const { code: callObj } = compileWithExpression(`<div :id="fn(a)[b]" />`)
      expect(callObj).not.contains('const _fn =')
      expect(callObj).not.contains('const _a =')
      expect(callObj).contains('_setProp(n0, "id", _ctx.fn(_ctx.a)[_ctx.b])')

      const { code: binObj } = compileWithExpression(`<div :id="(a + b)[c]" />`)
      expect(binObj).not.contains('const _a =')
      expect(binObj).not.contains('const _b =')
      expect(binObj).contains('_setProp(n0, "id", (_ctx.a + _ctx.b)[_ctx.c])')

      const { code: repeated } = compileWithExpression(
        `<div :id="fn(a)[b]" :title="fn(a)[b]" />`,
      )
      expect(repeated).contains('const _fn_a_b = _ctx.fn(_ctx.a)[_ctx.b]')
      expect(repeated).not.contains('const _fn =')
      expect(repeated).not.contains('const _a =')

      const { code: globalObj } = compileWithExpression(
        `<div :id="Math.foo(a)[b]" :title="Math.foo(a)[b]" />`,
      )
      expect(globalObj).not.contains('const _Math_foo_a_b =')
      expect(globalObj).contains('_setProp(n0, "id", Math.foo(_ctx.a)[_ctx.b])')
      expect(globalObj).contains(
        '_setProp(n0, "title", Math.foo(_ctx.a)[_ctx.b])',
      )
    })

    test.each([
      [
        'items.map((item, _key) => item + key)',
        '_ctx.items.map((item, _key) => item + _key1)',
      ],
      [
        "items.map((item, _key) => item[key + 1]).join(',')",
        "_ctx.items.map((item, _key) => item[_key1 + 1]).join(',')",
      ],
      [
        'items.map(({ n = key }, _key) => n + key)',
        '_ctx.items.map(({ n = _key1 }, _key) => n + _key1)',
      ],
      [
        "items.map(function _key(item) { return item[key + 1] }).join(',')",
        "_ctx.items.map(function _key(item) { return item[_key1 + 1] }).join(',')",
      ],
      [
        'items.map(item => new (class _key { v = item + key })().v)',
        '_ctx.items.map(item => new (class _key { v = item + _key1 })().v)',
      ],
    ])(
      'cached identifier is not shadowed by a local binding: %s',
      (expr, expected) => {
        const { code } = compileWithExpression(`
          <div :id="key"></div>
          <div :title="${expr}"></div>
        `)
        expect(code).contains('const _key1 = _ctx.key')
        expect(code).contains('_setProp(n0, "id", _key1)')
        expect(code).contains(`_setProp(n1, "title", ${expected})`)
      },
    )

    test.each([
      ['x_key', '_x_key_1'],
      ['_x_key', '_x_key1'],
    ])(
      'cached member expression is not shadowed by a local binding: %s',
      (local, cached) => {
        const { code } = compileWithExpression(`
          <div :id="x.key"></div>
          <div :class="x.key"></div>
          <div :title="list.map(${local} => ${local} + x.key)"></div>
        `)
        expect(code).contains(`const ${cached} = _x.key`)
        expect(code).contains(`_setProp(n0, "id", ${cached})`)
        expect(code).contains(
          `_setProp(n2, "title", _ctx.list.map(${local} => ${local} + ${cached}))`,
        )
      },
    )
  })

  // #9482
  test('known globals are shadowed by setup bindings', () => {
    const bindingMetadata = { isNaN: BindingTypes.SETUP_REF }
    const { code: inline } = compileWithExpression(`{{ isNaN }}`, {
      inline: true,
      bindingMetadata,
    })
    expect(inline).contains(
      '_renderEffect(() => _setText(n0, _toDisplayString(isNaN.value)))',
    )

    const { code } = compileWithExpression(`{{ isNaN }}`, { bindingMetadata })
    expect(code).contains('_toDisplayString($setup.isNaN)')
  })

  // #6483
  test('unref + new expression', () => {
    const compileNew = (template: string, type: BindingTypes) =>
      compileWithExpression(template, {
        inline: true,
        bindingMetadata: { Foo: type },
      }).code

    expect(
      compileNew(`{{ new Foo() }}`, BindingTypes.SETUP_MAYBE_REF),
    ).contains('new (_unref(Foo))()')
    expect(
      compileNew(`{{ new Foo.Bar() }}`, BindingTypes.SETUP_MAYBE_REF),
    ).contains('new (_unref(Foo)).Bar()')
    expect(compileNew(`{{ new Foo() }}`, BindingTypes.SETUP_LET)).contains(
      'new (_unref(Foo))()',
    )
  })

  test('non-inline binding prefixes use $setup for setup bindings and _ctx for unknown bindings', () => {
    const { code } = compileWithExpression(
      `{{ [a, b, c, d, e, f, g, h, missing] }}`,
      {
        bindingMetadata: {
          a: BindingTypes.SETUP_CONST,
          b: BindingTypes.SETUP_REACTIVE_CONST,
          c: BindingTypes.SETUP_REF,
          d: BindingTypes.SETUP_MAYBE_REF,
          e: BindingTypes.SETUP_LET,
          f: BindingTypes.LITERAL_CONST,
          g: BindingTypes.PROPS,
          h: BindingTypes.PROPS_ALIASED,
          __propsAliases: { h: 'prop-h' } as any,
        },
      },
    )
    expect(code).contains(
      'export function render(_ctx, $props, $emit, $attrs, $slots, $setup)',
    )
    expect(code).contains(
      `[$setup.a, $setup.b, $setup.c, $setup.d, $setup.e, $setup.f, $props.g, $props['prop-h'], _ctx.missing]`,
    )
  })
})
