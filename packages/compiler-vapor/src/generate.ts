import type {
  CodegenOptions as BaseCodegenOptions,
  BaseCodegenResult,
  SimpleExpressionNode,
} from '@vue/compiler-dom'
import type {
  BlockIRNode,
  CoreHelper,
  IRProp,
  RootIRNode,
  SetEventIRNode,
  VaporHelper,
} from './ir'
import { extend, remove } from '@vue/shared'
import { genBlockContent, genRootAssets } from './generators/block'
import { genTemplates } from './generators/template'
import {
  type CodeFragment,
  INDENT_END,
  INDENT_START,
  LF,
  NEWLINE,
  buildCodeFragment,
  codeFragmentToString,
} from './generators/utils'
import { setTemplateRefIdent } from './generators/templateRef'
import { buildNextIdMap, getNextId } from './transform'

export type CodegenOptions = Omit<BaseCodegenOptions, 'optimizeImports'>

const helperNameAliases: Record<string, string> = {
  withVaporKeys: 'withKeys',
  withVaporModifiers: 'withModifiers',
}

export class CodegenContext {
  options: Required<CodegenOptions>

  bindingNames: Set<string>

  helpers: Map<string, string> = new Map()
  helperAliases: Set<string> = new Set()
  // handlers declared ahead of their render effect, see genHoistedHandlers
  hoistedHandlers: Map<IRProp | SetEventIRNode, string> = new Map()

  needsTemplateRefSetter: boolean = false
  eventOwnerIdent?: string
  inSlotBlock: boolean = false

  getEventOwnerIdent(): string {
    return (
      this.eventOwnerIdent ||
      (this.eventOwnerIdent = this.getUniqueLocalName('_evtOwner'))
    )
  }

  helper = (name: CoreHelper | VaporHelper): string => {
    if (this.helpers.has(name)) {
      return this.helpers.get(name)!
    }

    const base = `_${helperNameAliases[name] || name}`
    const alias = this.findAvailableName(base, this.generatedLocalNames)
    this.helpers.set(name, alias)
    this.helperAliases.add(alias)
    return alias
  }

  delegates: Set<string> = new Set<string>()
  // hoisted static key lists of setDynamicProps, keyed by their JSON
  dynamicPropNames: Map<string, string> = new Map()
  // hoisted module-level constant declarations (static if renderers, long
  // branch bitmasks), keyed by RHS expression
  hoistedDecls: Map<string, string> = new Map()

  hoistDecl(prefix: string, expr: string): string {
    let name = this.hoistedDecls.get(expr)
    if (!name) {
      name = this.getUniqueLocalName(prefix)
      this.hoistedDecls.set(expr, name)
    }
    return name
  }

  singleUseAssetComponentNames?: Set<string>

  identifiers: Record<string, (string | SimpleExpressionNode)[]> =
    Object.create(null)

  // Active v-for loop ref variables (e.g. `_for_item0` -> preferred local `_row`)
  loopRefs: Map<string, string> = new Map()
  // Active loop ref value caches inside the current props factory body
  loopRefCache?: Map<string, string>

  withLoopRefCache<T>(cache: Map<string, string> | undefined, fn: () => T): T {
    const prev = this.loopRefCache
    this.loopRefCache = cache
    try {
      return fn()
    } finally {
      this.loopRefCache = prev
    }
  }

  expressionReplacements: Map<SimpleExpressionNode, SimpleExpressionNode>[] = []

  withExpressionReplacements<T>(
    map: Map<SimpleExpressionNode, SimpleExpressionNode>,
    fn: () => T,
  ): T {
    if (map.size === 0) return fn()
    this.expressionReplacements.unshift(map)
    try {
      return fn()
    } finally {
      remove(this.expressionReplacements, map)
    }
  }

  getExpressionReplacement(node: SimpleExpressionNode): SimpleExpressionNode {
    for (const map of this.expressionReplacements) {
      const replacement = map.get(node)
      if (replacement) return replacement
    }
    return node
  }

