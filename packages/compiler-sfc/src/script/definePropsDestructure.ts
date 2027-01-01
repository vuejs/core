import type {
  BlockStatement,
  Expression,
  Identifier,
  Node,
  ObjectPattern,
  Program,
  StaticBlock,
  SwitchCase,
  VariableDeclaration,
} from '@babel/types'
import { walk } from 'estree-walker'
import {
  BindingTypes,
  TS_NODE_TYPES,
  extractIdentifiers,
  isFunctionType,
  isInDestructureAssignment,
  isReferencedIdentifier,
  isStaticProperty,
  unwrapTSNode,
  walkFunctionParams,
} from '@vue/compiler-dom'
import { genPropsAccessExp } from '@vue/shared'
import { isCallOf, resolveObjectKey } from './utils'
import type { ScriptCompileContext } from './context'
import { DEFINE_PROPS } from './defineProps'
import { DEFINE_MODEL } from './defineModel'

export function processPropsDestructure(
  ctx: ScriptCompileContext,
  declId: ObjectPattern,
): void {
  if (ctx.options.propsDestructure === 'error') {
    ctx.error(`Props destructure is explicitly prohibited via config.`, declId)
  } else if (ctx.options.propsDestructure === false) {
    return
  }

  ctx.propsDestructureDecl = declId

  const registerBinding = (
    key: string,
    local: string,
    defaultValue?: Expression,
  ) => {
    ctx.propsDestructuredBindings[key] = { local, default: defaultValue }
    if (local !== key) {
      ctx.bindingMetadata[local] = BindingTypes.PROPS_ALIASED
      ;(
        ctx.bindingMetadata.__propsAliases ||
        (ctx.bindingMetadata.__propsAliases = {})
      )[local] = key
    }
  }

  for (const prop of declId.properties) {
    if (prop.type === 'ObjectProperty') {
      const propKey = resolveObjectKey(prop.key, prop.computed)

      if (!propKey) {
        ctx.error(
          `${DEFINE_PROPS}() destructure cannot use computed key.`,
          prop.key,
        )
      }

      if (prop.value.type === 'AssignmentPattern') {
        // default value { foo = 123 }
        const { left, right } = prop.value
        if (left.type !== 'Identifier') {
          ctx.error(
            `${DEFINE_PROPS}() destructure does not support nested patterns.`,
            left,
          )
        }
        registerBinding(propKey, left.name, right)
      } else if (prop.value.type === 'Identifier') {
        // simple destructure
        registerBinding(propKey, prop.value.name)
      } else {
        ctx.error(
          `${DEFINE_PROPS}() destructure does not support nested patterns.`,
          prop.value,
        )
      }
    } else {
      // rest spread
      ctx.propsDestructureRestId = (prop.argument as Identifier).name
      // register binding
      ctx.bindingMetadata[ctx.propsDestructureRestId] =
        BindingTypes.SETUP_REACTIVE_CONST
    }
  }
}

/**
 * true -> prop binding
 * false -> local binding
 */
type Scope = Record<string, boolean>

