// public APIs
export { createVaporApp, createVaporSSRApp } from './apiCreateApp'
export {
  defineVaporComponent,
  type DefineVaporComponent,
  type DefineVaporSetupFnComponent,
  type VaporPublicProps,
  type VaporRenderResult,
} from './apiDefineComponent'
export { defineVaporAsyncComponent } from './apiDefineAsyncComponent'
export { vaporInteropPlugin } from './vdomInterop'
export type { VaporDirective } from './directives/custom'
export { VaporTeleport } from './components/Teleport'
export { VaporKeepAlive } from './components/KeepAlive'
export {
  defineVaporCustomElement,
  defineVaporSSRCustomElement,
  VaporElement,
  type VaporElementConstructor,
} from './apiDefineCustomElement'

// compiler-use only
export { extend } from '@vue/shared'
export { insert, remove, type Block } from './block'
export { setInsertionState } from './insertionState'
export {
  createComponent,
  createComponentWithFallback,
  createAssetComponent,
  createCustomElement,
  createPlainElement,
  isVaporComponent,
  type FunctionalVaporComponent,
  type VaporComponentInstance,
} from './component'
export { renderEffect } from './renderEffect'
export {
  createDynamicSlot,
  createDynamicSlots,
  createRefSlot,
  createSlot,
  markNonStableSlot,
} from './componentSlots'
export { withOnce } from './once'
export { enableScopeId } from './scopeIdState'
export { template } from './dom/template'
export { child, nthChild, next, txt } from './dom/node'
export {
  setText,
  setTextOnce,
  setHtml,
  setClass,
  setClassName,
  setStyle,
  setAttr,
  setValue,
  setProp,
  setDOMProp,
  setDynamicProps,
  syncSelectValue,
  setDynamicEvents,
  setElementText,
} from './dom/prop'
export {
  on,
  onBinding,
  setListener,
  delegate,
  delegateEvents,
  getEventOwner,
  withVaporModifiers,
  withVaporKeys,
} from './dom/event'
export { createIf } from './apiCreateIf'
export { createKeyedFragment } from './apiCreateFragment'
export {
  createFor,
  createForSlots,
  createSelector,
  getRestElement,
  getDefaultValue,
} from './apiCreateFor'
export {
  createTemplateRefSetter,
  setStaticTemplateRef,
  setTemplateRefBinding,
} from './apiTemplateRef'
export { useVaporCssVars } from './helpers/useCssVars'
export { setBlockKey } from './helpers/setKey'
export {
  createDynamicBlock,
  createDynamicComponent,
  isDynamicBlock,
  resolveOwnerComponent,
  type DynamicBlockRenderFn,
  type VaporDynamicBlock,
} from './apiCreateDynamicComponent'
export { applyVShow } from './directives/vShow'
export {
  applyTextModel,
  applyRadioModel,
  applyCheckboxModel,
  applySelectModel,
  applyDynamicModel,
} from './directives/vModel'
export { withVaporDirectives } from './directives/custom'
export {
  isFragment,
  isForFragment,
  isSlotOutletFragment,
  isFlattenedSlotFragment,
  VaporFragment,
} from './fragment'
export { VaporSimpleKeepAlive } from './components/KeepAlive'
export { VaporStaticTeleport } from './components/Teleport'
export {
  VaporDefaultTransition,
  VaporTransition,
} from './components/Transition'
export {
  VaporStaticTransitionGroup,
  VaporTransitionGroup,
  setTagNs,
} from './components/TransitionGroup'

// For test-utils
export { installVaporComponentTransform } from './apiCreateApp'

// types
export type { VaporComponent, VaporComponentOptions } from './component'
export type { VaporSlot } from './componentSlots'
export type { VaporTransitionHooks } from './block'
export type { DynamicFragment } from './fragment'
export type { VaporKeepAliveContext } from './keepAlive'
