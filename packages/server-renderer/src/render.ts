import {
  type AsyncComponentInternalOptions,
  Comment,
  type Component,
  type ComponentInternalInstance,
  type ConcreteComponent,
  type DirectiveBinding,
  ErrorCodes,
  Fragment,
  type FunctionalComponent,
  type Slot,
  type Slots,
  Static,
  Text,
  type VNode,
  type VNodeArrayChildren,
  type VNodeProps,
  type VNodeTypes,
  type VaporInVdomInterface,
  type VdomSlotOutlet,
  cloneVNode,
  createVNode,
  defineAsyncComponent,
  handleError,
  mergeProps,
  renderSlot,
  ssrContextKey,
  ssrUtils,
  warn,
} from '@vue/runtime-dom'
import {
  EMPTY_OBJ,
  NOOP,
  PatchFlags,
  ShapeFlags,
  escapeHtml,
  escapeHtmlComment,
  hasOwn,
  isArray,
  isFunction,
  isPromise,
  isString,
  isVoidTag,
} from '@vue/shared'
import { ssrRenderAttrs } from './helpers/ssrRenderAttrs'
import { type SSRSlot, ssrRenderSlotInner } from './helpers/ssrRenderSlot'
import { ssrCompile } from './helpers/ssrCompile'
import { ssrRenderTeleport } from './helpers/ssrRenderTeleport'

const {
  createComponentInstance,
  setCurrentRenderingInstance,
  setupComponent,
  renderComponentRoot,
  isVNode,
  normalizeVNode,
  pushWarningContext,
  popWarningContext,
  VaporSlot,
  rawVaporSlotKey,
  invokeSlotFallback,
  filterSingleRoot,
  setBlockTrackingState,
  setDeferElementSlots,
  setVaporInteropEnabled,
} = ssrUtils

function renderRoot(instance: ComponentInternalInstance): VNode {
  const prev = setDeferElementSlots(true)
  try {
    return renderComponentRoot(instance)
  } finally {
    setDeferElementSlots(prev)
  }
}

export type SSRBuffer = SSRBufferItem[] & { hasAsync?: boolean }
export type SSRBufferItem = string | SSRBuffer | Promise<SSRBuffer>
export type PushFn = (item: SSRBufferItem) => void
export type Props = Record<string, unknown>

export type SSRContext = {
  [key: string]: any
  teleports?: Record<string, string>
  /**
   * @internal
   */
  __teleportBuffers?: Record<string, SSRBuffer>
  /**
   * @internal
   */
  __watcherHandles?: (() => void)[]
  /**
   * @internal
   */
  __instanceScopes?: { stop: () => void }[]
}

export function cleanupContext(context: SSRContext): void {
  let firstError: unknown
  if (context.__watcherHandles) {
    for (const unwatch of context.__watcherHandles) {
      try {
        unwatch()
      } catch (err) {
        if (firstError === undefined) firstError = err
      }
    }
    context.__watcherHandles.length = 0
  }
  if (context.__instanceScopes) {
    for (const scope of context.__instanceScopes) {
      try {
        scope.stop()
      } catch (err) {
        if (firstError === undefined) firstError = err
      }
    }
    context.__instanceScopes.length = 0
  }
  if (firstError !== undefined) {
    throw firstError
  }
}

// Each component has a buffer array.
// A buffer array can contain one of the following:
// - plain string
// - A resolved buffer (recursive arrays of strings that can be unrolled
//   synchronously)
// - An async buffer (a Promise that resolves to a resolved buffer)
export function createBuffer() {
  let appendable = false
  const buffer: SSRBuffer = []
  return {
    getBuffer(): SSRBuffer {
      // Return static buffer and await on items during unroll stage
      return buffer
    },
    push(item: SSRBufferItem): void {
      const isStringItem = isString(item)
      if (appendable && isStringItem) {
        buffer[buffer.length - 1] += item as string
        return
      }
      buffer.push(item)
      appendable = isStringItem
      if (isPromise(item) || (isArray(item) && item.hasAsync)) {
        // promise, or child buffer with async, mark as async.
        // this allows skipping unnecessary await ticks during unroll stage
        buffer.hasAsync = true
      }
    },
  }
}

