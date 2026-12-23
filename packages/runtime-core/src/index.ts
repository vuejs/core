// Core API ------------------------------------------------------------------

export const version: string = __VERSION__
export {
  // core
  reactive,
  ref,
  readonly,
  // utilities
  unref,
  proxyRefs,
  isRef,
  toRef,
  toValue,
  toRefs,
  isProxy,
  isReactive,
  isReadonly,
  isShallow,
  // advanced
  customRef,
  triggerRef,
  shallowRef,
  shallowReactive,
  shallowReadonly,
  markRaw,
  toRaw,
  // effect
  effect,
  stop,
  getCurrentWatcher,
  onWatcherCleanup,
  ReactiveEffect,
  // effect scope
  effectScope,
  EffectScope,
  getCurrentScope,
  onScopeDispose,
} from '@vue/reactivity'
export { computed } from './apiComputed'
export {
  watch,
  watchEffect,
  watchPostEffect,
  watchSyncEffect,
} from './apiWatch'
export {
  onBeforeMount,
  onMounted,
  onBeforeUpdate,
  onUpdated,
  onBeforeUnmount,
  onUnmounted,
  onActivated,
  onDeactivated,
  onRenderTracked,
  onRenderTriggered,
  onErrorCaptured,
  onServerPrefetch,
} from './apiLifecycle'
/**
 * @internal
 */
export { hasServerPrefetch } from './apiLifecycle'
export {
  provide,
  inject,
  hasInjectionContext,
  getCurrentApp,
} from './apiInject'
export { nextTick } from './scheduler'
export { defineComponent } from './apiDefineComponent'
export { defineAsyncComponent } from './apiAsyncComponent'
export { useAttrs, useSlots } from './apiSetupHelpers'
export { useModel } from './helpers/useModel'
export { useTemplateRef, type TemplateRef } from './helpers/useTemplateRef'
export { useId } from './helpers/useId'
export {
  useInstanceInfo,
  type ComponentInstanceInfo,
} from './helpers/useInstanceInfo'
export {
  hydrateOnIdle,
  hydrateOnVisible,
  hydrateOnMediaQuery,
  hydrateOnInteraction,
} from './hydrationStrategies'

// <script setup> API ----------------------------------------------------------

export {
  // macros runtime, for typing and warnings only
  defineProps,
  defineEmits,
  defineExpose,
  defineOptions,
  defineSlots,
  defineModel,
  withDefaults,
  type DefineProps,
  type ModelRef,
  type ComponentTypeEmits,
} from './apiSetupHelpers'

/**
 * @internal
 */
export {
  mergeDefaults,
  mergeModels,
  createPropsRestProxy,
  withAsyncContext,
} from './apiSetupHelpers'

// Advanced API ----------------------------------------------------------------

// For getting a hold of the internal instance in setup() - useful for advanced
// plugins
export { getCurrentInstance } from './component'

// For raw render function users
export { h } from './h'
// Advanced render function utilities
export { createVNode, cloneVNode, mergeProps, isVNode } from './vnode'
// VNode types
export { Fragment, Text, Comment, Static, type VNodeRef } from './vnode'
// Built-in components
export { Teleport, type TeleportProps } from './components/Teleport'
export { Suspense, type SuspenseProps } from './components/Suspense'
export {
  KeepAlive,
  type KeepAliveProps,
  type KeepAliveContext,
} from './components/KeepAlive'
export {
  BaseTransition,
  BaseTransitionPropsValidators,
  type BaseTransitionProps,
} from './components/BaseTransition'
// For using custom directives
export { withDirectives } from './directives'
// SSR context
export { useSSRContext, ssrContextKey } from './helpers/useSsrContext'
export { MoveType } from './renderer'

// Custom Renderer API ---------------------------------------------------------

export { createRenderer, createHydrationRenderer } from './renderer'
export { queuePostFlushCb } from './scheduler'
import { warn as _warn } from './warning'
export const warn = (__DEV__ ? _warn : NOOP) as typeof _warn

