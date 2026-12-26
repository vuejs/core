import type {
  Expression,
  Identifier,
  Node,
  Statement,
  TSCallSignatureDeclaration,
  TSEnumDeclaration,
  TSExpressionWithTypeArguments,
  TSFunctionType,
  TSImportType,
  TSIndexedAccessType,
  TSInterfaceDeclaration,
  TSIntersectionType,
  TSMappedType,
  TSMethodSignature,
  TSModuleBlock,
  TSModuleDeclaration,
  TSPropertySignature,
  TSQualifiedName,
  TSType,
  TSTypeAnnotation,
  TSTypeElement,
  TSTypeLiteral,
  TSTypeQuery,
  TSTypeReference,
  TSUnionType,
  TemplateLiteral,
} from '@babel/types'
import {
  UNKNOWN_TYPE,
  createGetCanonicalFileName,
  getId,
  getImportedName,
  getStringLiteralKey,
  joinPaths,
  normalizePath,
} from './utils'
import { type ScriptCompileContext, resolveParserPlugins } from './context'
import type { ImportBinding, SFCScriptCompileOptions } from '../compileScript'
import { capitalize, hasOwn } from '@vue/shared'
import { parse as babelParse } from '@babel/parser'
import { parse } from '../parse'
import { createCache } from '../cache'
import type TS from 'typescript'
import type {
  API as TS7API,
  ParsedCommandLine as TS7Config,
} from 'typescript7/sync'
import type { serverFS } from 'typescript7/fs'
import { dirname, extname, join, resolve } from 'path'
import { minimatch as isMatch } from 'minimatch'
import * as nodeFs from 'fs'
import * as process from 'process'

export type SimpleTypeResolveOptions = Partial<
  Pick<
    SFCScriptCompileOptions,
    'globalTypeFiles' | 'fs' | 'babelParserPlugins' | 'isProd'
  >
>

/**
 * TypeResolveContext is compatible with ScriptCompileContext
 * but also allows a simpler version of it with minimal required properties
 * when resolveType needs to be used in a non-SFC context, e.g. in a babel
 * plugin. The simplest context can be just:
 * ```ts
 * const ctx: SimpleTypeResolveContext = {
 *   filename: '...',
 *   source: '...',
 *   options: {},
 *   error() {},
 *   ast: []
 * }
 * ```
 */
export type SimpleTypeResolveContext = Pick<
  ScriptCompileContext,
  // file
  | 'source'
  | 'filename'

  // utils
  | 'error'
  | 'warn'
  | 'helper'
  | 'getString'

  // props
  | 'propsTypeDecl'
  | 'propsRuntimeDefaults'
  | 'propsDestructuredBindings'

  // emits
  | 'emitsTypeDecl'

  // customElement
  | 'isCE'
> &
  Partial<
    Pick<ScriptCompileContext, 'scope' | 'globalScopes' | 'deps' | 'fs'>
  > & {
    ast: Statement[]
    options: SimpleTypeResolveOptions
  }

export type TypeResolveContext = (
  ScriptCompileContext | SimpleTypeResolveContext
) & {
  silentOnExtendsFailure?: boolean
}

type Import = Pick<ImportBinding, 'source' | 'imported'>

interface WithScope {
  _ownerScope: TypeScope
}

// scope types always has ownerScope attached
type ScopeTypeNode = Node &
  WithScope & {
    _ns?: TSModuleDeclaration & WithScope
    // set on the placeholder of `export { x } from`: the name it is
    // registered under in the imports of its owner scope
    _reExport?: string
  }

export class TypeScope {
  constructor(
    public filename: string,
    public source: string,
    public offset: number = 0,
    public imports: Record<string, Import> = Object.create(null),
    public types: Record<string, ScopeTypeNode> = Object.create(null),
    public declares: Record<string, ScopeTypeNode> = Object.create(null),
  ) {}
  isGenericScope = false
  resolvedImportSources: Record<string, string> = Object.create(null)
  exportedTypes: Record<string, ScopeTypeNode> = Object.create(null)
  exportedDeclares: Record<string, ScopeTypeNode> = Object.create(null)
}

export interface MaybeWithScope {
  _ownerScope?: TypeScope
}

interface ResolvedElements {
  props: Record<
    string,
    (TSPropertySignature | TSMethodSignature) & {
      // resolved props always has ownerScope attached
      _ownerScope: TypeScope
    }
  >
  calls?: (TSCallSignatureDeclaration | TSFunctionType)[]
}

function recordScopeDep(
  ctx: TypeResolveContext,
  scope: TypeScope | undefined,
): void {
  if (scope && scope.filename !== ctx.filename) {
    ;(ctx.deps || (ctx.deps = new Set())).add(scope.filename)
  }
}

function recordResolvedElementDeps(
  ctx: TypeResolveContext,
  { props }: ResolvedElements,
): void {
  for (const key in props) {
    recordScopeDep(ctx, props[key]._ownerScope)
  }
}

/**
 * Resolve arbitrary type node to a list of type elements that can be then
 * mapped to runtime props or emits.
 */
export function resolveTypeElements(
  ctx: TypeResolveContext,
  node: Node & MaybeWithScope & { _resolvedElements?: ResolvedElements },
  scope?: TypeScope,
  typeParameters?: Record<string, Node>,
): ResolvedElements {
  scope = node._ownerScope || scope || ctxToScope(ctx)
  if (typeParameters) {
    scope = createGenericScope(scope, typeParameters)
  }
  const canCache = !scope.isGenericScope
  if (canCache && node._resolvedElements) {
    recordResolvedElementDeps(ctx, node._resolvedElements)
    return node._resolvedElements
  }
  const resolved = innerResolveTypeElements(ctx, node, scope)
  return canCache ? (node._resolvedElements = resolved) : resolved
}

function innerResolveTypeElements(
  ctx: TypeResolveContext,
  node: Node,
  scope: TypeScope,
): ResolvedElements {
  if (hasVueIgnore(node)) {
    if (
      (node.type === 'TSIntersectionType' || node.type === 'TSUnionType') &&
      node.types.length > 1
    ) {
      // Babel attaches comments before the first member to the parent node.
      // Treat them as applying to the first member only.
      return mergeElements(
        [
          { props: {} },
          ...node.types.slice(1).map(t => resolveTypeElements(ctx, t, scope)),
        ],
        node.type,
      )
    }
    return { props: {} }
  }
  switch (node.type) {
    case 'TSTypeLiteral':
      return typeElementsToMap(ctx, node.members, scope)
    case 'TSInterfaceDeclaration':
      return resolveInterfaceMembers(ctx, node, scope)
    case 'TSTypeAliasDeclaration':
    case 'TSTypeAnnotation':
    case 'TSParenthesizedType':
      return resolveTypeElements(ctx, node.typeAnnotation, scope)
    case 'TSFunctionType': {
      return { props: {}, calls: [node] }
    }
    case 'TSUnionType':
    case 'TSIntersectionType':
      return mergeElements(
        node.types.map(t => resolveTypeElements(ctx, t, scope)),
        node.type,
      )
    case 'TSMappedType':
      return resolveMappedType(ctx, node, scope)
    case 'TSIndexedAccessType': {
      const types = resolveIndexType(ctx, node, scope)
      return mergeElements(
        types.map(t => resolveTypeElements(ctx, t, t._ownerScope)),
        'TSUnionType',
      )
    }
    case 'TSExpressionWithTypeArguments': // referenced by interface extends
    case 'TSTypeReference': {
      const typeName = getReferenceName(node)
      if (
        (typeName === 'ExtractPropTypes' ||
          typeName === 'ExtractPublicPropTypes') &&
        node.typeParameters &&
        scope.imports[typeName]?.source === 'vue'
      ) {
        return resolveExtractPropTypes(
          resolveTypeElements(ctx, node.typeParameters.params[0], scope),
          scope,
        )
      }
      const resolved = resolveTypeReference(ctx, node, scope)
      if (resolved) {
        return resolveTypeElements(
          ctx,
          resolved,
          resolved._ownerScope,
          resolveTypeArguments(resolved, node, scope),
        )
      } else {
        if (typeof typeName === 'string') {
          if (
            // @ts-expect-error
            SupportedBuiltinsSet.has(typeName)
          ) {
            return resolveBuiltin(ctx, node, typeName as any, scope)
          } else if (typeName === 'ReturnType' && node.typeParameters) {
            // limited support, only reference types
            const ret = resolveReturnType(
              ctx,
              node.typeParameters.params[0],
              scope,
            )
            if (ret) {
              return resolveTypeElements(ctx, ret, scope)
            }
          }
        }
        return ctx.error(
          `Unresolvable type reference or unsupported built-in utility type`,
          node,
          scope,
        )
      }
    }
    case 'TSImportType': {
      if (
        getId(node.argument) === 'vue' &&
        node.qualifier?.type === 'Identifier' &&
        node.qualifier.name === 'ExtractPropTypes' &&
        node.typeParameters
      ) {
        return resolveExtractPropTypes(
          resolveTypeElements(ctx, node.typeParameters.params[0], scope),
          scope,
        )
      }
      const sourceScope = importSourceToScope(
        ctx,
        node.argument,
        scope,
        node.argument.value,
      )
      const resolved = resolveTypeReference(ctx, node, sourceScope)
      if (resolved) {
        return resolveTypeElements(
          ctx,
          resolved,
          resolved._ownerScope,
          resolveTypeArguments(resolved, node, scope),
        )
      }
      break
    }
    case 'TSTypeQuery':
      {
        const resolved = resolveTypeReference(ctx, node, scope)
        if (resolved) {
          return resolveTypeElements(ctx, resolved, resolved._ownerScope)
        }
      }
      break
  }
  return ctx.error(`Unresolvable type: ${node.type}`, node, scope)
}