// What `renderSlot` asks of the vapor interop for an outlet whose content is
// a forwarded vapor slot: the outlet then renders as the slot's own would,
// its fallback in place of content that renders nothing.
const vaporOutlets: WeakMap<VNodeArrayChildren, VdomSlotOutlet> = new WeakMap()
const vaporInterface = {
  attachSlotOutlet(content, fallback, owner) {
    const lone = isVaporSlotContent(content)
    if (lone) vaporOutlets.set(content, { fallback, owner })
    return lone
  },
} as VaporInVdomInterface

// Whether the content is one vapor slot, past comments and the fragments of
// outlets (empty ones too, not lists), as the interop's `findLoneSlot`.
export function isVaporSlotContent(children: VNodeArrayChildren): boolean {
  const lone = findVaporSlot(children)
  vaporSlot = null
  return lone
}

let vaporSlot: VNode | null = null
function findVaporSlot(children: VNodeArrayChildren): boolean {
  for (let i = 0; i < children.length; i++) {
    const child = children[i]
    if (!isVNode(child)) return false
    if (child.type === VaporSlot) {
      if (vaporSlot) return false
      vaporSlot = child
    } else if (child.type === Fragment) {
      if (
        (child.patchFlag > 0 &&
          child.patchFlag &
            (PatchFlags.KEYED_FRAGMENT | PatchFlags.UNKEYED_FRAGMENT)) ||
        !findVaporSlot(child.children as VNodeArrayChildren)
      ) {
        return false
      }
    } else if (child.type !== Comment) {
      return false
    }
  }
  return true
}

// The bundler build of `vue` has the client's `defineVaporAsyncComponent` on the
// server too, and that wrapper has nothing to render there. Render the vdom
// wrapper of the same source, which the Node build exports under that name.
const ssrAsyncWrappers: WeakMap<object, ConcreteComponent> = new WeakMap()

