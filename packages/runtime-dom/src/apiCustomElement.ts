import {
  type App,
  type Component,
  type ComponentCustomElementInterface,
  type ComponentInjectOptions,
  type ComponentObjectPropsOptions,
  type ComponentOptions,
  type ComponentOptionsBase,
  type ComponentOptionsMixin,
  type ComponentProvideOptions,
  type ComponentPublicInstance,
  type ComputedOptions,
  type ConcreteComponent,
  type CreateAppFunction,
  type CreateComponentPublicInstanceWithMixins,
  type DefineComponent,
  type Directive,
  type EmitsOptions,
  type EmitsToProps,
  type ExtractPropTypes,
  type GenericComponentInstance,
  type MethodOptions,
  type RenderFunction,
  type SetupContext,
  type SlotsType,
  type VNode,
  type VNodeProps,
  createVNode,
  defineComponent,
  nextTick,
  toRaw,
  unref,
  useInstanceInfo,
  warn,
} from '@vue/runtime-core'
import {
  camelize,
  extend,
  hasOwn,
  hyphenate,
  isArray,
  isPlainObject,
  toNumber,
} from '@vue/shared'
import { createApp, createSSRApp, render } from '.'

// marker for attr removal
const REMOVAL = {}

// constructed sheets shared by all instances of a component
const sheetsCache = new WeakMap<
  ConcreteComponent,
  { styles: string[]; sheets: CSSStyleSheet[] }
>()

export type VueElementConstructor<P = {}> = {
  new (initialProps?: Record<string, any>): VueElement & P
}

export interface CustomElementOptions {
  styles?: string[]
  shadowRoot?: boolean
  shadowRootOptions?: Omit<ShadowRootInit, 'mode'>
  nonce?: string
  styleMode?: 'style' | 'adopted'
  configureApp?: (app: App) => void
}

// defineCustomElement provides the same type inference as defineComponent
// so most of the following overloads should be kept in sync w/ defineComponent.

// overload 1: direct setup function
export function defineCustomElement<Props, RawBindings = object>(
  setup: (props: Props, ctx: SetupContext) => RawBindings | RenderFunction,
  options?: Pick<ComponentOptions, 'name' | 'inheritAttrs' | 'emits'> &
    CustomElementOptions & {
      props?: (keyof Props)[]
    },
): VueElementConstructor<Props>
export function defineCustomElement<Props, RawBindings = object>(
  setup: (props: Props, ctx: SetupContext) => RawBindings | RenderFunction,
  options?: Pick<ComponentOptions, 'name' | 'inheritAttrs' | 'emits'> &
    CustomElementOptions & {
      props?: ComponentObjectPropsOptions<Props>
    },
): VueElementConstructor<Props>

// overload 2: defineCustomElement with options object, infer props from options
export function defineCustomElement<
  // props
  RuntimePropsOptions extends ComponentObjectPropsOptions =
    ComponentObjectPropsOptions,
  PropsKeys extends string = string,
  // emits
  RuntimeEmitsOptions extends EmitsOptions = {},
  EmitsKeys extends string = string,
  // other options
  Data = {},
  SetupBindings = {},
  Computed extends ComputedOptions = {},
  Methods extends MethodOptions = {},
  Mixin extends ComponentOptionsMixin = ComponentOptionsMixin,
  Extends extends ComponentOptionsMixin = ComponentOptionsMixin,
  InjectOptions extends ComponentInjectOptions = {},
  InjectKeys extends string = string,
  Slots extends SlotsType = {},
  LocalComponents extends Record<string, Component> = {},
  Directives extends Record<string, Directive> = {},
  Exposed extends string = string,
  Provide extends ComponentProvideOptions = ComponentProvideOptions,
  // resolved types
  InferredProps = string extends PropsKeys
    ? ComponentObjectPropsOptions extends RuntimePropsOptions
      ? {}
      : ExtractPropTypes<RuntimePropsOptions>
    : { [key in PropsKeys]?: any },
  ResolvedProps = InferredProps & EmitsToProps<RuntimeEmitsOptions>,
