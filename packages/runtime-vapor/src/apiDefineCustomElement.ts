import { shallowReactive } from '@vue/reactivity'
import { extend, isFunction, isPlainObject } from '@vue/shared'
import { createVaporApp, createVaporSSRApp, defineVaporComponent } from '.'
import {
  type ComponentObjectPropsOptions,
  type CreateAppFunction,
  type CustomElementOptions,
  type EmitFn,
  type EmitsOptions,
  type EmitsToProps,
  type ExtractPropTypes,
  VueElementBase,
  flushOnAppMount,
  getNextUid,
  warn,
} from '@vue/runtime-dom'
import {
  type VaporComponent,
  type VaporComponentInstance,
  type VaporComponentOptions,
  createComponent,
  mountComponent,
  unmountComponent,
} from './component'
import { type Block, insert, registerNestedVDOMCleanup } from './block'
import {
  adoptElement,
  captureHydrationCursor,
  currentHydrationNode,
  hydrateBlock,
  hydrateElementChildren,
  isHydrating,
  isRecreatedNode,
  locateHydrationNode,
  runWithoutHydration,
  withHydration,
} from './dom/hydration'
import { createElement } from './dom/node'
import { setDynamicProps } from './dom/prop'
import { getCurrentScopeIds } from './scopeId'
import { setElementScopeIds, setElementScopeIdsDeep } from './dom/scopeIdStamp'
import {
  DynamicFragment,
  finishBlockCreation,
  runWithRenderCtx,
} from './fragment'
import { SLOT_FRAGMENT, SLOT_STATIC } from './fragmentFlags'
import { type RenderContext, withRenderContext } from './renderContext'
import { renderEffect } from './renderEffect'
import { withOnce } from './once'
import type {
  DefineVaporComponent,
  DefineVaporSetupFnComponent,
  VaporRenderResult,
} from './apiDefineComponent'
import {
  type StaticSlots,
  type VaporSlot,
  registerCustomElementSlot,
} from './componentSlots'

export type VaporElementConstructor<P = {}> = {
  new (initialProps?: Record<string, any>): VaporElement & P
}

type VaporCustomElementHydrate = (
  container: ParentNode,
  createComponent: () => void,
) => void

const vaporCustomElementHydrates = new WeakMap<
  Function,
  VaporCustomElementHydrate
>()

// overload 1: direct setup function
export function defineVaporCustomElement<Props, RawBindings = object>(
  setup: (
    props: Props,
    ctx: {
      attrs: Record<string, any>
      slots: StaticSlots
      emit: EmitFn
      expose: (exposed: Record<string, any>) => void
    },
  ) => RawBindings | VaporRenderResult,
  options?: Pick<VaporComponentOptions, 'name' | 'inheritAttrs' | 'emits'> &
    CustomElementOptions & {
      props?: (keyof NoInfer<Props>)[]
    },
): VaporElementConstructor<Props>
export function defineVaporCustomElement<Props, RawBindings = object>(
  setup: (
    props: Props,
    ctx: {
      attrs: Record<string, any>
      slots: StaticSlots
      emit: EmitFn
      expose: (exposed: Record<string, any>) => void
    },
  ) => RawBindings | VaporRenderResult,
  options?: Pick<VaporComponentOptions, 'name' | 'inheritAttrs' | 'emits'> &
    CustomElementOptions & {
      props?: ComponentObjectPropsOptions<Props>
    },
): VaporElementConstructor<Props>

// overload 2: defineVaporCustomElement with options object, infer props from options
export function defineVaporCustomElement<
  // props
  RuntimePropsOptions extends ComponentObjectPropsOptions =
    ComponentObjectPropsOptions,
  RuntimePropsKeys extends string = string,
  // emits
  RuntimeEmitsOptions extends EmitsOptions = {},
  RuntimeEmitsKeys extends string = string,
  Slots extends StaticSlots = StaticSlots,
  // resolved types
  InferredProps = string extends RuntimePropsKeys
    ? ComponentObjectPropsOptions extends RuntimePropsOptions
      ? {}
      : ExtractPropTypes<RuntimePropsOptions>
    : { [key in RuntimePropsKeys]?: any },
  ResolvedProps = InferredProps & EmitsToProps<RuntimeEmitsOptions>,
