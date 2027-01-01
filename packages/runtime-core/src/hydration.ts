import {
  Fragment,
  Static,
  Text,
  Comment as VComment,
  type VNode,
  type VNodeArrayChildren,
  type VNodeHook,
  VaporSlot,
  cloneIfMounted,
  createTextVNode,
  createVNode,
  invokeVNodeHook,
  normalizeVNode,
} from './vnode'
import { flushOnAppMount, queuePostFlushCb } from './scheduler'
import {
  type ComponentInternalInstance,
  type ConcreteComponent,
  type GenericComponentInstance,
  getNextUid,
} from './component'
import { invokeDirectiveHook } from './directives'
import { popWarningContext, pushWarningContext, warn } from './warning'
import { isVaporInteropEnabled } from './vaporInteropState'
import {
  PatchFlags,
  ShapeFlags,
  def,
  getEscapedCssVarName,
  includeBooleanAttr,
  isBooleanAttr,
  isHydrationRangeStart,
  isKnownHtmlAttr,
  isKnownSvgAttr,
  isOn,
  isRenderableAttrValue,
  isReservedProp,
  isString,
  isVaporRangeStart,
  normalizeClass,
  normalizeCssVarValue,
  normalizeStyle,
  stringifyStyle,
} from '@vue/shared'
import {
  type ElementNamespace,
  type RendererInternals,
  getVaporInterface,
  needTransition,
} from './renderer'
import { setRef } from './rendererTemplateRef'
import {
  type SuspenseBoundary,
  type SuspenseImpl,
  queuePostRenderEffect,
} from './components/Suspense'
import type { TeleportImpl, TeleportVNode } from './components/Teleport'
import { isAsyncWrapper } from './apiAsyncComponent'
import { isReactive } from '@vue/reactivity'
import { filterSingleRoot, updateHOCHostEl } from './componentRenderUtils'

export let isHydratingEnabled = false

export function setIsHydratingEnabled(value: boolean): void {
  isHydratingEnabled = value
}

/**
 * Whether a renderer that can hydrate was created: only such a renderer
 * hydrates a component whose vnode already has an el, instead of mounting it.
 */
export let hasHydrationRenderer = false

export type RootHydrateFunction = (
  vnode: VNode<Node, Element>,
  container: (Element | ShadowRoot) & { _vnode?: VNode },
) => void

export enum DOMNodeTypes {
  ELEMENT = 1,
  TEXT = 3,
  COMMENT = 8,
}

let hasLoggedMismatchError = false
export const logMismatchError = (): void => {
  if (__TEST__ || hasLoggedMismatchError) {
    return
  }
  // this error should show up in production
  console.error('Hydration completed but contains mismatches.')
  hasLoggedMismatchError = true
}

const isSVGContainer = (container: Element) =>
  container.namespaceURI!.includes('svg') &&
  container.tagName !== 'foreignObject'

const isMathMLContainer = (container: Element) => {
  if (!container.namespaceURI!.includes('MathML')) return false
  // <annotation-xml encoding="...html"> switches its children back to HTML,
  // mirroring `resolveChildrenNamespace` on the mount path.
  if (container.tagName !== 'annotation-xml') return true
  const encoding = container.getAttribute('encoding')
  return !encoding || !encoding.includes('html')
}

/**
 * Resolve the element namespace a container's children should be created in.
 * The live DOM is the source of truth, so this also covers containers that are
 * only known at runtime (interop boundaries, teleport targets).
 * @internal
 */
export const getContainerType = (
  container: Element | ShadowRoot,
): ElementNamespace => {
  if (container.nodeType !== DOMNodeTypes.ELEMENT) return undefined
  if (isSVGContainer(container as Element)) return 'svg'
  if (isMathMLContainer(container as Element)) return 'mathml'
  return undefined
}

export const isComment = (node: Node): node is Comment =>
  node.nodeType === DOMNodeTypes.COMMENT

// `[!` opens a slot fallback, `[1` the branch of a vapor v-if chain and `[$`
// the roots of a vapor component: ranges like a fragment's
const isFragmentOpen = (data: string): boolean =>
  data === '[' ||
  data === '[!' ||
  (isVaporInteropEnabled && isVaporRangeStart(data))

/**
 * Collects the root elements a component rendered on the server, given the
 * node its hydration starts at: that node, or the elements in the range it
 * opens.
 */
export function collectHydrationElements(
  node: Node | null,
  roots: Element[],
): void {
  let depth = 0
  while (node) {
    if (node.nodeType === DOMNodeTypes.ELEMENT) {
      roots.push(node as Element)
    } else if (isComment(node)) {
      const data = node.data
      if (isHydrationRangeStart(data)) {
        depth++
      } else if (data === ']') {
        depth--
      }
    }
    if (depth < 1) break
    node = node.nextSibling
  }
}