export function renderComponentVNode(
  vnode: VNode,
  parentComponent: ComponentInternalInstance | null = null,
  slotScopeId?: string,
): SSRBuffer | Promise<SSRBuffer> {
  const { __asyncLoader: load, __asyncSource: source } =
    vnode.type as AsyncComponentInternalOptions
  if (source) {
    let wrapper = ssrAsyncWrappers.get(load!)
    if (!wrapper) {
      wrapper = defineAsyncComponent(source) as ConcreteComponent
      ssrAsyncWrappers.set(load!, wrapper)
    }
    vnode.type = wrapper
  }
  // Slots written in a vapor component are marked as the client marks them,
  // where they are created since they can be passed on as they are: an
  // outlet rendered as a vnode (`renderSlot`) then holds them as a vapor
  // slot, valid however little they render, like the client does. A render
  // function calling one itself gets that vapor slot too, as it does from the
  // client's slots proxy: only an ssr outlet, passing `push`, renders the slot.
  const ctx = vnode.ctx
  const slots = vnode.children as Record<string, any>
  if (
    vnode.shapeFlag & ShapeFlags.SLOTS_CHILDREN &&
    ctx &&
    ctx.type.__vapor &&
    // compiled: slots handed over with `h()` are vdom slots on the client too
    slots._
  ) {
    for (const name in slots) {
      const slot = slots[name]
      // a cloned vnode shares its slots: wrapped once
      if (isFunction(slot) && !slot[rawVaporSlotKey]) {
        const wrapped: any = (
          props: Props,
          push: PushFn | undefined,
          parent: ComponentInternalInstance | null,
          scopeId: string | null,
        ) => {
          if (push) return slot(props, push, parent, scopeId)
          const vnode = renderSlot({ [name]: slot }, name, props)
          // called from a slot called by hand: the content, out of its fragment
          if (vnode.type === Fragment) return vnode.children
          // content rather than an outlet, as the client's slots proxy hands
          // it out: what `cloneVNode` adds to it is for the content root, and
          // the slot props stay as given
          const vs = vnode.vs!
          vs.props = vnode.props!
          vnode.props = vnode.key != null ? { key: vnode.key } : null
          vs.attrs = EMPTY_OBJ
          return [vnode]
        }
        slot[rawVaporSlotKey] = wrapped[rawVaporSlotKey] = slot
        // already normalized, so slot normalization keeps it as is
        wrapped._n = true
        slots[name] = wrapped
      }
    }
    if (!ctx.appContext.vapor) {
      ctx.appContext.vapor = vaporInterface
      setVaporInteropEnabled()
    }
  }
  const instance = (vnode.component = createComponentInstance(
    vnode,
    parentComponent,
    null,
  ))
  const context = instance.appContext.provides[ssrContextKey as any] as
    | SSRContext
    | undefined
  if (context) {
    ;(context.__instanceScopes || (context.__instanceScopes = [])).push(
      instance.scope,
    )
  }
  if (__DEV__) pushWarningContext(vnode)
  const res = setupComponent(instance, true /* isSSR */)
  if (__DEV__) popWarningContext()
  const hasAsyncSetup = isPromise(res)
  let prefetches = instance.sp /* LifecycleHooks.SERVER_PREFETCH */
  let p: Promise<SSRBuffer>
  if (hasAsyncSetup || prefetches) {
    p = Promise.resolve(res as Promise<void>)
      .then(() => {
        // instance.sp may be null until an async setup resolves, so evaluate it here
        if (hasAsyncSetup) prefetches = instance.sp
        if (prefetches) {
          try {
            return Promise.all(
              prefetches.map(prefetch => prefetch.call(instance.proxy)),
            ).catch(NOOP)
          } catch {
            // The wrapped lifecycle hook has already reported the error.
          }
        }
      })
      .then(() => renderComponentSubTree(instance, slotScopeId))
  } else {
    try {
      return renderComponentSubTree(instance, slotScopeId)
    } catch (err) {
      // let the SSR buffer propagate the error so parent render functions
      // don't handle the same error again
      p = Promise.reject(err)
    }
  }
  // Observe rejections before the buffer reaches this component, but let the
  // caller receive them by returning the original promise.
  p.catch(NOOP)
  return p
}

function renderComponentSubTree(
  instance: ComponentInternalInstance,
  slotScopeId?: string,
): SSRBuffer {
  if (__DEV__) pushWarningContext(instance.vnode)
  const { getBuffer, push } = createBuffer()
  // SSR can render a child synchronously inside a parent slot that disabled
  // block tracking. Each component's own render starts with tracking enabled.
  const prev = setBlockTrackingState(1)
  try {
    renderComponentContent(instance, push, slotScopeId)
  } finally {
    setBlockTrackingState(prev)
    if (__DEV__) popWarningContext()
  }
  return getBuffer()
}