>(
  options: CustomElementOptions & {
    props?: (RuntimePropsOptions & ThisType<void>) | RuntimePropsKeys[]
    emits?: RuntimeEmitsOptions | RuntimeEmitsKeys[]
    slots?: Slots
    setup?: (
      props: Readonly<InferredProps>,
      ctx: {
        attrs: Record<string, any>
        slots: Slots
        emit: EmitFn<RuntimeEmitsOptions>
        expose: (exposed: Record<string, any>) => void
      },
    ) => any
  } & ThisType<void>,
  extraOptions?: CustomElementOptions,
): VaporElementConstructor<ResolvedProps>

// overload 3: defining a custom element from the returned value of
// `defineVaporComponent`
export function defineVaporCustomElement<
  T extends
    | DefineVaporComponent<any, any, any, any, any, any, any, any, any, any>
    | DefineVaporSetupFnComponent<any, any, any, any, any>,
>(
  options: T,
  extraOptions?: CustomElementOptions,
): VaporElementConstructor<
  T extends DefineVaporComponent<
    infer RuntimePropsOptions,
    any,
    any,
    any,
    any,
    any,
    any,
    any,
    any,
    any
  >
    ? ComponentObjectPropsOptions extends RuntimePropsOptions
      ? {}
      : ExtractPropTypes<RuntimePropsOptions>
    : T extends DefineVaporSetupFnComponent<
          infer P extends Record<string, any>,
          any,
          any,
          any,
          any
        >
      ? P
      : unknown
>

/*@__NO_SIDE_EFFECTS__*/
export function defineVaporCustomElement(
  options: any,
  extraOptions?: Omit<VaporComponentOptions, 'setup'> & CustomElementOptions,
  /**
   * @internal
   */
  _createApp?: CreateAppFunction<ParentNode, VaporComponent>,
  /**
   * @internal
   */
  _hydrate?: VaporCustomElementHydrate,
): VaporElementConstructor {
  let Comp = defineVaporComponent(options, extraOptions)
  if (isPlainObject(Comp)) Comp = extend({}, Comp, extraOptions)
  class VaporCustomElement extends VaporElement {
    static def = Comp

    constructor(initialProps?: Record<string, any>) {
      super(Comp, initialProps, _createApp)
    }
  }

  if (_hydrate) {
    vaporCustomElementHydrates.set(VaporCustomElement, _hydrate)
  }

  return VaporCustomElement
}

export const defineVaporSSRCustomElement = /*@__NO_SIDE_EFFECTS__*/ ((
  options: any,
  extraOptions?: Omit<VaporComponentOptions, 'setup'>,
) => {
  return defineVaporCustomElement(
    options,
    extraOptions,
    // @ts-expect-error
    createVaporSSRApp,
    withHydration,
  )
}) as typeof defineVaporCustomElement

type VaporInnerComponentDef = VaporComponent & CustomElementOptions

export class VaporElement extends VueElementBase<
  ParentNode,
  VaporComponent,
  VaporInnerComponentDef
