import { normalize } from 'node:path'
import type { Identifier } from '@babel/types'
import { type SFCScriptCompileOptions, compileScript, parse } from '../../src'
import { ScriptCompileContext } from '../../src/script/context'
import {
  inferRuntimeType,
  invalidateTypeCache,
  recordImports,
  registerTS,
  resolveTypeElements,
} from '../../src/script/resolveType'
import { UNKNOWN_TYPE } from '../../src/script/utils'
import ts from 'typescript'

registerTS(() => ts)

describe('resolveType', () => {
  test('type literal', () => {
    const { props, calls } = resolve(`defineProps<{
      foo: number // property
      bar(): void // method
      'baz': string // string literal key
      [\`qux\`]: boolean // template literal key
      123: symbol // numeric literal key
      (e: 'foo'): void // call signature
      (e: 'bar'): void
    }>()`)
    expect(props).toStrictEqual({
      foo: ['Number'],
      bar: ['Function'],
      baz: ['String'],
      qux: ['Boolean'],
      123: ['Symbol'],
    })
    expect(calls?.length).toBe(2)
  })

  test('reference type', () => {
    expect(
      resolve(`
    type Aliased = { foo: number }
    defineProps<Aliased>()
    `).props,
    ).toStrictEqual({
      foo: ['Number'],
    })
  })

  test('reference exported type', () => {
    expect(
      resolve(`
    export type Aliased = { foo: number }
    defineProps<Aliased>()
    `).props,
    ).toStrictEqual({
      foo: ['Number'],
    })
  })

  test('reference interface', () => {
    expect(
      resolve(`
    interface Aliased { foo: number }
    defineProps<Aliased>()
    `).props,
    ).toStrictEqual({
      foo: ['Number'],
    })
  })

  test('reference exported interface', () => {
    expect(
      resolve(`
    export interface Aliased { foo: number }
    defineProps<Aliased>()
    `).props,
    ).toStrictEqual({
      foo: ['Number'],
    })
  })

  test('reference interface extends', () => {
    expect(
      resolve(`
    export interface A { a(): void }
    export interface B extends A { b: boolean }
    interface C { c: string }
    interface Aliased extends B, C { foo: number }
    defineProps<Aliased>()
    `).props,
    ).toStrictEqual({
      a: ['Function'],
      b: ['Boolean'],
      c: ['String'],
      foo: ['Number'],
    })
  })

  test('reference class', () => {
    expect(
      resolve(`
    class Foo {}
    defineProps<{ foo: Foo }>()
    `).props,
    ).toStrictEqual({
      foo: ['Object'],
    })
  })

  test('function type', () => {
    expect(
      resolve(`
    defineProps<(e: 'foo') => void>()
    `).calls?.length,
    ).toBe(1)
  })

  test('reference function type', () => {
    expect(
      resolve(`
    type Fn = (e: 'foo') => void
    defineProps<Fn>()
    `).calls?.length,
    ).toBe(1)
  })

  test('intersection type', () => {
    expect(
      resolve(`
    type Foo = { foo: number }
    type Bar = { bar: string }
    type Baz = { bar: string | boolean }
    defineProps<{ self: any } & Foo & Bar & Baz>()
    `).props,
    ).toStrictEqual({
      self: [UNKNOWN_TYPE],
      foo: ['Number'],
      // both Bar & Baz has 'bar', but Baz['bar] is wider so it should be
      // preferred
      bar: ['String', 'Boolean'],
    })
  })

  test('intersection type with ignore', () => {
    expect(
      resolve(`
    type Foo = { foo: number }
    type Bar = { bar: string }
    defineProps<Foo & /* @vue-ignore */ Bar>()
    `).props,
    ).toStrictEqual({
      foo: ['Number'],
    })
  })

  test('leading intersection type with ignore', () => {
    expect(
      resolve(`
    type Foo = { foo: number }
    type Bar = { bar: boolean }
    defineProps</* @vue-ignore */ Foo & Bar>()
    `).props,
    ).toStrictEqual({
      bar: ['Boolean'],
    })
  })

  test('leading union type with ignore', () => {
    expect(
      resolve(`
    type Foo = { foo: number }
    type Bar = { bar: boolean }
    defineProps</* @vue-ignore */ Foo | Bar>()
    `).props,
    ).toStrictEqual({
      bar: ['Boolean'],
    })
  })

  test('TSPropertySignature with ignore', () => {
    expect(
      resolve(`
      type Foo = string
      defineProps<{ foo: /* @vue-ignore */ Foo }>()
    `).props,
    ).toStrictEqual({
      foo: ['Unknown'],
    })
  })

  // #7553
  test('union type', () => {
    expect(
      resolve(`
    interface CommonProps {
      size?: 'xl' | 'l' | 'm' | 's' | 'xs'
    }

    type ConditionalProps =
      | {
          color: 'normal' | 'primary' | 'secondary'
          appearance: 'normal' | 'outline' | 'text'
        }
      | {
          color: number
          appearance: 'outline'
          note: string
        }

    defineProps<CommonProps & ConditionalProps>()
    `).props,
    ).toStrictEqual({
      size: ['String'],
      color: ['String', 'Number'],
      appearance: ['String'],
      note: ['String'],
    })
  })

  test('template string type', () => {
    expect(
      resolve(`
    type T = 'foo' | 'bar'
    type S = 'x' | 'y'
    defineProps<{
      [K in \`_\${T}_\${S}_\`]: string
    }>()
    `).props,
    ).toStrictEqual({
      _foo_x_: ['String'],
      _foo_y_: ['String'],
      _bar_x_: ['String'],
      _bar_y_: ['String'],
    })
  })

  test('mapped types w/ string manipulation', () => {
    expect(
      resolve(`
    type T = 'foo' | 'bar'
    defineProps<{ [K in T]: string | number } & {
      [K in 'optional']?: boolean
    } & {
      [K in Capitalize<T>]: string
    } & {
      [K in Uppercase<Extract<T, 'foo'>>]: string
    } & {
      [K in \`x\${T}\`]: string
    }>()
    `).props,
    ).toStrictEqual({
      foo: ['String', 'Number'],
      bar: ['String', 'Number'],
      Foo: ['String'],
      Bar: ['String'],
      FOO: ['String'],
      xfoo: ['String'],
      xbar: ['String'],
      optional: ['Boolean'],
    })
  })

  test('utility type: Partial', () => {
    expect(
      resolve(`
    type T = { foo: number, bar: string }
    defineProps<Partial<T>>()
    `).raw.props,
    ).toMatchObject({
      foo: {
        optional: true,
      },
      bar: {
        optional: true,
      },
    })
  })

  test('utility type: Required', () => {
    expect(
      resolve(`
    type T = { foo?: number, bar?: string }
    defineProps<Required<T>>()
    `).raw.props,
    ).toMatchObject({
      foo: {
        optional: false,
      },
      bar: {
        optional: false,
      },
    })
  })

  test('utility type: Pick', () => {
    expect(
      resolve(`
    type T = { foo: number, bar: string, baz: boolean }
    type K = 'foo' | 'bar'
    defineProps<Pick<T, K>>()
    `).props,
    ).toStrictEqual({
      foo: ['Number'],
      bar: ['String'],
    })
  })

  test('utility type: Omit', () => {
    expect(
      resolve(`
    type T = { foo: number, bar: string, baz: boolean }
    type K = 'foo' | 'bar'
    defineProps<Omit<T, K>>()
    `).props,
    ).toStrictEqual({
      baz: ['Boolean'],
    })
  })

  test('utility type: mapped type with Omit and Pick', () => {
    expect(
      resolve(`
      type Optional<T, K extends keyof T> = Omit<T, K> & Partial<Pick<T, K>>
      interface Test {
        foo: string;
        bar?: string;
      }
      type OptionalTest = Optional<Test, 'foo'>
      defineProps<OptionalTest>()
    `).props,
    ).toStrictEqual({
      foo: ['String'],
      bar: ['String'],
    })
  })

  test('utility type: ReadonlyArray', () => {
    expect(
      resolve(`
    defineProps<{ foo: ReadonlyArray<string> }>()
    `).props,
    ).toStrictEqual({
      foo: ['Array'],
    })
  })

  test('utility type: ReadonlyMap & Readonly Set', () => {
    expect(
      resolve(`
    defineProps<{ foo: ReadonlyMap<string, unknown>, bar: ReadonlySet<string> }>()
    `).props,
    ).toStrictEqual({
      foo: ['Map'],
      bar: ['Set'],
    })
  })

  test('indexed access type (literal)', () => {
    expect(
      resolve(`
    type T = { bar: number }
    type S = { nested: { foo: T['bar'] }}
    defineProps<S['nested']>()
    `).props,
    ).toStrictEqual({
      foo: ['Number'],
    })
  })

  test('indexed access type (advanced)', () => {
    expect(
      resolve(`
    type K = 'foo' | 'bar'
    type T = { foo: string, bar: number }
    type S = { foo: { foo: T[string] }, bar: { bar: string } }
    defineProps<S[K]>()
    `).props,
    ).toStrictEqual({
      foo: ['String', 'Number'],
      bar: ['String'],
    })
  })

  test('indexed access type (number)', () => {
    expect(
      resolve(`
    type A = (string | number)[]
    type AA = Array<string>
    type T = [1, 'foo']
    type TT = [foo: 1, bar: 'foo']
    defineProps<{ foo: A[number], bar: AA[number], tuple: T[number], namedTuple: TT[number] }>()
    `).props,
    ).toStrictEqual({
      foo: ['String', 'Number'],
      bar: ['String'],
      tuple: ['Number', 'String'],
      namedTuple: ['Number', 'String'],
    })
  })

  test('namespace', () => {
    expect(
      resolve(`
      type X = string
      namespace Foo {
        type X = number
        export namespace Bar {
          export type A = {
            foo: X
          }
        }
      }
      defineProps<Foo.Bar.A>()
    `).props,
    ).toStrictEqual({
      foo: ['Number'],
    })
  })

  test('interface merging', () => {
    expect(
      resolve(`
      interface Foo {
        a: string
      }
      interface Foo {
        b: number
      }
      defineProps<{
        foo: Foo['a'],
        bar: Foo['b']
      }>()
    `).props,
    ).toStrictEqual({
      foo: ['String'],
      bar: ['Number'],
    })
  })

  test('namespace merging', () => {
    expect(
      resolve(`
      namespace Foo {
        export type A = string
      }
      namespace Foo {
        export type B = number
      }
      defineProps<{
        foo: Foo.A,
        bar: Foo.B
      }>()
    `).props,
    ).toStrictEqual({
      foo: ['String'],
      bar: ['Number'],
    })
  })

  test('namespace merging with other types', () => {
    expect(
      resolve(`
      namespace Foo {
        export type A = string
      }
      interface Foo {
        b: number
      }
      defineProps<{
        foo: Foo.A,
        bar: Foo['b']
      }>()
    `).props,
    ).toStrictEqual({
      foo: ['String'],
      bar: ['Number'],
    })
  })

  test('enum merging', () => {
    expect(
      resolve(`
      enum Foo {
        A = 1
      }
      enum Foo {
        B = 'hi'
      }
      defineProps<{
        foo: Foo
      }>()
    `).props,
    ).toStrictEqual({
      foo: ['Number', 'String'],
    })
  })

  test('typeof', () => {
    expect(
      resolve(`
      declare const a: string
      defineProps<{ foo: typeof a }>()
    `).props,
    ).toStrictEqual({
      foo: ['String'],
    })
  })

  test('readonly', () => {
    expect(
      resolve(`
    defineProps<{ foo: readonly unknown[] }>()
    `).props,
    ).toStrictEqual({
      foo: ['Array'],
    })
  })

  test('keyof', () => {
    const files = {
      '/foo.ts': `export type IMP = { ${1}: 1 };`,
    }

    const { props } = resolve(
      `
      import { IMP } from './foo'
      interface Foo { foo: 1, ${1}: 1 }
      type Bar = { bar: 1 }
      declare const obj: Bar
      declare const set: Set<any>
      declare const arr: Array<any>

      defineProps<{
        imp: keyof IMP,
        foo: keyof Foo,
        bar: keyof Bar,
        obj: keyof typeof obj,
        set: keyof typeof set,
        arr: keyof typeof arr
      }>()
      `,
      files,
    )

    expect(props).toStrictEqual({
      imp: ['Number'],
      foo: ['String', 'Number'],
      bar: ['String'],
      obj: ['String'],
      set: ['String'],
      arr: ['String', 'Number'],
    })
  })

  test('keyof: index signature', () => {
    const { props } = resolve(
      `
      declare const num: number;
      interface Foo {
        [key: symbol]: 1
        [key: string]: 1
        [key: typeof num]: 1,
      }

      type Test<T> = T
      type Bar = {
        [key: string]: 1
        [key: Test<number>]: 1
      }

      defineProps<{
        foo: keyof Foo 
        bar: keyof Bar
      }>()
      `,
    )

    expect(props).toStrictEqual({
      foo: ['Symbol', 'String', 'Number'],
      bar: ['String', 'Number'],
    })
  })

  // #11129
  test('keyof: intersection type', () => {
    const { props } = resolve(`
    type A = { name: string }
    type B = A & { [key: number]: string }
    defineProps<{
      foo: keyof B
    }>()`)
    expect(props).toStrictEqual({
      foo: ['String', 'Number'],
    })
  })

  test('keyof: union type', () => {
    const { props } = resolve(`
    type A = { name: string }
    type B = A | { [key: number]: string }
    defineProps<{
      foo: keyof B
    }>()`)
    expect(props).toStrictEqual({
      foo: ['String', 'Number'],
    })
  })

  test('keyof: utility type', () => {
    const { props } = resolve(
      `
      type Foo = Record<symbol | string, any>
      type Bar = { [key: string]: any }
      type AnyRecord = Record<keyof any, any>
      type Baz = { a: 1, ${1}: 2, b: 3}

      defineProps<{
        record: keyof Foo,
        anyRecord: keyof AnyRecord 
        partial: keyof Partial<Bar>,
        required: keyof Required<Bar>,
        readonly: keyof Readonly<Bar>,
        pick: keyof Pick<Baz, 'a' | 1>
        extract: keyof Extract<keyof Baz, 'a' | 1>
      }>()
      `,
    )

    expect(props).toStrictEqual({
      record: ['Symbol', 'String'],
      anyRecord: ['String', 'Number', 'Symbol'],
      partial: ['String'],
      required: ['String'],
      readonly: ['String'],
      pick: ['String', 'Number'],
      extract: ['String', 'Number'],
    })
  })

  test('keyof: fallback to Unknown', () => {
    const { props } = resolve(
      `
      interface Barr {}
      interface Bar extends Barr {}
      type Foo = keyof Bar
      defineProps<{ foo: Foo }>()
      `,
    )

    expect(props).toStrictEqual({
      foo: [UNKNOWN_TYPE],
    })
  })

  test('keyof: nested object with number', () => {
    const { props } = resolve(
      `
      interface Type {
        deep: {
          1: any
        }
      }

      defineProps<{
        route: keyof Type['deep']
      }>()`,
    )

    expect(props).toStrictEqual({
      route: ['Number'],
    })
  })

  test('keyof: nested object with string', () => {
    const { props } = resolve(
      `
      interface Type {
        deep: {
          foo: any
        }
      }

      defineProps<{
        route: keyof Type['deep']
      }>()`,
    )

    expect(props).toStrictEqual({
      route: ['String'],
    })
  })

  test('keyof: nested object with intermediate', () => {
    const { props } = resolve(
      `
      interface Type {
        deep: {
          foo: any
        }
      }

      type Foo = Type['deep']

      defineProps<{
        route: keyof Foo
      }>()`,
    )

    expect(props).toStrictEqual({
      route: ['String'],
    })
  })

  describe('as const object values', () => {
    test('string values', () => {
      const { props } = resolve(
        `
        const Mode = { auto: 'auto', manual: 'manual' } as const
        type Mode = (typeof Mode)[keyof typeof Mode]

        defineProps<{
          mode?: Mode
          fnOrMode?: ((x: any) => Mode) | Mode
          flagOrMode?: Mode | boolean
          noParens: typeof Mode[keyof typeof Mode]
        }>()`,
      )

      expect(props).toStrictEqual({
        mode: ['String'],
        fnOrMode: ['Function', 'String'],
        flagOrMode: ['String', 'Boolean'],
        noParens: ['String'],
      })
    })

    test('number values', () => {
      const { props } = resolve(
        `
        const Level = { low: 1, high: 2 } as const
        type Level = (typeof Level)[keyof typeof Level]

        defineProps<{ level: Level }>()`,
      )

      expect(props).toStrictEqual({
        level: ['Number'],
      })
    })

    test('mixed values', () => {
      const { props } = resolve(
        `
        const Mixed = { a: 'a', 1: 1, 'c': true, d: 'd' } as const
        type Mixed = (typeof Mixed)[keyof typeof Mixed]

        defineProps<{ mixed: Mixed }>()`,
      )

      expect(props).toStrictEqual({
        mixed: ['String', 'Number', 'Boolean'],
      })
    })

    test('as const satisfies', () => {
      const { props } = resolve(
        `
        const Mode = {
          auto: 'auto',
          manual: 'manual'
        } as const satisfies Record<string, string>
        type Mode = (typeof Mode)[keyof typeof Mode]

        defineProps<{ mode: Mode }>()`,
      )

      expect(props).toStrictEqual({
        mode: ['String'],
      })
    })

    test('inside a generic type', () => {
      const { props } = resolve(
        `
        const Mode = { auto: 'auto', manual: 'manual' } as const
        type Props<T> = { mode: (typeof Mode)[keyof typeof Mode], value: T }

        defineProps<Props<number>>()`,
      )

      expect(props).toStrictEqual({
        mode: ['String'],
        value: ['Number'],
      })
    })

    test('imported type', () => {
      const files = {
        '/foo.ts': `
          export const Mode = { auto: 'auto', manual: 'manual' } as const
          export type Mode = (typeof Mode)[keyof typeof Mode]
        `,
      }
      const { props, deps } = resolve(
        `
        import type { Mode } from './foo'

        defineProps<{
          mode?: Mode
          fnOrMode?: ((x: any) => Mode) | Mode
          flagOrMode?: Mode | boolean
        }>()`,
        files,
      )

      expect(props).toStrictEqual({
        mode: ['String'],
        fnOrMode: ['Function', 'String'],
        flagOrMode: ['String', 'Boolean'],
      })
      expect(deps && [...deps]).toStrictEqual(Object.keys(files))
    })

    test('imported object', () => {
      const files = {
        '/foo.ts': `
          export const Level = { low: 1, high: 2 } as const
          export const Mode = { auto: 'auto' } as const
        `,
      }
      const { props, deps } = resolve(
        `
        import { Level, type Mode as Renamed } from './foo'
        type LevelValue = (typeof Level)[keyof typeof Level]

        defineProps<{
          level: LevelValue
          renamed: (typeof Renamed)[keyof typeof Renamed]
        }>()`,
        files,
      )

      expect(props).toStrictEqual({
        level: ['Number'],
        renamed: ['String'],
      })
      expect(deps && [...deps]).toStrictEqual(Object.keys(files))
    })

    test('export list', () => {
      const files = {
        '/foo.ts': `
          const Mode = { auto: 'auto' } as const
          const Level = { low: 1 } as const
          const Annotated: { a: string } = { a: 'a' }
          export { Mode, Level as Renamed, Annotated, Mode as default }
        `,
      }
      const { props } = resolve(
        `
        import Default, { Mode, Renamed, Annotated } from './foo'
        import * as All from './foo'

        defineProps<{
          mode: (typeof Mode)[keyof typeof Mode]
          renamed: (typeof Renamed)[keyof typeof Renamed]
          default: (typeof Default)[keyof typeof Default]
          annotated: (typeof Annotated)[keyof typeof Annotated]
          all: (typeof All)[keyof typeof All]
        }>()`,
        files,
      )

      expect(props).toStrictEqual({
        mode: ['String'],
        renamed: ['Number'],
        default: ['String'],
        annotated: [UNKNOWN_TYPE],
        all: [UNKNOWN_TYPE],
      })
    })

    test('re-exported object', () => {
      const files = {
        '/foo.ts': `
          import { Mode } from './bar'
          export { Mode as Imported }
          export { Mode as Renamed } from './bar'
          export { Cyclic } from './bar'
        `,
        '/bar.ts': `
          export const Mode = { auto: 'auto' } as const
          export { Cyclic } from './foo'
        `,
      }
      const { props, deps } = resolve(
        `
        import { Imported, Renamed, Cyclic } from './foo'

        defineProps<{
          imported: (typeof Imported)[keyof typeof Imported]
          renamed: (typeof Renamed)[keyof typeof Renamed]
          cyclic: (typeof Cyclic)[keyof typeof Cyclic]
        }>()`,
        files,
      )

      expect(props).toStrictEqual({
        imported: ['String'],
        renamed: ['String'],
        cyclic: [UNKNOWN_TYPE],
      })
      expect(deps && [...deps]).toStrictEqual(Object.keys(files))
    })

    test('imported object tracks source deps after cache reuse', () => {
      const files = {
        '/foo.ts': `
          import { Level } from './bar'
          export type LevelValue = (typeof Level)[keyof typeof Level]
        `,
        '/bar.ts': `export const Level = { low: 1, high: 2 } as const`,
      }
      const code = `
        import type { LevelValue } from './foo'

        defineProps<{ level: LevelValue }>()`

      const { deps: coldDeps } = resolve(code, files)
      expect(coldDeps && [...coldDeps]).toStrictEqual(Object.keys(files))

      const { props, deps } = resolve(
        code,
        files,
        undefined,
        '/Other.vue',
        false,
      )

      expect(props).toStrictEqual({
        level: ['Number'],
      })
      expect(deps && [...deps]).toStrictEqual(Object.keys(files))
    })

    test('local binding next to a re-export of the same name', () => {
      const files = {
        '/string.ts': `export const Mode = { a: 'a' } as const`,
        '/number.ts': `export const Mode = { a: 1 } as const`,
        '/object.ts': `
          export { Mode } from './number'
          const Mode = { a: 'a' } as const
          export type Local = (typeof Mode)[keyof typeof Mode]
        `,
        '/import.ts': `
          import { Mode } from './string'
          export { Mode } from './number'
          export type Local = (typeof Mode)[keyof typeof Mode]
        `,
        '/annotated.ts': `
          export { Mode } from './number'
          const Mode: { a: string } = { a: 'a' }
          export type Local = (typeof Mode)[keyof typeof Mode]
        `,
        '/function.ts': `
          export { Mode } from './number'
          export default function Mode() {}
          export type Local = (typeof Mode)[keyof typeof Mode]
        `,
      }
      const { props } = resolve(
        `
        import { type Local as ObjectLocal, Mode as ObjectMode } from './object'
        import { type Local as ImportLocal, Mode as ImportMode } from './import'
        import type { Local as AnnotatedLocal } from './annotated'
        import type { Local as FunctionLocal } from './function'

        defineProps<{
          objectLocal: ObjectLocal
          objectReExported: (typeof ObjectMode)[keyof typeof ObjectMode]
          importLocal: ImportLocal
          importReExported: (typeof ImportMode)[keyof typeof ImportMode]
          annotatedLocal: AnnotatedLocal
          functionLocal: FunctionLocal
        }>()`,
        files,
      )

      expect(props).toStrictEqual({
        objectLocal: ['String'],
        objectReExported: ['Number'],
        importLocal: ['String'],
        importReExported: ['Number'],
        annotatedLocal: [UNKNOWN_TYPE],
        functionLocal: [UNKNOWN_TYPE],
      })
    })

    test('name declared more than once', () => {
      const files = {
        '/foo.ts': `export type Typed = string`,
      }
      const { props } = resolve(
        `
        import type { Typed } from './foo'
        const Typed = { a: 1 } as const
        const Global = { a: 'a' } as const
        declare global {
          const Global: { a: number }
        }
        const Inner = { a: 'a' } as const
        setTimeout(() => {
          var Inner = 1
        })

        defineProps<{
          typed: (typeof Typed)[keyof typeof Typed]
          global: (typeof Global)[keyof typeof Global]
          inner: (typeof Inner)[keyof typeof Inner]
        }>()`,
        files,
      )

      expect(props).toStrictEqual({
        typed: [UNKNOWN_TYPE],
        global: [UNKNOWN_TYPE],
        inner: ['String'],
      })
    })

    test('name declared in both script blocks', () => {
      const files: Record<string, string> = {
        '/foo.ts': `export const Imported = { a: true } as const`,
      }
      invalidateTypeCache('/foo.ts')
      const { descriptor } = parse(
        `<script lang="ts">
        import { Imported } from './foo'
        export const Fn = { a: 'a' } as const
        export const Cls = { a: 'a' } as const
        export const Enm = { a: 'a' } as const
        export const Hoisted = { a: 'a' } as const
        export const Looped = { a: 'a' } as const
        export const Single = { a: 'a' } as const
        export type ImportedValue = (typeof Imported)[keyof typeof Imported]
        declare function Decl(): void
        namespace Ns {
          export const a = 1
        }
        import Alias = Ns.a
        </script>
        <script setup lang="ts">
        const Imported = { a: 'a' } as const
        const Decl = { a: 'a' } as const
        const Ns = { a: 'a' } as const
        const Alias = { a: 'a' } as const
        function Fn() {}
        class Cls {}
        enum Enm { a = 1 }
        if (Single) {
          var Hoisted = { a: 1 }
        }
        for (var Looped of [1]) {}
        defineProps<{
          imported?: (typeof Imported)[keyof typeof Imported]
          importedValue?: ImportedValue
          fn?: (typeof Fn)[keyof typeof Fn]
          cls?: (typeof Cls)[keyof typeof Cls]
          enm?: (typeof Enm)[keyof typeof Enm]
          hoisted?: (typeof Hoisted)[keyof typeof Hoisted]
          looped?: (typeof Looped)[keyof typeof Looped]
          decl?: (typeof Decl)[keyof typeof Decl]
          ns?: (typeof Ns)[keyof typeof Ns]
          alias?: (typeof Alias)[keyof typeof Alias]
          single?: (typeof Single)[keyof typeof Single]
        }>()
        </script>`,
        { filename: '/Test.vue' },
      )
      const { content } = compileScript(descriptor, {
        id: 'test',
        fs: { fileExists: f => f in files, readFile: f => files[f] },
      })

      for (const prop of [
        'imported',
        'importedValue',
        'fn',
        'cls',
        'enm',
        'hoisted',
        'looped',
        'decl',
        'ns',
        'alias',
      ]) {
        expect(content).toMatch(`${prop}: { type: null, required: false }`)
      }
      expect(content).toMatch(`single: { type: String, required: false }`)
    })

    test('not resolved inside namespaces', () => {
      const files = {
        '/foo.ts': `export const Mode = { a: 'a' } as const`,
      }
      const { props } = resolve(
        `
        import { Mode } from './foo'
        const Level = { a: 'a' } as const
        const Kind = { a: 'a' } as const

        namespace N {
          const Mode = { a: true } as const
          const Level: { a: boolean } = { a: true }
          enum Kind { a = 1 }
          const Local = { a: 'a' } as const
          export type ModeValue = (typeof Mode)[keyof typeof Mode]
          export type GenericModeValue<T> = (typeof Mode)[keyof typeof Mode]
          export type LevelValue = (typeof Level)[keyof typeof Level]
          export type KindValue = (typeof Kind)[keyof typeof Kind]
          export type LocalValue = (typeof Local)[keyof typeof Local]
        }

        defineProps<{
          mode: N.ModeValue
          genericMode: N.GenericModeValue<string>
          level: N.LevelValue
          kind: N.KindValue
          local: N.LocalValue
        }>()`,
        files,
      )

      expect(props).toStrictEqual({
        mode: [UNKNOWN_TYPE],
        genericMode: [UNKNOWN_TYPE],
        level: [UNKNOWN_TYPE],
        kind: [UNKNOWN_TYPE],
        local: [UNKNOWN_TYPE],
      })
    })

    test('other types over the object stay Unknown', () => {
      const { props } = resolve(
        `
        const Mode = { auto: 'auto', manual: 'manual' } as const
        const Other = { auto: 1 } as const
        type Mode = (typeof Mode)[keyof typeof Mode]
        interface Values { auto: string, manual(): boolean }
        declare const declared: { a: 'a' }

        defineProps<{
          key: keyof typeof Mode
          member: (typeof Mode)['auto']
          object: typeof Mode
          keyOfValues: keyof Mode
          otherKeys: (typeof Mode)[keyof typeof Other]
          otherTarget: Values[keyof typeof Mode]
          declared: (typeof declared)[keyof typeof declared]
        }>()`,
      )

      expect(props).toStrictEqual({
        key: [UNKNOWN_TYPE],
        member: [UNKNOWN_TYPE],
        object: [UNKNOWN_TYPE],
        keyOfValues: [UNKNOWN_TYPE],
        otherKeys: [UNKNOWN_TYPE],
        otherTarget: [UNKNOWN_TYPE],
        declared: [UNKNOWN_TYPE],
      })
    })

    test('unsupported objects stay Unknown', () => {
      const { props } = resolve(
        `
        const key = 'k'
        const Base = { a: 'a' } as const
        const Spread = { ...Base, b: 'b' } as const
        const Computed = { [key]: 'a' } as const
        const Dynamic = { a: 'a', b: key } as const
        const Nested = { a: 'a', b: { c: 'c' } } as const
        const Negative = { a: -1 } as const
        const Method = { a: 'a', b() {} } as const
        const NotConst = { a: 'a' }
        let Let = { a: true } as const
        var Var = { a: 1 } as const
        const Annotated: Record<string, string> = { a: 'a' } as const
        const Asserted = { a: 'a' } as Record<string, string>
        const AssertedLiteral = { a: 'a' } as { a: string }
        const Empty = {} as const
        const Proto = { __proto__: 'a', b: true } as const

        defineProps<{
          spread: (typeof Spread)[keyof typeof Spread]
          computed: (typeof Computed)[keyof typeof Computed]
          dynamic: (typeof Dynamic)[keyof typeof Dynamic]
          nested: (typeof Nested)[keyof typeof Nested]
          negative: (typeof Negative)[keyof typeof Negative]
          method: (typeof Method)[keyof typeof Method]
          notConst: (typeof NotConst)[keyof typeof NotConst]
          let: (typeof Let)[keyof typeof Let]
          var: (typeof Var)[keyof typeof Var]
          annotated: (typeof Annotated)[keyof typeof Annotated]
          asserted: (typeof Asserted)[keyof typeof Asserted]
          assertedLiteral: (typeof AssertedLiteral)[keyof typeof AssertedLiteral]
          empty: (typeof Empty)[keyof typeof Empty]
          proto: (typeof Proto)[keyof typeof Proto]
        }>()`,
      )

      expect(props).toStrictEqual({
        spread: [UNKNOWN_TYPE],
        computed: [UNKNOWN_TYPE],
        dynamic: [UNKNOWN_TYPE],
        nested: [UNKNOWN_TYPE],
        negative: [UNKNOWN_TYPE],
        method: [UNKNOWN_TYPE],
        notConst: [UNKNOWN_TYPE],
        let: [UNKNOWN_TYPE],
        var: [UNKNOWN_TYPE],
        annotated: [UNKNOWN_TYPE],
        asserted: [UNKNOWN_TYPE],
        assertedLiteral: [UNKNOWN_TYPE],
        empty: [UNKNOWN_TYPE],
        proto: [UNKNOWN_TYPE],
      })
    })
  })

  test('ExtractPropTypes (element-plus)', () => {
    const { props, raw } = resolve(
      `
      import { ExtractPropTypes } from 'vue'
      declare const props: {
        foo: StringConstructor,
        bar: {
          type: import('foo').EpPropFinalized<BooleanConstructor>,
          required: true
        }
      }
      type Props = ExtractPropTypes<typeof props>
      defineProps<Props>()
    `,
    )
    expect(props).toStrictEqual({
      foo: ['String'],
      bar: ['Boolean'],
    })
    expect(raw.props.bar.optional).toBe(false)
  })

  test('ExtractPropTypes (antd)', () => {
    const { props } = resolve(
      `
      declare const props: () => {
        foo: StringConstructor,
        bar: { type: PropType<boolean> }
      }
      type Props = Partial<import('vue').ExtractPropTypes<ReturnType<typeof props>>>
      defineProps<Props>()
    `,
    )
    expect(props).toStrictEqual({
      foo: ['String'],
      bar: ['Boolean'],
    })
  })

  // #11266
  test('correctly parse type annotation for declared function', () => {
    const { props } = resolve(`
    import { ExtractPropTypes } from 'vue'
    interface UploadFile<T = any> {
      xhr?: T
    }
    declare function uploadProps<T = any>(): {
      fileList: {
        type: PropType<UploadFile<T>[]>
        default: UploadFile<T>[]
      }
    }
    type UploadProps = ExtractPropTypes<ReturnType<typeof uploadProps>>
    defineProps<UploadProps>()`)
    expect(props).toStrictEqual({
      fileList: ['Array'],
    })
  })

  test('TSMappedType with indexed access', () => {
    const { props } = resolve(
      `
      type Prettify<T> = { [K in keyof T]: T[K] } & {}
      type Side = 'top' | 'right' | 'bottom' | 'left'
      type AlignedPlacement = \`\${Side}-\${Alignment}\`
      type Alignment = 'start' | 'end'
      type Placement = Prettify<Side | AlignedPlacement>
      defineProps<{placement?: Placement}>()
    `,
    )
    expect(props).toStrictEqual({
      placement: ['String', 'Object'],
    })
  })

  describe('type alias declaration', () => {
    // #13240
    test('function type', () => {
      expect(
        resolve(`
      type FunFoo<O> = (item: O) => boolean;
      type FunBar = FunFoo<number>;
      defineProps<{
        foo?: FunFoo<number>;
        bar?: FunBar;
      }>()
      `).props,
      ).toStrictEqual({
        foo: ['Function'],
        bar: ['Function'],
      })
    })

    test('with intersection type', () => {
      expect(
        resolve(`
      type Brand<T> = T & {};
      defineProps<{
        foo: Brand<string>;
      }>()
      `).props,
      ).toStrictEqual({
        foo: ['String', 'Object'],
      })
    })

    test('with union type', () => {
      expect(
        resolve(`
        type Wrapped<T> = T | symbol | number
        defineProps<{foo?: Wrapped<boolean>}>()
      `).props,
      ).toStrictEqual({
        foo: ['Boolean', 'Symbol', 'Number'],
      })
    })

    // #14729 — original user repro shape
    test('MaybeRef wrapped array type in interface inheritance chain', () => {
      expect(
        resolve(`
        import type { MaybeRef } from 'unresolvable-pkg-xyz'
        type OptionItem = { label: string; value: string | number }
        type FormItemOptions<T = any, C = any> =
          | MaybeRef<OptionItem[]>
          | Promise<OptionItem[]>
          | ((row: T, context: C) => OptionItem[] | Promise<OptionItem[]>)
        interface ISelectable<T = any, C = any> {
          options?: FormItemOptions<T, C>
        }
        interface XSelectProps<T = any, C = any> extends ISelectable<T, C> {
          modelValue?: unknown
        }
        defineProps<XSelectProps>()
      `).props,
      ).toMatchObject({
        // 'Array' must be present so that array values pass runtime type check
        options: expect.arrayContaining(['Array', 'Promise', 'Function']),
      })
    })

    // #14729
    test('Vue ref wrapper types in union are inferred when source is unresolvable', () => {
      expect(
        resolve(`
        import type {
          MaybeRef,
          Ref,
          ShallowRef,
          ComputedRef,
          WritableComputedRef,
          MaybeRefOrGetter,
        } from 'unresolvable-pkg-xyz'
        defineProps<{
          a?: MaybeRef<string[]> | Promise<string[]> | (() => string[])
          b?: Ref<number>
          c?: ShallowRef<number>
          d?: ComputedRef<number>
          e?: WritableComputedRef<number>
          f?: MaybeRefOrGetter<boolean>
        }>()
      `).props,
      ).toStrictEqual({
        a: ['Object', 'Array', 'Promise', 'Function'],
        b: ['Object'],
        c: ['Object'],
        d: ['Object'],
        e: ['Object'],
        f: ['Object', 'Function', 'Boolean'],
      })
    })
  })

  describe('generics', () => {
    test('generic with type literal', () => {
      expect(
        resolve(`
        type Props<T> = T
        defineProps<Props<{ foo: string }>>()
      `).props,
      ).toStrictEqual({
        foo: ['String'],
      })
    })

    test('generic used in intersection', () => {
      expect(
        resolve(`
        type Foo = { foo: string; }
        type Bar = { bar: number; }
        type Props<T,U> = T & U & { baz: boolean }
        defineProps<Props<Foo, Bar>>()
      `).props,
      ).toStrictEqual({
        foo: ['String'],
        bar: ['Number'],
        baz: ['Boolean'],
      })
    })

    test('generic type /w generic type alias', () => {
      expect(
        resolve(`
        type Aliased<T> = Readonly<Partial<T>>
        type Props<T> = Aliased<T>
        type Foo = { foo: string; }
        defineProps<Props<Foo>>()
      `).props,
      ).toStrictEqual({
        foo: ['String'],
      })
    })

    test('generic type /w aliased type literal', () => {
      expect(
        resolve(`
        type Aliased<T> = { foo: T }
        defineProps<Aliased<string>>()
      `).props,
      ).toStrictEqual({
        foo: ['String'],
      })
    })

    test('generic type /w interface', () => {
      expect(
        resolve(`
        interface Props<T> {
          foo: T
        }
        type Foo = string
        defineProps<Props<Foo>>()
      `).props,
      ).toStrictEqual({
        foo: ['String'],
      })
    })

    test('generic type /w default type parameters', () => {
      expect(
        resolve(`
        type A<T = boolean> = { a?: T }
        interface B<T = boolean> { b?: T }
        interface CBase<T = boolean> { c?: T }
        interface C extends CBase {}
        type D<X, Y = X> = { d1?: X; d2?: Y }
        type E<T = boolean> = T
        defineProps<A & B & C & D<number> & { e?: E }>()
      `).props,
      ).toStrictEqual({
        a: ['Boolean'],
        b: ['Boolean'],
        c: ['Boolean'],
        d1: ['Number'],
        d2: ['Number'],
        e: ['Boolean'],
      })
    })

    test('generic type /w explicit type argument and same-named outer parameter', () => {
      expect(
        resolve(`
        type Inner<T> = { foo?: T }
        interface Base<T> { baz?: T }
        interface Props<T> extends Base<boolean> { qux?: T }
        type Wrapper<T> = Inner<boolean> & Props<T> & { bar?: T }
        defineProps<Wrapper<string>>()
      `).props,
      ).toStrictEqual({
        foo: ['Boolean'],
        baz: ['Boolean'],
        qux: ['String'],
        bar: ['String'],
      })
    })

    test('generic type /w type parameter forwarded under another name', () => {
      expect(
        resolve(`
        type Box<V> = V
        type Inner<U> = { foo?: U; bar?: Box<U>; baz?: Box<U | string> }
        interface Base<U> { qux?: U }
        interface Props<T> extends Base<T> {}
        type Wrapper<T> = Inner<T> & Props<T> & Box<{ quux?: T[] | T }>
        defineProps<Wrapper<boolean>>()
      `).props,
      ).toStrictEqual({
        foo: ['Boolean'],
        bar: ['Boolean'],
        baz: ['Boolean', 'String'],
        qux: ['Boolean'],
        quux: ['Array', 'Boolean'],
      })
    })

    test('generic type /w mapped type over type parameter', () => {
      expect(
        resolve(`
        type Flags<K extends string, V = boolean> = { [P in K]?: V }
        defineProps<Flags<'a' | 'b'> & Partial<Flags<'c', string>>>()
      `).props,
      ).toStrictEqual({
        a: ['Boolean'],
        b: ['Boolean'],
        c: ['String'],
      })
    })

    test('generic type /w key remapping over type parameter', () => {
      expect(
        resolve(`
        type Remap<K extends string> = { [P in K as Uppercase<P>]?: boolean }
        defineProps<Remap<'a'> & Remap<'b'>>()
      `).props,
      ).toStrictEqual({
        A: ['Boolean'],
        B: ['Boolean'],
      })
    })

    test('generic type /w mapped type key shadowing a type parameter', () => {
      expect(
        resolve(`
        type Flags<T> = { [T in 'on']?: T }
        defineProps<Flags<boolean>>()
      `).props,
      ).toStrictEqual({
        on: ['String'],
      })
    })

    test('generic type /w parenthesized type', () => {
      expect(
        resolve(`
        type A<T> = (T)
        type B<T = boolean> = (T) | null
        defineProps<{ a?: A<boolean>; b?: B }>()
      `).props,
      ).toStrictEqual({
        a: ['Boolean'],
        b: ['Boolean', 'null'],
      })
    })

    test('generic from external-file', () => {
      const files = {
        '/foo.ts': 'export type P<T> = { foo: T }',
      }
      const { props } = resolve(
        `
        import { P } from './foo'
        defineProps<P<string>>()
      `,
        files,
      )
      expect(props).toStrictEqual({
        foo: ['String'],
      })
    })

    test('generic default type parameter from external-file', () => {
      const files = {
        '/foo.ts': `
          type Local = boolean
          export type P<T = Local> = { foo?: T }
        `,
      }
      const { props } = resolve(
        `
        import { P } from './foo'
        type Local = string
        defineProps<P>()
      `,
        files,
      )
      expect(props).toStrictEqual({
        foo: ['Boolean'],
      })
    })
  })

  describe('external type imports', () => {
    test('relative ts', () => {
      const files = {
        '/foo.ts': 'export type P = { foo: number }',
        '/bar.d.ts':
          'type X = { bar: string }; export { X as Y };' +
          // verify that we can parse syntax that is only valid in d.ts
          'export const baz: boolean',
      }
      const { props, deps } = resolve(
        `
        import { P } from './foo'
        import { Y as PP } from './bar'
        defineProps<P & PP>()
      `,
        files,
      )
      expect(props).toStrictEqual({
        foo: ['Number'],
        bar: ['String'],
      })
      expect(deps && [...deps]).toStrictEqual(Object.keys(files))
    })

    // #10635
    test('relative tsx', () => {
      const files = {
        '/foo.tsx': 'export type P = { foo: number }',
        '/bar/index.tsx': 'export type PP = { bar: string }',
      }
      const { props, deps } = resolve(
        `
        import { P } from './foo'
        import { PP } from './bar'
        defineProps<P & PP>()
        `,
        files,
      )
      expect(props).toStrictEqual({
        foo: ['Number'],
        bar: ['String'],
      })
      expect(deps && [...deps]).toStrictEqual(Object.keys(files))
    })

    test.runIf(process.platform === 'win32')('relative ts on Windows', () => {
      const files = {
        'C:\\Test\\FolderA\\foo.ts': 'export type P = { foo: number }',
        'C:\\Test\\FolderA\\bar.d.ts':
          'type X = { bar: string }; export { X as Y };' +
          // verify that we can parse syntax that is only valid in d.ts
          'export const baz: boolean',
        'C:\\Test\\FolderB\\buz.ts': 'export type Z = { buz: string }',
      }
      const { props, deps } = resolve(
        `
      import { P } from './foo'
      import { Y as PP } from './bar'
      import { Z as PPP } from '../FolderB/buz'
      defineProps<P & PP & PPP>()
    `,
        files,
        {},
        'C:\\Test\\FolderA\\Test.vue',
      )
      expect(props).toStrictEqual({
        foo: ['Number'],
        bar: ['String'],
        buz: ['String'],
      })
      expect(deps && [...deps].map(normalize)).toStrictEqual(
        Object.keys(files).map(normalize),
      )
    })

    // #8244
    test('utility type in external file', () => {
      const files = {
        '/foo.ts': 'type A = { n?: number }; export type B = Required<A>',
      }
      const { props } = resolve(
        `
        import { B } from './foo'
        defineProps<B>()
      `,
        files,
      )
      expect(props).toStrictEqual({
        n: ['Number'],
      })
    })

    test('relative vue', () => {
      const files = {
        '/foo.vue':
          '<script lang="ts">export type P = { foo: number }</script>',
        '/bar.vue':
          '<script setup lang="tsx">export type P = { bar: string }</script>',
      }
      const { props, deps } = resolve(
        `
        import { P } from './foo.vue'
        import { P as PP } from './bar.vue'
        defineProps<P & PP>()
      `,
        files,
      )
      expect(props).toStrictEqual({
        foo: ['Number'],
        bar: ['String'],
      })
      expect(deps && [...deps]).toStrictEqual(Object.keys(files))
    })

    test('relative (chained)', () => {
      const files = {
        '/foo.ts': `import type { P as PP } from './nested/bar.vue'
          export type P = { foo: number } & PP`,
        '/nested/bar.vue':
          '<script setup lang="ts">export type P = { bar: string }</script>',
      }
      const { props, deps } = resolve(
        `
        import { P } from './foo'
        defineProps<P>()
      `,
        files,
      )
      expect(props).toStrictEqual({
        foo: ['Number'],
        bar: ['String'],
      })
      expect(deps && [...deps]).toStrictEqual(Object.keys(files))
    })

    test('relative (chained, re-export)', () => {
      const files = {
        '/foo.ts': `export { P as PP } from './bar'`,
        '/bar.ts': 'export type P = { bar: string }',
      }
      const { props, deps } = resolve(
        `
        import { PP as P } from './foo'
        defineProps<P>()
      `,
        files,
      )
      expect(props).toStrictEqual({
        bar: ['String'],
      })
      expect(deps && [...deps]).toStrictEqual(Object.keys(files))
    })

    test('relative (chained, export *)', () => {
      const files = {
        '/foo.ts': `export * from './bar'`,
        '/bar.ts': 'export type P = { bar: string }',
      }
      const { props, deps } = resolve(
        `
        import { P } from './foo'
        defineProps<P>()
      `,
        files,
      )
      expect(props).toStrictEqual({
        bar: ['String'],
      })
      expect(deps && [...deps]).toStrictEqual(Object.keys(files))
    })

    test('relative (default export)', () => {
      const files = {
        '/foo.ts': `export default interface P { foo: string }`,
        '/bar.ts': `type X = { bar: string }; export default X`,
      }
      const { props, deps } = resolve(
        `
        import P from './foo'
        import X from './bar'
        defineProps<P & X>()
      `,
        files,
      )
      expect(props).toStrictEqual({
        foo: ['String'],
        bar: ['String'],
      })
      expect(deps && [...deps]).toStrictEqual(Object.keys(files))
    })

    test('relative (default re-export)', () => {
      const files = {
        '/bar.ts': `export { default } from './foo'`,
        '/foo.ts': `export default interface P { foo: string }; export interface PP { bar: number }`,
        '/baz.ts': `export { PP as default } from './foo'`,
      }
      const { props, deps } = resolve(
        `
        import P from './bar'
        import PP from './baz'
        defineProps<P & PP>()
      `,
        files,
      )
      expect(props).toStrictEqual({
        foo: ['String'],
        bar: ['Number'],
      })
      expect(deps && [...deps]).toStrictEqual(Object.keys(files))
    })

    test('relative (re-export /w same source type name)', () => {
      const files = {
        '/foo.ts': `export default interface P { foo: string }`,
        '/bar.ts': `export default interface PP { bar: number }`,
        '/baz.ts': `export { default as X } from './foo'; export { default as XX } from './bar'; `,
      }
      const { props, deps } = resolve(
        `import { X, XX } from './baz'
        defineProps<X & XX>()
      `,
        files,
      )
      expect(props).toStrictEqual({
        foo: ['String'],
        bar: ['Number'],
      })
      expect(deps && [...deps]).toStrictEqual(['/baz.ts', '/foo.ts', '/bar.ts'])
    })

    test('relative (dynamic import)', () => {
      const files = {
        '/foo.ts': `export type P = { foo: string, bar: import('./bar').N }`,
        '/bar.ts': 'export type N = number',
      }
      const { props, deps } = resolve(
        `
        defineProps<import('./foo').P>()
      `,
        files,
      )
      expect(props).toStrictEqual({
        foo: ['String'],
        bar: ['Number'],
      })
      expect(deps && [...deps]).toStrictEqual(Object.keys(files))
    })

    test('relative (dynamic import) /w type arguments', () => {
      const files = {
        '/foo.ts': `
          export type P<T, U = boolean> = { foo?: T; bar?: U }
          export type Flag<T = boolean> = T
        `,
      }
      const { props } = resolve(
        `
        defineProps<import('./foo').P<string> & { baz?: import('./foo').Flag }>()
      `,
        files,
      )
      expect(props).toStrictEqual({
        foo: ['String'],
        bar: ['Boolean'],
        baz: ['Boolean'],
      })
    })

    test('relative import with indexed access type', () => {
      const files = {
        '/foo.ts': `
          type Booleanish = boolean | 'true' | 'false';
          export interface InputHTMLAttributes {
            required?: Booleanish | undefined;
          }
        `,
      }
      const { props, deps } = resolve(
        `
        import { InputHTMLAttributes } from './foo.ts'
        type ImportedType = InputHTMLAttributes['required']
        defineProps<{
          required: ImportedType,
        }>()
      `,
        files,
      )
      expect(props).toStrictEqual({
        required: ['Boolean', 'String', 'Unknown'],
      })
      expect(deps && [...deps]).toStrictEqual(Object.keys(files))
    })

    test('relative import with indexed access type with unresolvable extends', () => {
      const files = {
        '/foo.ts': `
          type EventHandlers<E> = {
            [K in keyof E]?: E[K] extends (...args: any) => any 
            ? E[K] 
            : (payload: E[K]) => void;
          };
          export interface Events {
            onCopy: ClipboardEvent;
          }
          type Booleanish = boolean | 'true' | 'false';
          export interface InputHTMLAttributes extends EventHandlers<Events>{
            required?: Booleanish | undefined;
          }
        `,
      }
      const { props, deps } = resolve(
        `
        import { InputHTMLAttributes } from './foo.ts'
        type ImportedType = InputHTMLAttributes['required']
        defineProps<{
          required: ImportedType,
        }>()
      `,
        files,
      )
      expect(props).toStrictEqual({
        required: ['Boolean', 'String', 'Unknown'],
      })
      expect(deps && [...deps]).toStrictEqual(Object.keys(files))
    })

    // #8339
    test('relative, .js import', () => {
      const files = {
        '/foo.d.ts':
          'import { PP } from "./bar.js"; export type P = { foo: PP }',
        '/bar.d.ts': 'export type PP = "foo" | "bar"',
      }
      const { props, deps } = resolve(
        `
        import { P } from './foo'
        defineProps<P>()
      `,
        files,
      )
      expect(props).toStrictEqual({
        foo: ['String'],
      })
      expect(deps && [...deps]).toStrictEqual(Object.keys(files))
    })

    test('ts module resolve', () => {
      const files = {
        '/node_modules/foo/package.json': JSON.stringify({
          types: 'index.d.ts',
        }),
        '/node_modules/foo/index.d.ts': 'export type P = { foo: number }',
        '/tsconfig.json': JSON.stringify({
          compilerOptions: {
            paths: {
              bar: ['./pp.ts'],
            },
          },
        }),
        '/pp.ts': 'export type PP = { bar: string }',
      }

      const { props, deps } = resolve(
        `
        import { P } from 'foo'
        import { PP } from 'bar'
        defineProps<P & PP>()
        `,
        files,
      )

      expect(props).toStrictEqual({
        foo: ['Number'],
        bar: ['String'],
      })
      expect(deps && [...deps]).toStrictEqual([
        '/node_modules/foo/index.d.ts',
        '/pp.ts',
      ])
    })

    test('ts module resolve w/ project reference & extends', () => {
      const files = {
        '/tsconfig.json': JSON.stringify({
          references: [
            {
              path: './tsconfig.app.json',
            },
          ],
        }),
        '/tsconfig.app.json': JSON.stringify({
          include: ['**/*.ts', '**/*.vue'],
          extends: './tsconfig.web.json',
        }),
        '/tsconfig.web.json': JSON.stringify({
          compilerOptions: {
            composite: true,
            paths: {
              bar: ['./user.ts'],
            },
          },
        }),
        '/user.ts': 'export type User = { bar: string }',
      }

      const { props, deps } = resolve(
        `
        import { User } from 'bar'
        defineProps<User>()
        `,
        files,
      )

      expect(props).toStrictEqual({
        bar: ['String'],
      })
      expect(deps && [...deps]).toStrictEqual(['/user.ts'])
    })

    // #13484
    test('ts module resolve w/ project reference & extends & ${configDir}', () => {
      const files = {
        '/tsconfig.json': JSON.stringify({
          files: [],
          references: [{ path: './tsconfig.app.json' }],
        }),
        '/tsconfig.app.json': JSON.stringify({
          extends: ['./tsconfigs/base.json'],
        }),
        '/tsconfigs/base.json': JSON.stringify({
          compilerOptions: {
            paths: {
              '@/*': ['${configDir}/src/*'],
            },
          },
          include: ['${configDir}/src/**/*.ts', '${configDir}/src/**/*.vue'],
        }),
        '/src/types.ts':
          'export type BaseProps = { foo?: string, bar?: string }',
      }

      const { props, deps } = resolve(
        `
        import { BaseProps } from '@/types.ts';
        defineProps<BaseProps>()
        `,
        files,
        {},
        '/src/components/Foo.vue',
      )

      expect(props).toStrictEqual({
        foo: ['String'],
        bar: ['String'],
      })
      expect(deps && [...deps]).toStrictEqual(['/src/types.ts'])
    })

    test('ts module resolve w/ project reference extending a config in another directory', () => {
      const files = {
        '/tsconfig.json': JSON.stringify({
          files: [],
          references: [{ path: './tsconfig.app.json' }],
        }),
        '/tsconfig.app.json': JSON.stringify({
          extends: './.nuxt/tsconfig.app.json',
        }),
        '/.nuxt/tsconfig.app.json': JSON.stringify({
          compilerOptions: {
            paths: {
              '#my-types': ['../src/types'],
            },
          },
          include: ['../app/**/*'],
        }),
        '/src/types.ts': `export type Trigger = 'onNuxtReady' | string[] | boolean`,
      }

      const { props, deps } = resolve(
        `
        import type { Trigger } from '#my-types'
        defineProps<{ trigger?: Trigger }>()
        `,
        files,
        {},
        '/app/components/Comp.vue',
      )

      expect(props).toStrictEqual({
        trigger: ['String', 'Array', 'Boolean'],
      })
      expect(deps && [...deps]).toStrictEqual(['/src/types.ts'])
    })

    test('ts module resolve w/ project reference extending a config in another directory & exclude', () => {
      const files = {
        '/tsconfig.json': JSON.stringify({
          references: [{ path: './tsconfig.app.json' }],
          compilerOptions: {
            paths: {
              '#my-types': ['./src/fallback'],
            },
          },
        }),
        '/tsconfig.app.json': JSON.stringify({
          extends: './configs/base.json',
        }),
        '/configs/base.json': JSON.stringify({
          compilerOptions: {
            paths: {
              '#my-types': ['../src/types'],
            },
          },
          include: ['../**/*'],
          exclude: ['app/**/*'],
        }),
        '/src/types.ts': 'export type Value = string',
        '/src/fallback.ts': 'export type Value = boolean',
      }

      const { props, deps } = resolve(
        `
        import type { Value } from '#my-types'
        defineProps<{ value: Value }>()
        `,
        files,
        {},
        '/configs/app/Comp.vue',
      )

      expect(props).toStrictEqual({
        value: ['Boolean'],
      })
      expect(deps && [...deps]).toStrictEqual(['/src/fallback.ts'])
    })

    test('ts module resolve parses a shared extended config once', () => {
      const base = '/tsconfig.base.json'
      const files: Record<string, string> = {
        '/tsconfig.json': JSON.stringify({
          files: [],
          references: [
            { path: './tsconfig.a.json' },
            { path: './tsconfig.b.json' },
            { path: './tsconfig.c.json' },
          ],
        }),
        [base]: JSON.stringify({
          compilerOptions: {
            composite: true,
            paths: {
              bar: ['./user.ts'],
            },
          },
        }),
        '/user.ts': 'export type User = { bar: string }',
      }
      for (const name of ['a', 'b', 'c']) {
        files[`/tsconfig.${name}.json`] = JSON.stringify({
          extends: base,
          include: ['**/*.ts', '**/*.vue'],
        })
      }

      // Counting reads of the shared base is what makes this test able to fail: the
      // traversal reaches three configs that extend it, and without a shared
      // `extendedConfigCache` each one re-reads and re-parses it.
      let baseReads = 0
      const { props } = resolve(
        `
        import { User } from 'bar'
        defineProps<User>()
        `,
        files,
        {
          fs: {
            fileExists(file) {
              return !!(files[file] ?? files[normalize(file)])
            },
            readFile(file) {
              if (normalize(file) === normalize(base)) baseReads++
              return files[file] ?? files[normalize(file)]
            },
          },
        },
      )

      expect(props).toStrictEqual({
        bar: ['String'],
      })
      expect(baseReads).toBe(1)
    })

    test('ts module resolve w/ project reference folder', () => {
      const files = {
        '/tsconfig.json': JSON.stringify({
          references: [
            {
              path: './web',
            },
            {
              path: './empty',
            },
            {
              path: './noexists-should-ignore',
            },
          ],
        }),
        '/web/tsconfig.json': JSON.stringify({
          include: ['../**/*.ts', '../**/*.vue'],
          compilerOptions: {
            composite: true,
            paths: {
              bar: ['../user.ts'],
            },
          },
        }),
        // tsconfig with no include / paths defined, should match nothing
        '/empty/tsconfig.json': JSON.stringify({
          compilerOptions: {
            composite: true,
          },
        }),
        '/user.ts': 'export type User = { bar: string }',
      }

      const { props, deps } = resolve(
        `
        import { User } from 'bar'
        defineProps<User>() 
        `,
        files,
      )

      expect(props).toStrictEqual({
        bar: ['String'],
      })
      expect(deps && [...deps]).toStrictEqual(['/user.ts'])
    })

    // #11382
    test('ts module resolve circular project reference', () => {
      const files = {
        '/tsconfig.json': JSON.stringify({
          exclude: ['**/*.ts', '**/*.vue'],
          references: [
            {
              path: './tsconfig.web.json',
            },
          ],
        }),
        '/tsconfig.web.json': JSON.stringify({
          include: ['**/*.ts', '**/*.vue'],
          compilerOptions: {
            composite: true,
            paths: {
              user: ['./user.ts'],
            },
          },
          references: [
            {
              // circular reference
              path: './tsconfig.json',
            },
          ],
        }),
        '/user.ts': 'export type User = { bar: string }',
      }

      const { props, deps } = resolve(
        `
        import { User } from 'user'
        defineProps<User>() 
        `,
        files,
      )

      expect(props).toStrictEqual({
        bar: ['String'],
      })
      expect(deps && [...deps]).toStrictEqual(['/user.ts'])
    })

    test('ts module resolve w/ path aliased vue file', () => {
      const files = {
        '/tsconfig.json': JSON.stringify({
          compilerOptions: {
            include: ['**/*.ts', '**/*.vue'],
            paths: {
              '@/*': ['./src/*'],
            },
          },
        }),
        '/src/Foo.vue':
          '<script lang="ts">export type P = { bar: string }</script>',
      }

      const { props, deps } = resolve(
        `
        import { P } from '@/Foo.vue'
        defineProps<P>()
        `,
        files,
      )

      expect(props).toStrictEqual({
        bar: ['String'],
      })
      expect(deps && [...deps]).toStrictEqual(['/src/Foo.vue'])
    })

    test('ts module resolve does not expand tsconfig include globs', () => {
      const files: Record<string, string> = {
        '/tsconfig.json': JSON.stringify({
          compilerOptions: {
            baseUrl: '.',
            paths: {
              props: ['./types/props.ts'],
            },
          },
          include: ['packages/**/*', 'apps/**/*'],
        }),
        '/types/props.ts': 'export interface Props { title: string }',
      }

      // Expanding `include` is what makes this test able to fail: the resulting
      // `fileNames` is never read, but the walk is synchronous and proportional
      // to the whole workspace, so the parse config host must not do it.
      let enumerations = 0
      const fs = {
        fileExists(file: string) {
          return !!(files[file] ?? files[normalize(file)])
        },
        readFile(file: string) {
          return files[file] ?? files[normalize(file)]
        },
        readDirectory() {
          enumerations++
          return []
        },
      }

      const { props } = resolve(
        `
        import { Props } from 'props'
        defineProps<Props>()
        `,
        files,
        { fs },
      )

      expect(props).toStrictEqual({
        title: ['String'],
      })
      expect(enumerations).toBe(0)
    })

    test('global types', () => {
      const files = {
        // ambient
        '/app.d.ts':
          'declare namespace App { interface User { name: string } }',
        // module - should only respect the declare global block
        '/global.d.ts': `
          declare type PP = { bar: number }
          declare global {
            type PP = { bar: string }
          }
          export {}
        `,
      }

      const { props, deps } = resolve(`defineProps<App.User & PP>()`, files, {
        globalTypeFiles: Object.keys(files),
      })

      expect(props).toStrictEqual({
        name: ['String'],
        bar: ['String'],
      })
      expect(deps && [...deps]).toStrictEqual(Object.keys(files))
    })

    test('global types with named exports', () => {
      const files = {
        '/global.d.ts': `
          declare global {
            export interface ExportedInterface { foo: number }
            export type ExportedType = { bar: boolean }
          }
          export {}
        `,
      }

      const globalTypeFiles = { globalTypeFiles: Object.keys(files) }

      expect(
        resolve(`defineProps<ExportedInterface>()`, files, globalTypeFiles)
          .props,
      ).toStrictEqual({
        foo: ['Number'],
      })

      expect(
        resolve(`defineProps<ExportedType>()`, files, globalTypeFiles).props,
      ).toStrictEqual({
        bar: ['Boolean'],
      })
    })

    test('global types with re-exports', () => {
      const files = {
        '/foo.ts': `export interface Foo { foo: number }`,
        '/bar.ts': `export interface Bar { bar: boolean }`,
        '/baz.ts': `export interface Baz { baz: string }`,
        '/global.d.ts': `
          declare global {
            export type { Foo } from './foo'
            export { Bar } from './bar'
            export * from './baz'
          }
          export {}
        `,
      }

      const globalTypeFiles = { globalTypeFiles: ['/global.d.ts'] }

      const fooRes = resolve(`defineProps<Foo>()`, files, globalTypeFiles)
      expect(fooRes.props).toStrictEqual({
        foo: ['Number'],
      })
      expect(fooRes.deps && [...fooRes.deps]).toStrictEqual([
        '/global.d.ts',
        '/foo.ts',
      ])

      const barRes = resolve(`defineProps<Bar>()`, files, globalTypeFiles)
      expect(barRes.props).toStrictEqual({
        bar: ['Boolean'],
      })
      expect(barRes.deps && [...barRes.deps]).toStrictEqual([
        '/global.d.ts',
        '/bar.ts',
      ])

      const bazRes = resolve(`defineProps<Baz>()`, files, globalTypeFiles)
      expect(bazRes.props).toStrictEqual({
        baz: ['String'],
      })
      expect(bazRes.deps && [...bazRes.deps]).toStrictEqual([
        '/global.d.ts',
        '/baz.ts',
      ])
    })

    test('global types with re-exports preserve source-module scope', () => {
      const files = {
        '/types.ts': `export type Name = string`,
        '/foo.ts': `
          import type { Name } from './types'
          export interface Foo { name: Name }
        `,
        '/global.d.ts': `
          declare global {
            export type { Foo } from './foo'
          }
          export {}
        `,
      }

      expect(
        resolve(`defineProps<Foo>()`, files, {
          globalTypeFiles: ['/global.d.ts'],
        }).props,
      ).toStrictEqual({
        name: ['String'],
      })
    })

    test('global types with re-exports from package directory', () => {
      const files = {
        '/node_modules/pkg/package.json': `{ "types": "dist/index.d.ts" }`,
        '/node_modules/pkg/dist/index.d.ts': `
          export interface PackageType { value: string }
        `,
        '/global.d.ts': `
          declare global {
            export type { PackageType } from './node_modules/pkg'
          }
          export {}
        `,
      }

      const { props, deps } = resolve(`defineProps<PackageType>()`, files, {
        globalTypeFiles: ['/global.d.ts'],
      })

      expect(props).toStrictEqual({
        value: ['String'],
      })
      expect(deps && [...deps]).toStrictEqual([
        '/global.d.ts',
        '/node_modules/pkg/dist/index.d.ts',
      ])
    })

    test('global types with re-exports track source deps after cache reuse', () => {
      const files = {
        '/base.ts': `export interface Base { age: number }`,
        '/types.ts': `export type Name = string`,
        '/foo.ts': `
          import type { Base } from './base'
          import type { Name } from './types'
          export interface Foo extends Base { name: Name }
        `,
        '/global.d.ts': `
          declare global {
            export type { Foo } from './foo'
          }
          export {}
        `,
      }
      const globalTypeFiles = { globalTypeFiles: ['/global.d.ts'] }
      const expectedDeps = ['/global.d.ts', '/foo.ts', '/base.ts', '/types.ts']

      const { deps: coldDeps } = resolve(
        `defineProps<Foo>()`,
        files,
        globalTypeFiles,
      )
      expect(coldDeps && [...coldDeps]).toStrictEqual(expectedDeps)

      const { deps } = resolve(
        `defineProps<Foo>()`,
        files,
        globalTypeFiles,
        '/Other.vue',
        false,
      )

      expect(deps && [...deps]).toStrictEqual(expectedDeps)
    })

    test('global types with ambient references', () => {
      const files = {
        // with references
        '/backend.d.ts': `
          declare namespace App.Data {
            export type AircraftData = {
              id: string
              manufacturer: App.Data.Listings.ManufacturerData
            }
          }
          declare namespace App.Data.Listings {
            export type ManufacturerData = {
              id: string
            }
          }
        `,
      }

      const { props } = resolve(`defineProps<App.Data.AircraftData>()`, files, {
        globalTypeFiles: Object.keys(files),
      })

      expect(props).toStrictEqual({
        id: ['String'],
        manufacturer: ['Object'],
      })
    })

    test('declare global with indexed access type', () => {
      const files = {
        '/global.d.ts': `
          declare global {
            type Options = {
              code: {
                selected: boolean
              }
            }
          }`,
      }
      const { props } = resolve(`defineProps<Options["code"]>()`, files, {
        globalTypeFiles: Object.keys(files),
      })

      expect(props).toStrictEqual({
        selected: ['Boolean'],
      })
    })

    test('global type file with top-level exports is also importable', () => {
      const files = {
        '/globalTypes.d.ts': `export interface Foo { bar: string }`,
      }
      const { props, deps } = resolve(
        `
        import type { Foo } from './globalTypes'
        defineProps<Foo>()
        `,
        files,
        { globalTypeFiles: ['/globalTypes.d.ts'] },
      )
      expect(props).toStrictEqual({
        bar: ['String'],
      })
      expect(deps && [...deps]).toContain('/globalTypes.d.ts')
    })

    test(
      'global type file with top-level exports is importable ' +
        'after global-scope load',
      () => {
        const files = {
          '/globalTypes.d.ts': `export interface Foo { bar: string }`,
        }
        // Reference an unknown name in the first compilation so that
        // resolution falls back to the global scope, which loads
        // `/globalTypes.d.ts` with `asGlobal=true` and caches the result.
        // This mirrors the dev-server order in which one SFC triggers
        // global-scope loading before another SFC imports from the
        // same file. The compile itself fails on the unknown reference,
        // but the cache is populated as a side effect before that error
        // is thrown.
        try {
          resolve(
            `defineProps<UnknownGlobal>()`,
            files,
            { globalTypeFiles: ['/globalTypes.d.ts'] },
            '/PrimeGlobal.vue',
          )
        } catch {}

        const { props, deps } = resolve(
          `
          import type { Foo } from './globalTypes'
          defineProps<Foo>()
          `,
          files,
          { globalTypeFiles: ['/globalTypes.d.ts'] },
          '/Importer.vue',
          false /* do not invalidate cache */,
        )
        expect(props).toStrictEqual({
          bar: ['String'],
        })
        expect(deps && [...deps]).toContain('/globalTypes.d.ts')
      },
    )

    // #9871
    test('shared generics with different args', () => {
      const files = {
        '/foo.ts': `export interface Foo<T> { value: T }`,
      }
      const { props } = resolve(
        `import type { Foo } from './foo'
        defineProps<Foo<string>>()`,
        files,
        undefined,
        `/One.vue`,
      )
      expect(props).toStrictEqual({
        value: ['String'],
      })
      const { props: props2 } = resolve(
        `import type { Foo } from './foo'
        defineProps<Foo<number>>()`,
        files,
        undefined,
        `/Two.vue`,
        false /* do not invalidate cache */,
      )
      expect(props2).toStrictEqual({
        value: ['Number'],
      })
    })

    test.each([
      ['include', 'Boolean', '/packages/app/src/types.ts'],
      ['exclude', 'Number', '/fallback.ts'],
    ])(
      'ts module resolve w/ cross-directory project reference & ${configDir} in %s',
      (option, type, dependency) => {
        const files = {
          '/tsconfig.json': JSON.stringify({
            references: [{ path: './packages/app/tsconfig.app.json' }],
            compilerOptions: {
              paths: {
                '#my-types': ['./fallback'],
              },
            },
          }),
          '/packages/app/tsconfig.app.json': JSON.stringify({
            extends: '../../configs/base.json',
          }),
          '/configs/base.json': JSON.stringify({
            compilerOptions: {
              paths: {
                '#my-types': ['${configDir}/src/types'],
              },
            },
            [option]: ['${configDir}/src/**/*'],
          }),
          '/packages/app/src/types.ts': 'export type Value = boolean',
          '/fallback.ts': 'export type Value = number',
        }

        const { props, deps } = resolve(
          `
          import type { Value } from '#my-types'
          defineProps<{ value: Value }>()
          `,
          files,
          {},
          '/packages/app/src/Comp.vue',
        )

        expect(props).toStrictEqual({ value: [type] })
        expect(deps && [...deps]).toStrictEqual([dependency])
      },
    )
  })

  describe('errors', () => {
    test('failed type reference', () => {
      expect(() => resolve(`defineProps<X>()`)).toThrow(
        `Unresolvable type reference`,
      )
    })

    test('unsupported computed keys', () => {
      expect(() => resolve(`defineProps<{ [Foo]: string }>()`)).toThrow(
        `Unsupported computed key in type referenced by a macro`,
      )
    })

    test('unsupported index type', () => {
      expect(() => resolve(`defineProps<X[K]>()`)).toThrow(
        `Unsupported type when resolving index type`,
      )
    })

    test('failed import source resolve', () => {
      expect(() =>
        resolve(`import { X } from './foo'; defineProps<X>()`),
      ).toThrow(`Failed to resolve import source "./foo"`)
    })

    test('should not error on unresolved type when inferring runtime type', () => {
      expect(() => resolve(`defineProps<{ foo: T }>()`)).not.toThrow()
      expect(() => resolve(`defineProps<{ foo: T['bar'] }>()`)).not.toThrow()
      expect(() =>
        resolve(`
        import type P from 'unknown'
        defineProps<{ foo: P }>()
      `),
      ).not.toThrow()
    })

    test('error against failed extends', () => {
      expect(() =>
        resolve(`
        import type Base from 'unknown'
        interface Props extends Base {}
        defineProps<Props>()
      `),
      ).toThrow(`@vue-ignore`)
    })

    test('allow ignoring failed extends', () => {
      let res: any

      expect(
        () =>
          (res = resolve(`
        import type Base from 'unknown'
        interface Props extends /*@vue-ignore*/ Base {
          foo: string
        }
        defineProps<Props>()
      `)),
      ).not.toThrow(`@vue-ignore`)

      expect(res.props).toStrictEqual({
        foo: ['String'],
      })
    })
  })

  describe('template literals', () => {
    test('mapped types with string type', () => {
      expect(
        resolve(`
      type X = 'a' | 'b'
      defineProps<{[K in X as \`\${K}_foo\`]: string}>()
      `).props,
      ).toStrictEqual({
        a_foo: ['String'],
        b_foo: ['String'],
      })
    })

    // #10962
    test('mapped types with generic parameters', () => {
      const { props } = resolve(`
      type Breakpoints = 'sm' | 'md' | 'lg'
      type BreakpointFactory<T extends string, V> = {
        [K in Breakpoints as \`\${T}\${Capitalize<K>}\`]: V
      }
      type ColsBreakpoints = BreakpointFactory<'cols', number>
      defineProps<ColsBreakpoints>()
      `)
      expect(props).toStrictEqual({
        colsSm: ['Number'],
        colsMd: ['Number'],
        colsLg: ['Number'],
      })
    })

    test('allowArbitraryExtensions', () => {
      const files = {
        '/foo.d.vue.ts': 'export type Foo = number;',
        '/foo.vue': '<template><div /></template>',
        '/bar.d.css.ts': 'export type Bar = string;',
        '/bar.css': ':root { --color: red; }',
      }

      const { props } = resolve(
        `
        import { Foo } from './foo.vue'
        import { Bar } from './bar.css'
        defineProps<{ foo: Foo; bar: Bar }>()
        `,
        files,
      )

      expect(props).toStrictEqual({
        foo: ['Number'],
        bar: ['String'],
      })
    })

    // https://github.com/vuejs/router/issues/2611
    test('modular js extension', () => {
      const files = {
        '/mts.mjs': 'export {}',
        '/mts.d.mts': 'export type LinkProps = { activeClass: string }',
        '/tsx.jsx': 'export {}',
        '/tsx.d.ts': 'export type Foo = number',
        '/mtsTyped.mjs': 'export {}',
        '/mtsTyped.d.ts': 'export type Bar = string',
        '/cts.cjs': 'module.exports = {}',
        '/cts.d.cts': `export type Baz = boolean`,
      }

      let props!: Record<string, string[]>
      expect(() => {
        props = resolve(
          `
        import type { LinkProps } from './mts.mjs'
        import { Foo } from './tsx.jsx'
        import { Bar } from './mtsTyped.mjs'
        import type { Baz } from './cts.cjs'
        defineProps<LinkProps & { foo: Foo; bar: Bar; baz: Baz }>()
        `,
          files,
        ).props
      }).not.toThrow()
      expect(props).not.toBe(undefined)
      expect(props).toStrictEqual({
        foo: ['Number'],
        bar: ['String'],
        baz: ['Boolean'],
        activeClass: ['String'],
      })
    })

    test('prefer .mts over .ts for .mjs import', () => {
      const files = {
        '/foo.mjs': 'export {}',
        '/foo.ts': 'export type Foo = number',
        '/foo.mts': 'export type Foo = string',
      }

      const { props } = resolve(
        `
        import type { Foo } from './foo.mjs'
        defineProps<{ value: Foo }>()
        `,
        files,
      )

      expect(props).toStrictEqual({
        value: ['String'],
      })
    })

    test('prefer .d.mts over .d.ts for .mjs import', () => {
      const files = {
        '/foo.mjs': 'export {}',
        '/foo.d.ts': 'export type Foo = number',
        '/foo.d.mts': 'export type Foo = string',
      }

      const { props } = resolve(
        `
        import type { Foo } from './foo.mjs'
        defineProps<{ value: Foo }>()
        `,
        files,
      )

      expect(props).toStrictEqual({
        value: ['String'],
      })
    })

    test('prefer .d.cts over .d.ts for .cjs import', () => {
      const files = {
        '/foo.cjs': 'module.exports = {}',
        '/foo.d.ts': 'export type Foo = number',
        '/foo.d.cts': 'export type Foo = boolean',
      }

      const { props } = resolve(
        `
        import type { Foo } from './foo.cjs'
        defineProps<{ value: Foo }>()
        `,
        files,
      )

      expect(props).toStrictEqual({
        value: ['Boolean'],
      })
    })
  })
})