// Note: hydration is DOM-specific
// But we have to place it in core due to tight coupling with core - splitting
// it out creates a ton of unnecessary complexity.
// Hydration also depends on some renderer internal logic which needs to be
// passed in via arguments.
export function createHydrationFunctions(
  rendererInternals: RendererInternals<Node, Element>,
): [
  RootHydrateFunction,
  (
    node: Node,
    vnode: VNode,
    parentComponent: ComponentInternalInstance | null,
    parentSuspense: SuspenseBoundary | null,
    slotScopeIds: string[] | null,
    optimized?: boolean,
  ) => Node | null,
] {
  hasHydrationRenderer = true
  const {
    mt: mountComponent,
    p: patch,
    o: {
      patchProp,
      createText,
      nextSibling,
      parentNode,
      remove,
      insert,
      createComment,
    },
  } = rendererInternals

  const hydrate: RootHydrateFunction = (vnode, container) => {
    if (!isHydratingEnabled) return
    const minUid = vnode.component ? vnode.component.uid : getNextUid()
    flushOnAppMount(() => {
      if (!container.hasChildNodes()) {
        ;(__DEV__ || __FEATURE_PROD_HYDRATION_MISMATCH_DETAILS__) &&
          warn(
            `Attempting to hydrate existing markup but container is empty. ` +
              `Performing full mount instead.`,
          )
        patch(null, vnode, container)
      } else {
        hydrateNode(container.firstChild!, vnode, null, null, null)
      }
      container._vnode = vnode
    }, minUid)
  }

  const hydrateNode = (
    node: Node,
    vnode: VNode,
    parentComponent: ComponentInternalInstance | null,
    parentSuspense: SuspenseBoundary | null,
    slotScopeIds: string[] | null,
    optimized = false,
  ): Node | null => {
    optimized = optimized || !!vnode.dynamicChildren
    const isFragmentStart = isComment(node) && isFragmentOpen(node.data)
    const onMismatch = () =>
      handleMismatch(
        node,
        vnode,
        parentComponent,
        parentSuspense,
        slotScopeIds,
        isFragmentStart,
      )

    const { type, ref, shapeFlag, patchFlag } = vnode
    let domType = node.nodeType
    vnode.el = node

    if (__DEV__ || __FEATURE_PROD_DEVTOOLS__) {
      def(node, '__vnode', vnode, true)
      def(node, '__vueParentComponent', parentComponent, true)
    }

    if (patchFlag === PatchFlags.BAIL) {
      optimized = false
      vnode.dynamicChildren = null
    }

    let nextNode: Node | null = null
    switch (type) {
      case Text:
        if (domType !== DOMNodeTypes.TEXT) {
          // #5728 empty text node inside a slot can cause hydration failure
          // because the server rendered HTML won't contain a text node
          if (vnode.children === '') {
            insert((vnode.el = createText('')), parentNode(node)!, node)
            nextNode = node
          } else {
            nextNode = onMismatch()
          }
        } else {
          if ((node as Text).data !== vnode.children) {
            ;(__DEV__ || __FEATURE_PROD_HYDRATION_MISMATCH_DETAILS__) &&
              warn(
                `Hydration text mismatch in`,
                node.parentNode,
                `\n  - rendered on server: ${JSON.stringify(
                  (node as Text).data,
                )}` +
                  `\n  - expected on client: ${JSON.stringify(vnode.children)}`,
              )
            logMismatchError()
            ;(node as Text).data = vnode.children as string
          }
          nextNode = nextSibling(node)
        }
        break
      case VComment:
        if (isTemplateNode(node)) {
          nextNode = nextSibling(node)
          // wrapped <transition appear>
          // replace <template> node with inner child
          replaceNode(
            (vnode.el = node.content.firstChild!),
            node,
            parentComponent,
          )
        } else if (domType !== DOMNodeTypes.COMMENT || isFragmentStart) {
          nextNode = onMismatch()
        } else {
          nextNode = nextSibling(node)
        }
        break
      case Static:
        if (isFragmentStart) {
          // entire template is static but SSRed as a fragment
          node = nextSibling(node)!
          domType = node.nodeType
        }
        if (domType === DOMNodeTypes.ELEMENT || domType === DOMNodeTypes.TEXT) {
          // determine anchor, adopt content
          nextNode = node
          // if the static vnode has its content stripped during build,
          // adopt it from the server-rendered HTML.
          const needToAdoptContent = !(vnode.children as string).length
          for (let i = 0; i < vnode.staticCount!; i++) {
            if (needToAdoptContent)
              vnode.children +=
                nextNode.nodeType === DOMNodeTypes.ELEMENT
                  ? (nextNode as Element).outerHTML
                  : (nextNode as Text).data
            if (i === vnode.staticCount! - 1) {
              vnode.anchor = nextNode
            }
            nextNode = nextSibling(nextNode)!
          }
          return isFragmentStart ? nextSibling(nextNode) : nextNode
        } else {
          nextNode = onMismatch()
        }
        break
      case Fragment:
        if (!isFragmentStart) {
          nextNode = onMismatch()
        } else {
          nextNode = hydrateFragment(
            node as Comment,
            vnode,
            parentComponent,
            parentSuspense,
            slotScopeIds,
            optimized,
          )
        }
        break
      default:
        if (shapeFlag & ShapeFlags.ELEMENT) {
          if (
            (domType !== DOMNodeTypes.ELEMENT ||
              (vnode.type as string).toLowerCase() !==
                (node as Element).tagName.toLowerCase()) &&
            !isTemplateNode(node)
          ) {
            nextNode = onMismatch()
          } else {
            nextNode = hydrateElement(
              node as Element,
              vnode,
              parentComponent,
              parentSuspense,
              slotScopeIds,
              optimized,
            )
          }
        } else if (shapeFlag & ShapeFlags.COMPONENT) {
          // when setting up the render effect, if the initial vnode already
          // has .el set, the component will perform hydration instead of mount
          // on its sub-tree.
          vnode.slotScopeIds = slotScopeIds
          const container = parentNode(node)!

          // Locate the next node.
          if (isFragmentStart) {
            // If it's a fragment: since components may be async, we cannot rely
            // on component's rendered output to determine the end of the
            // fragment. Instead, we do a lookahead to find the end anchor node.
            nextNode = locateClosingAnchor(node)
          } else if (isComment(node) && node.data === 'teleport start') {
            // #4293 #6152
            // If a teleport is at component root, look ahead for teleport end.
            nextNode = locateClosingAnchor(node, node.data, 'teleport end')
          } else {
            nextNode = nextSibling(node)
          }

          // hydrate vapor component; in dev, reach getVaporInterface without
          // the flag so that a forgotten plugin is reported
          if (
            (isVaporInteropEnabled || __DEV__) &&
            (vnode.type as ConcreteComponent).__vapor
          ) {
            getVaporInterface(parentComponent, vnode).hydrate(
              vnode,
              node,
              container,
              nextNode,
              parentComponent,
              parentSuspense,
            )
          } else {
            mountComponent(
              vnode,
              container,
              null,
              parentComponent,
              parentSuspense,
              getContainerType(container),
              optimized,
            )

            // #3787
            // An async component may move or unmount before its render effect
            // exists, so keep a placeholder vnode that matches its adopted DOM.
            //
            // This covers unresolved async wrappers, lazy hydration wrappers
            // whose subtree was deferred, and plain async setup under Suspense.
            const component = vnode.component!
            if (
              !component.subTree &&
              (isAsyncWrapper(vnode) || component.asyncDep)
            ) {
              let subTree
              if (isFragmentStart) {
                subTree = createVNode(Static)
                subTree.anchor = nextNode
                  ? nextNode.previousSibling
                  : container.lastChild
              } else {
                // Mirror the adopted node's type so the placeholder behaves
                // like the rendered root would (transition hooks assume an
                // element).
                subTree =
                  node.nodeType === DOMNodeTypes.TEXT
                    ? createTextVNode('')
                    : createVNode(
                        node.nodeType === DOMNodeTypes.COMMENT
                          ? VComment
                          : 'div',
                      )
              }
              subTree.el = node
              component.subTree = subTree
            }
          }
        } else if (shapeFlag & ShapeFlags.TELEPORT) {
          if (domType !== DOMNodeTypes.COMMENT) {
            nextNode = onMismatch()
          } else {
            nextNode = (vnode.type as typeof TeleportImpl).hydrate(
              node,
              vnode as TeleportVNode,
              parentComponent,
              parentSuspense,
              slotScopeIds,
              optimized,
              rendererInternals,
              hydrateChildren,
            )
          }
        } else if (__FEATURE_SUSPENSE__ && shapeFlag & ShapeFlags.SUSPENSE) {
          nextNode = (vnode.type as typeof SuspenseImpl).hydrate(
            node,
            vnode,
            parentComponent,
            parentSuspense,
            getContainerType(parentNode(node)!),
            slotScopeIds,
            optimized,
            rendererInternals,
            hydrateNode,
          )
        } else if (isVaporInteropEnabled && type === VaporSlot) {
          // An empty slot can sit at its parent's closing marker. Only
          // Transition and TransitionGroup can render slot content bare.
          if (
            (isComment(node) &&
              (node.data === '[' || node.data === '[!' || node.data === ']')) ||
            vnode.transition ||
            (vnode.vs && vnode.vs.group)
          ) {
            nextNode = getVaporInterface(parentComponent, vnode).hydrateSlot(
              vnode,
              node,
              parentComponent,
              parentSuspense,
              slotScopeIds,
            )
          } else {
            nextNode = onMismatch()
          }
        } else if (__DEV__ || __FEATURE_PROD_HYDRATION_MISMATCH_DETAILS__) {
          warn('Invalid HostVNode type:', type, `(${typeof type})`)
        }
    }

    if (ref != null) {
      setRef(ref, null, parentSuspense, vnode)
    }

    return nextNode
  }

  const hydrateElement = (
    el: Element,
    vnode: VNode,
    parentComponent: ComponentInternalInstance | null,
    parentSuspense: SuspenseBoundary | null,
    slotScopeIds: string[] | null,
    optimized: boolean,
  ) => {
    optimized = optimized || !!vnode.dynamicChildren
    const {
      type,
      dynamicProps,
      props,
      patchFlag,
      shapeFlag,
      dirs,
      transition,
    } = vnode
    // #4006 for form elements with non-string v-model value bindings
    // e.g. <option :value="obj">, <input type="checkbox" :true-value="1">
    // #7476 <input indeterminate>
    const forcePatch = type === 'input' || type === 'option'
    // #9033 force hydrate dynamic props.
    // Keep separate from forcePatch, which also patches value-like keys.
    const hasDynamicProps = !!dynamicProps
    // skip props & children if this is hoisted static nodes
    // #5405 in dev, always hydrate children for HMR
    // #16427 the SSR <template> wrapper of a cached <Transition appear>
    // child still needs to be unwrapped (a native <template> is kept)
    if (
      __DEV__ ||
      forcePatch ||
      hasDynamicProps ||
      patchFlag !== PatchFlags.CACHED ||
      (transition && type !== 'template' && isTemplateNode(el))
    ) {
      if (dirs) {
        invokeDirectiveHook(vnode, null, parentComponent, 'created')
      }

      // handle appear transition
      let needCallTransitionHooks = false
      let serverClass: string | undefined
      if (isTemplateNode(el)) {
        needCallTransitionHooks =
          needTransition(
            null, // no need check parentSuspense in hydration
            transition,
          ) &&
          parentComponent &&
          parentComponent.vnode.props &&
          parentComponent.vnode.props.appear

        const content = (el as HTMLTemplateElement).content
          .firstChild as Element

        if (needCallTransitionHooks) {
          if (
            (__DEV__ || __FEATURE_PROD_HYDRATION_MISMATCH_DETAILS__) &&
            props &&
            'class' in props
          ) {
            serverClass = content.getAttribute('class') ?? ''
          }
          transition!.beforeEnter(content)
        }

        // replace <template> node with inner children
        replaceNode(content, el, parentComponent)
        vnode.el = el = content
      }

      // children
      if (
        shapeFlag & ShapeFlags.ARRAY_CHILDREN &&
        // skip if element has innerHTML / textContent
        !(props && (props.innerHTML || props.textContent))
      ) {
        let next = hydrateChildren(
          el.firstChild,
          vnode,
          el,
          parentComponent,
          parentSuspense,
          slotScopeIds,
          optimized,
        )
        if (next && !isMismatchAllowed(el, MismatchTypes.CHILDREN)) {
          ;(__DEV__ || __FEATURE_PROD_HYDRATION_MISMATCH_DETAILS__) &&
            warn(
              `Hydration children mismatch on`,
              el,
              `\nServer rendered element contains more child nodes than client vdom.`,
            )
          logMismatchError()
        }
        while (next) {
          // The SSRed DOM contains more nodes than it should. Remove them.
          const cur = next
          next = next.nextSibling
          remove(cur)
        }
      } else if (shapeFlag & ShapeFlags.TEXT_CHILDREN) {
        // #11873 the HTML parser will "eat" the first newline when parsing
        // <pre> and <textarea>, so if the client value starts with a newline,
        // we need to remove it before comparing
        let clientText = vnode.children as string
        if (
          clientText[0] === '\n' &&
          (el.tagName === 'PRE' || el.tagName === 'TEXTAREA')
        ) {
          clientText = clientText.slice(1)
        }
        const { textContent } = el
        if (
          textContent !== clientText &&
          // innerHTML normalize \r\n or \r into a single \n in the DOM
          textContent !== clientText.replace(/\r\n|\r/g, '\n')
        ) {
          if (!isMismatchAllowed(el, MismatchTypes.TEXT)) {
            ;(__DEV__ || __FEATURE_PROD_HYDRATION_MISMATCH_DETAILS__) &&
              warn(
                `Hydration text content mismatch on`,
                el,
                `\n  - rendered on server: ${textContent}` +
                  `\n  - expected on client: ${clientText}`,
              )
            logMismatchError()
          }
          el.textContent = vnode.children as string
        }
      }

      // props
      if (props) {
        if (
          __DEV__ ||
          __FEATURE_PROD_HYDRATION_MISMATCH_DETAILS__ ||
          forcePatch ||
          hasDynamicProps ||
          !optimized ||
          patchFlag & (PatchFlags.FULL_PROPS | PatchFlags.NEED_HYDRATION)
        ) {
          const tagName = el.tagName
          const isCustomElement = tagName.includes('-')
          const namespace = el.namespaceURI!.includes('svg')
            ? 'svg'
            : el.namespaceURI!.includes('MathML')
              ? 'mathml'
              : undefined
          for (const key in props) {
            // check hydration mismatch
            if (
              (__DEV__ || __FEATURE_PROD_HYDRATION_MISMATCH_DETAILS__) &&
              // #11189 skip if this node has directives that have created hooks
              // as it could have mutated the DOM in any possible way
              !(dirs && dirs.some(d => d.dir.created)) &&
              propHasMismatch(
                el,
                key,
                props[key],
                vnode,
                parentComponent,
                serverClass,
              )
            ) {
              logMismatchError()
            }
            if (
              (forcePatch &&
                (key.endsWith('value') || key === 'indeterminate')) ||
              (key === 'value' && tagName === 'SELECT') ||
              (isOn(key) && !isReservedProp(key)) ||
              // force hydrate v-bind with .prop modifiers
              key[0] === '.' ||
              (isCustomElement && !isReservedProp(key)) ||
              (dynamicProps && dynamicProps.includes(key))
            ) {
              if (
                isUnchangedResourceProp(el, key, props[key]) ||
                isUnchangedContentProp(el, key, props[key])
              ) {
                continue
              }
              patchProp(el, key, null, props[key], namespace, parentComponent)
            }
          }
        } else if (props.onClick) {
          // Fast path for click listeners (which is most often) to avoid
          // iterating through props.
          patchProp(
            el,
            'onClick',
            null,
            props.onClick,
            undefined,
            parentComponent,
          )
        }
        if (patchFlag & PatchFlags.STYLE && isReactive(props.style)) {
          // #11372: object style values are iterated during patch instead of
          // render/normalization phase, but style patch is skipped during
          // hydration, so we need to force iterate the object to track deps
          for (const key in props.style) props.style[key]
        }
      }

      // vnode / directive hooks
      let vnodeHooks: VNodeHook | null | undefined
      if ((vnodeHooks = props && props.onVnodeBeforeMount)) {
        invokeVNodeHook(vnodeHooks, parentComponent, vnode)
      }
      if (dirs) {
        invokeDirectiveHook(vnode, null, parentComponent, 'beforeMount')
      }
      if (
        (vnodeHooks = props && props.onVnodeMounted) ||
        dirs ||
        needCallTransitionHooks
      ) {
        queuePostRenderEffect(
          () => {
            vnodeHooks && invokeVNodeHook(vnodeHooks, parentComponent, vnode)
            needCallTransitionHooks && transition!.enter(el)
            dirs && invokeDirectiveHook(vnode, null, parentComponent, 'mounted')
          },
          undefined,
          parentSuspense,
        )
      }
    }

    return el.nextSibling
  }

  const hydrateChildren = (
    node: Node | null,
    parentVNode: VNode,
    container: Element,
    parentComponent: ComponentInternalInstance | null,
    parentSuspense: SuspenseBoundary | null,
    slotScopeIds: string[] | null,
    optimized: boolean,
    anchor?: Node | null,
  ): Node | null => {
    optimized = optimized || !!parentVNode.dynamicChildren
    const children = parentVNode.children as VNode[]
    const l = children.length
    const isFragment = parentVNode.type === Fragment
    let hasCheckedMismatch = false
    for (let i = 0; i < l; i++) {
      const vnode = (children[i] = optimized
        ? cloneIfMounted(children[i])
        : normalizeVNode(children[i]))
      const isText = vnode.type === Text
      if (isFragment && node && isComment(node) && node.data === ']') {
        anchor = node
      }
      if (
        node &&
        (node !== anchor ||
          // An empty Vapor slot mounts at the closing marker without consuming it.
          (isVaporInteropEnabled && vnode.type === VaporSlot))
      ) {
        if (isText && !optimized) {
          // #7285 possible consecutive text vnodes from manual render fns or
          // JSX-compiled fns, but on the client the browser parses only 1 text
          // node.
          // look ahead for next possible text vnode
          if (i + 1 < l && normalizeVNode(children[i + 1]).type === Text) {
            // create an extra TextNode on the client for the next vnode to
            // adopt
            insert(
              createText(
                (node as Text).data.slice((vnode.children as string).length),
              ),
              container,
              nextSibling(node),
            )
            ;(node as Text).data = vnode.children as string
          }
        }
        node = hydrateNode(
          node,
          vnode,
          parentComponent,
          parentSuspense,
          slotScopeIds,
          optimized,
        )
      } else if (isText && !vnode.children) {
        // #7215 create a TextNode for empty text node
        // because server rendered HTML won't contain a text node
        insert((vnode.el = createText('')), container, anchor)
      } else {
        if (!hasCheckedMismatch) {
          hasCheckedMismatch = true
          if (!isMismatchAllowed(container, MismatchTypes.CHILDREN)) {
            ;(__DEV__ || __FEATURE_PROD_HYDRATION_MISMATCH_DETAILS__) &&
              warn(
                `Hydration children mismatch on`,
                container,
                `\nServer rendered element contains fewer child nodes than client vdom.`,
              )
            logMismatchError()
          }
        }

        // the SSRed DOM didn't contain enough nodes. Mount the missing ones.
        patch(
          null,
          vnode,
          container,
          anchor,
          parentComponent,
          parentSuspense,
          getContainerType(container),
          slotScopeIds,
        )
      }
    }
    return node
  }

  const hydrateFragment = (
    node: Comment,
    vnode: VNode,
    parentComponent: ComponentInternalInstance | null,
    parentSuspense: SuspenseBoundary | null,
    slotScopeIds: string[] | null,
    optimized: boolean,
  ) => {
    const { slotScopeIds: fragmentSlotScopeIds } = vnode
    if (fragmentSlotScopeIds) {
      slotScopeIds = slotScopeIds
        ? slotScopeIds.concat(fragmentSlotScopeIds)
        : fragmentSlotScopeIds
    }

    const container = parentNode(node)!
    const first = nextSibling(node)!
    // the client kept the forwarded vapor slot and what is around it, the
    // server rendered the outlet's fallback in their place
    const next =
      isVaporInteropEnabled && vnode.vo && (node as Comment).data === '[!'
        ? getVaporInterface(parentComponent, vnode).hydrateSlotOutlet(
            vnode,
            node,
            parentComponent,
            parentSuspense,
            slotScopeIds,
          )
        : hydrateChildren(
            first,
            vnode,
            container,
            parentComponent,
            parentSuspense,
            slotScopeIds,
            optimized,
          )
    if (next && isComment(next) && next.data === ']') {
      return nextSibling((vnode.anchor = next))
    } else {
      // The server rendered extra children or omitted the end anchor.
      if (!isMismatchAllowed(container, MismatchTypes.CHILDREN)) {
        logMismatchError()
      }

      // since the anchor is missing, we need to create one and insert it
      insert((vnode.anchor = createComment(']')), container, next)
      return next
    }
  }

  const handleMismatch = (
    node: Node,
    vnode: VNode,
    parentComponent: ComponentInternalInstance | null,
    parentSuspense: SuspenseBoundary | null,
    slotScopeIds: string[] | null,
    isFragment: boolean,
  ): Node | null => {
    if (!isNodeMismatchAllowed(node, vnode)) {
      ;(__DEV__ || __FEATURE_PROD_HYDRATION_MISMATCH_DETAILS__) &&
        warn(
          `Hydration node mismatch:\n- rendered on server:`,
          node,
          node.nodeType === DOMNodeTypes.TEXT
            ? `(text)`
            : isComment(node) && isHydrationRangeStart(node.data)
              ? `(start of fragment)`
              : ``,
          `\n- expected on client:`,
          vnode.type,
        )
      logMismatchError()
    }

    vnode.el = null

    if (isFragment || (isComment(node) && node.data === 'teleport start')) {
      const end = isFragment
        ? locateClosingAnchor(node)
        : locateClosingAnchor(node, 'teleport start', 'teleport end')
      while (true) {
        const next = nextSibling(node)
        if (next && next !== end) {
          remove(next)
        } else {
          break
        }
      }
    }

    const next = nextSibling(node)
    const container = parentNode(node)!
    remove(node)

    patch(
      null,
      vnode,
      container,
      next,
      parentComponent,
      parentSuspense,
      getContainerType(container),
      slotScopeIds,
    )
    // update the component's el only if it pointed to the replaced node,
    // including when the root is wrapped in a pending Suspense.
    if (
      parentComponent &&
      parentComponent.vnode &&
      parentComponent.vnode.el === node
    ) {
      parentComponent.vnode.el = vnode.el
      updateHOCHostEl(parentComponent, vnode.el)
    }
    return next
  }

  // looks ahead for a start and closing comment node
  const locateClosingAnchor = (
    node: Node | null,
    // a teleport's pair. Without one, the close of the range `node` opens or
    // is in: every range closes with `]`, whatever opens it
    open?: string,
    close: string = ']',
  ): Node | null => {
    let match = 0
    while (node) {
      node = nextSibling(node)
      if (node && isComment(node)) {
        const data = node.data
        if (open ? data === open : isFragmentOpen(data)) {
          match++
        }
        if (data === close) {
          if (match === 0) {
            return nextSibling(node)
          } else {
            match--
          }
        }
      }
    }
    return node
  }

  const replaceNode = (
    newNode: Node,
    oldNode: Node,
    parentComponent: ComponentInternalInstance | null,
  ): void => {
    // replace node
    const parentNode = oldNode.parentNode
    if (parentNode) {
      parentNode.replaceChild(newNode, oldNode)
    }

    // update vnode
    let parent = parentComponent
    while (parent) {
      if (parent.vnode && parent.vnode.el === oldNode) {
        parent.vnode.el = parent.subTree.el = newNode
      }
      parent = parent.parent as ComponentInternalInstance
    }
  }

  return [hydrate, hydrateNode]
}

