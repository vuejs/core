import {
  type CompilerError,
  type ElementNode,
  NodeTypes,
  type ParserOptions,
  type RootNode,
  createRoot,
} from '@vue/compiler-core'
import * as CompilerDOM from '@vue/compiler-dom'

interface TemplateParser {
  parse(template: string, options: ParserOptions): RootNode
}

export const templateParseOptions: WeakMap<RootNode, ParserOptions> =
  new WeakMap()

export function resolveTemplateAST(
  inAST: RootNode | undefined,
  options: {
    compiler?: TemplateParser
    compilerOptions?: ParserOptions
    ssr?: boolean
    onError: (error: CompilerError) => void
  },
): RootNode | undefined {
  if (
    !inAST ||
    (!inAST.transformed &&
      !options.compilerOptions?.preserveWhitespaceBetweenElements)
  ) {
    return inAST
  }

  // Parse the full SFC source to preserve template locations relative to it.
  // A whitespace option can change the AST even before it is transformed.
  const { compiler = CompilerDOM, compilerOptions, ssr, onError } = options
  const newAST = (ssr ? CompilerDOM : compiler).parse(inAST.source, {
    prefixIdentifiers: true,
    ...templateParseOptions.get(inAST),
    ...compilerOptions,
    parseMode: 'sfc',
    onError,
  })
  const template = newAST.children.find(
    node => node.type === NodeTypes.ELEMENT && node.tag === 'template',
  ) as ElementNode | undefined
  return template ? createRoot(template.children, inAST.source) : undefined
}