  block: BlockIRNode
  withId<T>(
    fn: () => T,
    map: Record<string, string | SimpleExpressionNode | null>,
  ): T {
    const { identifiers } = this
    const ids = Object.keys(map)

    for (const id of ids) {
      identifiers[id] ||= []
      identifiers[id].unshift(map[id] || id)
    }

    const ret = fn()
    // scopes nest, so the entries added above are still at the front
    for (const id of ids) identifiers[id].shift()

    return ret
  }

  enterBlock(block: BlockIRNode) {
    const parent = this.block
    this.block = block
    return (): BlockIRNode => (this.block = parent)
  }

  enterSlotBlock() {
    const parent = this.inSlotBlock
    this.inSlotBlock = true
    return (): boolean => (this.inSlotBlock = parent)
  }

  scopeLevel: number = 0
  enterScope(): [level: number, exit: () => number] {
    return [this.scopeLevel++, () => this.scopeLevel--] as const
  }

  private templateVars: Map<number, string> = new Map()
  private nextIdMap: Map<string, Map<number, number>> = new Map()
  private lastIdMap: Map<string, number> = new Map()
  private generatedLocalNames: Set<string> = new Set()

  getUniqueLocalName(
    base: string,
    scopeNames: Set<string> = this.generatedLocalNames,
  ): string {
    const name = this.findAvailableName(base, scopeNames)
    scopeNames.add(name)
    this.generatedLocalNames.add(name)
    return name
  }

  private isNameAvailable(name: string, reservedNames: Set<string>): boolean {
    // render function params and root-scoped template ref setter
    if (
      name === '_ctx' ||
      name === '__props' ||
      name === '$setup' ||
      name === setTemplateRefIdent
    ) {
      return false
    }
    if (this.bindingNames.has(name) || reservedNames.has(name)) return false
    if (this.identifiers[name]?.length) return false
    return !this.helperAliases.has(name)
  }

  private findAvailableName(base: string, reservedNames: Set<string>): string {
    if (this.isNameAvailable(base, reservedNames)) return base

    const map = this.nextIdMap.get(base)
    let next = 1
    while (true) {
      const id = getNextId(map, next)
      const name = `${base}${id}`
      if (this.isNameAvailable(name, reservedNames)) return name
      next = id + 1
    }
  }

  private lastTIndex: number = -1

  tName(i: number): string {
    let name = this.templateVars.get(i)
    if (name) return name

    const map = this.nextIdMap.get('t')
    let lastId = this.lastIdMap.get('t') || -1
    for (let j = this.lastTIndex + 1; j <= i; j++) {
      this.templateVars.set(
        j,
        (name = `t${(lastId = getNextId(map, Math.max(j, lastId + 1)))}`),
      )
    }
    this.lastIdMap.set('t', lastId)
    this.lastTIndex = i
    return name!
  }

  pName(i: number): string {
    return this.idName('p', i)
  }

  kName(i: number): string {
    return this.idName('k', i)
  }

  private idName(prefix: string, i: number): string {
    const map = this.nextIdMap.get(prefix)
    let lastId = this.lastIdMap.get(prefix) || -1
    this.lastIdMap.set(
      prefix,
      (lastId = getNextId(map, Math.max(i, lastId + 1))),
    )
    return `${prefix}${lastId}`
  }

  constructor(
    public ir: RootIRNode,
    options: CodegenOptions,
  ) {
    const defaultOptions: Required<CodegenOptions> = {
      mode: 'module',
      prefixIdentifiers: true,
      sourceMap: false,
      isProd: false,
      filename: `template.vue.html`,
      scopeId: null,
      runtimeGlobalName: `Vue`,
      runtimeModuleName: `vue`,
      ssrRuntimeModuleName: 'vue/server-renderer',
      ssr: false,
      isTS: false,
      inSSR: false,
      inline: false,
      bindingMetadata: {},
      expressionPlugins: [],
    }
    this.options = extend(defaultOptions, options)
    this.block = ir.block
    this.bindingNames = ir.reservedNames.names
    for (const [prefix, nums] of ir.reservedNames.ids) {
      this.nextIdMap.set(prefix, buildNextIdMap(nums))
    }
  }
}

