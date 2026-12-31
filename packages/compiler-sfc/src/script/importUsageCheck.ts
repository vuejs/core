import type { SFCDescriptor } from '../parse'
import type { SFCTemplateCompileOptions } from '../compileTemplate'
import {
  type ExpressionNode,
  NodeTypes,
  type SimpleExpressionNode,
  type TemplateChildNode,
  isSimpleIdentifier,
  parserOptions,
  walkIdentifiers,
} from '@vue/compiler-dom'
import type { LRUCache } from 'lru-cache'
import { createCache } from '../cache'
import { camelize, capitalize, isBuiltInDirective } from '@vue/shared'
import {
  resolveTemplateAST,
  templateParseOptions,
} from '../template/resolveTemplateAST'

type TemplateOptions = Pick<
  SFCTemplateCompileOptions,
  'compiler' | 'compilerOptions' | 'ssr'
>

/**
 * Check if an identifier is used in the SFC's template.
 * - 1.used to determine the properties that should be included in the object returned from setup()
 *   when not using inline mode.
 * - 2.check whether the built-in properties such as $attrs, $slots, $emit are used in the template
 */
export function isUsedInTemplate(
  identifier: string,
  sfc: SFCDescriptor,
  options?: TemplateOptions,
): boolean {
  return resolveTemplateUsedIdentifiers(sfc, options).has(identifier)
}

type TemplateAnalysisResult = {
  usedIds?: Set<string>
  vModelIds: Set<string>
}

export const templateAnalysisCache:
  | Map<string, TemplateAnalysisResult>
  | LRUCache<string, TemplateAnalysisResult> =
  createCache<TemplateAnalysisResult>()

export function resolveTemplateVModelIdentifiers(
  sfc: SFCDescriptor,
  options?: TemplateOptions,
): Set<string> {
  return resolveTemplateAnalysisResult(sfc, false, options).vModelIds
}

export function resolveTemplateUsedIdentifiers(
  sfc: SFCDescriptor,
  options?: TemplateOptions,
): Set<string> {
  return resolveTemplateAnalysisResult(sfc, true, options).usedIds!
}

function resolveTemplateAnalysisResult(
  sfc: SFCDescriptor,
  collectUsedIds = true,
  options?: TemplateOptions,
): {
  usedIds?: Set<string>
  vModelIds: Set<string>
} {
  const { content, ast } = sfc.template!
  // An opt-in reparse can produce a different AST for the same content.
  // Do not share its analysis with compilations using the original AST.
  const useSharedCache =
    !options?.compiler &&
    !options?.ssr &&
    !Object.keys(options?.compilerOptions || {}).length &&
    !Object.keys((ast && templateParseOptions.get(ast)) || {}).length
  const cached = useSharedCache ? templateAnalysisCache.get(content) : undefined
  if (cached && (!collectUsedIds || cached.usedIds)) {
    return cached
  }

  // When `collectUsedIds` is false we skip the expensive identifier extraction
  // and only collect `vModelIds`.
  const ids = collectUsedIds ? new Set<string>() : undefined
  const vModelIds = new Set<string>()

  const root = resolveTemplateAST(ast, {
    // Script analysis uses the descriptor AST, even when render compilation
    // uses a custom compiler that accepts template fragments only.
    compilerOptions: options?.compilerOptions,
    ssr: options?.ssr,
    // ignore errors since they were already reported by the SFC parser
    onError: () => {},
  })

  root!.children.forEach(walk)

  function walk(node: TemplateChildNode) {
    switch (node.type) {
      case NodeTypes.ELEMENT:
        let tag = node.tag
        if (tag.includes('.')) tag = tag.split('.')[0].trim()
        if (
          !parserOptions.isNativeTag!(tag) &&
          !parserOptions.isBuiltInComponent!(tag)
        ) {
          if (ids) {
            ids.add(camelize(tag))
            ids.add(capitalize(camelize(tag)))
          }
        }
        for (let i = 0; i < node.props.length; i++) {
          const prop = node.props[i]
          if (prop.type === NodeTypes.DIRECTIVE) {
            if (ids) {
              if (!isBuiltInDirective(prop.name)) {
                ids.add(`v${capitalize(camelize(prop.name))}`)
              }
            }

            // collect v-model target identifiers (simple identifiers only)
            if (prop.name === 'model') {
              const exp = prop.exp
              if (exp && exp.type === NodeTypes.SIMPLE_EXPRESSION) {
                const expString = exp.content.trim()
                if (
                  isSimpleIdentifier(expString) &&
                  expString !== 'undefined'
                ) {
                  vModelIds.add(expString)
                }
              }
            }

            // process dynamic directive arguments
            if (
              ids &&
              prop.arg &&
              !(prop.arg as SimpleExpressionNode).isStatic
            ) {
              extractIdentifiers(ids, prop.arg)
            }

            if (ids) {
              if (prop.name === 'for') {
                extractIdentifiers(ids, prop.forParseResult!.source)
              } else if (prop.exp) {
                extractIdentifiers(ids, prop.exp)
              } else if (prop.name === 'bind' && !prop.exp) {
                // v-bind shorthand name as identifier
                ids.add(camelize((prop.arg as SimpleExpressionNode).content))
              }
            }
          }
          if (
            ids &&
            prop.type === NodeTypes.ATTRIBUTE &&
            prop.name === 'ref' &&
            prop.value?.content
          ) {
            ids.add(prop.value.content)
          }
        }
        node.children.forEach(walk)
        break
      case NodeTypes.INTERPOLATION:
        if (ids) extractIdentifiers(ids, node.content)
        break
    }
  }

  const result = { usedIds: ids, vModelIds }
  if (useSharedCache) templateAnalysisCache.set(content, result)
  return result
}

function extractIdentifiers(ids: Set<string>, node: ExpressionNode) {
  if (node.ast) {
    walkIdentifiers(node.ast, n => ids.add(n.name))
  } else if (node.ast === null) {
    ids.add((node as SimpleExpressionNode).content)
  }
}
