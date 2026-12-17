import type {
  CompoundExpressionNode,
  DirectiveNode,
  RootNode,
  SimpleExpressionNode,
  SourceLocation,
  TemplateChildNode,
} from '@vue/compiler-dom'
import type { Namespace, Prettify, VaporSingleRoot } from '@vue/shared'
import type { DirectiveTransform, NodeTransform } from '../transform'
import type { IRProp, IRProps, IRSlots } from './component'

export * from './component'

export enum IRNodeTypes {
  ROOT,
  BLOCK,

  SET_BLOCK_KEY,
  SET_PROP,
  SET_DYNAMIC_PROPS,
  SYNC_SELECT_VALUE,
  SET_TEXT,
  SET_EVENT,
  SET_DYNAMIC_EVENTS,
  SET_HTML,
  SET_TEMPLATE_REF,

  INSERT_NODE,
  CREATE_COMPONENT_NODE,
  SLOT_OUTLET_NODE,

  DIRECTIVE,

  IF,
  FOR,
  KEY,

  GET_TEXT_CHILD,
}

export interface BaseIRNode {
  type: IRNodeTypes
}

// where a block operation sits among the operations and effects of its block,
// as indexes once the block is finalized (`finalizeBlock`); until then
// `effectIndex` holds the registration order key of the operation's node
export interface EffectBoundary {
  operationIndex?: number
  effectIndex?: number
}

/**
 * Insertion state shared by block operations (if / for / key / component /
 * slot outlet) and by node inserts. `anchor` references a template `<!>`
 * placeholder id; `appendIndex` is the hydration start unit index for appends.
 */
export interface InsertionState {
  parent?: number
  anchor?: number
  appendIndex?: number
}

export type CoreHelper = keyof typeof import('packages/runtime-dom/src')

export type VaporHelper = keyof typeof import('packages/runtime-vapor/src')

export interface BlockIRNode extends BaseIRNode {
  type: IRNodeTypes.BLOCK
  node: RootNode | TemplateChildNode
  dynamic: IRDynamicInfo
  tempId: number
  // The select containing this option list.
  select?: number
  effect: IREffect[]
  operation: OperationNode[]
  returns: number[]
  // the operations / effects from these indexes on run after every render
  // effect: v-model directives and the listeners of their elements
  deferredOperationIndex: number
  deferredEffectIndex: number
}

export interface RootIRNode {
  type: IRNodeTypes.ROOT
  node: RootNode
  source: string
  template: TemplateRegistry
  component: Set<string>
  directive: Set<string>
  block: BlockIRNode
  hasTemplateRef: boolean
  reservedNames: ReservedNames
}

// the user's bindings, which generated identifiers must not shadow: the names
// themselves, and the numbers they take under each prefix (`t10` takes 10 of `t`)
export interface ReservedNames {
  names: Set<string>
  ids: Map<string, Set<number>>
}

export interface IRTemplate {
  content: string
  ns: Namespace
  root: boolean
  static: boolean
}

export class TemplateRegistry {
  entries: IRTemplate[] = []
  private indexes: Map<string, number> = new Map()

  intern(
    content: string,
    ns: Namespace,
    root: boolean,
    isStatic: boolean,
  ): number {
    const key = `${ns}:${root ? 1 : 0}${isStatic ? 1 : 0}${content}`
    const existing = this.indexes.get(key)
    if (existing !== undefined) {
      return existing
    }

    const index = this.entries.length
    this.entries.push({ content, ns, root, static: isStatic })
    this.indexes.set(key, index)
    return index
  }

  keys(): string[] {
    return this.entries.map(({ content }) => content)
  }
}

export interface IfIRNode extends BaseIRNode, EffectBoundary, InsertionState {
  type: IRNodeTypes.IF
  id: number
  condition: SimpleExpressionNode
  elseIfLoc?: SourceLocation
  positive: BlockIRNode
  negative?: BlockIRNode | IfIRNode
  positiveMultiRoot?: boolean
  positiveNoScope?: boolean
  negativeMultiRoot?: boolean
  negativeNoScope?: boolean
  once?: boolean
  slotRoot?: boolean
  index?: number
}

export interface IRFor {
  source: SimpleExpressionNode
  value?: SimpleExpressionNode
  key?: SimpleExpressionNode
  index?: SimpleExpressionNode
}