>(
  options: CustomElementOptions & {
    props?: (RuntimePropsOptions & ThisType<void>) | PropsKeys[]
  } & ComponentOptionsBase<
      ResolvedProps,
      SetupBindings,
      Data,
      Computed,
      Methods,
      Mixin,
      Extends,
      RuntimeEmitsOptions,
      EmitsKeys,
      {}, // Defaults
      InjectOptions,
      InjectKeys,
      Slots,
      LocalComponents,
      Directives,
      Exposed,
      Provide
    > &
    ThisType<
      CreateComponentPublicInstanceWithMixins<
        Readonly<ResolvedProps>,
        SetupBindings,
        Data,
        Computed,
        Methods,
        Mixin,
        Extends,
        RuntimeEmitsOptions,
        EmitsKeys,
        {},
        false,
        InjectOptions,
        Slots,
        LocalComponents,
        Directives,
        Exposed
      >
    >,
  extraOptions?: CustomElementOptions,
): VueElementConstructor<ResolvedProps>

// overload 3: defining a custom element from the returned value of
// `defineComponent`
export function defineCustomElement<
  // this should be `ComponentPublicInstanceConstructor` but that type is not exported
  T extends { new (...args: any[]): ComponentPublicInstance<any> },
>(
  options: T,
  extraOptions?: CustomElementOptions,
): VueElementConstructor<
  T extends DefineComponent<infer P, any, any, any> ? P : unknown
>

/*@__NO_SIDE_EFFECTS__*/
export function defineCustomElement(
  options: any,
  extraOptions?: ComponentOptions,
  /**
   * @internal
   */
  _createApp?: CreateAppFunction<Element>,
): VueElementConstructor {
  let Comp = defineComponent(options, extraOptions) as any
  if (isPlainObject(Comp)) Comp = extend({}, Comp, extraOptions)
  class VueCustomElement extends VueElement {
    static def = Comp
    constructor(initialProps?: Record<string, any>) {
      super(Comp, initialProps, _createApp)
    }
  }

  return VueCustomElement
}

export const defineSSRCustomElement = /*@__NO_SIDE_EFFECTS__*/ ((
  options: any,
  extraOptions?: ComponentOptions,
) => {
  // @ts-expect-error
  return defineCustomElement(options, extraOptions, createSSRApp)
}) as typeof defineCustomElement

const BaseClass = (
  typeof HTMLElement !== 'undefined' ? HTMLElement : class {}
) as typeof HTMLElement

type InnerComponentDef = ConcreteComponent & CustomElementOptions

/**
 * @internal
 */
export let isCustomElementDefined = false

export abstract class VueElementBase<
  E = Element,
  C = Component,
  Def extends CustomElementOptions & { props?: any } = InnerComponentDef,