export const isTemplateNode = (node: Node): node is HTMLTemplateElement => {
  return (
    node.nodeType === DOMNodeTypes.ELEMENT &&
    (node as Element).tagName === 'TEMPLATE'
  )
}

// attributes whose assignment triggers a (re)fetch of a resource
const resourceProps = /*@__PURE__*/ new Set(['src', 'srcset', 'href', 'poster'])

export function isUnchangedResourceProp(
  el: Element,
  key: string,
  clientValue: any,
): boolean {
  if (!resourceProps.has(key)) {
    return false
  }
  // compare against the rendered attribute rather than the reflected DOM
  // property, which normalizes URLs to absolute form.
  return (
    el.getAttribute(key) === (clientValue == null ? null : `${clientValue}`)
  )
}

// #16583 assigning innerHTML / textContent always makes the browser discard
// and re-parse the existing subtree, so skip it when the server-rendered
// content already matches the client value.
function isUnchangedContentProp(
  el: Element,
  key: string,
  clientValue: any,
): boolean {
  return (
    (key === 'innerHTML' || key === 'textContent') &&
    clientValue != null &&
    (el as any)[key] === `${clientValue}`
  )
}

/**
 * Dev only
 */
function propHasMismatch(
  el: Element,
  key: string,
  clientValue: any,
  vnode: VNode,
  instance: ComponentInternalInstance | null,
  serverClass: string | undefined,
): boolean {
  let mismatchType: MismatchTypes | undefined
  let mismatchKey: string | undefined
  let actual: string | boolean | null | undefined
  let expected: string | boolean | null | undefined
  if (key === 'class') {
    // classes might be in different order, but that doesn't affect cascade
    // so we just need to check if the class lists contain the same classes.
    actual = serverClass ?? el.getAttribute('class')
    expected = normalizeClass(clientValue)
    if (!isSetEqual(toClassSet(actual || ''), toClassSet(expected))) {
      mismatchType = MismatchTypes.CLASS
      mismatchKey = `class`
    }
  } else if (key === 'style') {
    // style might be in different order, but that doesn't affect cascade
    actual = el.getAttribute('style') || ''
    expected = isString(clientValue)
      ? clientValue
      : stringifyStyle(normalizeStyle(clientValue))
    const actualMap = toStyleMap(actual)
    const expectedMap = toStyleMap(expected)
    // If `v-show=false`, `display: 'none'` should be added to expected
    if (vnode.dirs) {
      for (const { dir, value } of vnode.dirs) {
        // @ts-expect-error only vShow has this internal name
        if (dir.name === 'show' && !value) {
          expectedMap.set('display', 'none')
        }
      }
    }

    if (instance) {
      resolveCssVars(instance, vnode, expectedMap)
    }

    if (!isMapEqual(actualMap, expectedMap)) {
      // A vapor parent binds its v-show once this root has hydrated: the
      // server's `display: none` is a mismatch only if none has by then.
      const owner =
        isVaporInteropEnabled &&
        instance &&
        // a style patched below loses the server's display before the v-show
        // binds: the verdict stays here
        !el.tagName.includes('-') &&
        !(vnode.dynamicProps && vnode.dynamicProps.includes('style')) &&
        isMapEqual(actualMap, expectedMap.set('display', 'none')) &&
        resolveVaporParentVNode(instance, vnode)
      if (owner) {
        queuePostFlushCb(() => {
          const dirs = owner.dirs
          if (__DEV__) pushWarningContext(instance)
          if (
            // @ts-expect-error only vShow has this internal name
            !(dirs && dirs.some(({ dir }) => dir.name === 'show')) &&
            warnPropMismatch(el, 'style', MismatchTypes.STYLE, actual, expected)
          ) {
            logMismatchError()
          }
          if (__DEV__) popWarningContext()
        })
        return false
      }
      mismatchType = MismatchTypes.STYLE
      mismatchKey = 'style'
    }
  } else if (isValidHtmlOrSvgAttribute(el, key)) {
    ;({ actual, expected } = getAttributeMismatch(el, key, clientValue))
    if (actual !== expected) {
      mismatchType = MismatchTypes.ATTRIBUTE
      mismatchKey = key
    }
  }

  return warnPropMismatch(el, mismatchKey, mismatchType, actual, expected)
}