function renderComponentContent(
  instance: ComponentInternalInstance,
  push: PushFn,
  slotScopeId?: string,
): void {
  const comp = instance.type as Component
  if (isFunction(comp)) {
    let root = renderRoot(instance)
    // #5817 scope ID attrs not falling through if functional component doesn't
    // have props
    if (!(comp as FunctionalComponent).props) {
      for (const key in instance.attrs) {
        if (key.startsWith(`data-v-`)) {
          ;(root.props || (root.props = {}))[key] = ``
        }
      }
    }
    renderVNode(push, (instance.subTree = root), instance, slotScopeId)
  } else {
    if (
      (!instance.render || instance.render === NOOP) &&
      !instance.ssrRender &&
      !comp.ssrRender &&
      isString(comp.template)
    ) {
      comp.ssrRender = ssrCompile(comp.template, instance)
    }

    const ssrRender = instance.ssrRender || comp.ssrRender
    if (ssrRender) {
      // optimized
      // resolve fallthrough attrs
      let attrs = instance.inheritAttrs !== false ? instance.attrs : undefined
      let hasCloned = false

      let cur = instance
      while (true) {
        const scopeId = cur.vnode.scopeId
        if (scopeId) {
          if (!hasCloned) {
            attrs = { ...attrs }
            hasCloned = true
          }
          attrs![scopeId] = ''
        }
        const parent = cur.parent
        if (parent && parent.subTree && parent.subTree === cur.vnode) {
          // parent is a non-SSR compiled component and is rendering this
          // component as root. inherit its scopeId if present.
          cur = parent as ComponentInternalInstance
        } else {
          break
        }
      }

      if (slotScopeId) {
        if (!hasCloned) attrs = { ...attrs }
        const slotScopeIdList = slotScopeId.trim().split(' ')
        for (let i = 0; i < slotScopeIdList.length; i++) {
          attrs![slotScopeIdList[i]] = ''
        }
      }

      // set current rendering instance for asset resolution
      const prev = setCurrentRenderingInstance(instance)
      try {
        ssrRender(
          instance.proxy,
          push,
          instance,
          attrs,
          // compiler-optimized bindings
          instance.props,
          instance.setupState,
          instance.data,
          instance.ctx,
        )
      } catch (err) {
        handleError(err, instance, ErrorCodes.RENDER_FUNCTION)
      } finally {
        setCurrentRenderingInstance(prev)
      }
    } else if (instance.render && instance.render !== NOOP) {
      renderVNode(
        push,
        (instance.subTree = renderRoot(instance)),
        instance,
        slotScopeId,
      )
    } else {
      const componentName = comp.name || comp.__file || `<Anonymous>`
      warn(`Component ${componentName} is missing template or render function.`)
      push(`<!---->`)
    }
  }
}

export function renderVNode(
  push: PushFn,
  vnode: VNode,
  parentComponent: ComponentInternalInstance,
  slotScopeId?: string,
): void {
  const { type, shapeFlag, children, dirs, props } = vnode
  if (dirs) {
    vnode.props = applySSRDirectives(vnode, props, dirs)
  }

  switch (type) {
    case Text:
      push(escapeHtml(children as string))
      break
    case Comment:
      push(
        children
          ? `<!--${escapeHtmlComment(children as string)}-->`
          : `<!---->`,
      )
      break
    case Static:
      push(children as string)
      break
    case Fragment: {
      if (vnode.slotScopeIds) {
        slotScopeId =
          (slotScopeId ? slotScopeId + ' ' : '') + vnode.slotScopeIds.join(' ')
      }
      const outlet =
        vnode.vo && vaporOutlets.get(children as VNodeArrayChildren)
      if (outlet) {
        renderVaporOutlet(
          push,
          (_, push) =>
            renderVNodeChildren(
              push,
              children as VNodeArrayChildren,
              parentComponent,
              slotScopeId,
            ),
          null,
          outlet,
          parentComponent,
          slotScopeId,
        )
        break
      }
      // a slot fallback (`renderSlot`) is marked like `ssrRenderSlot` does
      push(shapeFlag & ShapeFlags.SLOT_FALLBACK ? `<!--[!-->` : `<!--[-->`) // open
      renderVNodeChildren(
        push,
        children as VNodeArrayChildren,
        parentComponent,
        slotScopeId,
      )
      push(`<!--]-->`) // close
      break
    }
    case VaporSlot: {
      // the vapor slot an outlet rendered as a vnode holds: rendered as the
      // outlet itself would be, with the range and the fallback of that outlet
      if (vnode.slotScopeIds) {
        slotScopeId =
          (slotScopeId ? slotScopeId + ' ' : '') + vnode.slotScopeIds.join(' ')
      }
      const { slot, outlets, props, attrs } = vnode.vs!
      renderVaporOutlet(
        push,
        slot,
        props || vnode.props,
        outlets && outlets[0],
        parentComponent,
        slotScopeId,
        // most content is never cloned: its root then renders as it is
        attrs && attrs !== EMPTY_OBJ && Object.keys(attrs).length
          ? attrs
          : undefined,
      )
      break
    }
    default:
      if (shapeFlag & ShapeFlags.ELEMENT) {
        renderElementVNode(push, vnode, parentComponent, slotScopeId)
      } else if (shapeFlag & ShapeFlags.COMPONENT) {
        push(renderComponentVNode(vnode, parentComponent, slotScopeId))
      } else if (shapeFlag & ShapeFlags.TELEPORT) {
        renderTeleportVNode(push, vnode, parentComponent, slotScopeId)
      } else if (shapeFlag & ShapeFlags.SUSPENSE) {
        renderVNode(push, vnode.ssContent!, parentComponent, slotScopeId)
      } else {
        warn(
          '[@vue/server-renderer] Invalid VNode type:',
          type,
          `(${typeof type})`,
        )
      }
  }
}