/** @internal */
export { assertNumber } from './warning'
export {
  handleError,
  callWithErrorHandling,
  callWithAsyncErrorHandling,
  ErrorCodes,
} from './errorHandling'
export {
  resolveComponent,
  resolveDirective,
  resolveDynamicComponent,
  NULL_DYNAMIC_COMPONENT,
} from './helpers/resolveAssets'
// For integration with runtime compiler
export { registerRuntimeCompiler, isRuntimeOnly } from './component'
export {
  useTransitionState,
  resolveTransitionHooks,
  setTransitionHooks,
  getTransitionRawChildren,
} from './components/BaseTransition'
export { initCustomFormatter } from './customFormatter'

import { ErrorTypeStrings as _ErrorTypeStrings } from './errorHandling'
/**
 * Runtime error messages. Only exposed in dev or esm builds.
 * @internal
 */
export const ErrorTypeStrings = (
  __ESM_BUNDLER__ || __CJS__ || __DEV__ ? _ErrorTypeStrings : null
) as typeof _ErrorTypeStrings

// For devtools
import {
  type DevtoolsHook,
  devtools as _devtools,
  setDevtoolsHook as _setDevtoolsHook,
} from './devtools'

export const devtools = (
  __DEV__ || __ESM_BUNDLER__ ? _devtools : undefined
) as DevtoolsHook
export const setDevtoolsHook = (
  __DEV__ || __ESM_BUNDLER__ ? _setDevtoolsHook : NOOP
) as typeof _setDevtoolsHook

// Types -----------------------------------------------------------------------

import type { VNode } from './vnode'
import type { ComponentInternalInstance } from './component'

// Augment Ref unwrap bail types.
declare module '@vue/reactivity' {
  export interface RefUnwrapBailTypes {
    runtimeCoreBailTypes:
      | VNode
      | {
          // directly bailing on ComponentPublicInstance results in recursion
          // so we use this as a bail hint
          $: ComponentInternalInstance
        }
  }
}

export { TrackOpTypes, TriggerOpTypes } from '@vue/reactivity'
export type {
  Ref,
  MaybeRef,
  MaybeRefOrGetter,
  ToRef,
  ToRefs,
  UnwrapRef,
  ShallowRef,
  ShallowUnwrapRef,
  CustomRefFactory,
  ReactiveFlags,
  DeepReadonly,
  ShallowReactive,
  UnwrapNestedRefs,
  ComputedRef,
  WritableComputedRef,
  WritableComputedOptions,
  ComputedGetter,
  ComputedSetter,
  ReactiveEffectRunner,
  ReactiveEffectOptions,
  EffectScheduler,
  DebuggerOptions,
  DebuggerEvent,
  DebuggerEventExtraInfo,
  Raw,
  Reactive,
} from '@vue/reactivity'
export type {
  MultiWatchSources,
  WatchEffect,
  WatchOptions,
  WatchEffectOptions as WatchOptionsBase,
  WatchCallback,
  WatchSource,
  WatchHandle,
  WatchStopHandle,
  OnCleanup,
} from './apiWatch'
export type { InjectionKey } from './apiInject'
export type {
  App,
  AppConfig,
  AppContext,
  GenericAppContext,
  Plugin,
  ObjectPlugin,
  FunctionPlugin,
  CreateAppFunction,
  OptionMergeFunction,
} from './apiCreateApp'
export type {
  VNode,
  VNodeChild,
  VNodeTypes,
  VNodeProps,
  VNodeArrayChildren,
  VNodeNormalizedChildren,
} from './vnode'
export type {
  Component,
  ConcreteComponent,
  FunctionalComponent,
  ComponentInternalInstance,
  Attrs,
  SetupContext,
  AllowedAttrs,
  ComponentCustomProps,
  AllowedComponentProps,
  GlobalComponents,
  GlobalDirectives,
  ComponentInstance,
  ComponentCustomElementInterface,
  AsyncComponentInternalOptions,
} from './component'
export type {
  DefineComponent,
  DefineSetupFnComponent,
  PublicProps,
} from './apiDefineComponent'
export type {
  ComponentOptions,
  ComponentOptionsMixin,
  ComponentCustomOptions,
  ComponentOptionsBase,
  ComponentProvideOptions,
  RenderFunction,
  MethodOptions,
  ComputedOptions,
  RuntimeCompilerOptions,
  ComponentInjectOptions,
  RenderResultExtensions,
  // deprecated
  ComponentOptionsWithoutProps,
  ComponentOptionsWithArrayProps,
  ComponentOptionsWithObjectProps,
} from './componentOptions'
export type {
  EmitsOptions,
  ObjectEmitsOptions,
  EmitsToProps,
  ShortEmitsToObject,
  EmitFn,
  TypeEmitsToOptions,
} from './componentEmits'
export type {
  ComponentPublicInstance,
  ComponentCustomProperties,
  CreateComponentPublicInstance,
  CreateComponentPublicInstanceWithMixins,
} from './componentPublicInstance'
export type {
  Renderer,
  RendererNode,
  RendererElement,
  HydrationRenderer,
  RendererOptions,
  RootRenderFunction,
  ElementNamespace,
} from './renderer'
export type { RootHydrateFunction } from './hydration'
export type { Slot, Slots, SlotsType } from './componentSlots'
export type {
  Prop,
  PropType,
  ComponentPropsOptions,
  ComponentObjectPropsOptions,
  ExtractPropTypes,
  ExtractPublicPropTypes,
  ExtractDefaultPropTypes,
} from './componentProps'
export type {
  Directive,
  DirectiveBinding,
  DirectiveHook,
  ObjectDirective,
  FunctionDirective,
  DirectiveArguments,
  DirectiveModifiers,
} from './directives'
export type { SuspenseBoundary } from './components/Suspense'
export type {
  TransitionState,
  TransitionHooks,
  TransitionHooksContext,
  TransitionElement,
} from './components/BaseTransition'
export type {
  AsyncComponentOptions,
  AsyncComponentLoader,
} from './apiAsyncComponent'
export type {
  HydrationStrategy,
  HydrationStrategyFactory,
} from './hydrationStrategies'
export type { HMRRuntime } from './hmr'
export type { SchedulerJob } from './scheduler'