describe('generic parameter scope regressions', () => {
  test('keeps imported defaults independent of consumer compilation order', () => {
    const files = {
      '/defaults.ts': `
        type Local = string
        export type Props<T = Local> = { flag?: T }
      `,
    }
    for (const [index, local] of ['boolean', 'number', undefined].entries()) {
      expect(
        resolve(
          `
          import type { Props } from './defaults'
          ${local ? `type Local = ${local}` : ''}
          defineProps<Props>()
          `,
          files,
          undefined,
          `/Consumer${index}.vue`,
          index === 0,
        ).props,
      ).toStrictEqual({ flag: ['String'] })
    }
  })

  test('preserves declaration scope when substituting a composite default', () => {
    expect(
      resolve(
        `
        import type { Props } from './composite'
        type Local = boolean
        defineProps<Props<number>>()
        `,
        {
          '/composite.ts': `
            type Local = string
            export type Props<T, U = T | Local> = { flag?: U }
          `,
        },
      ).props,
    ).toStrictEqual({ flag: ['Number', 'String'] })
  })

  test('keeps composite defaults independent of consumer compilation order', () => {
    const files = {
      '/cached-defaults.ts': `
        type Local = string
        export type Props<T, U = T | Local> = { flag?: U }
      `,
    }
    resolve(
      `
      import type { Props } from './cached-defaults'
      type Local = boolean
      defineProps<Props<number>>()
      `,
      files,
      undefined,
      '/First.vue',
    )
    expect(
      resolve(
        `
        import type { Props } from './cached-defaults'
        defineProps<Props<number>>()
        `,
        files,
        undefined,
        '/Second.vue',
        false,
      ).props,
    ).toStrictEqual({ flag: ['Number', 'String'] })
  })

  test('default alias parameters shadow module types', () => {
    expect(
      resolve(`
      type T = boolean
      type Flag<T = string> = T
      defineProps<{ flag?: Flag }>()
      `).props,
    ).toStrictEqual({ flag: ['String'] })
  })

  test('carries default parameters through utility and indexed access types', () => {
    expect(
      resolve(`
      type Flag<T = boolean> = NonNullable<T>
      type Value<T = { checked: boolean }> = T['checked']
      defineProps<{ flag?: Flag; checked?: Value }>()
      `).props,
    ).toStrictEqual({ flag: ['Boolean'], checked: ['Boolean'] })
  })

  test('isolates remapped keys and values for each instantiation', () => {
    expect(
      resolve(`
      type Flags<K extends string, T = boolean> = {
        [P in K as \`is\${Capitalize<P>}\`]?: T
      }
      defineProps<Flags<'a'> & Flags<'b', string>>()
      `).props,
    ).toStrictEqual({ isA: ['Boolean'], isB: ['String'] })
  })

  test('substitutes unshadowed parameters inside forwarded mapped arguments', () => {
    expect(
      resolve(`
      type Box<U> = U
      type Flags<T, K extends string> = Box<{ [T in K]?: boolean }>
      defineProps<Flags<number, 'flag'>>()
      `).props,
    ).toStrictEqual({ flag: ['Boolean'] })
  })

  test('preserves caller scope in defaults that use earlier arguments', () => {
    expect(
      resolve(
        `
        import type { Props } from './argument-scopes'
        type Local = boolean
        defineProps<Props<Local>>()
        `,
        {
          '/argument-scopes.ts': `
            type Local = string
            type Box<T> = T
            export type Props<T, U = T, V = Box<T | Local>> = {
              explicit?: T
              direct?: U
              composite?: V
            }
          `,
        },
      ).props,
    ).toStrictEqual({
      explicit: ['Boolean'],
      direct: ['Boolean'],
      composite: ['Boolean', 'String'],
    })
  })

  test('generic parameters shadow imported types', () => {
    expect(
      resolve(
        `
        import type { T } from './shadowed'
        type Box<T> = T
        type Flag<T = string> = T
        interface Props<T> { flag?: T }
        defineProps<Box<Props<string>> & { value?: Flag }>()
        `,
        { '/shadowed.ts': 'export type T = boolean' },
      ).props,
    ).toStrictEqual({ flag: ['String'], value: ['String'] })
  })

  test('keeps member scopes separate across instantiations', () => {
    expect(
      resolve(`
      type Props<T> = { flag?: T }
      defineProps<Props<string> | Props<boolean>>()
      `).props,
    ).toStrictEqual({ flag: ['String', 'Boolean'] })
  })

  test('keeps indexed access caches separate across instantiations', () => {
    expect(
      resolve(`
      type Box<T> = { value: T }
      type Unbox<T> = Box<T>['value']
      defineProps<{
        a?: Unbox<string>
        b?: Unbox<boolean>
      }>()
      `).props,
    ).toStrictEqual({ a: ['String'], b: ['Boolean'] })
  })

  test('indexed access does not change the scope of a shared member type', () => {
    expect(
      resolve(`
      type Box<T> = { value?: T }
      defineProps<{ indexed?: Box<boolean>['value'] } & Box<string>>()
      `).props,
    ).toStrictEqual({ indexed: ['Boolean'], value: ['String'] })
  })
})