function typeElementsToMap(
  ctx: TypeResolveContext,
  elements: TSTypeElement[],
  scope = ctxToScope(ctx),
): ResolvedElements {
  const res: ResolvedElements = { props: {} }
  for (const e of elements) {
    if (e.type === 'TSPropertySignature' || e.type === 'TSMethodSignature') {
      // Generic members must retain the scope of their own instantiation.
      const property = (
        scope.isGenericScope ? { ...e } : e
      ) as ResolvedElements['props'][string]
      property._ownerScope = scope
      const name = getStringLiteralKey(e)
      if (name !== null) {
        res.props[name] = property
      } else {
        ctx.error(
          `Unsupported computed key in type referenced by a macro`,
          e.key,
          scope,
        )
      }
    } else if (e.type === 'TSCallSignatureDeclaration') {
      ;(res.calls || (res.calls = [])).push(e)
    }
  }
  return res
}

function hasVueIgnore(node: Node): boolean {
  return !!(
    node.leadingComments &&
    node.leadingComments.some(c => c.value.includes('@vue-ignore'))
  )
}

function mergeElements(
  maps: ResolvedElements[],
  type: 'TSUnionType' | 'TSIntersectionType',
): ResolvedElements {
  if (maps.length === 1) return maps[0]
  const res: ResolvedElements = { props: {} }
  const { props: baseProps } = res
  const mergedKeys = new Set<string>()
  for (const { props, calls } of maps) {
    for (const key in props) {
      if (!hasOwn(baseProps, key)) {
        baseProps[key] = props[key]
      } else {
        const existing = baseProps[key]
        if (mergedKeys.has(key)) {
          ;(
            existing.typeAnnotation!.typeAnnotation as
              TSUnionType | TSIntersectionType
          ).types.push(props[key] as any)
          existing.optional = existing.optional || props[key].optional
        } else {
          mergedKeys.add(key)
          baseProps[key] = createProperty(
            existing.key,
            {
              type,
              // @ts-expect-error
              types: [existing, props[key]],
            },
            existing._ownerScope,
            existing.optional || props[key].optional,
          )
        }
      }
    }
    if (calls) {
      ;(res.calls || (res.calls = [])).push(...calls)
    }
  }
  return res
}

function createProperty(
  key: Expression,
  typeAnnotation: TSType,
  scope: TypeScope,
  optional: boolean,
): TSPropertySignature & WithScope {
  return {
    type: 'TSPropertySignature',
    key,
    kind: 'get',
    optional,
    typeAnnotation: {
      type: 'TSTypeAnnotation',
      typeAnnotation,
    },
    _ownerScope: scope,
  }
}

function resolveInterfaceMembers(
  ctx: TypeResolveContext,
  node: TSInterfaceDeclaration & MaybeWithScope,
  scope: TypeScope,
): ResolvedElements {
  const base = typeElementsToMap(ctx, node.body.body, scope)
  if (node.extends) {
    for (const ext of node.extends) {
      try {
        const { props, calls } = resolveTypeElements(ctx, ext, scope)
        for (const key in props) {
          if (!hasOwn(base.props, key)) {
            base.props[key] = props[key]
          }
        }
        if (calls) {
          ;(base.calls || (base.calls = [])).push(...calls)
        }
      } catch (e) {
        // when called from inferRuntimeType context, silently ignore extends
        // resolution failure so that properties defined in the interface can
        // still be correctly resolved
        if (!ctx.silentOnExtendsFailure) {
          ctx.error(
            `Failed to resolve extends base type.\nIf this previously worked in 3.2, ` +
              `you can instruct the compiler to ignore this extend by adding ` +
              `/* @vue-ignore */ before it, for example:\n\n` +
              `interface Props extends /* @vue-ignore */ Base {}\n\n` +
              `Note: both in 3.2 or with the ignore, the properties in the base ` +
              `type are treated as fallthrough attrs at runtime.`,
            ext,
            scope,
          )
        }
      }
    }
  }
  return base
}

function resolveTypeArguments(
  decl: ScopeTypeNode,
  node: ReferenceTypes,
  scope: TypeScope,
): Record<string, Node> | undefined {
  if (
    (decl.type !== 'TSTypeAliasDeclaration' &&
      decl.type !== 'TSInterfaceDeclaration') ||
    !decl.typeParameters
  ) {
    return
  }
  const args = node.typeParameters && node.typeParameters.params
  const res: Record<string, Node> = Object.create(null)
  const defaultScope = createGenericScope(decl._ownerScope, res)
  decl.typeParameters.params.forEach((p, i) => {
    const arg = args && args[i]
    if (arg) {
      res[p.name] = { ...arg, _ownerScope: scope } as ScopeTypeNode
    } else if (p.default) {
      res[p.name] = {
        ...p.default,
        _ownerScope: defaultScope,
      } as ScopeTypeNode
    }
  })
  Object.assign(defaultScope.types, res)
  return res
}

function createGenericScope(
  parentScope: TypeScope,
  typeParameters: Record<string, Node>,
): TypeScope {
  const scope = createChildScope(parentScope)
  scope.isGenericScope = true
  Object.assign(scope.types, typeParameters)
  return scope
}

function resolveMappedType(
  ctx: TypeResolveContext,
  node: TSMappedType,
  scope: TypeScope,
): ResolvedElements {
  const res: ResolvedElements = { props: {} }
  const { name, constraint } = node.typeParameter
  let keys: string[]
  if (node.nameType) {
    scope = createGenericScope(scope, {
      [name]: { ...constraint!, _ownerScope: scope } as ScopeTypeNode,
    })
    keys = resolveStringType(ctx, node.nameType, scope)
  } else {
    keys = resolveStringType(ctx, constraint!, scope)
  }
  for (const key of keys) {
    const propertyScope = node.nameType
      ? scope
      : createGenericScope(scope, {
          [name]: {
            type: 'TSLiteralType',
            literal: { type: 'StringLiteral', value: key },
          },
        })
    res.props[key] = createProperty(
      {
        type: 'Identifier',
        name: key,
      },
      node.typeAnnotation!,
      propertyScope,
      !!node.optional,
    )
  }
  return res
}

function resolveIndexType(
  ctx: TypeResolveContext,
  node: TSIndexedAccessType,
  scope: TypeScope,
): (TSType & MaybeWithScope)[] {
  if (node.indexType.type === 'TSNumberKeyword') {
    return resolveArrayElementType(ctx, node.objectType, scope)
  }

  const { indexType, objectType } = node
  const types: TSType[] = []
  let keys: string[]
  let resolved: ResolvedElements
  if (indexType.type === 'TSStringKeyword') {
    resolved = resolveTypeElements(ctx, objectType, scope)
    keys = Object.keys(resolved.props)
  } else {
    keys = resolveStringType(ctx, indexType, scope)
    resolved = resolveTypeElements(ctx, objectType, scope)
  }
  for (const key of keys) {
    const targetType = resolved.props[key]?.typeAnnotation?.typeAnnotation
    if (targetType) {
      const ownerScope = resolved.props[key]._ownerScope
      const type = (
        ownerScope.isGenericScope ? { ...targetType } : targetType
      ) as TSType & MaybeWithScope
      type._ownerScope = ownerScope
      types.push(type)
    }
  }
  return types
}

function resolveArrayElementType(
  ctx: TypeResolveContext,
  node: Node & MaybeWithScope,
  scope: TypeScope,
): (TSType & MaybeWithScope)[] {
  scope = node._ownerScope || scope
  const withScope = (type: TSType): TSType & MaybeWithScope => ({
    ...type,
    _ownerScope: scope,
  })
  // type[]
  if (node.type === 'TSArrayType') {
    return [withScope(node.elementType)]
  }
  // tuple
  if (node.type === 'TSTupleType') {
    return node.elementTypes.map(t =>
      withScope(t.type === 'TSNamedTupleMember' ? t.elementType : t),
    )
  }
  if (node.type === 'TSTypeReference') {
    // Array<type>
    if (getReferenceName(node) === 'Array' && node.typeParameters) {
      return node.typeParameters.params.map(withScope)
    } else {
      const resolved = resolveTypeReference(ctx, node, scope)
      if (resolved) {
        return resolveArrayElementType(ctx, resolved, scope)
      }
    }
  }
  return ctx.error(
    'Failed to resolve element type from target type',
    node,
    scope,
  )
}

function resolveStringType(
  ctx: TypeResolveContext,
  node: Node & MaybeWithScope,
  scope: TypeScope,
): string[] {
  scope = node._ownerScope || scope
  switch (node.type) {
    case 'StringLiteral':
      return [node.value]
    case 'TSLiteralType':
      return resolveStringType(ctx, node.literal, scope)
    case 'TSUnionType':
      return node.types.map(t => resolveStringType(ctx, t, scope)).flat()
    case 'TemplateLiteral': {
      return resolveTemplateKeys(ctx, node, scope)
    }
    case 'TSTypeReference': {
      const resolved = resolveTypeReference(ctx, node, scope)
      if (resolved) {
        return resolveStringType(ctx, resolved, scope)
      }
      if (node.typeName.type === 'Identifier') {
        const name = node.typeName.name
        const getParam = (index = 0) =>
          resolveStringType(ctx, node.typeParameters!.params[index], scope)
        switch (name) {
          case 'Extract':
            return getParam(1)
          case 'Exclude': {
            const excluded = new Set(getParam(1))
            return getParam().filter(s => !excluded.has(s))
          }
          case 'Uppercase':
            return getParam().map(s => s.toUpperCase())
          case 'Lowercase':
            return getParam().map(s => s.toLowerCase())
          case 'Capitalize':
            return getParam().map(capitalize)
          case 'Uncapitalize':
            return getParam().map(s => s[0].toLowerCase() + s.slice(1))
          default:
            ctx.error(
              'Unsupported type when resolving index type',
              node.typeName,
              scope,
            )
        }
      }
    }
  }
  return ctx.error('Failed to resolve index type into finite keys', node, scope)
}