/**
 * Dev only
 * The component vnode a vapor parent created, if `vnode` is the root it
 * renders.
 */
function resolveVaporParentVNode(
  instance: ComponentInternalInstance,
  vnode: VNode,
): VNode | undefined {
  let parent: GenericComponentInstance | null = instance
  let root: VNode | undefined
  while (parent && (root = parent.subTree)) {
    if (
      __DEV__ &&
      root.patchFlag > 0 &&
      root.patchFlag & PatchFlags.DEV_ROOT_FRAGMENT
    ) {
      root = filterSingleRoot(root.children as VNodeArrayChildren)
    }
    if (root !== vnode) return
    vnode = parent.vnode!
    parent = parent.parent
  }
  if (parent && parent.vapor) return vnode
}

export function getAttributeMismatch(
  el: Element,
  key: string,
  clientValue: any,
): {
  actual: string | boolean | null | undefined
  expected: string | boolean | null | undefined
} {
  let actual: string | boolean | null | undefined
  let expected: string | boolean | null | undefined
  if (key === 'hidden') {
    actual = normalizeHiddenValue(el.getAttribute(key))
    expected = normalizeHiddenValue(clientValue)
  } else if (isBooleanAttr(key)) {
    actual = el.hasAttribute(key)
    expected = includeBooleanAttr(clientValue)
  } else if (clientValue == null) {
    actual = el.hasAttribute(key)
    expected = false
  } else {
    if (el.hasAttribute(key)) {
      actual = el.getAttribute(key)
    } else if (key === 'value' && el.tagName === 'TEXTAREA') {
      // #10000 textarea.value can't be retrieved by `hasAttribute`
      actual = (el as HTMLTextAreaElement).value
    } else {
      actual = false
    }
    expected = isRenderableAttrValue(clientValue) ? String(clientValue) : false
  }
  return { actual, expected }
}

