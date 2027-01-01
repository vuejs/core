import { BindingTypes } from '@vue/compiler-core'
import { transformSync } from 'esbuild'
import type { SFCScriptCompileOptions } from '../../src'
import { assertCode, compileSFCScript } from '../utils'

describe('sfc reactive props destructure', () => {
  function compile(src: string, options?: Partial<SFCScriptCompileOptions>) {
    return compileSFCScript(src, {
      inlineTemplate: true,
      ...options,
    })
  }

  test('basic usage', () => {
    const { content, bindings } = compile(`
      <script setup>
      const { foo } = defineProps(['foo'])
      console.log(foo)
      </script>
      <template>{{ foo }}</template>
    `)
    expect(content).not.toMatch(`const { foo } =`)
    expect(content).toMatch(`console.log(__props.foo)`)
    expect(content).toMatch(`_toDisplayString(__props.foo)`)
    assertCode(content)
    expect(bindings).toStrictEqual({
      foo: BindingTypes.PROPS,
    })
  })

  test('multiple variable declarations', () => {
    const { content, bindings } = compile(`
      <script setup>
      const bar = 'fish', { foo } = defineProps(['foo']), hello = 'world'
      </script>
      <template><div>{{ foo }} {{ hello }} {{ bar }}</div></template>
    `)
    expect(content).not.toMatch(`const { foo } =`)
    expect(content).toMatch(`const bar = 'fish', hello = 'world'`)
    expect(content).toMatch(`_toDisplayString(hello)`)
    expect(content).toMatch(`_toDisplayString(bar)`)
    expect(content).toMatch(`_toDisplayString(__props.foo)`)
    assertCode(content)
    expect(bindings).toStrictEqual({
      foo: BindingTypes.PROPS,
      bar: BindingTypes.LITERAL_CONST,
      hello: BindingTypes.LITERAL_CONST,
    })
  })

  test('nested scope', () => {
    const { content, bindings } = compile(`
      <script setup>
      const { foo, bar } = defineProps(['foo', 'bar'])
      function test(foo) {
        console.log(foo)
        console.log(bar)
      }
      </script>
    `)
    expect(content).not.toMatch(`const { foo, bar } =`)
    expect(content).toMatch(`console.log(foo)`)
    expect(content).toMatch(`console.log(__props.bar)`)
    assertCode(content)
    expect(bindings).toStrictEqual({
      foo: BindingTypes.PROPS,
      bar: BindingTypes.PROPS,
      test: BindingTypes.SETUP_CONST,
    })
  })

  test('for-of loop variable shadowing', () => {
    const { content } = compile(`
      <script setup lang="ts">
      interface Props {
        msg: string;
        input: string[];
      }
      const { msg, input } = defineProps<Props>();
      for (const msg of input) {
        console.log('MESSAGE', msg);
      }
      console.log('NOT FAIL', { msg });
      </script>
    `)
    // inside loop: should use local variable
    expect(content).toMatch(`for (const msg of __props.input)`)
    expect(content).toMatch(`console.log('MESSAGE', msg)`)
    // after loop: should restore to prop reference
    expect(content).toMatch(`console.log('NOT FAIL', { msg: __props.msg })`)
    assertCode(content)
  })

  test('regular for loop variable shadowing', () => {
    const { content } = compile(`
      <script setup lang="ts">
      const { i, len } = defineProps<{ i: number; len: number }>();
      for (let i = 0; i < len; i++) {
        console.log('INDEX', i);
      }
      console.log('AFTER', { i });
      </script>
    `)
    // inside loop: should use local variable
    expect(content).toMatch(`for (let i = 0; i < __props.len; i++)`)
    expect(content).toMatch(`console.log('INDEX', i)`)
    // after loop: should restore to prop reference
    expect(content).toMatch(`console.log('AFTER', { i: __props.i })`)
    assertCode(content)
  })

  test('var declaration shadowing in nested block', () => {
    const { content } = compile(`<script setup lang="ts">
const { foo = "a" } = defineProps<{ foo?: string }>();
let bar: string | undefined;
function init() {
  {
    var foo = "b";
  }
  bar = foo;
}
init();
</script>`)
    expect(content).toMatch(`var foo = "b"`)
    expect(content).toMatch(`bar = foo`)
    expect(content).not.toMatch(`bar = __props.foo`)
    assertCode(content)
  })

  test('var declaration shadowing before declaration in nested block', () => {
    const { content } = compile(`<script setup lang="ts">
const { foo = "a" } = defineProps<{ foo?: string }>();
let bar: string | undefined;
function init() {
  bar = foo;
  {
    var foo = "b";
  }
}
init();
</script>`)
    expect(content).toMatch(`bar = foo`)
    expect(content).toMatch(`var foo = "b"`)
    expect(content).not.toMatch(`bar = __props.foo`)
    assertCode(content)
  })

  test('var declaration shadowing before declaration in for loop', () => {
    const { content } = compile(`<script setup lang="ts">
const { foo = "a" } = defineProps<{ foo?: string }>();
let bar: string | undefined;
function init() {
  bar = foo;
  for (var foo = "b"; false;) {}
}
init();
</script>`)
    expect(content).toMatch(`bar = foo`)
    expect(content).toMatch(`for (var foo = "b"; false;)`)
    expect(content).not.toMatch(`bar = __props.foo`)
    assertCode(content)
  })

  test('var declaration shadowing does not cross function scope', () => {
    const { content } = compile(`<script setup lang="ts">
const { foo = "a" } = defineProps<{ foo?: string }>();
let bar: string | undefined;
function init() {
  function nested() {
    {
      var foo = "b";
    }
    return foo;
  }
  bar = foo;
  nested();
}
init();
</script>`)
    expect(content).toMatch(`return foo`)
    expect(content).toMatch(`bar = __props.foo`)
    assertCode(content)
  })

  test('loop body variable should not shadow the loop header', () => {
    const { content } = compile(`
      <script setup>
      const { items, len } = defineProps(['items', 'len'])
      for (const group of items) {
        const items = group.items
        console.log(items)
      }
      for (const key in items) {
        const items = key
        console.log(items)
      }
      for (let i = 0; i < len; i++) {
        const len = i
        console.log(len)
      }
      console.log({ items, len })
      </script>
    `)
    // loop header: should reference the props
    expect(content).toMatch(`for (const group of __props.items)`)
    expect(content).toMatch(`for (const key in __props.items)`)
    expect(content).toMatch(`for (let i = 0; i < __props.len; i++)`)
    // loop body: should use the local variables
    expect(content).toMatch(`const items = group.items`)
    expect(content).toMatch(`console.log(items)`)
    expect(content).toMatch(`console.log(len)`)
    // after the loops: should reference the props
    expect(content).toMatch(
      `console.log({ items: __props.items, len: __props.len })`,
    )
    assertCode(content)
  })

  test('default values w/ array runtime declaration', () => {
    const { content } = compile(`
      <script setup>
      const { foo = 1, bar = {}, func = () => {} } = defineProps(['foo', 'bar', 'baz'])
      </script>
    `)
    // literals can be used as-is, non-literals are always returned from a
    // function
    // functions need to be marked with a skip marker
    expect(content)
      .toMatch(`props: /*@__PURE__*/_mergeDefaults(['foo', 'bar', 'baz'], {
  foo: 1,
  bar: () => ({}),
  func: () => {}, __skip_func: true
})`)
    assertCode(content)
  })

  test('default values w/ object runtime declaration', () => {
    const { content } = compile(`
      <script setup>
      const { foo = 1, bar = {}, func = () => {}, ext = x } = defineProps({ foo: Number, bar: Object, func: Function, ext: null })
      </script>
    `)
    // literals can be used as-is, non-literals are always returned from a
    // function
    // functions need to be marked with a skip marker since we cannot always
    // safely infer whether runtime type is Function (e.g. if the runtime decl
    // is imported, or spreads another object)
    expect(content)
      .toMatch(`props: /*@__PURE__*/_mergeDefaults({ foo: Number, bar: Object, func: Function, ext: null }, {
  foo: 1,
  bar: () => ({}),
  func: () => {}, __skip_func: true,
  ext: x, __skip_ext: true
})`)
    assertCode(content)
  })
  test('default values w/ runtime declaration & key is string', () => {
    const { content, bindings } = compile(`
      <script setup>
      const { foo = 1, 'foo:bar': fooBar = 'foo-bar' } = defineProps(['foo', 'foo:bar'])
      </script>
    `)
    expect(bindings).toStrictEqual({
      __propsAliases: {
        fooBar: 'foo:bar',
      },
      foo: BindingTypes.PROPS,
      'foo:bar': BindingTypes.PROPS,
      fooBar: BindingTypes.PROPS_ALIASED,
    })

    expect(content).toMatch(`
  props: /*@__PURE__*/_mergeDefaults(['foo', 'foo:bar'], {
  foo: 1,
  "foo:bar": 'foo-bar'
}),`)
    assertCode(content)
  })

  test('default values w/ type declaration', () => {
    const { content } = compile(`
      <script setup lang="ts">
      const { foo = 1, bar = {}, func = () => {} } = defineProps<{ foo?: number, bar?: object, func?: () => any }>()
      </script>
    `)
    // literals can be used as-is, non-literals are always returned from a
    // function
    expect(content).toMatch(`props: {
    foo: { type: Number, required: false, default: 1 },
    bar: { type: Object, required: false, default: () => ({}) },
    func: { type: Function, required: false, default: () => {} }
  }`)
    assertCode(content)
  })

  test('default values w/ type declaration & key is string', () => {
    const { content, bindings } = compile(`
      <script setup lang="ts">
      const { foo = 1, bar = 2, 'foo:bar': fooBar = 'foo-bar' } = defineProps<{ 
        "foo": number // double-quoted string
        'bar': number // single-quoted string
        'foo:bar': string // single-quoted string containing symbols
        "onUpdate:modelValue": (val: number) => void  // double-quoted string containing symbols
      }>()
      </script>
    `)
    expect(bindings).toStrictEqual({
      __propsAliases: {
        fooBar: 'foo:bar',
      },
      foo: BindingTypes.PROPS,
      bar: BindingTypes.PROPS,
      'foo:bar': BindingTypes.PROPS,
      fooBar: BindingTypes.PROPS_ALIASED,
      'onUpdate:modelValue': BindingTypes.PROPS,
    })
    expect(content).toMatch(`
  props: {
    foo: { type: Number, required: true, default: 1 },
    bar: { type: Number, required: true, default: 2 },
    "foo:bar": { type: String, required: true, default: 'foo-bar' },
    "onUpdate:modelValue": { type: Function, required: true }
  },`)
    assertCode(content)
  })

  test('default values w/ type declaration including Function in a union', () => {
    const { content } = compile(`
      <script setup lang="ts">
      import { fallback } from './utils'
      const { foo = () => 1, bar = fallback, baz = {}, qux = 'qux' } = defineProps<{
        foo?: (() => number) | string
        bar?: (() => string) | null
        baz?: Function | Record<string, number>
        qux?: (() => string) | string
      }>()
      </script>
    `)
    expect(content).toMatch(`props: {
    foo: { type: [Function, String], required: false, default: () => 1, skipFactory: true },
    bar: { type: [Function, null], required: false, default: fallback, skipFactory: true },
    baz: { type: [Function, Object], required: false, default: () => ({}) },
    qux: { type: [Function, String], required: false, default: 'qux' }
  }`)
    assertCode(content)
  })

  test('default values w/ type declaration, prod mode', () => {
    const { content } = compile(
      `
      <script setup lang="ts">
      const { foo = 1, bar = {}, func = () => {} } = defineProps<{ foo?: number, bar?: object, baz?: any, boola?: boolean, boolb?: boolean | number, func?: Function }>()
      </script>
    `,
      { isProd: true },
    )
    assertCode(content)
    // literals can be used as-is, non-literals are always returned from a
    // function
    expect(content).toMatch(`props: {
    foo: { default: 1 },
    bar: { default: () => ({}) },
    baz: {},
    boola: { type: Boolean },
    boolb: { type: [Boolean, Number] },
    func: { type: Function, default: () => {} }
  }`)
  })

  // #15740
  test('default value w/ callable interface extending a base', () => {
    const { content } = compile(`
      <script setup lang="ts">
      interface Metadata { description?: string }
      interface Callback extends Metadata { (): string }
      const { cb = () => 'ok' } = defineProps<{ cb?: Callback }>()
      </script>
    `)
    assertCode(content)
    expect(content).toMatch(
      `cb: { type: Function, required: false, default: () => 'ok' }`,
    )

    const { content: prodContent } = compile(
      `
      <script setup lang="ts">
      interface Metadata { description?: string }
      interface Callback extends Metadata { (): string }
      const { cb = () => 'ok' } = defineProps<{ cb?: Callback }>()
      </script>
    `,
      { isProd: true },
    )
    assertCode(prodContent)
    expect(prodContent).toMatch(`cb: { type: Function, default: () => 'ok' }`)
  })

  test('with TSInstantiationExpression', () => {
    const { content } = compile(
      `
      <script setup lang="ts">
      type Foo = <T extends string | number>(data: T) => void
      const { value } = defineProps<{ value: Foo }>()
      const foo = value<123>
      </script>
    `,
      { isProd: true },
    )
    assertCode(content)
    expect(content).toMatch(`const foo = __props.value<123>`)
  })

  test('aliasing', () => {
    const { content, bindings } = compile(`
      <script setup>
      const { foo: bar } = defineProps(['foo'])
      let x = foo
      let y = bar
      </script>
      <template>{{ foo + bar }}</template>
    `)
    expect(content).not.toMatch(`const { foo: bar } =`)
    expect(content).toMatch(`let x = foo`) // should not process
    expect(content).toMatch(`let y = __props.foo`)
    // should convert bar to __props.foo in template expressions
    expect(content).toMatch(`_toDisplayString(__props.foo + __props.foo)`)
    assertCode(content)
    expect(bindings).toStrictEqual({
      x: BindingTypes.SETUP_LET,
      y: BindingTypes.SETUP_LET,
      foo: BindingTypes.PROPS,
      bar: BindingTypes.PROPS_ALIASED,
      __propsAliases: {
        bar: 'foo',
      },
    })
  })

  // #5425
  test('non-identifier prop names', () => {
    const { content, bindings } = compile(`
      <script setup>
      const { 'foo.bar': fooBar } = defineProps({ 'foo.bar': Function })
      let x = fooBar
      </script>
      <template>{{ fooBar }}</template>
    `)
    expect(content).toMatch(`x = __props["foo.bar"]`)
    expect(content).toMatch(`toDisplayString(__props["foo.bar"])`)
    assertCode(content)
    expect(bindings).toStrictEqual({
      x: BindingTypes.SETUP_LET,
      'foo.bar': BindingTypes.PROPS,
      fooBar: BindingTypes.PROPS_ALIASED,
      __propsAliases: {
        fooBar: 'foo.bar',
      },
    })
  })

  test('rest spread', () => {
    const { content, bindings } = compile(`
      <script setup>
      const { foo, bar, ...rest } = defineProps(['foo', 'bar', 'baz'])
      </script>
    `)
    expect(content).toMatch(
      `const rest = _createPropsRestProxy(__props, ["foo","bar"])`,
    )
    assertCode(content)
    expect(bindings).toStrictEqual({
      foo: BindingTypes.PROPS,
      bar: BindingTypes.PROPS,
      baz: BindingTypes.PROPS,
      rest: BindingTypes.SETUP_REACTIVE_CONST,
    })
  })

  test('rest spread non-inline', () => {
    const { content, bindings } = compile(
      `
      <script setup>
      const { foo, ...rest } = defineProps(['foo', 'bar'])
      </script>
      <template>{{ rest.bar }}</template>
    `,
      { inlineTemplate: false },
    )
    expect(content).toMatch(
      `const rest = _createPropsRestProxy(__props, ["foo"])`,
    )
    assertCode(content)
    expect(bindings).toStrictEqual({
      foo: BindingTypes.PROPS,
      bar: BindingTypes.PROPS,
      rest: BindingTypes.SETUP_REACTIVE_CONST,
    })
  })

  // #6960
  test('computed static key', () => {
    const { content, bindings } = compile(`
    <script setup>
    const { ['foo']: foo } = defineProps(['foo'])
    console.log(foo)
    </script>
    <template>{{ foo }}</template>
  `)
    expect(content).not.toMatch(`const { foo } =`)
    expect(content).toMatch(`console.log(__props.foo)`)
    expect(content).toMatch(`_toDisplayString(__props.foo)`)
    assertCode(content)
    expect(bindings).toStrictEqual({
      foo: BindingTypes.PROPS,
    })
  })

  test('multi-variable declaration', () => {
    const { content } = compile(`
    <script setup>
    const { item } = defineProps(['item']),
      a = 1;
    </script>
  `)
    assertCode(content)
    expect(content).toMatch(`const a = 1;`)
    expect(content).toMatch(`props: ['item'],`)
  })

  // #6757
  test('multi-variable declaration fix #6757 ', () => {
    const { content } = compile(`
    <script setup>
    const a = 1,
      { item } = defineProps(['item']);
    </script>
  `)
    assertCode(content)
    expect(content).toMatch(`const a = 1;`)
    expect(content).toMatch(`props: ['item'],`)
  })

  // #7422
  test('multi-variable declaration fix #7422', () => {
    const { content } = compile(`
    <script setup>
    const { item } = defineProps(['item']),
          a = 0,
          b = 0;
    </script>
  `)
    assertCode(content)
    expect(content).toMatch(`const a = 0,`)
    expect(content).toMatch(`b = 0;`)
    expect(content).toMatch(`props: ['item'],`)
  })

  test('handle function parameters with same name as destructured props', () => {
    const { content } = compile(`
    <script setup>
    const { value } = defineProps()
    function test(value) {
      try {
      } catch {
      }
    }
    console.log(value)
    </script>
  `)
    assertCode(content)
    expect(content).toMatch(`console.log(__props.value)`)
  })

  test('defineProps/defineEmits in multi-variable declaration (full removal)', () => {
    const { content } = compile(`
    <script setup>
    const props = defineProps(['item']),
          emit = defineEmits(['a']);
    </script>
  `)
    assertCode(content)
    expect(content).toMatch(`props: ['item'],`)
    expect(content).toMatch(`emits: ['a'],`)
  })

  test('function body variables should not shadow props in parameter defaults', () => {
    const { content } = compile(`
      <script setup>
      const { items } = defineProps(['items'])
      function a(list = items) {
        const items = list.slice()
        return items
      }
      const b = ({ list = items } = {}) => {
        var items = list.slice()
        return items
      }
      const c = {
        d(get = () => items) {
          function items() {}
          return [get, items]
        },
      }
      function e(items, first = items[0]) {
        var items
        return [items, first]
      }
      </script>
    `)
    // defaults are evaluated outside of the function body
    expect(content).toMatch(`function a(list = __props.items) {`)
    expect(content).toMatch(`({ list = __props.items } = {}) => {`)
    expect(content).toMatch(`d(get = () => __props.items) {`)
    // body variables and parameters are still local
    expect(content.match(/return items\n/g)).toHaveLength(2)
    expect(content).toMatch(`return [get, items]`)
    expect(content).toMatch(`function e(items, first = items[0]) {`)
    expect(content).toMatch(`return [items, first]`)
    assertCode(content)
  })

  describe('errors', () => {
    test('should error on deep destructure', () => {
      expect(() =>
        compile(
          `<script setup>const { foo: [bar] } = defineProps(['foo'])</script>`,
        ),
      ).toThrow(`destructure does not support nested patterns`)

      expect(() =>
        compile(
          `<script setup>const { foo: { bar } } = defineProps(['foo'])</script>`,
        ),
      ).toThrow(`destructure does not support nested patterns`)
    })

    test('should error on computed key', () => {
      expect(() =>
        compile(
          `<script setup>const { [foo]: bar } = defineProps(['foo'])</script>`,
        ),
      ).toThrow(`destructure cannot use computed key`)
    })

    test('should warn when used with withDefaults', () => {
      compile(
        `<script setup lang="ts">
        const { foo } = withDefaults(defineProps<{ foo: string }>(), { foo: 'foo' })
        </script>`,
      )
      expect(
        `withDefaults() is unnecessary when using destructure`,
      ).toHaveBeenWarned()
    })

    test('should error if destructure reference local vars', () => {
      expect(() =>
        compile(
          `<script setup>
          let x = 1
          const {
            foo = () => x
          } = defineProps(['foo'])
          </script>`,
        ),
      ).toThrow(`cannot reference locally declared variables`)
    })

    test('should error if assignment to destructured prop binding', () => {
      expect(() =>
        compile(
          `<script setup>
          const { foo } = defineProps(['foo'])
          foo = 'bar'
          </script>`,
        ),
      ).toThrow(`Cannot assign to destructured props`)

      expect(() =>
        compile(
          `<script setup>
          let { foo } = defineProps(['foo'])
          foo = 'bar'
          </script>`,
        ),
      ).toThrow(`Cannot assign to destructured props`)
    })

    test('should error when passing destructured prop into certain methods', () => {
      expect(() =>
        compile(
          `<script setup>
        import { watch } from 'vue'
        const { foo } = defineProps(['foo'])
        watch(foo, () => {})
        </script>`,
        ),
      ).toThrow(
        `"foo" is a destructured prop and should not be passed directly to watch().`,
      )

      expect(() =>
        compile(
          `<script setup>
        import { watch as w } from 'vue'
        const { foo } = defineProps(['foo'])
        w(foo, () => {})
        </script>`,
        ),
      ).toThrow(
        `"foo" is a destructured prop and should not be passed directly to watch().`,
      )

      expect(() =>
        compile(
          `<script setup>
        import { toRef } from 'vue'
        const { foo } = defineProps(['foo'])
        toRef(foo)
        </script>`,
        ),
      ).toThrow(
        `"foo" is a destructured prop and should not be passed directly to toRef().`,
      )

      expect(() =>
        compile(
          `<script setup>
        import { toRef as r } from 'vue'
        const { foo } = defineProps(['foo'])
        r(foo)
        </script>`,
        ),
      ).toThrow(
        `"foo" is a destructured prop and should not be passed directly to toRef().`,
      )
    })

    // not comprehensive, but should help for most common cases
    test('should error if default value type does not match declared type', () => {
      expect(() =>
        compile(
          `<script setup lang="ts">
        const { foo = 'hello' } = defineProps<{ foo?: number }>()
        </script>`,
        ),
      ).toThrow(`Default value of prop "foo" does not match declared type.`)
    })

    // #8017
    test('should not throw an error if the variable is not a props', () => {
      expect(() =>
        compile(
          `<script setup lang='ts'>
        import { watch } from 'vue'
        const { userId } = defineProps({ userId: Number })
        const { error: e, info } = useRequest();
        watch(e, () => {});
        watch(info, () => {});
        </script>`,
        ),
      ).not.toThrowError()
    })
  })

  test('reactive props keep catch pattern bindings local', () => {
    const { content } = compile(
      `<script setup>
      const { message } = defineProps(['message'])
      function inspect() {
        try {
          throw { message: 'caught' }
        } catch ({ message }) {
          return message
        }
      }
      function readProp() { return message }
      </script>`,
      { inlineTemplate: false, genDefaultAs: '_sfc_' },
    )
    const component = new Function(`${content}; return _sfc_`)()
    const bindings = component.setup({ message: 'prop' }, { expose: () => {} })
    expect(bindings.readProp()).toBe('prop')
    expect(bindings.inspect()).toBe('caught')
  })

  test('reactive props keep switch case bindings local', () => {
    const { content } = compile(
      `<script setup>
      const { message } = defineProps(['message'])
      function inspect() {
        switch (0) {
          case 0:
            const message = 'case'
            return message
        }
      }
      function readProp() { return message }
      </script>`,
      { inlineTemplate: false, genDefaultAs: '_sfc_' },
    )
    const component = new Function(`${content}; return _sfc_`)()
    const bindings = component.setup({ message: 'prop' }, { expose: () => {} })
    expect(bindings.readProp()).toBe('prop')
    expect(bindings.inspect()).toBe('case')
  })

  test('reactive props keep nested catch pattern bindings local', () => {
    const { content } = compile(
      `<script setup>
      const { message, fallback } = defineProps(['message', 'fallback'])
      function inspect() {
        try {
          throw { entries: [], extra: 'caught' }
        } catch ({ entries: [message = fallback], ...rest }) {
          message += '!'
          return [message, rest.extra, fallback]
        }
      }
      </script>`,
      { inlineTemplate: false, genDefaultAs: '_sfc_' },
    )
    const component = new Function(`${content}; return _sfc_`)()
    const bindings = component.setup(
      { message: 'prop', fallback: 'default' },
      { expose: () => {} },
    )
    expect(bindings.inspect()).toEqual(['default!', 'caught', 'default'])
  })

  test('reactive props keep catch body bindings out of pattern defaults', () => {
    const { content } = compile(
      `<script setup>
      const { fallback } = defineProps(['fallback'])
      function inspect() {
        try { throw [] } catch ([value = fallback]) {
          const fallback = 'local'
          return [value, fallback]
        }
      }
      </script>`,
      { inlineTemplate: false, genDefaultAs: '_sfc_' },
    )
    const component = new Function(`${content}; return _sfc_`)()
    const bindings = component.setup({ fallback: 'prop' }, { expose: () => {} })
    expect(bindings.inspect()).toEqual(['prop', 'local'])
  })

  test('reactive props keep switch bindings local to all cases', () => {
    const { content } = compile(
      `<script setup>
      const { message } = defineProps(['message'])
      function inspect() {
        let result = message
        switch (message) {
          case 'prop':
            let message = 'case'
          case 'other':
            result += ':' + message
            break
        }
        return [result, message]
      }
      </script>`,
      { inlineTemplate: false, genDefaultAs: '_sfc_' },
    )
    const component = new Function(`${content}; return _sfc_`)()
    const bindings = component.setup({ message: 'prop' }, { expose: () => {} })
    expect(bindings.inspect()).toEqual(['prop:case', 'prop'])
  })

  test('reactive props keep switch case bindings in their temporal dead zone', () => {
    const { content } = compile(
      `<script setup>
      const { message } = defineProps(['message'])
      function inspectBody() {
        switch ('first') {
          case 'first': return message
          case 'second': let message = 'case'
        }
      }
      function inspectTest() {
        switch ('first') {
          case message: return 'matched'
          case 'second': let message = 'case'
        }
      }
      </script>`,
      { inlineTemplate: false, genDefaultAs: '_sfc_' },
    )
    const component = new Function(`${content}; return _sfc_`)()
    const bindings = component.setup({ message: 'prop' }, { expose: () => {} })
    expect(bindings.inspectBody).toThrow(ReferenceError)
    expect(bindings.inspectTest).toThrow(ReferenceError)
  })

  test('reactive props stay outside switch var bindings in class static blocks', () => {
    const statements = `
      let local
      class Example {
        static {
          switch (0) {
            case 0:
              var message = 'local'
              local = message
          }
        }
      }
      function inspect() { return [local, message] }
    `
    const native = new Function('message', `${statements}; return inspect()`)
    expect(native('prop')).toEqual(['local', 'prop'])

    const { content } = compile(
      `<script setup>
      const { message } = defineProps(['message'])
      ${statements}
      </script>`,
      { inlineTemplate: false, genDefaultAs: '_sfc_' },
    )
    const component = new Function(`${content}; return _sfc_`)()
    const props = { message: 'prop' }
    const bindings = component.setup(props, { expose: () => {} })
    expect(bindings.inspect()).toEqual(native(props.message))
    props.message = 'updated'
    expect(bindings.inspect()).toEqual(native(props.message))
  })

  test('reactive props respect catch defaults and var scope in class static blocks', () => {
    const statements = `
      let caught, local
      class Example {
        static {
          try { throw [] } catch ([value = message]) {
            caught = value
            var message = 'local'
            local = message
          }
        }
      }
      function inspect() { return [caught, local] }
      function readProp() { return message }
    `
    const native = new Function(
      'message',
      `${statements}; return [inspect(), readProp()]`,
    )
    const expected = native('prop')
    expect(expected).toEqual([[undefined, 'local'], 'prop'])

    const { content } = compile(
      `<script setup>
      const { message } = defineProps(['message'])
      ${statements}
      </script>`,
      { inlineTemplate: false, genDefaultAs: '_sfc_' },
    )
    const component = new Function(`${content}; return _sfc_`)()
    const bindings = component.setup({ message: 'prop' }, { expose: () => {} })
    expect(bindings.inspect()).toEqual(expected[0])
    expect(bindings.readProp()).toBe(expected[1])
  })

  test('reactive props keep nested and sibling class static block scopes separate', () => {
    const statements = `
      let before, inside, after, fromFunction, sibling
      class Example {
        static {
          function nested() { var message = 'function'; return message }
          before = message
          class Inner { static { var message = 'inner'; inside = message } }
          after = message
          fromFunction = nested()
        }
        static { sibling = message }
      }
      function inspect() { return [before, inside, after, fromFunction, sibling, message] }
    `
    const native = new Function('message', `${statements}; return inspect()`)
    expect(native('prop')).toEqual([
      'prop',
      'inner',
      'prop',
      'function',
      'prop',
      'prop',
    ])

    const { content } = compile(
      `<script setup>
      const { message } = defineProps(['message'])
      ${statements}
      </script>`,
      { inlineTemplate: false, genDefaultAs: '_sfc_' },
    )
    const component = new Function(`${content}; return _sfc_`)()
    const bindings = component.setup({ message: 'prop' }, { expose: () => {} })
    expect(bindings.inspect()).toEqual(native('prop'))
  })

  test('reactive props preserve var hoisting and lexical TDZ in class static blocks', () => {
    const statements = `
      let result
      class Example {
        static {
          let beforeVar = message
          let beforeLet
          try { beforeLet = fallback } catch (error) {
            beforeLet = error instanceof ReferenceError ? 'tdz' : 'other'
          }
          var message = 'local'
          let fallback = 'lexical'
          result = [beforeVar, beforeLet, message, fallback]
        }
      }
      function inspect() { return [result, message, fallback] }
    `
    const native = new Function(
      'message',
      'fallback',
      `${statements}; return inspect()`,
    )
    const expected = native('prop', 'default')
    expect(expected).toEqual([
      [undefined, 'tdz', 'local', 'lexical'],
      'prop',
      'default',
    ])

    const { content } = compile(
      `<script setup>
      const { message, fallback } = defineProps(['message', 'fallback'])
      ${statements}
      </script>`,
      { inlineTemplate: false, genDefaultAs: '_sfc_' },
    )
    const component = new Function(`${content}; return _sfc_`)()
    const bindings = component.setup(
      { message: 'prop', fallback: 'default' },
      { expose: () => {} },
    )
    expect(bindings.inspect()).toEqual(expected)
  })

  test('named function expressions keep their name local to parameters and body', () => {
    const { content } = compile(
      `<script setup>
      const { items } = defineProps(['items'])
      const count = function items(n = items(0)) {
        return n <= 0 ? 0 : 1 + items(n - 1)
      }
      const outer = () => items
      </script>`,
      { inlineTemplate: false, genDefaultAs: '_sfc_' },
    )
    const component = new Function(`${content}; return _sfc_`)()
    const props = { items: [] }
    const bindings = component.setup(props, { expose: () => {} })
    expect(bindings.count(3)).toBe(3)
    expect(bindings.count()).toBe(0)
    expect(bindings.outer()).toBe(props.items)
  })

  test('named class expressions scope their name to the superclass and body', () => {
    const { content } = compile(
      `<script setup>
      const { items, fallback } = defineProps(['items', 'fallback'])
      const C = class items extends function (fallback = items) {
        this.value = fallback
      } {
        static self() { return items }
        static prop = fallback
      }
      const outer = () => [items, fallback]
      </script>`,
      { inlineTemplate: false, genDefaultAs: '_sfc_' },
    )
    const component = new Function(`${content}; return _sfc_`)()
    const props = { items: [], fallback: 'prop' }
    const bindings = component.setup(props, { expose: () => {} })
    expect(new bindings.C().value).toBe(bindings.C)
    expect(new bindings.C('local').value).toBe('local')
    expect(bindings.C.self()).toBe(bindings.C)
    expect(bindings.C.prop).toBe('prop')
    expect(bindings.outer()).toEqual([props.items, props.fallback])
  })

  test('named class expressions preserve the class name TDZ', () => {
    const { content } = compile(
      `<script setup>
      const { items } = defineProps(['items'])
      const heritage = () => class items extends items.Base {}
      const computedKey = () => class items { [items.name]() {} }
      </script>`,
      { inlineTemplate: false, genDefaultAs: '_sfc_' },
    )
    const component = new Function(`${content}; return _sfc_`)()
    const bindings = component.setup(
      { items: { Base: class {}, name: 'prop' } },
      { expose: () => {} },
    )
    expect(bindings.heritage).toThrow(ReferenceError)
    expect(bindings.computedKey).toThrow(ReferenceError)
  })

  test('named class expression decorators use the outer scope', () => {
    const { content } = compile(
      `<script setup>
      const { items } = defineProps(['items'])
      const C = @items class items {
        static self() { return items }
      }
      const outer = () => items
      </script>`,
      {
        babelParserPlugins: ['decorators'],
        inlineTemplate: false,
        genDefaultAs: '_sfc_',
      },
    )
    expect(content).toMatch(`const C = @__props.items class items`)
    expect(content).toMatch(`static self() { return items }`)
    expect(content).toMatch(`() => __props.items`)

    const { code } = transformSync(content, { target: 'es2022' })
    const component = new Function(`${code}; return _sfc_`)()
    const decorator = vi.fn()
    const bindings = component.setup({ items: decorator }, { expose: () => {} })
    expect(decorator).toHaveBeenCalledWith(
      bindings.C,
      expect.objectContaining({ kind: 'class' }),
    )
    expect(bindings.C.self()).toBe(bindings.C)
    expect(bindings.outer()).toBe(decorator)
  })

  test('rewrites destructured props after TypeScript type nodes', () => {
    const { content } = compile(
      `<script setup lang="ts">
      const { b } = defineProps<{ b: number }>()
      const fn = () => ({ [({ p = 1 as Foo<Bar> }: Baz) => 1]: b })
      </script>`,
      { inlineTemplate: false },
    )
    expect(content).toMatch(
      `{ [({ p = 1 as Foo<Bar> }: Baz) => 1]: __props.b }`,
    )
  })
})