function resolveTemplateKeys(
  ctx: TypeResolveContext,
  node: TemplateLiteral,
  scope: TypeScope,
): string[] {
  if (!node.expressions.length) {
    return [node.quasis[0].value.raw]
  }

  const res: string[] = []
  const e = node.expressions[0]
  const q = node.quasis[0]
  const leading = q ? q.value.raw : ``
  const resolved = resolveStringType(ctx, e, scope)
  const restResolved = resolveTemplateKeys(
    ctx,
    {
      ...node,
      expressions: node.expressions.slice(1),
      quasis: q ? node.quasis.slice(1) : node.quasis,
    },
    scope,
  )

  for (const r of resolved) {
    for (const rr of restResolved) {
      res.push(leading + r + rr)
    }
  }

  return res
}

const SupportedBuiltinsSet = new Set([
  'Partial',
  'Required',
  'Readonly',
  'Pick',
  'Omit',
] as const)

type GetSetType<T> = T extends Set<infer V> ? V : never

function resolveBuiltin(
  ctx: TypeResolveContext,
  node: TSTypeReference | TSExpressionWithTypeArguments,
  name: GetSetType<typeof SupportedBuiltinsSet>,
  scope: TypeScope,
): ResolvedElements {
  const t = resolveTypeElements(ctx, node.typeParameters!.params[0], scope)
  switch (name) {
    case 'Partial': {
      const res: ResolvedElements = { props: {}, calls: t.calls }
      Object.keys(t.props).forEach(key => {
        res.props[key] = { ...t.props[key], optional: true }
      })
      return res
    }
    case 'Required': {
      const res: ResolvedElements = { props: {}, calls: t.calls }
      Object.keys(t.props).forEach(key => {
        res.props[key] = { ...t.props[key], optional: false }
      })
      return res
    }
    case 'Readonly':
      return t
    case 'Pick': {
      const picked = resolveStringType(
        ctx,
        node.typeParameters!.params[1],
        scope,
      )
      const res: ResolvedElements = { props: {}, calls: t.calls }
      for (const key of picked) {
        res.props[key] = t.props[key]
      }
      return res
    }
    case 'Omit':
      const omitted = new Set(
        resolveStringType(ctx, node.typeParameters!.params[1], scope),
      )
      const res: ResolvedElements = { props: {}, calls: t.calls }
      for (const key in t.props) {
        if (!omitted.has(key)) {
          res.props[key] = t.props[key]
        }
      }
      return res
  }
}

type ReferenceTypes =
  TSTypeReference | TSExpressionWithTypeArguments | TSImportType | TSTypeQuery

function resolveTypeReference(
  ctx: TypeResolveContext,
  node: ReferenceTypes & {
    _resolvedReference?: ScopeTypeNode
  },
  scope?: TypeScope,
  name?: string,
  onlyExported = false,
): ScopeTypeNode | undefined {
  const canCache = !scope?.isGenericScope
  if (canCache && node._resolvedReference) {
    recordScopeDep(ctx, node._resolvedReference._ownerScope)
    return node._resolvedReference
  }
  let resolved = innerResolveTypeReference(
    ctx,
    scope || ctxToScope(ctx),
    name || getReferenceName(node),
    node,
    onlyExported,
  )
  if (resolved && resolved._reExport) {
    // follow the re-export with the referencing node, so that its type
    // arguments are applied to the actual declaration
    resolved = resolveTypeFromImport(
      ctx,
      node,
      resolved._reExport,
      resolved._ownerScope,
    )
  }
  return canCache ? (node._resolvedReference = resolved) : resolved
}

function innerResolveTypeReference(
  ctx: TypeResolveContext,
  scope: TypeScope,
  name: string | string[],
  node: ReferenceTypes,
  onlyExported: boolean,
): ScopeTypeNode | undefined {
  if (typeof name === 'string') {
    if (
      scope.isGenericScope &&
      !onlyExported &&
      node.type !== 'TSTypeQuery' &&
      scope.types[name]
    ) {
      return scope.types[name]
    }
    if (scope.imports[name]) {
      return resolveTypeFromImport(ctx, node, name, scope)
    } else {
      const lookupSource =
        node.type === 'TSTypeQuery'
          ? onlyExported
            ? scope.exportedDeclares
            : scope.declares
          : onlyExported
            ? scope.exportedTypes
            : scope.types
      if (lookupSource[name]) {
        return lookupSource[name]
      } else {
        // fallback to global
        const globalScopes = resolveGlobalScope(ctx)
        if (globalScopes) {
          for (const s of globalScopes) {
            const src = node.type === 'TSTypeQuery' ? s.declares : s.types
            if (src[name]) {
              ;(ctx.deps || (ctx.deps = new Set())).add(s.filename)
              const resolved = src[name]
              if (resolved._ownerScope && resolved._ownerScope !== s) {
                ctx.deps.add(resolved._ownerScope.filename)
              }
              return resolved
            }
          }
        }
      }
    }
  } else {
    let ns = innerResolveTypeReference(ctx, scope, name[0], node, onlyExported)
    if (ns) {
      if (ns.type !== 'TSModuleDeclaration') {
        // namespace merged with other types, attached as _ns
        ns = ns._ns
      }
      if (ns) {
        const childScope = moduleDeclToScope(ctx, ns, ns._ownerScope || scope)
        return innerResolveTypeReference(
          ctx,
          childScope,
          name.length > 2 ? name.slice(1) : name[name.length - 1],
          node,
          !ns.declare,
        )
      }
    }
  }
}

function getReferenceName(node: ReferenceTypes): string | string[] {
  const ref =
    node.type === 'TSTypeReference'
      ? node.typeName
      : node.type === 'TSExpressionWithTypeArguments'
        ? node.expression
        : node.type === 'TSImportType'
          ? node.qualifier
          : node.exprName
  if (ref?.type === 'Identifier') {
    return ref.name
  } else if (ref?.type === 'TSQualifiedName') {
    return qualifiedNameToPath(ref)
  } else {
    return 'default'
  }
}

function qualifiedNameToPath(node: Identifier | TSQualifiedName): string[] {
  if (node.type === 'Identifier') {
    return [node.name]
  } else {
    return [...qualifiedNameToPath(node.left), node.right.name]
  }
}

function resolveGlobalScope(ctx: TypeResolveContext): TypeScope[] | undefined {
  if (ctx.options.globalTypeFiles) {
    const fs = resolveFS(ctx)
    if (!fs) {
      throw new Error('[vue/compiler-sfc] globalTypeFiles requires fs access.')
    }
    return ctx.options.globalTypeFiles.map(file =>
      fileToScope(ctx, normalizePath(file), true),
    )
  }
}

let ts: typeof TS | undefined
let loadTS: (() => typeof TS) | undefined
let ts7: TS7 | undefined
let loadTS7: (() => unknown) | undefined

interface TS7 {
  API: typeof TS7API
  serverFS: typeof serverFS
}

/**
 * @private
 */
export function registerTS(
  _loadTS: () => unknown,
  _loadTS7?: () => unknown,
): void {
  // Tools also call registerTS(() => require('typescript')) on this instance;
  // keep the TypeScript 7 loader that vue/compiler-sfc registered.
  if (_loadTS7) loadTS7 = _loadTS7
  loadTS = () => {
    try {
      return _loadTS() as typeof TS
    } catch (err: any) {
      if (
        typeof err.message === 'string' &&
        err.message.includes('Cannot find module')
      ) {
        throw new Error(
          'Failed to load TypeScript, which is required for resolving imported types. ' +
            'Please make sure "TypeScript" is installed as a project dependency.',
        )
      } else {
        throw new Error(
          'Failed to load TypeScript for resolving imported types.',
        )
      }
    }
  }
}

function loadTS7API(): TS7 {
  if (!loadTS7) {
    throw new Error(
      'TypeScript 7 module resolution requires the TypeScript 7.1 sync API, ' +
        'which `vue/compiler-sfc` registers.',
    )
  }
  try {
    return loadTS7() as TS7
  } catch (err: any) {
    const prefix =
      err.code === 'ERR_PACKAGE_PATH_NOT_EXPORTED'
        ? 'TypeScript 7 module resolution requires TypeScript 7.1 or later. '
        : err.code === 'ERR_REQUIRE_ESM'
          ? 'Loading typescript/sync requires Node.js 20.19+ or 22.12+. '
          : ''
    if (prefix) throw new Error(prefix + err.message)
    throw err
  }
}

type FS = NonNullable<SFCScriptCompileOptions['fs']>

const nodeFS: FS | undefined = __CJS__
  ? wrapFS({
      fileExists(file) {
        try {
          return !!nodeFs.statSync(file, { throwIfNoEntry: false })?.isFile()
        } catch {
          return false
        }
      },
      readFile(file) {
        try {
          const buffer = nodeFs.readFileSync(file)
          if (buffer.length >= 2) {
            if (buffer[0] === 0xff && buffer[1] === 0xfe) {
              return buffer.subarray(2).toString('utf16le')
            }
            if (buffer[0] === 0xfe && buffer[1] === 0xff) {
              return buffer.subarray(2).swap16().toString('utf16le')
            }
          }
          const content = buffer.toString('utf8')
          return content.charCodeAt(0) === 0xfeff ? content.slice(1) : content
        } catch {
          return undefined
        }
      },
      realpath(file) {
        try {
          return nodeFs.realpathSync(file)
        } catch {
          return file
        }
      },
    })
  : undefined