export function isValidHtmlOrSvgAttribute(el: Element, key: string): boolean {
  return (
    (el instanceof SVGElement && isKnownSvgAttr(key)) ||
    (el instanceof HTMLElement && (isBooleanAttr(key) || isKnownHtmlAttr(key)))
  )
}

export function warnPropMismatch(
  el: Element & { $cls?: string },
  mismatchKey: string | undefined,
  mismatchType: MismatchTypes | undefined,
  actual: string | boolean | null | undefined,
  expected: string | boolean | null | undefined,
): boolean {
  if (mismatchType != null && !isMismatchAllowed(el, mismatchType)) {
    const format = (v: any) =>
      v === false ? `(not rendered)` : `${mismatchKey}="${v}"`
    const preSegment = `Hydration ${MismatchTypeString[mismatchType]} mismatch on`
    const postSegment =
      `\n  - rendered on server: ${format(actual)}` +
      `\n  - expected on client: ${format(expected)}` +
      `\n  Note: this mismatch is check-only. The DOM will not be rectified ` +
      `in production due to performance overhead.` +
      `\n  You should fix the source of the mismatch.`
    if (__TEST__) {
      // during tests, log the full message in one single string for easier
      // debugging.
      warn(`${preSegment} ${el.tagName}${postSegment}`)
    } else {
      warn(preSegment, el, postSegment)
    }
    return true
  }
  return false
}