> {
  constructor(
    def: VaporInnerComponentDef,
    props: Record<string, any> | undefined = {},
    createAppFn: CreateAppFunction<ParentNode, VaporComponent> = createVaporApp,
  ) {
    super(def, shallowReactive(props), createAppFn)
  }

  protected _needsHydration(): boolean {
    const hydrate = vaporCustomElementHydrates.get(this.constructor)
    if (this.shadowRoot && hydrate) {
      return true
    } else {
      if (__DEV__ && this.shadowRoot) {
        warn(
          `Custom element has pre-rendered declarative shadow root but is not ` +
            `defined as hydratable. Use \`defineVaporSSRCustomElement\`.`,
        )
      }
    }
    return false
  }
  protected _mount(def: VaporInnerComponentDef): void {
    if ((__DEV__ || __FEATURE_PROD_DEVTOOLS__) && !def.name) {
      def.name = 'VaporElement'
    }

    this._app = this._createApp(this._def)
    this._inheritParentContext()
    if (this._def.configureApp) {
      this._def.configureApp(this._app)
    }

    // the component is created before the app mounts it, so the root mount
    // flush has to cover the jobs queued while creating it (template refs,
    // mounted hooks of children)
    flushOnAppMount(() => {
      // create component in hydration context
      const hydrate = vaporCustomElementHydrates.get(this.constructor)
      if (this.shadowRoot && hydrate) {
        hydrate(this._root, this._createComponent.bind(this))
      } else {
        this._createComponent()
      }

      this._app!.mount(this._root)
    }, getNextUid())
  }

  protected _update(): void {
    // Unlike VDOM custom elements, Vapor does not synchronously patch the root
    // component in _update(). CE props are reactive, so property writes update
    // in the next scheduler flush. Attribute writes are delivered by
    // MutationObserver first; compared with VDOM CE, which patches inside
    // _update(), they become visible one tick later.
    if (__DEV__ && !this._instance) {
      // HMR reload dropped the instance: no patch replaces a vapor root, so
      // its component is created again in the app it is mounted in
      const app = this._app!
      unmountComponent(app._ceComponent as VaporComponentInstance, this._root)
      this._createComponent()
      mountComponent(app._ceComponent as VaporComponentInstance, this._root)
      // the root that unmounting the app tears down
      app._instance = app._ceComponent!
    }
  }

  protected _unmount(): void {
    if (this._app) {
      this._app.unmount()
    }
    if (this._instance && this._instance.ce) {
      this._instance.ce = undefined
    }
    this._app = this._instance = null
  }

  private _createComponent() {
    registerCustomElementSlot(createCustomElementSlot)
    const ce = (instance: VaporComponentInstance) => {
      this._app!._ceComponent = this._instance = instance
      this._processInstance()
    }

    createComponent(
      this._def,
      // Host properties are values; a function property is not a prop getter.
      { $: [() => this._props] },
      this.shadowRoot ? undefined : this._createSlots(),
      undefined,
      undefined,
      this._app!._context,
      true,
      ce,
    )
  }

  /**
   * Only called when shadowRoot is false. The light DOM children parsed on
   * connect become static slots, so `<slot/>` outlets render them in place
   * through the normal slot pipeline instead of a native outlet that has to
   * be replaced after mount.
   */
  private _createSlots(): StaticSlots | undefined {
    const parsed = this._slots
    if (!parsed) return
    const scopeId = this._def.__scopeId
    let slots: StaticSlots | undefined
    for (const name in parsed) {
      const nodes = parsed[name]
      // for :slotted css
      if (scopeId) {
        const ids = [scopeId + '-s']
        for (const n of nodes) {
          if (n.nodeType === 1) setElementScopeIdsDeep(n as Element, ids)
        }
      }
      ;(slots || (slots = {}))[name] = () => nodes
    }
    return slots
  }
}

function createCustomElementSlot(
  name: string | (() => string),
  slotProps: Record<string, any>,
  fallback: VaporSlot | undefined,
  once: boolean,
  isStatic: boolean,
  outletCtx: RenderContext,
  flattened: number,
  insertionParent: ParentNode | undefined,
  insertionAnchor: Node | null | undefined,
): Block {
  if (once && fallback) {
    const originalFallback = fallback
    fallback = () => withOnce(originalFallback)
  }
  const hydrationCursor = isHydrating ? captureHydrationCursor() : false
  const outlet = withRenderContext(
    outletCtx,
    () =>
      new DynamicFragment(
        SLOT_FRAGMENT | flattened | (isStatic ? SLOT_STATIC : 0),
        __DEV__ ? 'slot' : undefined,
        false,
        false,
        insertionAnchor,
        insertionParent,
      ),
  )
  // in custom element mode, render <slot/> as an actual slot outlet so the
  // shadow root projects light DOM content natively. A dynamic name is read
  // inside the prop effect.
  const el = isHydrating
    ? (locateHydrationNode(),
      adoptElement(currentHydrationNode, 'slot', undefined, true))
    : createElement('slot')
  const scopeIds = getCurrentScopeIds()
  if (scopeIds && (!isHydrating || isRecreatedNode(el))) {
    setElementScopeIds(el, scopeIds)
  }
  const setSlotProps = () => {
    const slotName = isFunction(name) ? name() : name
    setDynamicProps(el, [
      slotProps,
      slotName !== 'default' ? { name: slotName } : {},
    ])
  }
  // Native slot outlets have no component boundary to snapshot props, so
  // v-once applies here by skipping the reactive prop effect.
  if (once) setSlotProps()
  else renderEffect(setSlotProps)
  if (fallback) {
    const fallbackFn = fallback
    runWithRenderCtx(outlet, () => {
      if (isHydrating && !isRecreatedNode(el)) {
        hydrateElementChildren(el, () => {
          const block = hydrateBlock(fallbackFn)
          registerNestedVDOMCleanup(block)
        })
      } else {
        const mountFallback = () => {
          const block = fallbackFn()
          insert(block, el)
          registerNestedVDOMCleanup(block)
        }
        if (isHydrating) runWithoutHydration(mountFallback)
        else mountFallback()
      }
    })
  }
  outlet.nodes = el
  finishBlockCreation(
    outlet,
    outlet.anchor,
    hydrationCursor,
    insertionParent,
    insertionAnchor,
    true,
  )
  return outlet
}