describe('re-exports behind export *', () => {
  const files = {
    '/star.ts': `export * from './named'`,
    '/named.ts': `export { Wrap, Props, Plain as Renamed } from './source'`,
    '/source.ts': `
      export type Wrap<T = any> = T | { value: T } | (() => T)
      export interface Props<T> { foo: T }
      export type Plain = { bar: string }
    `,
  }

  // #16493
  test('keeps the type arguments of a generic alias', () => {
    expect(
      resolve(
        `
        import type { Wrap } from './star'
        defineProps<{ a?: Wrap<string> }>()
        `,
        files,
      ).props,
    ).toStrictEqual({ a: ['String', 'Object', 'Function'] })
  })

  test('keeps the type arguments of a generic interface', () => {
    expect(
      resolve(
        `
        import type { Props } from './star'
        defineProps<Props<boolean>>()
        `,
        files,
      ).props,
    ).toStrictEqual({ foo: ['Boolean'] })
  })

  test('resolves a renamed re-export', () => {
    const { props, deps } = resolve(
      `
      import type { Renamed } from './star'
      defineProps<Renamed>()
      `,
      files,
    )
    expect(props).toStrictEqual({ bar: ['String'] })
    expect(deps && [...deps]).toStrictEqual(Object.keys(files))
  })

  test('copied into declare global', () => {
    expect(
      resolve(
        `defineProps<{ a?: Wrap<string> } & Renamed>()`,
        {
          ...files,
          '/global.d.ts': `
            declare global {
              export * from './named'
            }
            export {}
          `,
        },
        { globalTypeFiles: ['/global.d.ts'] },
      ).props,
    ).toStrictEqual({ a: ['String', 'Object', 'Function'], bar: ['String'] })
  })
})