function resolveFS(ctx: TypeResolveContext): FS | undefined {
  if (ctx.fs) {
    return ctx.fs
  }
  if (!nodeFS && !ctx.options.fs && !ts && loadTS) {
    ts = loadTS()
  }
  const fs = ctx.options.fs || ts?.sys
  return (ctx.fs = fs ? wrapFS(fs) : nodeFS)
}

function wrapFS(fs: FS): FS {
  return {
    fileExists: file => fs.fileExists(stripVueTs(file)),
    readFile: file => fs.readFile(stripVueTs(file)),
    realpath: fs.realpath,
  }
}

function stripVueTs(file: string): string {
  return file.endsWith('.vue.ts') && !file.endsWith('.d.vue.ts')
    ? file.slice(0, -3)
    : file
}

function resolveTypeFromImport(
  ctx: TypeResolveContext,
  node: ReferenceTypes,
  name: string,
  scope: TypeScope,
): ScopeTypeNode | undefined {
  const { source, imported } = scope.imports[name]
  const sourceScope = importSourceToScope(ctx, node, scope, source)
  return resolveTypeReference(ctx, node, sourceScope, imported, true)
}

function importSourceToScope(
  ctx: TypeResolveContext,
  node: Node,
  scope: TypeScope,
  source: string,
  trackDep = true,
): TypeScope {
  let fs: FS | undefined
  try {
    fs = resolveFS(ctx)
  } catch (err: any) {
    return ctx.error(err.message, node, scope)
  }
  if (!fs) {
    return ctx.error(
      `No fs option provided to \`compileScript\` in non-Node environment. ` +
        `File system access is required for resolving imported types.`,
      node,
      scope,
    )
  }

  let resolved: string | undefined = scope.resolvedImportSources[source]
  if (!resolved) {
    if (source.startsWith('..')) {
      const osSpecificJoinFn = process.platform === 'win32' ? join : joinPaths

      const filename = osSpecificJoinFn(dirname(scope.filename), source)
      resolved = resolveExt(filename, fs)
    } else if (source[0] === '.') {
      // relative import - fast path
      const filename = joinPaths(dirname(scope.filename), source)
      resolved = resolveExt(filename, fs)
    } else {
      // module or aliased import - use full TS resolution, only supported in Node
      if (!__CJS__) {
        return ctx.error(
          `Type import from non-relative sources is not supported in the browser build.`,
          node,
          scope,
        )
      }
      if (!ts) {
        if (loadTS) ts = loadTS()
        if (!ts) {
          return ctx.error(
            `Failed to resolve import source ${JSON.stringify(source)}. ` +
              `TypeScript is required as a peer dep for vue in order ` +
              `to support resolving types from module imports.`,
            node,
            scope,
          )
        }
      }
      resolved =
        typeof ts.resolveModuleName === 'function'
          ? resolveWithTS(scope.filename, source, ts, fs)
          : resolveWithTS7(ctx, node, scope, source, fs)
    }
    if (!resolved && source[0] === '.' && __CJS__) {
      if (!ts) {
        if (loadTS) ts = loadTS()
      }
      if (ts) {
        resolved =
          typeof ts.resolveModuleName === 'function'
            ? resolveWithTS(scope.filename, source, ts, fs)
            : resolveWithTS7(ctx, node, scope, source, fs)
      }
    }
    if (resolved) {
      resolved = scope.resolvedImportSources[source] = normalizePath(resolved)
    }
  }
  if (resolved) {
    // (hmr) register dependency file on ctx
    if (trackDep) {
      ;(ctx.deps || (ctx.deps = new Set())).add(resolved)
    }
    return fileToScope(ctx, resolved)
  } else {
    return ctx.error(
      `Failed to resolve import source ${JSON.stringify(source)}.`,
      node,
      scope,
    )
  }
}

function resolveExt(filename: string, fs: FS) {
  // Keep the import's module kind so we can mirror TS NodeNext fallback order.
  let moduleType: /*cjs*/ 'c' | /*mjs*/ 'm' | /*unknown*/ 'u' = 'u'
  if (filename.endsWith('.mjs')) {
    moduleType = 'm'
  } else if (filename.endsWith('.cjs')) {
    moduleType = 'c'
  }
  // #8339 ts may import .js but we should resolve to corresponding ts or d.ts
  filename = filename.replace(/\.[cm]?jsx?$/, '')
  const tryResolve = (filename: string) => {
    if (fs.fileExists(filename)) return filename
  }
  const resolveTs = () =>
    tryResolve(filename + `.ts`) ||
    tryResolve(filename + `.tsx`) ||
    tryResolve(filename + `.d.ts`)
  const resolveMts = () =>
    tryResolve(filename + `.mts`) || tryResolve(filename + `.d.mts`)
  const resolveCts = () =>
    tryResolve(filename + `.cts`) || tryResolve(filename + `.d.cts`)

  return (
    tryResolve(filename) ||
    // For explicit .mjs/.cjs imports, prefer .mts/.cts declarations first.
    (moduleType === 'm'
      ? resolveMts() || resolveTs()
      : moduleType === 'c'
        ? resolveCts() || resolveTs()
        : resolveTs() || resolveMts() || resolveCts()) ||
    tryResolve(joinPaths(filename, `index.ts`)) ||
    tryResolve(joinPaths(filename, `index.tsx`)) ||
    tryResolve(joinPaths(filename, `index.d.ts`))
  )
}

interface CachedConfig {
  config: TS.ParsedCommandLine
  cache?: TS.ModuleResolutionCache
}

const tsConfigCache = createCache<CachedConfig[]>()
const tsConfigRefMap = new Map<string, string>()

// `loadTSConfig` recurses through project references, so in a workspace where every
// package extends a shared base, that base is re-read and re-parsed once per config the
// traversal reaches - each parse allocating its own fully expanded options. TypeScript
// takes this cache as the 8th argument of `parseJsonConfigFileContent` and shares the
// parsed parents instead.
const extendedConfigCache = new Map<string, TS.ExtendedConfigCacheEntry>()

function resolveWithTS(
  containingFile: string,
  source: string,
  ts: typeof TS,
  fs: FS,
): string | undefined {
  if (!__CJS__) return

  // 1. resolve tsconfig.json
  const configPath = ts.findConfigFile(containingFile, fs.fileExists)
  // 2. load tsconfig.json
  let tsCompilerOptions: TS.CompilerOptions
  let tsResolveCache: TS.ModuleResolutionCache | undefined
  if (configPath) {
    let configs: CachedConfig[]
    const normalizedConfigPath = normalizePath(configPath)
    const cached = tsConfigCache.get(normalizedConfigPath)
    if (!cached) {
      configs = loadTSConfig(configPath, ts, fs).map(config => ({ config }))
      tsConfigCache.set(normalizedConfigPath, configs)
    } else {
      configs = cached
    }
    // ts 5.5+ supports ${configDir} in paths
    const [major, minor] = ts.versionMajorMinor.split('.').map(Number)
    const matchedConfig = matchTSConfig(
      configs,
      containingFile,
      major > 5 || (major === 5 && minor >= 5),
    )
    tsCompilerOptions = matchedConfig.config.options
    tsResolveCache =
      matchedConfig.cache ||
      (matchedConfig.cache = ts.createModuleResolutionCache(
        process.cwd(),
        createGetCanonicalFileName(ts.sys.useCaseSensitiveFileNames),
        tsCompilerOptions,
      ))
  } else {
    tsCompilerOptions = {}
  }

  // 3. resolve
  const res = ts.resolveModuleName(
    source,
    containingFile,
    tsCompilerOptions,
    fs,
    tsResolveCache,
  )

  return resolvedTypeFilename(res.resolvedModule?.resolvedFileName, fs)
}

function resolvedTypeFilename(
  filename: string | undefined,
  fs: FS,
): string | undefined {
  if (filename) {
    filename = stripVueTs(filename)
    return fs.realpath ? fs.realpath(filename) : filename
  }
}

function matchTSConfig<T extends { config: TS.ParsedCommandLine | TS7Config }>(
  configs: T[],
  containingFile: string,
  supportsConfigDir: boolean,
): T {
  if (configs.length === 1) return configs[0]
  const getPattern = (base: string, p: string) =>
    p.startsWith('${configDir}') && supportsConfigDir
      ? normalizePath(p.replace('${configDir}', base))
      : joinPaths(base, p)
  // resolve which config matches the current file
  for (const c of configs) {
    const base = normalizePath(
      dirname(c.config.options.configFilePath as string),
    )
    const included: string[] | undefined = c.config.raw?.include
    const excluded: string[] | undefined = c.config.raw?.exclude
    if (
      (!included && (!base || containingFile.startsWith(base))) ||
      included?.some(p => isMatch(containingFile, getPattern(base, p)))
    ) {
      if (
        excluded &&
        excluded.some(p => isMatch(containingFile, getPattern(base, p)))
      ) {
        continue
      }
      return c
    }
  }
  return configs[configs.length - 1]
}

function findTSConfig7(directory: string): string | undefined {
  for (;;) {
    const configPath = joinPaths(directory, 'tsconfig.json')
    if (nodeFS!.fileExists(configPath)) return configPath
    const parent = normalizePath(dirname(directory))
    if (parent === directory) return
    directory = parent
  }
}