function normalizeHiddenValue(value: unknown): false | '' | 'until-found' {
  if (!isRenderableAttrValue(value)) {
    return false
  }
  if (isString(value)) {
    // Attribute values from the DOM are strings, while numeric client values
    // follow the `hidden` property setter, where 0 and NaN remove the attribute.
    return value.toLowerCase() === 'until-found' ? 'until-found' : ''
  }
  return includeBooleanAttr(value) ? '' : false
}

export function toClassSet(str: string): Set<string> {
  return new Set(str.trim().split(/\s+/))
}

export function isSetEqual(a: Set<string>, b: Set<string>): boolean {
  if (a.size !== b.size) {
    return false
  }
  for (const s of a) {
    if (!b.has(s)) {
      return false
    }
  }
  return true
}

export function toStyleMap(str: string): Map<string, string> {
  const styleMap: Map<string, string> = new Map()
  for (const item of str.split(';')) {
    let [key, value] = item.split(':')
    key = key.trim()
    value = value && value.trim()
    if (key && value) {
      styleMap.set(key, value)
    }
  }
  return styleMap
}

export function isMapEqual(
  a: Map<string, string>,
  b: Map<string, string>,
): boolean {
  if (a.size !== b.size) {
    return false
  }
  for (const [key, value] of a) {
    if (value !== b.get(key)) {
      return false
    }
  }
  return true
}