// Internal API ----------------------------------------------------------------

// **IMPORTANT** Internal APIs may change without notice between versions and
// user code should avoid relying on them.

// For compiler generated code
// should sync with '@vue/compiler-core/src/runtimeHelpers.ts'
export {
  withCtx,
  pushScopeId,
  popScopeId,
  withScopeId,
} from './componentRenderContext'
export { renderList } from './helpers/renderList'
export { toHandlers } from './helpers/toHandlers'
export { renderSlot } from './helpers/renderSlot'
export { createSlots } from './helpers/createSlots'
export { withMemo, isMemoSame } from './helpers/withMemo'
export {
  openBlock,
  createBlock,
  setBlockTracking,
  createTextVNode,
  createCommentVNode,
  createStaticVNode,
  createElementVNode,
  createElementBlock,
  guardReactiveProps,
} from './vnode'
export {
  toDisplayString,
  camelize,
  capitalize,
  toHandlerKey,
  normalizeProps,
  normalizeClass,
  normalizeStyle,
} from '@vue/shared'
export { setIsHydratingEnabled } from './hydration'
// not under VAPOR below: runtime-dom needs these in every build format
export { isVaporInteropEnabled } from './vaporInteropState'
export { withTransitionEnabled } from './components/BaseTransition'

// For test-utils
export { transformVNodeArgs } from './vnode'

// SSR -------------------------------------------------------------------------

// **IMPORTANT** These APIs are exposed solely for @vue/server-renderer and may
// change without notice between versions. User code should never rely on them.

import {
  createComponentInstance,
  getComponentPublicInstance,
  setupComponent,
} from './component'
import { filterSingleRoot, renderComponentRoot } from './componentRenderUtils'
import { setCurrentRenderingInstance } from './componentRenderContext'
import {
  VaporSlot,
  isVNode,
  normalizeVNode,
  setBlockTrackingState,
  setDeferElementSlots,
} from './vnode'
import {
  ensureValidVNode,
  invokeSlotFallback,
  rawVaporSlotKey,
} from './helpers/renderSlot'
import { popWarningContext, pushWarningContext } from './warning'
import { setVaporInteropEnabled } from './vaporInteropState'