function loadTSConfig7(
  configPath: string,
  api: TS7API,
  visited = new Set<string>(),
): { config: TS7Config }[] {
  const config = api.parseConfigFile(configPath)
  const configs = [{ config }]
  visited.add(configPath)
  for (const ref of config.projectReferences || []) {
    const refPath = normalizePath(
      ref.path.endsWith('.json')
        ? ref.path
        : joinPaths(ref.path, 'tsconfig.json'),
    )
    if (!visited.has(refPath) && nodeFS!.fileExists(refPath)) {
      configs.unshift(...loadTSConfig7(refPath, api, visited))
    }
  }
  return configs
}

interface TS7Session {
  api: TS7API
  projects: ReturnType<typeof createCache<{ config: TS7Config }[]>>
}

let ts7Session: TS7Session | undefined

function createTS7Session(): TS7Session {
  const { API, serverFS } = (ts7 ||= loadTS7API())
  return {
    api: new API({
      fs: {
        directoryExists: serverFS.useOS,
        fileExists: nodeFS!.fileExists,
        readFile: serverFS.useOS,
        // Config selection uses compiler options, references and include/exclude
        // patterns. The expanded file list is unused.
        getAccessibleEntries: () => ({
          files: [],
          directories: [],
          symlinks: undefined,
        }),
        realpath: serverFS.useOS,
        stat: serverFS.useOS,
        writeFile: serverFS.error,
        removeFile: serverFS.error,
      },
    }),
    projects: createCache(),
  }
}

function closeTS7Session(): void {
  const session = ts7Session
  ts7Session = undefined
  session?.api.close()
}

function resolveWithTS7(
  ctx: TypeResolveContext,
  node: Node,
  scope: TypeScope,
  source: string,
  fs: FS,
): string | undefined {
  if (!__CJS__) return
  if (fs !== nodeFS) {
    if (source[0] === '.') return
    return ctx.error(
      'With TypeScript 7, a custom `fs` option supports relative file imports only.',
      node,
      scope,
    )
  }
  if (source[0] === '.' && !ts7) {
    // A relative import that the fast path missed reports "Failed to resolve",
    // not why the sync API failed to load.
    try {
      ts7 = loadTS7API()
    } catch {
      return
    }
  }
  const normalizedFile = normalizePath(resolve(process.cwd(), scope.filename))
  const directory = normalizePath(dirname(normalizedFile))
  const configPath = findTSConfig7(directory)
  try {
    const session = (ts7Session ||= createTS7Session())
    let configs = configPath && session.projects.get(configPath)
    if (configPath && !configs) {
      configs = loadTSConfig7(configPath, session.api)
      session.projects.set(configPath, configs)
    }
    const resolver = session.api.createModuleResolver(
      configs
        ? matchTSConfig(configs, normalizedFile, true).config.options
        : {},
    )
    try {
      return resolvedTypeFilename(
        resolver.resolveModuleName(source, directory).resolvedModule
          ?.resolvedFileName,
        nodeFS!,
      )
    } finally {
      resolver.dispose()
    }
  } catch (err: any) {
    closeTS7Session()
    return ctx.error(err.message, node, scope)
  }
}

function loadTSConfig(
  configPath: string,
  ts: typeof TS,
  fs: FS,
  visited = new Set<string>(),
): TS.ParsedCommandLine[] {
  // The only case where `fs` is NOT `ts.sys` is during tests.
  // `readDirectory` is only used to expand the `include` globs into
  // `config.fileNames`, which is never read here - only `options`,
  // `raw.include` / `raw.exclude` and `projectReferences` are. Stub it out so
  // that loading a config does not synchronously walk the whole workspace.
  const parseConfigHost: TS.ParseConfigHost = {
    ...(__TEST__ ? { ...fs, useCaseSensitiveFileNames: true } : ts.sys),
    readDirectory: () => [],
  }
  const config = ts.parseJsonConfigFileContent(
    ts.readConfigFile(configPath, fs.readFile).config,
    parseConfigHost,
    dirname(configPath),
    undefined,
    configPath,
    undefined,
    undefined,
    extendedConfigCache,
  )
  const res = [config]
  visited.add(configPath)
  if (config.projectReferences) {
    for (const ref of config.projectReferences) {
      const refPath = ts.resolveProjectReferencePath(ref)
      if (visited.has(refPath) || !fs.fileExists(refPath)) {
        continue
      }
      tsConfigRefMap.set(refPath, configPath)
      res.unshift(...loadTSConfig(refPath, ts, fs, visited))
    }
  }
  return res
}

// `recordTypes` records different members onto the TypeScope depending on
// `asGlobal`, so the two contexts must not share a cache entry — otherwise a
// global-scope load can poison a later import-based resolution of the same
// file.
const fileToScopeCache = createCache<TypeScope>()
const fileToGlobalScopeCache = createCache<TypeScope>()

/**
 * @private
 */
export function invalidateTypeCache(filename: string): void {
  filename = normalizePath(filename)
  fileToScopeCache.delete(filename)
  fileToGlobalScopeCache.delete(filename)
  tsConfigCache.delete(filename)
  // A changed config can be extended by any number of others and is cached under its own
  // resolved path, so there is no single entry to drop; clearing is cheap because this
  // only runs when a config file itself changed.
  if (filename.endsWith('.json')) {
    extendedConfigCache.clear()
    tsConfigCache.clear()
    // Closing the TypeScript 7 session drops its parsed configs and the API process's file caches.
    if (__CJS__) {
      closeTS7Session()
    }
  }
  const affectedConfig = tsConfigRefMap.get(filename)
  if (affectedConfig) tsConfigCache.delete(affectedConfig)
}

export function fileToScope(
  ctx: TypeResolveContext,
  filename: string,
  asGlobal = false,
): TypeScope {
  const cache = asGlobal ? fileToGlobalScopeCache : fileToScopeCache
  const cached = cache.get(filename)
  if (cached) {
    return cached
  }
  // fs should be guaranteed to exist here
  const fs = resolveFS(ctx)!
  const source = fs.readFile(filename) || ''
  const body = parseFile(filename, source, fs, ctx.options.babelParserPlugins)
  const scope = new TypeScope(filename, source, 0, recordImports(body))
  recordTypes(ctx, body, scope, asGlobal)
  cache.set(filename, scope)
  return scope
}

function parseFile(
  filename: string,
  content: string,
  fs: FS,
  parserPlugins?: SFCScriptCompileOptions['babelParserPlugins'],
): Statement[] {
  const ext = extname(filename)
  if (
    ext === '.ts' ||
    ext === '.mts' ||
    ext === '.tsx' ||
    ext === '.cts' ||
    ext === '.mtsx'
  ) {
    return babelParse(content, {
      plugins: resolveParserPlugins(
        ext.slice(1),
        parserPlugins,
        /\.d\.[cm]?ts$/.test(filename),
      ),
      sourceType: 'module',
    }).program.body
  }

  // simulate `allowArbitraryExtensions` on TypeScript >= 5.0
  const isUnknownTypeSource = !/\.[cm]?[tj]sx?$/.test(filename)
  const arbitraryTypeSource = `${filename.slice(0, -ext.length)}.d${ext}.ts`
  const hasArbitraryTypeDeclaration =
    isUnknownTypeSource && fs.fileExists(arbitraryTypeSource)
  if (hasArbitraryTypeDeclaration) {
    return babelParse(fs.readFile(arbitraryTypeSource)!, {
      plugins: resolveParserPlugins('ts', parserPlugins, true),
      sourceType: 'module',
    }).program.body
  }

  if (ext === '.vue') {
    const {
      descriptor: { script, scriptSetup },
    } = parse(content)
    if (!script && !scriptSetup) {
      return []
    }

    // ensure the correct offset with original source
    const scriptOffset = script ? script.loc.start.offset : Infinity
    const scriptSetupOffset = scriptSetup
      ? scriptSetup.loc.start.offset
      : Infinity
    const firstBlock = scriptOffset < scriptSetupOffset ? script : scriptSetup
    const secondBlock = scriptOffset < scriptSetupOffset ? scriptSetup : script

    let scriptContent =
      ' '.repeat(Math.min(scriptOffset, scriptSetupOffset)) +
      firstBlock!.content
    if (secondBlock) {
      scriptContent +=
        ' '.repeat(secondBlock.loc.start.offset - script!.loc.end.offset) +
        secondBlock.content
    }
    const lang = script?.lang || scriptSetup?.lang
    return babelParse(scriptContent, {
      plugins: resolveParserPlugins(lang!, parserPlugins),
      sourceType: 'module',
    }).program.body
  }
  return []
}

function ctxToScope(ctx: TypeResolveContext): TypeScope {
  if (ctx.scope) {
    return ctx.scope
  }

  const body =
    'ast' in ctx
      ? ctx.ast
      : ctx.scriptAst
        ? [...ctx.scriptAst.body, ...ctx.scriptSetupAst!.body]
        : ctx.scriptSetupAst!.body

  const scope = new TypeScope(
    ctx.filename,
    ctx.source,
    'startOffset' in ctx ? ctx.startOffset! : 0,
    'userImports' in ctx ? Object.create(ctx.userImports) : recordImports(body),
  )

  recordTypes(ctx, body, scope)

  return (ctx.scope = scope)
}