export interface VaporCodegenResult extends BaseCodegenResult {
  ast: RootIRNode
  helpers: Set<string>
}

// IR -> JS codegen
export function generate(
  ir: RootIRNode,
  options: CodegenOptions = {},
): VaporCodegenResult {
  const [frag, push] = buildCodeFragment()
  const context = new CodegenContext(ir, options)
  const { inline, bindingMetadata } = options
  const functionName = 'render'

  const args = ['_ctx']
  if (bindingMetadata && !inline) {
    // binding optimization args
    args.push('$props', '$emit', '$attrs', '$slots', '$setup')
  }
  const signature = (options.isTS ? args.map(arg => `${arg}: any`) : args).join(
    ', ',
  )

  if (!inline) {
    push(NEWLINE, `export function ${functionName}(${signature}) {`)
  }

  push(INDENT_START)
  // Pre-register to keep fallback template-ref helper ordering stable; remove it
  // below when all refs lower to binding helpers.
  const templateRefSetterHelper = ir.hasTemplateRef
    ? context.helper('createTemplateRefSetter')
    : undefined
  const assets = genRootAssets(context)
  const body = genBlockContent(ir.block, context)
  if (context.needsTemplateRefSetter) {
    push(NEWLINE, `const ${setTemplateRefIdent} = ${templateRefSetterHelper}()`)
  } else if (templateRefSetterHelper) {
    context.helpers.delete('createTemplateRefSetter')
    context.helperAliases.delete(templateRefSetterHelper)
  }
  if (context.eventOwnerIdent) {
    push(
      NEWLINE,
      `const ${context.eventOwnerIdent} = ${context.helper('getEventOwner')}()`,
    )
  }
  push(assets, body)
  push(INDENT_END, NEWLINE)

  if (!inline) {
    push('}')
  }

  const delegates = genDelegates(context)
  const scopeId = options.scopeId
    ? `${context.helper('enableScopeId')}()\n`
    : ''
  const templates = genTemplates(ir.template.entries, context)
  const imports = genHelperImports(context) + genAssetImports(context)
  const preamble =
    imports +
    templates +
    genDynamicPropNames(context) +
    genHoistedDecls(context) +
    delegates +
    scopeId

  if (!inline) {
    let newlineCount = 0
    for (
      let i = preamble.indexOf('\n');
      i !== -1;
      i = preamble.indexOf('\n', i + 1)
    ) {
      newlineCount++
    }
    if (newlineCount) {
      frag.unshift(...new Array<CodeFragment>(newlineCount).fill(LF))
    }
  }

  let [code, map] = codeFragmentToString(frag, context)
  if (!inline) {
    code = preamble + code
  }

  return {
    code,
    ast: ir,
    preamble,
    map: map && map.toJSON(),
    helpers: new Set<string>(Array.from(context.helpers.keys())),
  }
}

function genDynamicPropNames({ dynamicPropNames }: CodegenContext) {
  let code = ''
  for (const [json, id] of dynamicPropNames) {
    code += `const ${id} = ${json}\n`
  }
  return code
}

function genHoistedDecls({ hoistedDecls }: CodegenContext) {
  let code = ''
  for (const [expr, id] of hoistedDecls) {
    code += `const ${id} = ${expr}\n`
  }
  return code
}

function genDelegates({ delegates, helper }: CodegenContext) {
  return delegates.size
    ? `${helper('delegateEvents')}(${Array.from(delegates)
        .map(v => `"${v}"`)
        .join(', ')})\n`
    : ''
}

function genHelperImports({ helpers, options }: CodegenContext) {
  let imports = ''
  if (helpers.size) {
    imports += `import { ${Array.from(helpers)
      .map(([h, alias]) => `${h} as ${alias}`)
      .join(', ')} } from '${options.runtimeModuleName}';\n`
  }
  return imports
}

function genAssetImports({ ir }: CodegenContext) {
  const assetImports = ir.node.imports
  let imports = ''
  for (const assetImport of assetImports) {
    const exp = assetImport.exp
    const name = exp.content
    imports += `import ${name} from '${assetImport.path}';\n`
  }
  return imports
}