// An outlet rendered as a vnode, as `ssrRenderSlot` renders one written in a
// template: its range, the fallback when the slot renders nothing.
function renderVaporOutlet(
  push: PushFn,
  slot: SSRSlot,
  props: Props | null,
  outlet: VdomSlotOutlet | undefined,
  parentComponent: ComponentInternalInstance,
  slotScopeId?: string,
  // what `cloneVNode` added to the slot's content, for the root it renders
  attrs?: Props,
): void {
  // the outlet is written in the component whose tree this is
  const prev = setCurrentRenderingInstance(parentComponent)
  ssrRenderSlotInner(
    { default: slot },
    'default',
    props,
    outlet
      ? () => {
          let children = invokeSlotFallback(outlet.fallback, outlet.owner)
          // the fallback showing in place of the content inherits them, as
          // the root of a vdom component does
          const root = attrs && filterSingleRoot(children, false)
          if (
            root &&
            root.shapeFlag & (ShapeFlags.ELEMENT | ShapeFlags.COMPONENT)
          ) {
            children = children.slice()
            children[children.indexOf(root)] = cloneVNode(root, attrs)
          }
          renderVNodeChildren(push, children, parentComponent, slotScopeId)
        }
      : null,
    push,
    parentComponent,
    slotScopeId,
    false,
    attrs,
  )
  setCurrentRenderingInstance(prev)
}

export function renderVNodeChildren(
  push: PushFn,
  children: VNodeArrayChildren,
  parentComponent: ComponentInternalInstance,
  slotScopeId?: string,
): void {
  for (let i = 0; i < children.length; i++) {
    renderVNode(push, normalizeVNode(children[i]), parentComponent, slotScopeId)
  }
}

// `<component :is>` in a vapor template: a plain element renders its slot
// through the ssr branch, as the same element written statically does, since
// the client renders it as vapor content
export function renderDynamicComponent(
  push: PushFn,
  type: VNodeTypes,
  props: Props | null,
  slots: Record<string, any> | null,
  parentComponent: ComponentInternalInstance,
  slotScopeId?: string,
): void {
  // `''` takes the invalid-type comment fallback of `createVNode`
  if (isString(type) && type) {
    const slot = slots && slots.default
    renderElementVNode(
      push,
      createVNode(type, props),
      parentComponent,
      slotScopeId,
      // no props, as the client calls it: slot prop defaults apply
      slot && (() => slot(undefined, push, parentComponent, slotScopeId || '')),
    )
  } else {
    renderVNode(
      push,
      createVNode(type, props, slots),
      parentComponent,
      slotScopeId,
    )
  }
}