function moduleDeclToScope(
  ctx: TypeResolveContext,
  node: TSModuleDeclaration & { _resolvedChildScope?: TypeScope },
  parentScope: TypeScope,
): TypeScope {
  if (node._resolvedChildScope) {
    return node._resolvedChildScope
  }

  const scope = createChildScope(parentScope)

  if (node.body.type === 'TSModuleDeclaration') {
    const decl = node.body as TSModuleDeclaration & WithScope
    decl._ownerScope = scope
    const id = getId(decl.id)
    scope.types[id] = scope.exportedTypes[id] = decl
  } else {
    recordTypes(ctx, node.body.body, scope)
  }

  return (node._resolvedChildScope = scope)
}

function createChildScope(parentScope: TypeScope) {
  const scope = new TypeScope(
    parentScope.filename,
    parentScope.source,
    parentScope.offset,
    Object.create(parentScope.imports),
    Object.create(parentScope.types),
    Object.create(parentScope.declares),
  )
  scope.isGenericScope = parentScope.isGenericScope
  return scope
}

const importExportRE = /^Import|^Export/

function recordTypes(
  ctx: TypeResolveContext,
  body: Statement[],
  scope: TypeScope,
  asGlobal = false,
) {
  const { types, declares, exportedTypes, exportedDeclares, imports } = scope
  const isAmbient = asGlobal
    ? !body.some(s => importExportRE.test(s.type))
    : false
  for (const stmt of body) {
    if (asGlobal) {
      if (isAmbient) {
        if ((stmt as any).declare) {
          recordType(stmt, types, declares)
        }
      } else if (stmt.type === 'TSModuleDeclaration' && stmt.global) {
        for (const s of (stmt.body as TSModuleBlock).body) {
          if (s.type === 'ExportNamedDeclaration') {
            if (s.declaration) {
              // Handle export declarations inside declare global
              recordType(s.declaration, types, declares)
            } else if (s.source) {
              // Handle re-exports inside declare global, e.g.
              // `export type { Foo } from './foo'`. Global lookup only checks
              // `types`/`declares`, so resolve the source eagerly.
              const sourceScope = importSourceToScope(
                ctx,
                s.source,
                scope,
                s.source.value,
                false,
              )
              for (const spec of s.specifiers) {
                if (spec.type === 'ExportSpecifier') {
                  const exported = getId(spec.exported)
                  const local = spec.local.name
                  if (sourceScope.exportedTypes[local]) {
                    types[exported] = sourceScope.exportedTypes[local]
                  }
                  if (sourceScope.exportedDeclares[local]) {
                    declares[exported] = sourceScope.exportedDeclares[local]
                  }
                }
              }
            }
          } else if (s.type === 'ExportAllDeclaration' && s.source) {
            // Handle `export * from './foo'` inside declare global
            const sourceScope = importSourceToScope(
              ctx,
              s.source,
              scope,
              s.source.value,
              false,
            )
            Object.assign(types, sourceScope.exportedTypes)
            Object.assign(declares, sourceScope.exportedDeclares)
          } else {
            recordType(s, types, declares)
          }
        }
      }
    } else {
      recordType(stmt, types, declares)
    }
  }
  if (!asGlobal) {
    for (const stmt of body) {
      if (stmt.type === 'ExportNamedDeclaration') {
        if (stmt.declaration) {
          recordType(stmt.declaration, types, declares)
          recordType(stmt.declaration, exportedTypes, exportedDeclares)
        } else {
          for (const spec of stmt.specifiers) {
            if (spec.type === 'ExportSpecifier') {
              const local = spec.local.name
              const exported = getId(spec.exported)
              if (stmt.source) {
                // re-export, register an import + export as a type reference
                imports[exported] = {
                  source: stmt.source.value,
                  imported: local,
                }
                exportedTypes[exported] = {
                  type: 'TSTypeReference',
                  typeName: {
                    type: 'Identifier',
                    name: local,
                  },
                  _ownerScope: scope,
                  _reExport: exported,
                }
              } else if (types[local]) {
                // exporting local defined type
                exportedTypes[exported] = types[local]
              }
            }
          }
        }
      } else if (stmt.type === 'ExportAllDeclaration') {
        const sourceScope = importSourceToScope(
          ctx,
          stmt.source,
          scope,
          stmt.source.value,
        )
        Object.assign(scope.exportedTypes, sourceScope.exportedTypes)
      } else if (stmt.type === 'ExportDefaultDeclaration' && stmt.declaration) {
        if (stmt.declaration.type !== 'Identifier') {
          recordType(stmt.declaration, types, declares, 'default')
          recordType(
            stmt.declaration,
            exportedTypes,
            exportedDeclares,
            'default',
          )
        } else if (types[stmt.declaration.name]) {
          exportedTypes['default'] = types[stmt.declaration.name]
        }
      }
    }
  }
  for (const key of Object.keys(types)) {
    const node = types[key]
    if (!node._ownerScope) node._ownerScope = scope
    if (node._ns && !node._ns._ownerScope) node._ns._ownerScope = scope
  }
  for (const key of Object.keys(declares)) {
    if (!declares[key]._ownerScope) declares[key]._ownerScope = scope
  }
}

function recordType(
  node: Node,
  types: Record<string, Node>,
  declares: Record<string, Node>,
  overwriteId?: string,
) {
  switch (node.type) {
    case 'TSInterfaceDeclaration':
    case 'TSEnumDeclaration':
    case 'TSModuleDeclaration': {
      // Handle `declare global { ... }` blocks by recursively processing their contents
      if (node.type === 'TSModuleDeclaration' && node.global) {
        const body = node.body as TSModuleBlock
        for (const s of body.body) {
          if (s.type === 'ExportNamedDeclaration' && s.declaration) {
            recordType(s.declaration, types, declares)
          } else {
            recordType(s, types, declares)
          }
        }
        break
      }
      const id = overwriteId || getId(node.id)
      let existing = types[id]
      if (existing) {
        if (node.type === 'TSModuleDeclaration') {
          if (existing.type === 'TSModuleDeclaration') {
            mergeNamespaces(existing as typeof node, node)
          } else {
            attachNamespace(existing, node)
          }
          break
        }
        if (existing.type === 'TSModuleDeclaration') {
          // replace and attach namespace
          types[id] = node
          attachNamespace(node, existing)
          break
        }

        if (existing.type !== node.type) {
          // type-level error
          break
        }
        if (node.type === 'TSInterfaceDeclaration') {
          ;(existing as typeof node).body.body.push(...node.body.body)
        } else {
          ;(existing as typeof node).members.push(...node.members)
        }
      } else {
        types[id] = node
      }
      break
    }
    case 'ClassDeclaration':
      if (overwriteId || node.id) types[overwriteId || getId(node.id!)] = node
      break
    case 'TSTypeAliasDeclaration':
      types[node.id.name] = node.typeParameters ? node : node.typeAnnotation
      break
    case 'TSDeclareFunction':
      if (node.id) declares[node.id.name] = node
      break
    case 'VariableDeclaration': {
      if (node.declare) {
        for (const decl of node.declarations) {
          if (decl.id.type === 'Identifier' && decl.id.typeAnnotation) {
            declares[decl.id.name] = (
              decl.id.typeAnnotation as TSTypeAnnotation
            ).typeAnnotation
          }
        }
      }
      break
    }
  }
}

function mergeNamespaces(to: TSModuleDeclaration, from: TSModuleDeclaration) {
  const toBody = to.body
  const fromBody = from.body
  if (toBody.type === 'TSModuleDeclaration') {
    if (fromBody.type === 'TSModuleDeclaration') {
      // both decl
      mergeNamespaces(toBody, fromBody)
    } else {
      // to: decl -> from: block
      fromBody.body.push({
        type: 'ExportNamedDeclaration',
        declaration: toBody,
        exportKind: 'type',
        specifiers: [],
      })
    }
  } else if (fromBody.type === 'TSModuleDeclaration') {
    // to: block <- from: decl
    toBody.body.push({
      type: 'ExportNamedDeclaration',
      declaration: fromBody,
      exportKind: 'type',
      specifiers: [],
    })
  } else {
    // both block
    toBody.body.push(...fromBody.body)
  }
}

function attachNamespace(
  to: Node & { _ns?: TSModuleDeclaration },
  ns: TSModuleDeclaration,
) {
  if (!to._ns) {
    to._ns = ns
  } else {
    mergeNamespaces(to._ns, ns)
  }
}

export function recordImports(body: Statement[]): Record<string, Import> {
  const imports: TypeScope['imports'] = Object.create(null)
  for (const s of body) {
    recordImport(s, imports)
  }
  return imports
}

function recordImport(node: Node, imports: TypeScope['imports']) {
  if (node.type !== 'ImportDeclaration') {
    return
  }
  for (const s of node.specifiers) {
    imports[s.local.name] = {
      imported: getImportedName(s),
      source: node.source.value,
    }
  }
}

