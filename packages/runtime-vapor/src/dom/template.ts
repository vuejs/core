import {
  type AdoptTarget,
  type HydrationCursor,
  adoptTemplate,
  advanceHydrationNode,
  currentHydrationNode,
  enterHydrationCursor,
  exitHydrationCursor,
  isBoundaryMarker,
  isClaimedAnchor,
  isHydrating,
  locateComponentRoot,
  parseAdoptTarget,
} from './hydration'
import { insertionParent, resetInsertionState } from '../insertionState'
import {
  type Namespace,
  type NormalizedStyle,
  TemplateFlags,
  parseStringStyle,
} from '@vue/shared'
import { createTextNode, parseTemplate } from './node'
import { currentRenderContext } from '../renderContext'
import { setElementScopeIdsDeep } from './scopeIdStamp'
import { isInteropEnabled } from '../vdomInteropState'

// the class and style a root's template contributes, shared by all its
// instances (see the incremental setters in prop.ts)
export type RootMeta = {
  readonly cls?: string[]
  readonly sty?: NormalizedStyle
}

/*@__NO_SIDE_EFFECTS__*/
export function template(html: string, flags: number = 0, ns?: Namespace) {
  const root = !!(flags & TemplateFlags.ROOT)
  const isStatic = !!(flags & TemplateFlags.STATIC)
  let node: Node
  // `node` carrying the ids of a slot context, for clones to inherit. Ids are
  // compile-time constants; entries are freed with their array.
  let scopedNodes: WeakMap<string[], Node> | undefined
  // parsed once on first hydration adoption; every later instance of this
  // template compares against the cached form instead of re-scanning `html`
  let adoptTarget: AdoptTarget | undefined
  // parsed from the html on first use, never from a hydrated node (it
  // already carries the SSR fallthrough values); most roots never need it
  let rootMeta: RootMeta | undefined
  const createRootMeta = (): RootMeta => {
    let cls: string[] | undefined
    let sty: NormalizedStyle | undefined
    let resolved = false
    const resolve = () => {
      resolved = true
      if (html.includes(' class=') || html.includes(' style=')) {
        const el = (node ||= parseTemplate(html, ns)) as Element
        // the DOM tokenizes on ASCII whitespace only, unlike `\s`
        if (el.classList.length) cls = Array.from(el.classList)
        const style = el.getAttribute('style')
        if (style) sty = parseStringStyle(style)
      }
    }
    return {
      get cls() {
        resolved || resolve()
        return cls
      },
      get sty() {
        resolved || resolve()
        return sty
      },
    }
  }
  return (): Node & { $root?: RootMeta } => {
    // a template child of a createElement-backed element carries insertion
    // state: its server output sits inside that element, not in the cursor
    let hydrationCursor: HydrationCursor | null = null
    if (insertionParent) {
      if (isHydrating) {
        hydrationCursor = enterHydrationCursor(
          undefined,
          (adoptTarget ||= parseAdoptTarget(html, isStatic)).blank,
        )
      } else resetInsertionState()
    }
    if (isHydrating) {
      if (!hydrationCursor) locateComponentRoot()
      let adopted: Node
      // A static template stripped of its content at build time has nothing
      // to compare against: the node is adopted as it stands, as vdom adopts
      // a stripped static vnode. A claimed anchor or an SSR marker is where
      // the server's output stopped, or a unit of its own, not this node.
      const target = isStatic && html === '' ? currentHydrationNode! : null
      if (target && !isClaimedAnchor(target) && !isBoundaryMarker(target)) {
        adopted = target
        // a hydrated node carries instance state (SSR fallthrough attrs, slot
        // scope ids), so post-hydration CSR clones come from the parsed html
        // unless that was stripped
        if (!node) node = adopted.cloneNode(true)
        advanceHydrationNode(adopted)
      } else {
        // do not assign `adopted` to `node`, or CSR clones would duplicate children.
        adopted = adoptTemplate(
          currentHydrationNode!,
          html,
          ns,
          !!hydrationCursor,
          (adoptTarget ||= parseAdoptTarget(html, isStatic)),
        )!
      }
      if (root) (adopted as any).$root = rootMeta ||= createRootMeta()
      else if (isInteropEnabled && html) {
        // content a vdom component cloned: should this be its root, what its
        // template gives it comes from here, not from the node the server
        // merged the clone's attrs into (see `adoptRoot`)
        const boundary = currentRenderContext.slotBoundary
        if (boundary && boundary.fallthroughOwner) {
          ;(adopted as any).$tpl = rootMeta ||= createRootMeta()
        }
      }
      exitHydrationCursor(hydrationCursor)
      return adopted
    }

    // fast path for text nodes
    if (!node && html[0] !== '<') {
      return createTextNode(html)
    }
    let source = (node ||= parseTemplate(html, ns))
    const scopeIds = currentRenderContext.slotScopeIds
    if (scopeIds && node.nodeType === 1 /* Node.ELEMENT_NODE */) {
      const scoped = (scopedNodes ||= new WeakMap()).get(scopeIds)
      if (scoped) {
        source = scoped
      } else {
        scopedNodes.set(scopeIds, (source = node.cloneNode(true)))
        setElementScopeIdsDeep(source as Element, scopeIds)
      }
    }
    const ret = source.cloneNode(true)
    if (root) (ret as any).$root = rootMeta ||= createRootMeta()
    return ret
  }
}
