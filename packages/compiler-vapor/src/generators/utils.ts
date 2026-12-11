import { SourceMapGenerator } from 'source-map-js'
import {
  type CodegenSourceMapGenerator,
  NewlineType,
  type Position,
  type SourceLocation,
  advancePositionWithMutation,
  locStub,
} from '@vue/compiler-dom'
import { isArray, isString } from '@vue/shared'
import type { CodegenContext } from '../generate'
import type { ParserOptions } from '@babel/parser'

/**
 * Run a helper call inside the once ambient: a helper that creates its own
 * effects at a v-once site has them run once like compiled ones do.
 */
export function genOnce(
  call: CodeFragment[],
  context: CodegenContext,
): CodeFragment[] {
  return genCall(context.helper('withOnce'), ['() => ', call])
}

export const IMPORT_EXP_START = '__IMPORT_EXP_START__'
export const IMPORT_EXP_END = '__IMPORT_EXP_END__'
export const IMPORT_EXPR_RE: RegExp = new RegExp(
  `${IMPORT_EXP_START}(.*?)${IMPORT_EXP_END}`,
  'g',
)

export const NEWLINE: unique symbol = Symbol(__DEV__ ? `newline` : ``)
/** increase offset but don't push actual code */
export const LF: unique symbol = Symbol(__DEV__ ? `line feed` : ``)
export const INDENT_START: unique symbol = Symbol(__DEV__ ? `indent start` : ``)
export const INDENT_END: unique symbol = Symbol(__DEV__ ? `indent end` : ``)

type FalsyValue = false | null | undefined
const pointMapping = Symbol()
/** code with its source position; the newline index tells it apart from a nested list */
export type MappedFragment = [
  code: string,
  newlineIndex: number,
  loc?: SourceLocation,
  name?: string,
]
export type CodeFragment =
  | typeof NEWLINE
  | typeof LF
  | typeof INDENT_START
  | typeof INDENT_END
  | string
  | MappedFragment
  // a generator's output, pushed as one item instead of being spread
  | CodeFragment[]
  | FalsyValue

export function isNestedFragments(frag: CodeFragment): frag is CodeFragment[] {
  return isArray(frag) && typeof frag[1] !== 'number'
}
export type CodeFragments = Exclude<CodeFragment, any[]> | CodeFragment[]

export function buildCodeFragment(
  ...frag: CodeFragment[]
): [
  CodeFragment[],
  (...items: CodeFragment[]) => number,
  (...items: CodeFragment[]) => number,
] {
  const push = frag.push.bind(frag)
  const unshift = frag.unshift.bind(frag)
  return [frag, push, unshift]
}

export type CodeFragmentDelimiters = [
  left: CodeFragments,
  right: CodeFragments,
  delimiter: CodeFragments,
  placeholder?: CodeFragments,
]

export function genMulti(
  [left, right, seg, placeholder]: CodeFragmentDelimiters,
  ...frags: CodeFragments[]
): CodeFragment[] {
  const frag: CodeFragment[] = [left]
  pushJoined(frag, frags, seg, placeholder)
  frag.push(right)
  return frag
}

// with a placeholder, trailing empty arguments are dropped and inner ones take
// the placeholder; without one, empty arguments are skipped
function pushJoined(
  frag: CodeFragment[],
  frags: CodeFragments[],
  seg: CodeFragments,
  placeholder: CodeFragments | undefined,
) {
  let end = frags.length
  if (placeholder) {
    while (end > 0 && !frags[end - 1]) end--
  }
  let first = true
  for (let i = 0; i < end; i++) {
    let fn = frags[i]
    if (!fn) {
      if (!placeholder) continue
      fn = placeholder
    }
    if (!first) frag.push(seg)
    frag.push(fn)
    first = false
  }
}
export const DELIMITERS_ARRAY: CodeFragmentDelimiters = ['[', ']', ', ']
export const DELIMITERS_ARRAY_NEWLINE: CodeFragmentDelimiters = [
  ['[', INDENT_START, NEWLINE],
  [INDENT_END, NEWLINE, ']'],
  [',', NEWLINE],
]
export const DELIMITERS_OBJECT: CodeFragmentDelimiters = ['{ ', ' }', ', ']
export const DELIMITERS_OBJECT_NEWLINE: CodeFragmentDelimiters = [
  ['{', INDENT_START, NEWLINE],
  [INDENT_END, NEWLINE, '}'],
  [',', NEWLINE],
]

// A point emits only at the start of the generated fragment, even though
// CodeFragment exposes its location as a full SourceLocation.
export function genPointMapping(
  code: string,
  position: Position,
): MappedFragment {
  const loc = {
    start: position,
    end: position,
    source: '',
    [pointMapping]: true,
  }
  return [code, NewlineType.None, loc]
}

/**
 * Map the declaration once: its initializer starts on the same line and
 * inherits that mapping. Map the closing parenthesis separately so coverage
 * tools can resolve the end of a multiline call without guessing.
 */