export function inferRuntimeType(
  ctx: TypeResolveContext,
  node: Node & MaybeWithScope,
  scope: TypeScope = node._ownerScope || ctxToScope(ctx),
  isKeyOf = false,
  typeParameters?: Record<string, Node>,
): string[] {
  scope = node._ownerScope || scope
  if (typeParameters) {
    scope = createGenericScope(scope, typeParameters)
  }
  if (
    node.leadingComments &&
    node.leadingComments.some(c => c.value.includes('@vue-ignore'))
  ) {
    return [UNKNOWN_TYPE]
  }

  // set flag to silence extends resolution errors in this context
  const prevSilent = ctx.silentOnExtendsFailure
  ctx.silentOnExtendsFailure = true

  try {
    switch (node.type) {
      case 'TSStringKeyword':
        return ['String']
      case 'TSNumberKeyword':
        return ['Number']
      case 'TSBooleanKeyword':
        return ['Boolean']
      case 'TSObjectKeyword':
        return ['Object']
      case 'TSNullKeyword':
        return ['null']
      case 'TSTypeLiteral':
      case 'TSInterfaceDeclaration': {
        // TODO (nice to have) generate runtime property validation
        const types = new Set<string>()
        const members =
          node.type === 'TSTypeLiteral' ? node.members : node.body.body

        for (const m of members) {
          if (isKeyOf) {
            if (
              m.type === 'TSPropertySignature' &&
              m.key.type === 'NumericLiteral'
            ) {
              types.add('Number')
            } else if (m.type === 'TSIndexSignature') {
              const annotation = m.parameters[0].typeAnnotation
              if (annotation && annotation.type !== 'Noop') {
                const type = inferRuntimeType(
                  ctx,
                  annotation.typeAnnotation,
                  scope,
                )[0]
                if (type === UNKNOWN_TYPE) return [UNKNOWN_TYPE]
                types.add(type)
              }
            } else {
              types.add('String')
            }
          } else if (
            m.type === 'TSCallSignatureDeclaration' ||
            m.type === 'TSConstructSignatureDeclaration'
          ) {
            types.add('Function')
          } else {
            types.add('Object')
          }
        }

        // an interface can inherit its runtime type from the types it extends,
        // e.g. `interface Branded extends Symbol {}` is a Symbol at runtime.
        // #15740
        if (
          !isKeyOf &&
          node.type === 'TSInterfaceDeclaration' &&
          node.extends
        ) {
          const inherited = new Set<string>()
          for (const ext of node.extends) {
            for (const t of inferRuntimeType(
              ctx,
              {
                type: 'TSTypeReference',
                typeName: ext.expression,
                typeParameters: ext.typeParameters,
                // keep comments so `/* @vue-ignore */` on a base is respected
                leadingComments: ext.leadingComments,
              } as TSTypeReference,
              scope,
            )) {
              // ignore bases that cannot be inferred, otherwise a single
              // unresolvable base would discard the whole inferred type
              if (t !== UNKNOWN_TYPE) {
                inherited.add(t)
              }
            }
          }
          // for a callable interface, properties inherited from a base
          // describe the function itself and must not widen `Function` to
          // `[Function, Object]`, otherwise a function default would be
          // treated as a factory
          if (types.has('Function') || inherited.has('Function')) {
            inherited.delete('Object')
          }
          for (const t of inherited) {
            types.add(t)
          }
        }

        return types.size
          ? Array.from(types)
          : [isKeyOf ? UNKNOWN_TYPE : 'Object']
      }
      case 'TSPropertySignature':
        if (node.typeAnnotation) {
          return inferRuntimeType(
            ctx,
            node.typeAnnotation.typeAnnotation,
            scope,
          )
        }
        break
      case 'TSMethodSignature':
      case 'TSFunctionType':
        return ['Function']
      case 'TSArrayType':
      case 'TSTupleType':
        // TODO (nice to have) generate runtime element type/length checks
        return ['Array']

      case 'TSLiteralType':
        switch (node.literal.type) {
          case 'StringLiteral':
            return ['String']
          case 'BooleanLiteral':
            return ['Boolean']
          case 'NumericLiteral':
          case 'BigIntLiteral':
            return ['Number']
          default:
            return [UNKNOWN_TYPE]
        }

      case 'TSTypeReference': {
        if (
          !isKeyOf &&
          node.typeName.type === 'Identifier' &&
          !(scope.isGenericScope && scope.types[node.typeName.name])
        ) {
          const imp = scope.imports[node.typeName.name]
          if (
            imp &&
            (imp.source === 'vue' ||
              imp.source === '@vue/reactivity' ||
              imp.source === '@vue/runtime-core' ||
              imp.source === '@vue/runtime-dom')
          ) {
            switch (imp.imported) {
              case 'Ref':
              case 'ShallowRef':
              case 'ComputedRef':
              case 'WritableComputedRef':
                return ['Object']
              case 'MaybeRef':
              case 'MaybeRefOrGetter': {
                const types = new Set<string>(['Object'])
                if (imp.imported === 'MaybeRefOrGetter') {
                  types.add('Function')
                }
                if (node.typeParameters && node.typeParameters.params[0]) {
                  for (const t of inferRuntimeType(
                    ctx,
                    node.typeParameters.params[0],
                    scope,
                  )) {
                    types.add(t)
                  }
                } else {
                  types.add(UNKNOWN_TYPE)
                }
                return Array.from(types)
              }
            }
          }
        }
        // #14729 — if resolution fails (e.g. an unresolvable import), still
        // fall through to the built-in name handling below so that well-known
        // types like Ref/MaybeRef/Promise can be inferred from the name alone.
        let resolved: ScopeTypeNode | undefined
        try {
          resolved = resolveTypeReference(ctx, node, scope)
        } catch {}
        if (resolved) {
          if (resolved.type === 'TSTypeAliasDeclaration') {
            // #13240
            // Special case for function type aliases to ensure correct runtime behavior
            // other type aliases still fallback to unknown as before
            if (resolved.typeAnnotation.type === 'TSFunctionType') {
              return ['Function']
            }

            return inferRuntimeType(
              ctx,
              resolved.typeAnnotation,
              resolved._ownerScope,
              isKeyOf,
              resolveTypeArguments(resolved, node, scope),
            )
          }

          return inferRuntimeType(ctx, resolved, resolved._ownerScope, isKeyOf)
        }
        if (node.typeName.type === 'Identifier') {
          if (isKeyOf) {
            switch (node.typeName.name) {
              case 'String':
              case 'Array':
              case 'ArrayLike':
              case 'Parameters':
              case 'ConstructorParameters':
              case 'ReadonlyArray':
                return ['String', 'Number']

              // TS built-in utility types
              case 'Record':
              case 'Partial':
              case 'Required':
              case 'Readonly':
                if (node.typeParameters && node.typeParameters.params[0]) {
                  return inferRuntimeType(
                    ctx,
                    node.typeParameters.params[0],
                    scope,
                    true,
                  )
                }
                break
              case 'Pick':
              case 'Extract':
                if (node.typeParameters && node.typeParameters.params[1]) {
                  return inferRuntimeType(
                    ctx,
                    node.typeParameters.params[1],
                    scope,
                  )
                }
                break

              case 'Function':
              case 'Object':
              case 'Set':
              case 'Map':
              case 'WeakSet':
              case 'WeakMap':
              case 'Date':
              case 'Promise':
              case 'Error':
              case 'Uppercase':
              case 'Lowercase':
              case 'Capitalize':
              case 'Uncapitalize':
              case 'ReadonlyMap':
              case 'ReadonlySet':
                return ['String']
            }
          } else {
            switch (node.typeName.name) {
              case 'Array':
              case 'Function':
              case 'Object':
              case 'Set':
              case 'Map':
              case 'WeakSet':
              case 'WeakMap':
              case 'Date':
              case 'Promise':
              case 'Error':
              case 'Symbol':
                return [node.typeName.name]

              // TS built-in utility types
              // https://www.typescriptlang.org/docs/handbook/utility-types.html
              case 'Partial':
              case 'Required':
              case 'Readonly':
              case 'Record':
              case 'Pick':
              case 'Omit':
              case 'InstanceType':
                return ['Object']

              case 'Uppercase':
              case 'Lowercase':
              case 'Capitalize':
              case 'Uncapitalize':
                return ['String']

              case 'Parameters':
              case 'ConstructorParameters':
              case 'ReadonlyArray':
                return ['Array']

              case 'ReadonlyMap':
                return ['Map']
              case 'ReadonlySet':
                return ['Set']

              // Vue ref wrapper types — handled here so that runtime type
              // inference still works when `vue` types cannot be resolved
              // (e.g. consumed as built artifacts in another package). #14729
              case 'Ref':
              case 'ShallowRef':
              case 'ComputedRef':
              case 'WritableComputedRef':
                return ['Object']
              case 'MaybeRef':
              case 'MaybeRefOrGetter': {
                const types = new Set<string>(['Object'])
                if (node.typeName.name === 'MaybeRefOrGetter') {
                  types.add('Function')
                }
                if (node.typeParameters && node.typeParameters.params[0]) {
                  for (const t of inferRuntimeType(
                    ctx,
                    node.typeParameters.params[0],
                    scope,
                  )) {
                    types.add(t)
                  }
                }
                return Array.from(types)
              }

              case 'NonNullable':
                if (node.typeParameters && node.typeParameters.params[0]) {
                  return inferRuntimeType(
                    ctx,
                    node.typeParameters.params[0],
                    scope,
                  ).filter(t => t !== 'null')
                }
                break
              case 'Extract':
                if (node.typeParameters && node.typeParameters.params[1]) {
                  return inferRuntimeType(
                    ctx,
                    node.typeParameters.params[1],
                    scope,
                  )
                }
                break
              case 'Exclude':
              case 'OmitThisParameter':
                if (node.typeParameters && node.typeParameters.params[0]) {
                  return inferRuntimeType(
                    ctx,
                    node.typeParameters.params[0],
                    scope,
                  )
                }
                break
            }
          }
        }
        // cannot infer, fallback to UNKNOWN: ThisParameterType
        break
      }

      case 'TSParenthesizedType':
        return inferRuntimeType(ctx, node.typeAnnotation, scope, isKeyOf)

      case 'TSUnionType':
        return flattenTypes(ctx, node.types, scope, isKeyOf)
      case 'TSIntersectionType': {
        return flattenTypes(ctx, node.types, scope, isKeyOf).filter(
          t => t !== UNKNOWN_TYPE,
        )
      }
      case 'TSMappedType': {
        // only support { [K in keyof T]: T[K] }
        const { typeAnnotation, typeParameter } = node
        if (
          typeAnnotation &&
          typeAnnotation.type === 'TSIndexedAccessType' &&
          typeParameter &&
          typeParameter.constraint &&
          scope.isGenericScope
        ) {
          const constraint = typeParameter.constraint
          if (
            constraint.type === 'TSTypeOperator' &&
            constraint.operator === 'keyof' &&
            constraint.typeAnnotation &&
            constraint.typeAnnotation.type === 'TSTypeReference' &&
            constraint.typeAnnotation.typeName.type === 'Identifier'
          ) {
            const typeName = constraint.typeAnnotation.typeName.name
            const index = typeAnnotation.indexType
            const obj = typeAnnotation.objectType
            if (
              obj &&
              obj.type === 'TSTypeReference' &&
              obj.typeName.type === 'Identifier' &&
              obj.typeName.name === typeName &&
              index &&
              index.type === 'TSTypeReference' &&
              index.typeName.type === 'Identifier' &&
              index.typeName.name === typeParameter.name
            ) {
              const targetType = scope.types[typeName]
              if (targetType) {
                return inferRuntimeType(ctx, targetType, scope)
              }
            }
          }
        }

        return [UNKNOWN_TYPE]
      }

      case 'TSEnumDeclaration':
        return inferEnumType(node)

      case 'TSSymbolKeyword':
        return ['Symbol']

      case 'TSIndexedAccessType': {
        const types = resolveIndexType(ctx, node, scope)
        return flattenTypes(ctx, types, scope, isKeyOf)
      }

      case 'ClassDeclaration':
        return ['Object']

      case 'TSImportType': {
        const sourceScope = importSourceToScope(
          ctx,
          node.argument,
          scope,
          node.argument.value,
        )
        const resolved = resolveTypeReference(ctx, node, sourceScope)
        if (resolved) {
          if (resolved.type === 'TSTypeAliasDeclaration') {
            return inferRuntimeType(
              ctx,
              resolved.typeAnnotation,
              resolved._ownerScope,
              isKeyOf,
              resolveTypeArguments(resolved, node, scope),
            )
          }
          return inferRuntimeType(ctx, resolved, resolved._ownerScope)
        }
        break
      }

      case 'TSTypeQuery': {
        const id = node.exprName
        if (id.type === 'Identifier') {
          // typeof only support identifier in local scope
          const matched = scope.declares[id.name]
          if (matched) {
            return inferRuntimeType(ctx, matched, matched._ownerScope, isKeyOf)
          }
        }
        break
      }

      // e.g. readonly
      case 'TSTypeOperator': {
        return inferRuntimeType(
          ctx,
          node.typeAnnotation,
          scope,
          node.operator === 'keyof',
        )
      }

      case 'TSAnyKeyword': {
        if (isKeyOf) {
          return ['String', 'Number', 'Symbol']
        }
        break
      }
    }
  } catch (e) {
    // always soft fail on failed runtime type inference
  } finally {
    ctx.silentOnExtendsFailure = prevSilent
  }
  return [UNKNOWN_TYPE] // no runtime check
}