export function resolveCssVars(
  instance: ComponentInternalInstance,
  vnode: VNode,
  expectedMap: Map<string, string>,
): void {
  const root = instance.subTree
  if (instance.getCssVars && isCssVarsRoot(root, vnode)) {
    const cssVars = instance.getCssVars()
    for (const key in cssVars) {
      const value = normalizeCssVarValue(cssVars[key])
      expectedMap.set(`--${getEscapedCssVarName(key, false)}`, value)
    }
  }
  if (vnode === root && instance.parent) {
    resolveCssVars(
      instance.parent as ComponentInternalInstance,
      instance.vnode,
      expectedMap,
    )
  }
}

function isCssVarsRoot(root: VNode | undefined, vnode: VNode): boolean {
  return (
    root === vnode ||
    !!(
      root &&
      (root.type === Fragment || root.shapeFlag & ShapeFlags.TELEPORT) &&
      (root.children as VNode[]).some(child => isCssVarsRoot(child, vnode))
    )
  )
}

const allowMismatchAttr = 'data-allow-mismatch'

export enum MismatchTypes {
  TEXT = 0,
  CHILDREN = 1,
  CLASS = 2,
  STYLE = 3,
  ATTRIBUTE = 4,
}

const MismatchTypeString: Record<MismatchTypes, string> = {
  [MismatchTypes.TEXT]: 'text',
  [MismatchTypes.CHILDREN]: 'children',
  [MismatchTypes.CLASS]: 'class',
  [MismatchTypes.STYLE]: 'style',
  [MismatchTypes.ATTRIBUTE]: 'attribute',
} as const