>
  extends BaseClass
  implements ComponentCustomElementInterface
{
  _isVueCE = true
  /**
   * @internal
   */
  _instance: GenericComponentInstance | null = null
  /**
   * @internal
   */
  _app: App | null = null
  /**
   * @internal
   */
  _root: Element | ShadowRoot
  /**
   * @internal
   */
  _nonce: string | undefined
  /**
   * @internal
   */
  _teleportTargets?: Set<Element>

  protected _connected = false
  protected _resolved = false
  protected _numberProps: Record<string, true> | null = null
  protected _styleChildren: WeakSet<object> = new WeakSet()
  protected _styleAnchors: WeakMap<
    ConcreteComponent,
    HTMLStyleElement | CSSStyleSheet
  > = new WeakMap()
  protected _pendingResolve: Promise<void> | undefined
  protected _parent: VueElementBase | undefined
  protected _patching = false
  protected _dirty = false
  protected _adoptStyles: boolean

  protected _def: Def
  protected _props: Record<string, any>
  protected _createApp: CreateAppFunction<E, C>

  /**
   * dev only
   */
  protected _styles?: (HTMLStyleElement | CSSStyleSheet)[]
  /**
   * dev only
   */
  protected _childStyles?: Map<string, (HTMLStyleElement | CSSStyleSheet)[]>
  protected _ob?: MutationObserver | null = null
  protected _slots?: Record<string, Node[]>

  /**
   * Check if this custom element needs hydration.
   * Returns true if it has a pre-rendered declarative shadow root that
   * needs to be hydrated.
   */
  protected abstract _needsHydration(): boolean
  protected abstract _mount(def: Def): void
  protected abstract _update(): void
  protected _unmount(): void {
    if (this._app) {
      this._app.unmount()
    }
    if (this._instance && this._instance.ce) {
      this._instance.ce = undefined
    }
    this._app = this._instance = null
  }

  constructor(
    /**
     * Component def - note this may be an AsyncWrapper, and this._def will
     * be overwritten by the inner component when resolved.
     */
    def: Def,
    props: Record<string, any> | undefined = {},
    createAppFn: CreateAppFunction<E, C>,
  ) {
    super()
    isCustomElementDefined = true
    this._def = def
    this._props = props
    this._createApp = createAppFn
    this._nonce = def.nonce
    this._adoptStyles =
      def.styleMode === 'adopted' &&
      'adoptedStyleSheets' in ShadowRoot.prototype

    if (this._needsHydration()) {
      this._root = this.shadowRoot!
    } else {
      if (def.shadowRoot !== false) {
        this.attachShadow(
          extend({}, def.shadowRootOptions, {
            mode: 'open',
          }) as ShadowRootInit,
        )
        this._root = this.shadowRoot!
      } else {
        this._root = this
      }
    }
  }

  connectedCallback(): void {
    // avoid resolving component if it's not connected
    if (!this.isConnected) return

    // avoid re-parsing slots if already resolved
    if (!this.shadowRoot && !this._resolved) {
      this._parseSlots()
    }
    this._connected = true

    // locate nearest Vue custom element parent for provide/inject
    let parent: Node | null = this
    while (
      (parent =
        parent &&
        // #12479 should check assignedSlot first to get correct parent
        ((parent as Element).assignedSlot ||
          parent.parentNode ||
          (parent as ShadowRoot).host))
    ) {
      if (parent instanceof VueElementBase) {
        this._parent = parent
        break
      }
    }

    if (!this._instance) {
      if (this._resolved) {
        this._mountComponent(this._def)
      } else {
        if (parent && parent._pendingResolve) {
          this._pendingResolve = parent._pendingResolve.then(() => {
            this._pendingResolve = undefined
            if (this.isConnected) {
              return this._resolveDef()
            }
          })
        } else {
          this._resolveDef()
        }
      }
    }
  }

  disconnectedCallback(): void {
    this._connected = false
    nextTick(() => {
      if (!this._connected) {
        if (this._ob) {
          this._ob.disconnect()
          this._ob = null
        }
        this._unmount()
        if (this._teleportTargets) {
          this._teleportTargets.clear()
          this._teleportTargets = undefined
        }
      }
    })
  }

  protected _setParent(
    parent: VueElementBase | undefined = this._parent,
  ): void {
    if (parent && this._instance) {
      this._instance.parent = parent._instance
      this._inheritParentContext(parent)
    }
  }

  protected _inheritParentContext(
    parent: VueElementBase | undefined = this._parent,
  ): void {
    // #13212, the provides object of the app context must inherit the provides
    // object from the parent element so we can inject values from both places
    if (parent && this._app) {
      Object.setPrototypeOf(
        this._app._context.provides,
        parent._instance!.provides,
      )
    }
  }

  private _processMutations(mutations: MutationRecord[]) {
    for (const m of mutations) {
      this._setAttr(m.attributeName!)
    }
  }

  /**
   * resolve inner component definition (handle possible async component)
   */
  private _resolveDef() {
    if (this._pendingResolve) {
      return this._pendingResolve
    }

    // set initial attrs
    for (let i = 0; i < this.attributes.length; i++) {
      this._setAttr(this.attributes[i].name)
    }

    // watch future attr changes
    this._ob = new MutationObserver(this._processMutations.bind(this))

    this._ob.observe(this, { attributes: true })

    const resolve = (def: Def) => {
      this._resolved = true
      this._pendingResolve = undefined

      const { props, styles } = def

      // cast Number-type props set before resolve
      let numberProps
      if (props && !isArray(props)) {
        for (const key in props) {
          const opt = props[key]
          if (opt === Number || (opt && opt.type === Number)) {
            const rawProps = toRaw(this._props)
            if (key in rawProps) {
              this._props[key] = toNumber(rawProps[key])
            }
            ;(numberProps || (numberProps = Object.create(null)))[
              camelize(key)
            ] = true
          }
        }
      }
      this._numberProps = numberProps
      this._resolveProps(def)

      // apply CSS
      if (this.shadowRoot) {
        this._applyStyles(styles)
      } else if (__DEV__ && styles) {
        warn(
          'Custom element style injection is not supported when using ' +
            'shadowRoot: false',
        )
      }

      // initial mount
      // skip if removed while the async definition was loading; it mounts
      // when connected again (see connectedCallback)
      if (this._connected) {
        this._mountComponent(def)
      }
    }

    const asyncDef = (this._def as ComponentOptions).__asyncLoader
    if (asyncDef) {
      const { configureApp } = this._def
      this._pendingResolve = asyncDef().then((def: any) => {
        def.configureApp = configureApp
        this._def = def
        resolve(def)
      })
      return this._pendingResolve
    } else {
      resolve(this._def)
    }
  }

  private _mountComponent(def: Def): void {
    this._mount(def)
    // apply expose after mount
    this._processExposed()
  }

  protected _processExposed(): void {
    const exposed = this._instance && this._instance.exposed
    if (!exposed) return
    for (const key in exposed) {
      if (!hasOwn(this, key)) {
        // exposed properties are readonly
        Object.defineProperty(this, key, {
          // unwrap ref to be consistent with public instance behavior
          get: () => unref(exposed[key]),
        })
      } else if (__DEV__) {
        warn(`Exposed property "${key}" already exists on custom element.`)
      }
    }
  }

  protected _processInstance(): void {
    this._instance!.ce = this
    this._instance!.isCE = true

    if (__DEV__) {
      this._instance!.ceReload = newStyles => {
        if (this._styles) {
          removeStyles(this.shadowRoot!, this._adoptStyles, this._styles)
        }
        this._styleAnchors.delete(this._def)
        this._applyStyles(newStyles)
        this._instance = null
        this._update()
      }
    }

    const dispatch = (event: string, args: any[]) => {
      this.dispatchEvent(
        new CustomEvent(
          event,
          isPlainObject(args[0])
            ? extend({ detail: args }, args[0])
            : { detail: args },
        ),
      )
    }

    this._instance!.emit = (event: string, ...args: any[]) => {
      dispatch(event, args)
      if (hyphenate(event) !== event) {
        dispatch(hyphenate(event), args)
      }
    }

    this._setParent()
  }

  private _resolveProps(def: Def): void {
    const { props } = def
    const declaredPropKeys = isArray(props) ? props : Object.keys(props || {})

    // check if there are props set pre-upgrade or connect
    for (const key of Object.keys(this)) {
      if (key[0] !== '_' && declaredPropKeys.includes(key)) {
        this._setProp(key, this[key as keyof this])
      }
    }

    // define getter/setters for declared props
    for (const key of declaredPropKeys.map(camelize)) {
      if (__DEV__ && key in Object.getPrototypeOf(this)) {
        warn(
          `Custom element prop "${key}" conflicts with an existing property ` +
            `on the element and will overwrite it.`,
        )
      }
      Object.defineProperty(this, key, {
        get(this: VueElement) {
          return this._getProp(key)
        },
        set(this: VueElement, val) {
          this._setProp(key, val, true, !this._patching)
        },
      })
    }
  }

  private _setAttr(key: string): void {
    if (key.startsWith('data-v-')) return
    const has = this.hasAttribute(key)
    let value = has ? this.getAttribute(key) : REMOVAL
    const camelKey = camelize(key)
    if (has && this._numberProps && this._numberProps[camelKey]) {
      value = toNumber(value)
    }
    this._setProp(camelKey, value, false, true)
  }

  /**
   * @internal
   */
  protected _getProp(key: string): any {
    return this._props[key]
  }

  /**
   * @internal
   */
  _setProp(
    key: string,
    val: any,
    shouldReflect = true,
    shouldUpdate = false,
  ): void {
    // vapor props are reactive: the write must not subscribe its caller to them
    if (val !== toRaw(this._props)[key]) {
      this._dirty = true
      if (val === REMOVAL) {
        delete this._props[key]
      } else {
        this._props[key] = val
        // support set key on ceVNode
        if (key === 'key' && this._app && this._app._ceVNode) {
          this._app._ceVNode!.key = val
        }
      }
      if (shouldUpdate && this._instance) {
        this._update()
      }
      // reflect
      if (shouldReflect) {
        const ob = this._ob
        if (ob) {
          this._processMutations(ob.takeRecords())
          ob.disconnect()
        }
        if (val === true) {
          this.setAttribute(hyphenate(key), '')
        } else if (typeof val === 'string' || typeof val === 'number') {
          this.setAttribute(hyphenate(key), val + '')
        } else if (!val) {
          this.removeAttribute(hyphenate(key))
        }
        ob && ob.observe(this, { attributes: true })
      }
    }
  }

  protected _applyStyles(
    styles: string[] | undefined,
    owner?: ConcreteComponent,
    parentComp?: ConcreteComponent,
  ): void {
    if (!styles) return
    if (owner) {
      if (owner === this._def || this._styleChildren.has(owner)) {
        return
      }
      this._styleChildren.add(owner)
    }

    const root = this.shadowRoot!
    const anchor = parentComp
      ? this._getStyleAnchor(parentComp) || this._getStyleAnchor(this._def)
      : null
    let added: (HTMLStyleElement | CSSStyleSheet)[]
    if (this._adoptStyles) {
      const newSheets = (added = this._getSheets(owner || this._def, styles))
      const sheets = root.adoptedStyleSheets
      const i = anchor ? sheets.indexOf(anchor as CSSStyleSheet) : -1
      root.adoptedStyleSheets =
        i < 0
          ? [...sheets, ...newSheets]
          : [...sheets.slice(0, i), ...newSheets, ...sheets.slice(i)]
    } else {
      const nonce = this._nonce
      const insertionAnchor = parentComp
        ? (anchor as HTMLStyleElement | null)
        : this._getRootStyleInsertionAnchor(root)
      added = styles.map(css => {
        const s = document.createElement('style')
        if (nonce) s.setAttribute('nonce', nonce)
        s.textContent = css
        root.insertBefore(s, insertionAnchor)
        return s
      })
    }

    if (added.length) {
      if (!parentComp) this._styleAnchors.set(this._def, added[0])
      if (owner) this._styleAnchors.set(owner, added[0])
    }

    // record for HMR
    if (__DEV__) {
      if (owner) {
        if (owner.__hmrId) {
          if (!this._childStyles) this._childStyles = new Map()
          let entry = this._childStyles.get(owner.__hmrId)
          if (!entry) {
            this._childStyles.set(owner.__hmrId, (entry = []))
          }
          entry.push(...added)
        }
      } else {
        ;(this._styles || (this._styles = [])).push(...added)
      }
    }
  }

  private _getSheets(
    comp: ConcreteComponent,
    styles: string[],
  ): CSSStyleSheet[] {
    let cached = sheetsCache.get(comp)
    if (!cached || cached.styles !== styles) {
      const sheets = styles.map(css => {
        const sheet = new CSSStyleSheet()
        sheet.replaceSync(css)
        return sheet
      })
      sheetsCache.set(comp, (cached = { styles, sheets }))
    }
    return cached.sheets
  }

  private _getStyleAnchor(
    comp?: ConcreteComponent,
  ): HTMLStyleElement | CSSStyleSheet | null {
    if (!comp) {
      return null
    }
    const root = this.shadowRoot!
    const anchor = this._styleAnchors.get(comp)
    if (
      anchor &&
      (this._adoptStyles
        ? root.adoptedStyleSheets.includes(anchor as CSSStyleSheet)
        : (anchor as HTMLStyleElement).parentNode === root)
    ) {
      return anchor
    }
    if (anchor) {
      this._styleAnchors.delete(comp)
    }
    return null
  }

  private _getRootStyleInsertionAnchor(root: ShadowRoot): ChildNode | null {
    for (let i = 0; i < root.childNodes.length; i++) {
      const node = root.childNodes[i]
      if (!(node instanceof HTMLStyleElement)) {
        return node
      }
    }
    return null
  }

  /**
   * Only called when shadowRoot is false
   */
  private _parseSlots() {
    const slots: VueElementBase['_slots'] = (this._slots = {})
    let n
    while ((n = this.firstChild)) {
      const slotName =
        (n.nodeType === 1 && (n as Element).getAttribute('slot')) || 'default'
      ;(slots[slotName] || (slots[slotName] = [])).push(n)
      this.removeChild(n)
    }
  }

  /**
   * Only called when shadowRoot is false
   */
  protected _renderSlots(): void {
    const outlets = this._getSlots()
    const scopeId = this._instance!.type.__scopeId
    for (let i = 0; i < outlets.length; i++) {
      const o = outlets[i] as HTMLSlotElement
      const slotName = o.getAttribute('name') || 'default'
      const content = this._slots![slotName]
      const parent = o.parentNode!
      if (content) {
        for (const n of content) {
          // for :slotted css
          if (scopeId && n.nodeType === 1) {
            const id = scopeId + '-s'
            const walker = document.createTreeWalker(n, 1)
            ;(n as Element).setAttribute(id, '')
            let child
            while ((child = walker.nextNode())) {
              ;(child as Element).setAttribute(id, '')
            }
          }
          parent.insertBefore(n, o)
        }
      } else {
        while (o.firstChild) parent.insertBefore(o.firstChild, o)
      }
      parent.removeChild(o)
    }
  }

  /**
   * @internal
   */
  private _getSlots(): HTMLSlotElement[] {
    const roots: Element[] = [this]
    if (this._teleportTargets) {
      roots.push(...this._teleportTargets)
    }

    const slots = new Set<HTMLSlotElement>()
    for (const root of roots) {
      const found = root.querySelectorAll<HTMLSlotElement>('slot')
      for (let i = 0; i < found.length; i++) {
        slots.add(found[i])
      }
    }

    return Array.from(slots)
  }

  /**
   * @internal
   */
  _injectChildStyle(
    comp: ConcreteComponent & CustomElementOptions,
    parentComp?: ConcreteComponent,
  ): void {
    this._applyStyles(comp.styles, comp, parentComp)
  }

  /**
   * @internal
   */
  _beginPatch(): void {
    this._patching = true
    this._dirty = false
  }

  /**
   * @internal
   */
  _endPatch(): void {
    this._patching = false
    if (this._dirty && this._instance) {
      this._update()
    }
  }

  /**
   * @internal
   */
  _hasShadowRoot(): boolean {
    // `_def` is replaced by the resolved async component, which does not
    // carry the host's shadowRoot option, so consult the root actually
    // created for this host.
    return this._root !== this
  }

  /**
   * @internal
   */
  _removeChildStyle(comp: ConcreteComponent): void {
    if (__DEV__) {
      this._styleChildren.delete(comp)
      this._styleAnchors.delete(comp)
      if (this._childStyles && comp.__hmrId) {
        // clear old styles
        const oldStyles = this._childStyles.get(comp.__hmrId)
        if (oldStyles) {
          removeStyles(this.shadowRoot!, this._adoptStyles, oldStyles)
        }
      }
    }
  }
}