function flattenTypes(
  ctx: TypeResolveContext,
  types: TSType[],
  scope: TypeScope,
  isKeyOf: boolean = false,
): string[] {
  if (types.length === 1) {
    return inferRuntimeType(
      ctx,
      types[0],
      (types[0] as MaybeWithScope)._ownerScope || scope,
      isKeyOf,
    )
  }
  const res = new Set<string>()
  for (let i = 0; i < types.length; i++) {
    const t = types[i]
    if (!hasVueIgnore(t)) {
      switch (t.type) {
        case 'TSLiteralType':
          switch (t.literal.type) {
            case 'StringLiteral':
              res.add('String')
              continue
            case 'BooleanLiteral':
              res.add('Boolean')
              continue
            case 'NumericLiteral':
            case 'BigIntLiteral':
              res.add('Number')
              continue
            default:
              res.add(UNKNOWN_TYPE)
              continue
          }
        case 'TSStringKeyword':
          res.add('String')
          continue
        case 'TSNumberKeyword':
          res.add('Number')
          continue
        case 'TSBooleanKeyword':
          res.add('Boolean')
          continue
        case 'TSObjectKeyword':
          res.add('Object')
          continue
        case 'TSNullKeyword':
          res.add('null')
          continue
        case 'TSSymbolKeyword':
          res.add('Symbol')
          continue
        case 'TSUndefinedKeyword':
        case 'TSVoidKeyword':
        case 'TSNeverKeyword':
        case 'TSUnknownKeyword':
          res.add(UNKNOWN_TYPE)
          continue
      }
    }
    const inferred = inferRuntimeType(
      ctx,
      t,
      (t as MaybeWithScope)._ownerScope || scope,
      isKeyOf,
    )
    for (let j = 0; j < inferred.length; j++) {
      res.add(inferred[j])
    }
  }
  return Array.from(res)
}

function inferEnumType(node: TSEnumDeclaration): string[] {
  const types = new Set<string>()
  for (const m of node.members) {
    if (m.initializer) {
      switch (m.initializer.type) {
        case 'StringLiteral':
          types.add('String')
          break
        case 'NumericLiteral':
          types.add('Number')
          break
      }
    }
  }
  return types.size ? [...types] : ['Number']
}

/**
 * support for the `ExtractPropTypes` helper - it's non-exhaustive, mostly
 * tailored towards popular component libs like element-plus and antd-vue.
 */
function resolveExtractPropTypes(
  { props }: ResolvedElements,
  scope: TypeScope,
): ResolvedElements {
  const res: ResolvedElements = { props: {} }
  for (const key in props) {
    const raw = props[key]
    res.props[key] = reverseInferType(
      raw.key,
      raw.typeAnnotation!.typeAnnotation,
      scope,
    )
  }
  return res
}

function reverseInferType(
  key: Expression,
  node: TSType,
  scope: TypeScope,
  optional = true,
  checkObjectSyntax = true,
): TSPropertySignature & WithScope {
  if (checkObjectSyntax && node.type === 'TSTypeLiteral') {
    // check { type: xxx }
    const typeType = findStaticPropertyType(node, 'type')
    if (typeType) {
      const requiredType = findStaticPropertyType(node, 'required')
      const optional =
        requiredType &&
        requiredType.type === 'TSLiteralType' &&
        requiredType.literal.type === 'BooleanLiteral'
          ? !requiredType.literal.value
          : true
      return reverseInferType(key, typeType, scope, optional, false)
    }
  } else if (
    node.type === 'TSTypeReference' &&
    node.typeName.type === 'Identifier'
  ) {
    if (node.typeName.name.endsWith('Constructor')) {
      return createProperty(
        key,
        ctorToType(node.typeName.name),
        scope,
        optional,
      )
    } else if (node.typeName.name === 'PropType' && node.typeParameters) {
      // PropType<{}>
      return createProperty(key, node.typeParameters.params[0], scope, optional)
    }
  }
  if (
    (node.type === 'TSTypeReference' || node.type === 'TSImportType') &&
    node.typeParameters
  ) {
    // try if we can catch Foo.Bar<XXXConstructor>
    for (const t of node.typeParameters.params) {
      const inferred = reverseInferType(key, t, scope, optional)
      if (inferred) return inferred
    }
  }
  return createProperty(key, { type: `TSNullKeyword` }, scope, optional)
}

function ctorToType(ctorType: string): TSType {
  const ctor = ctorType.slice(0, -11)
  switch (ctor) {
    case 'String':
    case 'Number':
    case 'Boolean':
      return { type: `TS${ctor}Keyword` }
    case 'Array':
    case 'Function':
    case 'Object':
    case 'Set':
    case 'Map':
    case 'WeakSet':
    case 'WeakMap':
    case 'Date':
    case 'Promise':
      return {
        type: 'TSTypeReference',
        typeName: { type: 'Identifier', name: ctor },
      }
  }
  // fallback to null
  return { type: `TSNullKeyword` }
}

function findStaticPropertyType(node: TSTypeLiteral, key: string) {
  const prop = node.members.find(
    m =>
      m.type === 'TSPropertySignature' &&
      getStringLiteralKey(m) === key &&
      m.typeAnnotation,
  )
  return prop && prop.typeAnnotation!.typeAnnotation
}

function resolveReturnType(
  ctx: TypeResolveContext,
  arg: Node,
  scope: TypeScope,
) {
  let resolved: Node | undefined = arg
  if (
    arg.type === 'TSTypeReference' ||
    arg.type === 'TSTypeQuery' ||
    arg.type === 'TSImportType'
  ) {
    resolved = resolveTypeReference(ctx, arg, scope)
  }
  if (!resolved) return
  if (resolved.type === 'TSFunctionType') {
    return resolved.typeAnnotation?.typeAnnotation
  }
  if (resolved.type === 'TSDeclareFunction') {
    return resolved.returnType
  }
}

export function resolveUnionType(
  ctx: TypeResolveContext,
  node: Node & MaybeWithScope & { _resolvedElements?: ResolvedElements },
  scope?: TypeScope,
): Node[] {
  if (node.type === 'TSTypeReference') {
    const resolved = resolveTypeReference(ctx, node, scope)
    if (resolved) node = resolved
  }

  let types: Node[]
  if (node.type === 'TSUnionType') {
    types = node.types.flatMap(node => resolveUnionType(ctx, node, scope))
  } else {
    types = [node]
  }

  return types
}