export function transformDestructuredProps(
  ctx: ScriptCompileContext,
  vueImportAliases: Record<string, string>,
): void {
  if (ctx.options.propsDestructure === false) {
    return
  }

  const rootScope: Scope = Object.create(null)
  const scopeStack: Scope[] = [rootScope]
  const functionScopeStack: Scope[] = [rootScope]
  let currentScope: Scope = rootScope
  const excludedIds = new WeakSet<Identifier>()
  const parentStack: Node[] = []
  const propsLocalToPublicMap: Record<string, string> = Object.create(null)
  const modelOptionNodes = new Set<Node>()
  let currentModelOption: Node | null = null

  for (const key in ctx.propsDestructuredBindings) {
    const { local } = ctx.propsDestructuredBindings[key]
    rootScope[local] = true
    propsLocalToPublicMap[local] = key
  }

  for (const { runtimeOptionNodes } of Object.values(ctx.modelDecls)) {
    for (const node of runtimeOptionNodes) {
      modelOptionNodes.add(node)
    }
  }

  function pushScope(isFunctionScope = false) {
    const scope = (currentScope = Object.create(currentScope))
    scopeStack.push(scope)
    if (isFunctionScope) {
      functionScopeStack.push(scope)
    }
  }

  function popScope(isFunctionScope = false) {
    scopeStack.pop()
    if (isFunctionScope) {
      functionScopeStack.pop()
    }
    currentScope = scopeStack[scopeStack.length - 1] || null
  }

  function registerLocalBinding(id: Identifier, scope = currentScope) {
    excludedIds.add(id)
    if (scope) {
      scope[id.name] = false
    } else {
      ctx.error(
        'registerBinding called without active scope, something is wrong.',
        id,
      )
    }
  }

  function walkScope(
    node: Program | BlockStatement | StaticBlock | SwitchCase,
    isRoot = false,
  ) {
    const body = node.type === 'SwitchCase' ? node.consequent : node.body
    for (const stmt of body) {
      if (stmt.type === 'VariableDeclaration') {
        walkVariableDeclaration(stmt, isRoot)
      } else if (
        stmt.type === 'FunctionDeclaration' ||
        stmt.type === 'ClassDeclaration'
      ) {
        if (stmt.declare || !stmt.id) continue
        registerLocalBinding(stmt.id)
      } else if (
        stmt.type === 'ExportNamedDeclaration' &&
        stmt.declaration &&
        stmt.declaration.type === 'VariableDeclaration'
      ) {
        walkVariableDeclaration(stmt.declaration, isRoot)
      } else if (
        stmt.type === 'LabeledStatement' &&
        stmt.body.type === 'VariableDeclaration'
      ) {
        walkVariableDeclaration(stmt.body, isRoot)
      }
    }
  }

  function walkVariableDeclaration(
    stmt: VariableDeclaration,
    isRoot = false,
    scope = stmt.kind === 'var'
      ? functionScopeStack[functionScopeStack.length - 1]
      : currentScope,
  ) {
    if (stmt.declare) {
      return
    }
    for (const decl of stmt.declarations) {
      const isDefineProps =
        isRoot && decl.init && isCallOf(unwrapTSNode(decl.init), 'defineProps')
      for (const id of extractIdentifiers(decl.id)) {
        if (isDefineProps) {
          // for defineProps destructure, only exclude them since they
          // are already passed in as knownProps
          excludedIds.add(id)
        } else {
          registerLocalBinding(id, scope)
        }
      }
    }
  }

  function walkFunctionScopeVarDeclarations(
    scopeNode: Program | BlockStatement | StaticBlock,
    isRoot = false,
  ) {
    const scope = functionScopeStack[functionScopeStack.length - 1]
    walk(scopeNode, {
      enter(node: Node, parent: Node | null) {
        if (
          parent &&
          parent.type.startsWith('TS') &&
          !TS_NODE_TYPES.includes(parent.type)
        ) {
          return this.skip()
        }

        if (
          isFunctionType(node) ||
          node.type === 'ClassDeclaration' ||
          node.type === 'ClassExpression'
        ) {
          return this.skip()
        }

        if (node.type === 'VariableDeclaration' && node.kind === 'var') {
          walkVariableDeclaration(node, isRoot && parent === scopeNode, scope)
        }
      },
    })
  }

  function rewriteId(id: Identifier, parent: Node, parentStack: Node[]) {
    if (currentModelOption) {
      const isDefault =
        (currentModelOption.type === 'ObjectProperty' ||
          currentModelOption.type === 'ObjectMethod') &&
        resolveObjectKey(
          currentModelOption.key,
          currentModelOption.computed,
        ) === 'default'
      ctx.error(
        `\`${DEFINE_MODEL}()\` prop options cannot reference destructured props ` +
          `because they are hoisted outside of the setup() function.` +
          (isDefault
            ? ` Use the props argument of the default factory instead, ` +
              `e.g. default: props => props${genPropsAccessExp(
                propsLocalToPublicMap[id.name],
              ).slice(`__props`.length)}`
            : ``),
        id,
      )
    }

    if (
      (parent.type === 'AssignmentExpression' && id === parent.left) ||
      parent.type === 'UpdateExpression'
    ) {
      ctx.error(`Cannot assign to destructured props as they are readonly.`, id)
    }

    if (isStaticProperty(parent) && parent.shorthand) {
      // let binding used in a property shorthand
      // skip for destructure patterns
      if (
        !(parent as any).inPattern ||
        isInDestructureAssignment(parent, parentStack)
      ) {
        // { prop } -> { prop: __props.prop }
        ctx.s.appendLeft(
          id.end! + ctx.startOffset!,
          `: ${genPropsAccessExp(propsLocalToPublicMap[id.name])}`,
        )
      }
    } else {
      // x --> __props.x
      ctx.s.overwrite(
        id.start! + ctx.startOffset!,
        id.end! + ctx.startOffset!,
        genPropsAccessExp(propsLocalToPublicMap[id.name]),
      )
    }
  }

  function checkUsage(node: Node, method: string, alias = method) {
    if (isCallOf(node, alias)) {
      const arg = unwrapTSNode(node.arguments[0])
      if (arg.type === 'Identifier' && currentScope[arg.name]) {
        ctx.error(
          `"${arg.name}" is a destructured prop and should not be passed directly to ${method}(). ` +
            `Pass a getter () => ${arg.name} instead.`,
          arg,
        )
      }
    }
  }

  // check root scope first
  const ast = ctx.scriptSetupAst!
  walkFunctionScopeVarDeclarations(ast, true)
  walkScope(ast, true)
  walk(ast, {
    enter(node: Node, parent: Node | null) {
      // skip type nodes
      if (
        parent &&
        parent.type.startsWith('TS') &&
        !TS_NODE_TYPES.includes(parent.type)
      ) {
        return this.skip()
      }

      parent && parentStack.push(parent)

      if (modelOptionNodes.has(node)) {
        currentModelOption = node
      }

      // Class decorators use the outer scope, unlike the superclass and body.
      if (
        parent &&
        parent.type === 'ClassExpression' &&
        parent.id &&
        (node === parent.superClass || node === parent.body)
      ) {
        pushScope()
        registerLocalBinding(parent.id)
      }

      checkUsage(node, 'watch', vueImportAliases.watch)
      checkUsage(node, 'toRef', vueImportAliases.toRef)

      // function name and params
      if (isFunctionType(node)) {
        pushScope()
        if (node.type === 'FunctionExpression' && node.id) {
          registerLocalBinding(node.id)
        }
        walkFunctionParams(node, registerLocalBinding)
        return
      }

      // Class static blocks have their own var scope.
      if (node.type === 'StaticBlock') {
        pushScope(true)
        walkFunctionScopeVarDeclarations(node)
        walkScope(node)
        return
      }

      // catch param
      if (node.type === 'CatchClause') {
        pushScope()
        if (node.param) {
          for (const id of extractIdentifiers(node.param)) {
            registerLocalBinding(id)
          }
        }
        return
      }

      // for loops: loop variable should be scoped to the loop
      if (
        node.type === 'ForOfStatement' ||
        node.type === 'ForInStatement' ||
        node.type === 'ForStatement'
      ) {
        pushScope()
        const varDecl = node.type === 'ForStatement' ? node.init : node.left
        if (varDecl && varDecl.type === 'VariableDeclaration') {
          walkVariableDeclaration(varDecl)
        }
        return
      }

      // block scopes
      if (node.type === 'BlockStatement') {
        // Function bodies have their own scope since param defaults cannot
        // access variables declared in the body.
        const isFunctionBody = isFunctionType(parent!)
        pushScope(isFunctionBody)
        if (isFunctionBody) {
          walkFunctionScopeVarDeclarations(node)
        }
        walkScope(node)
        return
      }

      if (node.type === 'Identifier') {
        if (
          isReferencedIdentifier(node, parent!, parentStack) &&
          !excludedIds.has(node)
        ) {
          if (currentScope[node.name]) {
            rewriteId(node, parent!, parentStack)
          }
        }
      }
    },
    leave(node: Node, parent: Node | null) {
      parent && parentStack.pop()
      if (node === currentModelOption) {
        currentModelOption = null
      }
      if (node.type === 'StaticBlock') {
        popScope(true)
      } else if (node.type === 'BlockStatement') {
        popScope(isFunctionType(parent!))
      } else if (
        isFunctionType(node) ||
        node.type === 'CatchClause' ||
        node.type === 'SwitchStatement' ||
        node.type === 'ForOfStatement' ||
        node.type === 'ForInStatement' ||
        node.type === 'ForStatement'
      ) {
        popScope()
      }
      if (
        parent &&
        parent.type === 'ClassExpression' &&
        parent.id &&
        (node === parent.superClass || node === parent.body)
      ) {
        popScope()
      }
      // Case bindings do not apply to the switch discriminant.
      if (
        parent &&
        parent.type === 'SwitchStatement' &&
        node === parent.discriminant
      ) {
        pushScope()
        for (const switchCase of parent.cases) {
          walkScope(switchCase)
        }
      }
    },
  })
}