function resolve(
  code: string,
  files: Record<string, string> = {},
  options?: Partial<SFCScriptCompileOptions>,
  sourceFileName: string = '/Test.vue',
  invalidateCache = true,
) {
  const { descriptor } = parse(`<script setup lang="ts">\n${code}\n</script>`, {
    filename: sourceFileName,
  })
  const ctx = new ScriptCompileContext(descriptor, {
    id: 'test',
    fs: {
      fileExists(file) {
        return !!(files[file] ?? files[normalize(file)])
      },
      readFile(file) {
        return files[file] ?? files[normalize(file)]
      },
    },
    ...options,
  })

  if (invalidateCache) {
    for (const file in files) {
      invalidateTypeCache(file)
    }
  }

  // ctx.userImports is collected when calling compileScript(), but we are
  // skipping that here, so need to manually register imports
  ctx.userImports = recordImports(ctx.scriptSetupAst!.body) as any

  let target: any
  for (const s of ctx.scriptSetupAst!.body) {
    if (
      s.type === 'ExpressionStatement' &&
      s.expression.type === 'CallExpression' &&
      (s.expression.callee as Identifier).name === 'defineProps'
    ) {
      target = s.expression.typeParameters!.params[0]
    }
  }
  const raw = resolveTypeElements(ctx, target)
  const props: Record<string, string[]> = {}
  for (const key in raw.props) {
    props[key] = inferRuntimeType(ctx, raw.props[key])
  }
  return {
    props,
    calls: raw.calls,
    deps: ctx.deps,
    raw,
  }
}