const _ssrUtils: {
  createComponentInstance: typeof createComponentInstance
  setupComponent: typeof setupComponent
  renderComponentRoot: typeof renderComponentRoot
  setCurrentRenderingInstance: typeof setCurrentRenderingInstance
  isVNode: typeof isVNode
  normalizeVNode: typeof normalizeVNode
  getComponentPublicInstance: typeof getComponentPublicInstance
  ensureValidVNode: typeof ensureValidVNode
  pushWarningContext: typeof pushWarningContext
  popWarningContext: typeof popWarningContext
  // a vapor slot rendered by a vdom outlet
  VaporSlot: typeof VaporSlot
  rawVaporSlotKey: typeof rawVaporSlotKey
  invokeSlotFallback: typeof invokeSlotFallback
  filterSingleRoot: typeof filterSingleRoot
  setBlockTrackingState: typeof setBlockTrackingState
  setDeferElementSlots: typeof setDeferElementSlots
  setVaporInteropEnabled: typeof setVaporInteropEnabled
} = {
  createComponentInstance,
  setupComponent,
  renderComponentRoot,
  setCurrentRenderingInstance,
  isVNode,
  normalizeVNode,
  getComponentPublicInstance,
  ensureValidVNode,
  pushWarningContext,
  popWarningContext,
  VaporSlot,
  rawVaporSlotKey,
  invokeSlotFallback,
  filterSingleRoot,
  setBlockTrackingState,
  setDeferElementSlots,
  setVaporInteropEnabled,
}

/**
 * SSR utils for \@vue/server-renderer. Only exposed in ssr-possible builds.
 * @internal
 */
export const ssrUtils = (__SSR__ ? _ssrUtils : null) as typeof _ssrUtils

// 2.x COMPAT ------------------------------------------------------------------

import { DeprecationTypes as _DeprecationTypes } from './compat/compatConfig'
export type { CompatVue } from './compat/global'
export type { LegacyConfig } from './compat/globalConfig'

import { warnDeprecation } from './compat/compatConfig'
import { createCompatVue } from './compat/global'
import {
  checkCompatEnabled,
  isCompatEnabled,
  softAssertCompatEnabled,
} from './compat/compatConfig'
import { resolveFilter as _resolveFilter } from './helpers/resolveAssets'
import { NOOP } from '@vue/shared'

/**
 * @internal only exposed in compat builds
 */
export const resolveFilter: typeof _resolveFilter | null = __COMPAT__
  ? _resolveFilter
  : null

const _compatUtils: {
  warnDeprecation: typeof warnDeprecation
  createCompatVue: typeof createCompatVue
  isCompatEnabled: typeof isCompatEnabled
  checkCompatEnabled: typeof checkCompatEnabled
  softAssertCompatEnabled: typeof softAssertCompatEnabled
} = {
  warnDeprecation,
  createCompatVue,
  isCompatEnabled,
  checkCompatEnabled,
  softAssertCompatEnabled,
}

/**
 * @internal only exposed in compat builds.
 */
export const compatUtils = (
  __COMPAT__ ? _compatUtils : null
) as typeof _compatUtils

export const DeprecationTypes = (
  __COMPAT__ ? _DeprecationTypes : null
) as typeof _DeprecationTypes

// VAPOR -----------------------------------------------------------------------

export { setVaporInteropEnabled } from './vaporInteropState'

export { isKeepAliveEnabled } from './components/KeepAlive'
export { isSuspenseEnabled } from './components/Suspense'
export { isTransitionEnabled } from './components/BaseTransition'

// **IMPORTANT** These APIs are exposed solely for @vue/runtime-vapor and may
// change without notice between versions. User code should never rely on them.

/**
 * these types cannot be marked internal because runtime-vapor's type relies on
 * them, but they should be considered internal
 * @private
 */
export {
  type ComponentInternalOptions,
  type GenericComponentInstance,
  type LifecycleHook,
} from './component'
export { type NormalizedPropsOptions } from './componentProps'
/**
 * @internal
 */
export { hasInstanceInfo } from './helpers/useInstanceInfo'
/**
 * @internal
 */
export {
  type VaporInVdomInterface,
  type VdomInVaporInterface,
  type VdomSlotOptions,
} from './apiCreateApp'
/**
 * @internal
 */
export { type RendererInternals, getInheritedScopeIds } from './renderer'
/**
 * @internal
 */
export {
  baseNormalizePropsOptions,
  resolvePropValue,
  validateProps,
} from './componentProps'
/**
 * @internal
 */
export { baseEmit, defaultPropGetter, isEmitListener } from './componentEmits'
/**
 * @internal
 */