export interface ForIRNode
  extends BaseIRNode, IRFor, EffectBoundary, InsertionState {
  type: IRNodeTypes.FOR
  id: number
  keyProp?: SimpleExpressionNode
  render: BlockIRNode
  once: boolean
  slotRoot?: boolean
  component: boolean
  onlyChild: boolean
  wrappedRows: boolean
}

export interface KeyIRNode extends BaseIRNode, EffectBoundary, InsertionState {
  type: IRNodeTypes.KEY
  id: number
  value: SimpleExpressionNode
  block: BlockIRNode
  slotRoot?: boolean
}

export interface SetBlockKeyIRNode extends BaseIRNode {
  type: IRNodeTypes.SET_BLOCK_KEY
  element: number
  value: SimpleExpressionNode
}

export interface SetPropIRNode extends BaseIRNode {
  type: IRNodeTypes.SET_PROP
  element: number
  prop: IRProp
  tag: string
  isSVG: boolean
  classToggle?: boolean
  /** Whether it's in effect; only a listener key (`onXxx`) needs to know */
  effect?: boolean
  selectSync?: 'owner' | 'local'
}

export interface SetDynamicPropsIRNode extends BaseIRNode {
  type: IRNodeTypes.SET_DYNAMIC_PROPS
  element: number
  props: IRProps[]
  isSVG: boolean
  /** Merged listeners deferred until after same-element v-model. */
  listeners?: boolean
  once?: boolean
}

export interface SyncSelectValueIRNode extends BaseIRNode {
  type: IRNodeTypes.SYNC_SELECT_VALUE
  element: number
  props: IRProps[]
}

export interface SetDynamicEventsIRNode extends BaseIRNode {
  type: IRNodeTypes.SET_DYNAMIC_EVENTS
  element: number
  event: SimpleExpressionNode
}

export interface SetTextIRNode extends BaseIRNode {
  type: IRNodeTypes.SET_TEXT
  element: number
  values: SimpleExpressionNode[]
  generated?: boolean // whether this is a generated empty text node by `processTextLikeContainer`
}

export type KeyOverride = [find: string, replacement: string]
export interface SetEventIRNode extends BaseIRNode {
  type: IRNodeTypes.SET_EVENT
  element: number
  key: SimpleExpressionNode
  value?: SimpleExpressionNode
  modifiers: {
    // modifiers for addEventListener() options, e.g. .passive & .capture
    options: string[]
    // modifiers that needs runtime guards, withKeys
    keys: string[]
    // modifiers that needs runtime guards, withModifiers
    nonKeys: string[]
  }
  keyOverride?: KeyOverride
  delegate: boolean
  /** Whether it's in effect */
  effect: boolean
}

export interface SetHtmlIRNode extends BaseIRNode {
  type: IRNodeTypes.SET_HTML
  element: number
  value: SimpleExpressionNode
}

export interface SetTemplateRefIRNode extends BaseIRNode {
  type: IRNodeTypes.SET_TEMPLATE_REF
  element: number
  value: SimpleExpressionNode
  refFor: boolean
  effect: boolean
}

export interface InsertNodeIRNode extends BaseIRNode, InsertionState {
  type: IRNodeTypes.INSERT_NODE
  elements: number[]
  parent: number
}

export interface DirectiveIRNode extends BaseIRNode {
  type: IRNodeTypes.DIRECTIVE
  element: number
  dir: VaporDirectiveNode
  name: string
  builtin?: boolean
  asset?: boolean
  localSelect?: boolean
  modelType?: 'text' | 'dynamic' | 'radio' | 'checkbox' | 'select'
  // The helper creates its own effects, so a v-once site runs it in the once
  // ambient instead of eliding a compiler effect.
  once?: boolean
  // v-show: the display a non-root element's folded style authors
  display?: string
}

export interface CreateComponentIRNode
  extends BaseIRNode, EffectBoundary, InsertionState {
  type: IRNodeTypes.CREATE_COMPONENT_NODE
  id: number
  tag: string
  props: IRProps[]
  slots: IRSlots[]
  asset: boolean
  root: boolean | VaporSingleRoot
  once: boolean
  slotRoot?: boolean
  dynamic?: SimpleExpressionNode
  useCreateElement: boolean
  customElement?: boolean
  ns?: Namespace
  // TransitionGroup: the namespace of its wrapper element, with the static
  // tag it was inferred from when it does not come from the position
  wrapperNs?: [ns: Namespace, tag?: string]
  key?: SimpleExpressionNode
}