function renderElementVNode(
  push: PushFn,
  vnode: VNode,
  parentComponent: ComponentInternalInstance,
  slotScopeId?: string,
  renderChildren?: () => void,
) {
  const tag = vnode.type as string
  let { props, children, shapeFlag, scopeId } = vnode
  let openTag = `<${tag}`

  if (props) {
    openTag += ssrRenderAttrs(props, tag)
  }

  const renderedScopeIds: string[] = []
  const appendScopeId = (id: string) => {
    if (
      id &&
      (!props || !hasOwn(props, id)) &&
      !renderedScopeIds.includes(id)
    ) {
      openTag += ` ${id}`
      renderedScopeIds.push(id)
    }
  }

  if (scopeId) {
    appendScopeId(scopeId)
  }
  // inherit parent chain scope id if this is the root node
  let curParent: ComponentInternalInstance | null = parentComponent
  let curVnode = vnode
  while (curParent && curVnode === curParent.subTree) {
    curVnode = curParent.vnode
    if (curVnode.scopeId) {
      appendScopeId(curVnode.scopeId)
    }
    curParent = curParent.parent as ComponentInternalInstance
  }
  if (slotScopeId) {
    const slotScopeIdList = slotScopeId.trim().split(' ')
    for (let i = 0; i < slotScopeIdList.length; i++) {
      appendScopeId(slotScopeIdList[i])
    }
  }

  push(openTag + `>`)
  if (!isVoidTag(tag)) {
    let hasChildrenOverride = false
    if (props) {
      if (props.innerHTML != null) {
        hasChildrenOverride = true
        push(String(props.innerHTML))
      } else if (props.textContent != null) {
        hasChildrenOverride = true
        push(escapeHtml(props.textContent))
      } else if (tag === 'textarea' && props.value != null) {
        hasChildrenOverride = true
        push(escapeHtml(props.value))
      }
    }
    if (!hasChildrenOverride) {
      if (renderChildren) {
        renderChildren()
      } else if (shapeFlag & ShapeFlags.TEXT_CHILDREN) {
        push(escapeHtml(children as string))
      } else if (shapeFlag & ShapeFlags.ARRAY_CHILDREN) {
        renderVNodeChildren(
          push,
          children as VNodeArrayChildren,
          parentComponent,
          slotScopeId,
        )
      } else if (shapeFlag & ShapeFlags.SLOTS_CHILDREN) {
        renderElementSlot(
          push,
          (children as Slots).default!,
          parentComponent,
          slotScopeId,
        )
      }
    }
    push(`</${tag}>`)
  }
}

// a compiled slot renders into the buffer when given `push`; one compiled for
// the client returns vnodes instead
function renderElementSlot(
  push: PushFn,
  slot: Slot & { _d?: boolean },
  parentComponent: ComponentInternalInstance,
  slotScopeId?: string,
) {
  // normalizeChildren deferred this compiled slot. Keep the caller's block
  // tracking as it would when invoking the slot directly on the client.
  const prev = slot._d
  slot._d = false
  let ret
  try {
    ret = (slot as any)(
      undefined,
      push,
      parentComponent,
      slotScopeId ? ' ' + slotScopeId.trim() : '',
    )
  } catch (err) {
    // An error handler can call the same slot again.
    slot._d = prev
    handleError(err, parentComponent, ErrorCodes.RENDER_FUNCTION)
    return
  }
  slot._d = prev
  if (isArray(ret)) {
    renderVNodeChildren(push, ret, parentComponent, slotScopeId)
  } else if (ret != null) {
    renderVNode(push, normalizeVNode(ret), parentComponent, slotScopeId)
  }
}

function applySSRDirectives(
  vnode: VNode,
  rawProps: VNodeProps | null,
  dirs: DirectiveBinding[],
): VNodeProps {
  const toMerge: VNodeProps[] = []
  for (let i = 0; i < dirs.length; i++) {
    const binding = dirs[i]
    const {
      dir: { getSSRProps },
    } = binding
    if (getSSRProps) {
      const props = getSSRProps(binding, vnode)
      if (props) toMerge.push(props)
    }
  }
  return mergeProps(rawProps || {}, ...toMerge)
}

function renderTeleportVNode(
  push: PushFn,
  vnode: VNode,
  parentComponent: ComponentInternalInstance,
  slotScopeId?: string,
) {
  const target = vnode.props && vnode.props.to
  const disabled = vnode.props && vnode.props.disabled
  if (!target) {
    if (!disabled) {
      warn(`[@vue/server-renderer] Teleport is missing target prop.`)
    }
    return []
  }
  if (!isString(target)) {
    warn(
      `[@vue/server-renderer] Teleport target must be a query selector string.`,
    )
    return []
  }
  ssrRenderTeleport(
    push,
    push => {
      renderVNodeChildren(
        push,
        vnode.children as VNodeArrayChildren,
        parentComponent,
        slotScopeId,
      )
    },
    target,
    disabled || disabled === '',
    parentComponent,
  )
}