export function genDeclaration(
  id: number,
  loc: SourceLocation | undefined,
  name: Parameters<typeof genCall>[0],
  ...args: CodeFragments[]
): CodeFragment[] {
  const declaration = `const n${id} = `
  const call = genCall(name, ...args)
  if (!loc || loc === locStub) return [declaration, call]
  return [genPointMapping(declaration, loc.start), mapCallEnd(call, loc)]
}

export function genCall(
  name: string | [name: string, placeholder?: CodeFragments],
  ...frags: CodeFragments[]
): CodeFragment[] {
  const hasPlaceholder = isArray(name)
  const fnName = hasPlaceholder ? name[0] : name
  const placeholder = hasPlaceholder ? name[1] : 'null'
  const frag: CodeFragment[] = [fnName, '(']
  pushJoined(frag, frags, ', ', placeholder)
  frag.push(')')
  return frag
}

export function mapCallEnd(
  call: CodeFragment[],
  loc: SourceLocation | undefined,
): CodeFragment[] {
  if (loc && loc !== locStub) {
    call[call.length - 1] = genPointMapping(')', loc.end)
  }
  return call
}

export function getParserOptions(
  plugins: CodegenContext['options']['expressionPlugins'],
): ParserOptions {
  return {
    plugins: plugins
      ? plugins.some(plugin => plugin === 'typescript')
        ? plugins
        : [...plugins, 'typescript']
      : ['typescript'],
  }
}

export function codeFragmentToString(
  code: CodeFragment[],
  context: CodegenContext,
): [code: string, map: CodegenSourceMapGenerator | undefined] {
  const {
    options: { filename, sourceMap },
  } = context

  let map: CodegenSourceMapGenerator | undefined
  if (sourceMap) {
    // lazy require source-map implementation, only in non-browser builds
    map = new SourceMapGenerator() as unknown as CodegenSourceMapGenerator
    map.setSourceContent(filename, context.ir.source)
    map._sources.add(filename)
  }

  let codegen = ''
  const pos = { line: 1, column: 1, offset: 0 }
  let indentLevel = 0

  emit(code)

  return [codegen, map]

  function emit(code: CodeFragment[]) {
    for (let frag of code) {
      if (!frag) continue
      if (isNestedFragments(frag)) {
        emit(frag)
        continue
      }

      let code: string
      let newlineIndex: number = NewlineType.None
      let loc: MappedFragment[2]
      let name: string | undefined
      if (frag === NEWLINE) {
        code = `\n${`  `.repeat(indentLevel)}`
        newlineIndex = NewlineType.Start
      } else if (frag === INDENT_START) {
        indentLevel++
        continue
      } else if (frag === INDENT_END) {
        indentLevel--
        continue
      } else if (frag === LF) {
        pos.line++
        pos.column = 0
        pos.offset++
        continue
      } else if (isString(frag)) {
        code = frag
      } else {
        const mapped = frag as MappedFragment
        code = mapped[0]
        newlineIndex = mapped[1]
        loc = mapped[2]
        name = mapped[3]
      }
      codegen += code

      if (map) {
        // Synthetic expressions have no source position. Mapping their stub
        // would send users to line 1 instead of keeping the enclosing mapping.
        if (loc && loc !== locStub) addMapping(loc.start, name)
        if (newlineIndex === NewlineType.Unknown) {
          // multiple newlines, full iteration
          advancePositionWithMutation(pos, code)
        } else {
          // fast paths
          pos.offset += code.length
          if (newlineIndex === NewlineType.None) {
            // no newlines; fast path to avoid newline detection
            if (__TEST__ && code.includes('\n')) {
              throw new Error(
                `CodegenContext.push() called newlineIndex: none, but contains` +
                  `newlines: ${code.replace(/\n/g, '\\n')}`,
              )
            }
            pos.column += code.length
          } else {
            // single newline at known index
            if (newlineIndex === NewlineType.End) {
              newlineIndex = code.length - 1
            }
            if (
              __TEST__ &&
              (code.charAt(newlineIndex) !== '\n' ||
                code.slice(0, newlineIndex).includes('\n') ||
                code.slice(newlineIndex + 1).includes('\n'))
            ) {
              throw new Error(
                `CodegenContext.push() called with newlineIndex: ${newlineIndex} ` +
                  `but does not conform: ${code.replace(/\n/g, '\\n')}`,
              )
            }
            pos.line++
            pos.column = code.length - newlineIndex
          }
        }
        if (loc && loc !== locStub && !(pointMapping in loc)) {
          addMapping(loc.end)
        }
      }
    }
  }

  function addMapping(loc: Position, name: string | null = null) {
    // we use the private property to directly add the mapping
    // because the addMapping() implementation in source-map-js has a bunch of
    // unnecessary arg and validation checks that are pure overhead in our case.
    const { _names, _mappings } = map!
    if (name !== null && !_names.has(name)) _names.add(name)
    _mappings.add({
      originalLine: loc.line,
      originalColumn: loc.column - 1, // source-map column is 0 based
      generatedLine: pos.line,
      generatedColumn: pos.column - 1,
      source: filename,
      name,
    })
  }
}

/** Formats a numeric flags argument with its dev-only name annotation. */
export function genFlags(flags: number, names: string[]): string {
  return __DEV__ ? `${flags} /* ${names.join(', ')} */` : String(flags)
}