export interface SlotOutletIRNode
  extends BaseIRNode, EffectBoundary, InsertionState {
  type: IRNodeTypes.SLOT_OUTLET_NODE
  id: number
  name: SimpleExpressionNode
  hasRef?: boolean
  props: IRProps[]
  fallback?: BlockIRNode
  flags: number
}

export interface GetTextChildIRNode extends BaseIRNode {
  type: IRNodeTypes.GET_TEXT_CHILD
  parent: number
}

export type IRNode = OperationNode | RootIRNode
export type OperationNode =
  | SetBlockKeyIRNode
  | SetPropIRNode
  | SetDynamicPropsIRNode
  | SyncSelectValueIRNode
  | SetTextIRNode
  | SetEventIRNode
  | SetDynamicEventsIRNode
  | SetHtmlIRNode
  | SetTemplateRefIRNode
  | InsertNodeIRNode
  | DirectiveIRNode
  | IfIRNode
  | ForIRNode
  | KeyIRNode
  | CreateComponentIRNode
  | SlotOutletIRNode
  | GetTextChildIRNode

export enum DynamicFlag {
  NONE = 0,
  /**
   * This node is referenced and needs to be saved as a variable.
   */
  REFERENCED = 1,
  /**
   * This node is not generated from template, but is generated dynamically.
   */
  NON_TEMPLATE = 1 << 1,
  /**
   * This node needs to be inserted back into the template.
   */
  INSERT = 1 << 2,
}

/**
 * How the parent reaches a child codegen holds on to. Decided once the
 * parent's children are final (`planAccess`), printed by `genChildren`.
 */
export enum DynamicAccess {
  /** `const n<id> = ...` */
  REFERENCE,
  /** `let p<n> = ...`, a cursor later lookups may reassign */
  PLACEHOLDER,
  /** `p<n> = ...`, reassigning the previous cursor */
  REUSE,
  /** no variable: written into the lookup of its only descendant access */
  INLINE,
  /** `(p<n> = ...)` written inline, reassigning the previous cursor */
  INLINE_REUSE,
}

export interface IRDynamicAccess {
  kind: DynamicAccess
  /** position among the parent's rendered child nodes */
  index: number
  /** reached with `next()` from the previous access instead of the parent */
  adjacent: boolean
  /** the located node, for `REFERENCE` */
  id?: number
}

export interface IRDynamicInfo {
  id?: number
  flags: DynamicFlag
  anchor?: number
  children: IRDynamicInfo[]
  template?: number
  hasDynamicChild?: boolean
  isText?: boolean
  operation?: OperationNode
  access?: IRDynamicAccess
  /** Source of the declaration: the node itself, or the directive for a wrapper. */
  loc?: SourceLocation
}

export interface IREffect {
  noLift?: boolean
  expressions: SimpleExpressionNode[]
  operations: OperationNode[]
  once?: boolean
}

type Overwrite<T, U> = Pick<T, Exclude<keyof T, keyof U>> &
  Pick<U, Extract<keyof U, keyof T>>

export type HackOptions<T> = Prettify<
  Overwrite<
    T,
    {
      nodeTransforms?: NodeTransform[]
      directiveTransforms?: Record<string, DirectiveTransform | undefined>
    }
  >
>

export type VaporDirectiveNode = Overwrite<
  DirectiveNode,
  {
    exp: Exclude<DirectiveNode['exp'], CompoundExpressionNode>
    arg: Exclude<DirectiveNode['arg'], CompoundExpressionNode>
  }
>

export type InsertionStateTypes =
  | IfIRNode
  | ForIRNode
  | KeyIRNode
  | SlotOutletIRNode
  | CreateComponentIRNode

export function isBlockOperation(op: OperationNode): op is InsertionStateTypes {
  const type = op.type
  return (
    type === IRNodeTypes.CREATE_COMPONENT_NODE ||
    type === IRNodeTypes.SLOT_OUTLET_NODE ||
    type === IRNodeTypes.IF ||
    type === IRNodeTypes.KEY ||
    type === IRNodeTypes.FOR
  )
}
