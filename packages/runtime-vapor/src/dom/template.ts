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
  EMPTY_OBJ,
  type Namespace,
  type NormalizedStyle,
  TemplateFlags,
  parseStringStyle,
} from '@vue/shared'
import { createTextNode, parseTemplate } from './node'
import { currentRenderContext } from '../renderContext'
import { setElementScopeIdsDeep } from './scopeIdStamp'
import { isScopeIdEnabled } from '../scopeIdState'
import { isSlotOutletEnabled } from '../slotState'
import { isInteropEnabled } from '../vdomInteropState'

// the class and style a root's template contributes, shared by all its
// instances (see mergeClassLayers and layerStyle in prop.ts)
export type RootMeta = {
  readonly cls?: string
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
  let rootMeta: RootMeta | undefined
  // parsed from the html on first use, never from a hydrated node (it
  // already carries the SSR fallthrough values); most roots never need it
  const getRootMeta = () => {
    if (!rootMeta) {
      rootMeta = EMPTY_OBJ
      if (html.includes(' class=') || html.includes(' style=')) {
        const el = (node ||= parseTemplate(html, ns)) as Element
        const style = el.getAttribute('style')
        rootMeta = {
          cls: el.getAttribute('class') || undefined,
          sty: style ? parseStringStyle(style) : undefined,
        }
      }
    }
    return rootMeta
  }
  const isText = html[0] !== '<'
  return (): Node & { $root?: () => RootMeta } => {
    if (
      node &&
      !isHydrating &&
      !insertionParent &&
      !(
        isScopeIdEnabled &&
        (isSlotOutletEnabled || isInteropEnabled) &&
        currentRenderContext.slotScopeIds
      )
    ) {
      const ret = node.cloneNode(true)
      if (root) (ret as any).$root = getRootMeta
      return ret
    }
    // a template child of a createElement-backed element carries insertion
    // state: its server output sits inside that element, not in the cursor
    let hydrationCursor: HydrationCursor = false
    if (insertionParent) {
      if (isHydrating) {
        hydrationCursor = enterHydrationCursor(
          (adoptTarget ||= parseAdoptTarget(html, isStatic, ns)).blank,
        )
      } else resetInsertionState()
    }
    if (isHydrating) {
      if (!hydrationCursor) locateComponentRoot()
      let adopted: Node
      // A static template stripped of its content at build time has nothing
      // to compare against: adopt the node as it stands.
      const target = isStatic && html === '' ? currentHydrationNode : null
      if (target && !isClaimedAnchor(target) && !isBoundaryMarker(target)) {
        adopted = target
        if (!node) node = adopted.cloneNode(true)
        advanceHydrationNode(adopted)
      } else {
        // do not assign `adopted` to `node`, or CSR clones would duplicate children.
        adopted = adoptTemplate(
          currentHydrationNode,
          html,
          ns,
          hydrationCursor,
          (adoptTarget ||= parseAdoptTarget(html, isStatic, ns)),
        )
      }
      if (root) (adopted as any).$root = getRootMeta
      else if (isInteropEnabled && html) {
        const boundary = currentRenderContext.slotBoundary
        if (boundary && boundary.fallthroughOwner) {
          ;(adopted as any).$tpl = getRootMeta
        }
      }
      exitHydrationCursor(hydrationCursor)
      return adopted
    }

    // fast path for text nodes
    if (!node && isText) {
      return createTextNode(html)
    }
    let source = (node ||= parseTemplate(html, ns))
    if (isScopeIdEnabled && (isSlotOutletEnabled || isInteropEnabled)) {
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
    }
    const ret = source.cloneNode(true)
    if (root) (ret as any).$root = getRootMeta
    return ret
  }
}