export class VueElement extends VueElementBase<
  Element,
  Component,
  InnerComponentDef
> {
  constructor(
    def: InnerComponentDef,
    props: Record<string, any> | undefined = {},
    createAppFn: CreateAppFunction<Element, Component> = createApp,
  ) {
    super(def, props, createAppFn)
  }

  protected _needsHydration(): boolean {
    if (this.shadowRoot && this._createApp !== createApp) {
      return true
    } else {
      if (__DEV__ && this.shadowRoot) {
        warn(
          `Custom element has pre-rendered declarative shadow root but is not ` +
            `defined as hydratable. Use \`defineSSRCustomElement\`.`,
        )
      }
    }
    return false
  }

  protected _mount(def: InnerComponentDef): void {
    if ((__DEV__ || __FEATURE_PROD_DEVTOOLS__) && !def.name) {
      // @ts-expect-error
      def.name = 'VueElement'
    }
    this._app = this._createApp(def)
    this._inheritParentContext()
    if (def.configureApp) {
      def.configureApp(this._app)
    }
    this._app._ceVNode = this._createVNode()
    this._app.mount(this._root)
  }

  protected _update(): void {
    if (!this._app) return
    const vnode = this._createVNode()
    vnode.appContext = this._app._context
    render(vnode, this._root)
  }

  private _createVNode(): VNode<any, any> {
    const baseProps: VNodeProps = {}
    if (!this.shadowRoot) {
      baseProps.onVnodeMounted = baseProps.onVnodeUpdated =
        this._renderSlots.bind(this)
    }
    const vnode = createVNode(this._def, extend(baseProps, this._props))
    if (!this._instance) {
      vnode.ce = instance => {
        this._instance = instance
        this._processInstance()
      }
    }
    return vnode
  }
}

/**
 * dev only
 */
function removeStyles(
  root: ShadowRoot,
  adopted: boolean,
  styles: (HTMLStyleElement | CSSStyleSheet)[],
) {
  if (adopted) {
    root.adoptedStyleSheets = root.adoptedStyleSheets.filter(
      s => !styles.includes(s),
    )
  } else {
    styles.forEach(s => root.removeChild(s as HTMLStyleElement))
  }
  styles.length = 0
}

export function useHost(caller?: string): VueElementBase | null {
  const instance = useInstanceInfo()
  const el = instance && (instance.ce as VueElementBase)
  if (el) {
    return el
  } else if (__DEV__) {
    if (!instance) {
      warn(
        `${caller || 'useHost'} called without an active component instance.`,
      )
    } else {
      warn(
        `${caller || 'useHost'} can only be used in components defined via ` +
          `defineCustomElement.`,
      )
    }
  }
  return null
}

/**
 * Retrieve the shadowRoot of the current custom element. Only usable in setup()
 * of a `defineCustomElement` component.
 */
export function useShadowRoot(): ShadowRoot | null {
  const el = __DEV__ ? useHost('useShadowRoot') : useHost()
  return el && el.shadowRoot
}