export {
  DEFER_SUB_ORDER,
  queueJob,
  flushOnAppMount,
  SchedulerJobFlags,
} from './scheduler'
/**
 * @internal
 */
export { registerSyncWatchScheduler } from './apiWatch'
/**
 * @internal
 */
export { expose, getNextUid, nextUid } from './component'
/**
 * @internal
 */
export { pushWarningContext, popWarningContext } from './warning'
/**
 * @internal
 */
export { callWithErrorHandlingOnce } from './errorHandling'
/**
 * @internal
 */
export {
  createAppAPI,
  type AppMountFn,
  type AppUnmountFn,
} from './apiCreateApp'
/**
 * @internal
 */
export {
  currentInstance,
  restoreCurrentInstance,
  setCurrentInstance,
  simpleSetCurrentInstance,
} from './componentCurrentInstance'
/**
 * @internal
 */
export { registerHMR, unregisterHMR } from './hmr'
/**
 * @internal
 */
export { startMeasure, endMeasure } from './profiling'
/**
 * @internal
 */
export { initFeatureFlags } from './featureFlags'
/**
 * @internal
 */
export {
  resolveTarget as resolveTeleportTarget,
  isTeleportDisabled,
  isTeleportDeferred,
} from './components/Teleport'
/**
 * @internal
 */
export type { TeleportTargetElement } from './components/Teleport'
/**
 * @internal
 */
export {
  createAsyncComponentContext,
  useAsyncComponentState,
  isAsyncWrapper,
  performAsyncHydrate,
} from './apiAsyncComponent'
/**
 * @internal
 */
export { markAsyncBoundary } from './helpers/useId'
/**
 * @internal
 */
export { setRef } from './rendererTemplateRef'
/**
 * @internal
 */
export {
  VaporSlot,
  normalizeVNode,
  type VNodeNormalizedRef,
  type VdomSlotOutlet,
  normalizeRef,
  invokeVNodeHook,
  type VNodeHook,
} from './vnode'
/**
 * @internal
 */
export {
  ensureValidVNode,
  invokeSlotFallback,
  rawVaporSlotKey,
} from './helpers/renderSlot'
/**
 * @internal
 */
export { getComponentName, getComponentPublicInstance } from './component'
/**
 * @internal
 */
export {
  matches,
  isKeepAlive,
  activate,
  deactivate,
} from './components/KeepAlive'
/**
 * @internal
 */
export { devtoolsComponentAdded, devtoolsComponentRemoved } from './devtools'
/**
 * @internal
 */
export {
  performTransitionEnter,
  performTransitionLeave,
  invalidateMount,
  queuePostRenderEffect,
} from './renderer'
/**
 * @internal
 */
export { collectDeferredEnters } from './components/Suspense'
/**
 * @internal
 */
export { createInternalObject } from './internalObject'
/**
 * @internal
 */
export {
  MismatchTypes,
  isMismatchAllowed,
  isUnchangedResourceProp,
  toClassSet,
  isSetEqual,
  warnPropMismatch,
  toStyleMap,
  isMapEqual,
  isValidHtmlOrSvgAttribute,
  getAttributeMismatch,
  isHydratingEnabled,
  collectHydrationElements,
  logMismatchError,
  resolveCssVars,
} from './hydration'
/**
 * @internal
 */
export { createCanSetSetupRefChecker } from './rendererTemplateRef'
/**
 * @internal
 */
export { isTemplateNode, getContainerType } from './hydration'

/**
 * @internal
 */
export {
  baseResolveTransitionHooks,
  checkTransitionMode,
  enterCbKey,
  leaveCbKey,
  prepareTransitionLeave,
  prepareTransitionSwitch,
  resolveTransitionChild,
} from './components/BaseTransition'

/**
 * @internal
 */
export type { GenericComponent } from './component'

/**
 * @internal
 */
export {
  warnExtraneousAttributes,
  getFunctionalFallthrough,
  isFunctionalFallthroughKey,
  filterSingleRoot,
  shouldUpdateComponent,
  updateHOCHostEl,
} from './componentRenderUtils'

/**
 * @internal
 */
export { knownTemplateRefs, isTemplateRefKey } from './helpers/useTemplateRef'
/**
 * @internal
 */
export { setCurrentRenderingInstance } from './componentRenderContext'
/**
 * @internal
 */
export { invokeDirectiveHook } from './directives'