export function isMismatchAllowed(
  el: Element | null,
  allowedType: MismatchTypes,
): boolean {
  // a container can be a ShadowRoot, which has no attributes
  if (el && el.nodeType !== DOMNodeTypes.ELEMENT) {
    return false
  }
  if (
    allowedType === MismatchTypes.TEXT ||
    allowedType === MismatchTypes.CHILDREN
  ) {
    while (el && !el.hasAttribute(allowMismatchAttr)) {
      el = el.parentElement
    }
  }
  return isMismatchAllowedByAttr(
    el && el.getAttribute(allowMismatchAttr),
    allowedType,
  )
}

function isMismatchAllowedByAttr(
  allowedAttr: string | null,
  allowedType: MismatchTypes,
): boolean {
  if (allowedAttr == null) {
    return false
  } else if (allowedAttr === '') {
    return true
  } else {
    const list = allowedAttr.split(',')
    // text is a subset of children
    if (allowedType === MismatchTypes.TEXT && list.includes('children')) {
      return true
    }
    return list.includes(MismatchTypeString[allowedType])
  }
}

function isNodeMismatchAllowed(node: Node, vnode: VNode): boolean {
  return (
    isMismatchAllowed(node.parentElement, MismatchTypes.CHILDREN) ||
    isMismatchAllowedByNode(node) ||
    isMismatchAllowedByVNode(vnode)
  )
}

function isMismatchAllowedByNode(node: Node): boolean {
  return (
    node.nodeType === DOMNodeTypes.ELEMENT &&
    isMismatchAllowedByAttr(
      (node as Element).getAttribute(allowMismatchAttr),
      MismatchTypes.CHILDREN,
    )
  )
}

function isMismatchAllowedByVNode({ props }: VNode): boolean {
  const allowedAttr = props && props[allowMismatchAttr]
  return (
    typeof allowedAttr === 'string' &&
    isMismatchAllowedByAttr(allowedAttr, MismatchTypes.CHILDREN)
  )
}
