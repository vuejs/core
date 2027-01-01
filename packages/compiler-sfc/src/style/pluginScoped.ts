import {
  type AtRule,
  type Container,
  type Document,
  type PluginCreator,
  Rule,
} from 'postcss'
import selectorParser from 'postcss-selector-parser'
import { warn } from '../warn'

const animationNameRE = /^(?:-\w+-)?animation-name$/
const animationRE = /^(?:-\w+-)?animation$/
const keyframesRE = /^(?:-\w+-)?keyframes$/

const scopedPlugin: PluginCreator<string> = (id = '') => {
  const keyframes = Object.create(null)
  const shortId = id.replace(/^data-v-/, '')

  return {
    postcssPlugin: 'vue-sfc-scoped',
    Rule(rule) {
      processRule(id, rule)
    },
    AtRule(node) {
      if (keyframesRE.test(node.name) && !node.params.endsWith(`-${shortId}`)) {
        // register keyframes
        keyframes[node.params] = node.params = node.params + '-' + shortId
      }
    },
    OnceExit(root) {
      if (Object.keys(keyframes).length) {
        // If keyframes are found in this <style>, find and rewrite animation names
        // in declarations.
        // Caveat: this only works for keyframes and animation rules in the same
        // <style> element.
        // individual animation-name declaration
        root.walkDecls(decl => {
          if (animationNameRE.test(decl.prop)) {
            decl.value = decl.value
              .split(',')
              .map(v => keyframes[v.trim()] || v.trim())
              .join(',')
          }
          // shorthand
          if (animationRE.test(decl.prop)) {
            decl.value = decl.value
              .split(',')
              .map(v => {
                const vals = v.trim().split(/\s+/)
                const i = vals.findIndex(val => keyframes[val])
                if (i !== -1) {
                  vals.splice(i, 1, keyframes[vals[i]])
                  return vals.join(' ')
                } else {
                  return v
                }
              })
              .join(',')
          }
        })
      }
    },
  }
}

const processedRules = new WeakSet<Rule>()

function processRule(id: string, rule: Rule) {
  if (
    processedRules.has(rule) ||
    (rule.parent &&
      rule.parent.type === 'atrule' &&
      keyframesRE.test((rule.parent as AtRule).name))
  ) {
    return
  }
  processedRules.add(rule)
  let deep = false
  let parent: Document | Container | undefined = rule.parent
  while (parent && parent.type !== 'root') {
    if ((parent as any).__deep) {
      deep = true
      break
    }
    parent = parent.parent
  }
  rule.selector = selectorParser(selectorRoot => {
    selectorRoot.each(selector => {
      rewriteSelector(id, rule, selector, selectorRoot, deep)
    })
  }).processSync(rule.selector)
}

function rewriteSelector(
  id: string,
  rule: Rule,
  selector: selectorParser.Selector,
  selectorRoot: selectorParser.Root,
  deep: boolean,
  slotted = false,
  inheritedSpliced?: Set<selectorParser.Node>,
) {
  let node: selectorParser.Node | null = null
  let shouldInject = !deep
  // Whether the :global handler already settled the scope for this
  // selector — inserted an ancestor compound, or determined no scope
  // belongs here (standalone :global, or an inherited `deep` context
  // that already scopes the rule). The nested-rule block below must
  // not re-enable injection in that case, or the attribute would be
  // inserted a second time (round 4 / S2, S3).
  let globalScopeSettled = false
  let hasNestedDeep = false
  let splitForNestedDeep = false
  // Whether the traversal itself has met a scope anchor before the
  // current node. The :global handler pre-sets `node` to a suffix
  // candidate, but that candidate is not an anchor the traversal has
  // encountered: a `:is`/`:where` container holding `:deep()` must not
  // treat it as one, or the scope id lands after the container and
  // defeats :deep() (fix #12404, round 2 / N1).
  let encounteredAnchor = false
  // Nodes spliced in by the :global handler (fix #12404): they are
  // global and must never become the injection point, nor be rewritten
  // by the scoped traversal below. A split clone inherits its parent's
  // set (mapped onto the cloned nodes in splitSelectorForNestedDeep),
  // or it would treat an already-spliced global node as a local anchor
  // (round 3 / R1).
  const spliced = new Set<selectorParser.Node>(inheritedSpliced)
  // find the last child node to insert attribute selector
  selector.each(n => {
    // DEPRECATED ">>>" and "/deep/" combinator
    if (
      n.type === 'combinator' &&
      (n.value === '>>>' || n.value === '/deep/')
    ) {
      n.value = ' '
      n.spaces.before = n.spaces.after = ''
      warn(
        `the >>> and /deep/ combinators have been deprecated. ` +
          `Use :deep() instead.`,
      )
      return false
    }

    if (n.type === 'pseudo') {
      const { value } = n
      if (isDeepContainerPseudo(n)) {
        const hasDeepSelectors = n.nodes.some(selector =>
          selector.some(isDeepSelector),
        )
        if (hasDeepSelectors) {
          const hasScopeAnchor = encounteredAnchor
          const hasMixedSelectors = n.nodes.some(
            selector => !selector.some(isDeepSelector),
          )
          const hasTrailingNodes = selector.index(n) < selector.length - 1
          if (
            canSplitDeepContainerPseudo(n) &&
            !deep &&
            !hasScopeAnchor &&
            hasMixedSelectors &&
            hasTrailingNodes
          ) {
            splitSelectorForNestedDeep(
              id,
              rule,
              selector,
              selectorRoot,
              n,
              deep,
              slotted,
              spliced,
            )
            splitForNestedDeep = true
            return false
          }

          if (
            value === ':not' &&
            !deep &&
            !hasScopeAnchor &&
            hasMixedSelectors &&
            hasTrailingNodes
          ) {
            return
          }

          n.nodes.forEach(selector =>
            rewriteSelector(
              id,
              rule,
              selector,
              selectorRoot,
              deep || hasScopeAnchor,
              slotted,
            ),
          )
          if (!hasScopeAnchor) {
            node = n
            shouldInject = false
            encounteredAnchor = true
          }
          hasNestedDeep = true
        }
      }

      // deep: inject [id] attribute at the node before the ::v-deep
      // combinator.
      if (value === ':deep' || value === '::v-deep') {
        ;(rule as any).__deep = true
        if (n.nodes.length) {
          // .foo ::v-deep(.bar) -> .foo[xxxxxxx] .bar
          // replace the current node with ::v-deep's inner selector
          let last: selectorParser.Selector['nodes'][0] = n
          n.nodes[0].each(ss => {
            selector.insertAfter(last, ss)
            last = ss
          })
          // insert a space combinator before if it doesn't already have one
          const prev = selector.at(selector.index(n) - 1)
          if (!prev || !isSpaceCombinator(prev)) {
            selector.insertAfter(
              n,
              selectorParser.combinator({
                value: ' ',
              }),
            )
          }
          selector.removeChild(n)
        } else {
          // DEPRECATED usage
          // .foo ::v-deep .bar -> .foo[xxxxxxx] .bar
          warn(
            `${value} usage as a combinator has been deprecated. ` +
              `Use :deep(<inner-selector>) instead of ${value} <inner-selector>.`,
          )

          const prev = selector.at(selector.index(n) - 1)
          if (prev && isSpaceCombinator(prev)) {
            selector.removeChild(prev)
          }
          selector.removeChild(n)
        }
        return false
      }

      // slot: use selector inside `::v-slotted` and inject [id + '-s']
      // instead.
      // ::v-slotted(.foo) -> .foo[xxxxxxx-s]
      if (value === ':slotted' || value === '::v-slotted') {
        rewriteSelector(
          id,
          rule,
          n.nodes[0],
          selectorRoot,
          deep,
          true /* slotted */,
        )
        let last: selectorParser.Selector['nodes'][0] = n
        n.nodes[0].each(ss => {
          selector.insertAfter(last, ss)
          last = ss
        })
        // selector.insertAfter(n, n.nodes[0])
        selector.removeChild(n)
        // since slotted attribute already scopes the selector there's no
        // need for the non-slot attribute.
        shouldInject = false
        return false
      }

      // global: replace with inner selector and do not inject [id].
      // ::v-global(.foo) -> .foo
      if (value === ':global' || value === '::v-global') {
        // Splice the inner selector's nodes in place of the pseudo, so a
        // following selector survives (fix #12404): :global(body) h1
        // -> body h1[data-v-xxx]. Two Vue rules apply:
        // - "global ignores anything before it": nodes preceding the
        //   pseudo are dropped (.baz .qux ::v-global(.foo .bar) -> .foo .bar).
        // - the scope id lands on the last compound AFTER the global part,
        //   never on the global part itself; standalone :global(.foo)
        //   gets no scope id at all.
        if (n.nodes.length) {
          const idx = selector.index(n)
          for (let i = idx - 1; i >= 0; i--) {
            selector.removeChild(selector.at(i)!)
          }
          // The removed prefix is gone, so any traversal state it
          // produced is stale: an anchor met in the prefix (or a :deep
          // container inside it) must not affect the remaining
          // selector, or later nodes would be mis-scoped or left
          // unscoped (round 3 / R2). The inherited `deep` argument is
          // preserved — it describes the outer context, not the removed
          // prefix. Every node visited before :global sits before it
          // and is removed above, so the reset is exact.
          encounteredAnchor = false
          node = null
          shouldInject = !deep
          hasNestedDeep = false
          let last: selectorParser.Selector['nodes'][0] = n
          n.nodes[0].each(ss => {
            selector.insertAfter(last, ss)
            spliced.add(ss)
            last = ss
          })
          selector.removeChild(n)
          // Injection point = last following node (never a spliced global
          // node or a combinator). A pseudo-only compound counts as an
          // anchor too (`:global(body) :hover` -> `body :hover[id]`),
          // except :deep() / :slotted() / :global() pseudos — their own
          // handlers rewrite or remove them — and nodes in the same
          // compound after one of them, which belong to the deep/slotted
          // target (e.g. `:hover` in `:global(body) :deep(.x):hover`).
          // The each() iterator may overshoot after the removals above,
          // so set it explicitly.
          const following = selector.nodes.filter((x, i) => {
            if (spliced.has(x)) return false
            if (x.type === 'combinator') return false
            if (
              x.type === 'pseudo' &&
              (x.value === ':deep' ||
                x.value === '::v-deep' ||
                x.value === ':slotted' ||
                x.value === '::v-slotted' ||
                x.value === ':global' ||
                x.value === '::v-global')
            ) {
              return false
            }
            if (isAfterDeepBoundary(selector, i)) return false
            return true
          })
          node = following[following.length - 1] ?? null
          if (!node) {
            // No injectable suffix — but a deep-only suffix still needs
            // its scope: distinguish "no suffix" (`:global(body)`,
            // stays unscoped) from "deep suffix"
            // (`:global(body) :deep(.x)`), where a scoped ancestor
            // compound belongs after the global part and before the
            // deep target (round 3 / R3). Without it the rule matches
            // outside the component. Only `:deep()` counts as a deep
            // suffix — and the deprecated `>>>` / `/deep/`
            // combinators, which are deep boundaries just like
            // `:deep()` (round 5 / V1). `:slotted()` is already
            // scoped by its `-s` attribute, and an extra ancestor
            // compound between the global part and the slot target
            // can never match direct slot content (round 4 / S1).
            // And when the selector is already inside an inherited
            // `deep` context (e.g. `:is()` under a scoped anchor),
            // the outer scope already covers the rule — no second
            // attribute (round 4 / S3).
            // Either way the :global handler settles the scope for
            // this invocation; see `globalScopeSettled`.
            globalScopeSettled = true
            shouldInject = false
            // The first deep boundary after the global part — either
            // a :deep() / ::v-deep pseudo or a deprecated >>> /
            // /deep/ combinator (round 5 / V1). The ancestor compound
            // is inserted before it, so the deep target is scoped by
            // an in-component ancestor instead of carrying the scope
            // id itself (which child-component content never has).
            const deepBoundary = selector.nodes.find(
              x =>
                !spliced.has(x) &&
                ((x.type === 'pseudo' &&
                  (x.value === ':deep' || x.value === '::v-deep')) ||
                  (x.type === 'combinator' &&
                    (x.value === '>>>' || x.value === '/deep/'))),
            ) as
              | selectorParser.Pseudo
              | selectorParser.Combinator
              | undefined
            if (deepBoundary && !deep) {
              const idToAdd = slotted ? id + '-s' : id
              const ancestor = selectorParser.attribute({
                attribute: idToAdd,
                value: idToAdd,
                raws: {},
                quoteMark: `"`,
              })
              // The ancestor compound must be separated from the global
              // part by a combinator — `:global(body):deep(.x)` has none.
              const deepIndex = selector.index(deepBoundary)
              const prevNode = selector.at(deepIndex - 1)
              if (prevNode && !isSpaceCombinator(prevNode)) {
                selector.insertBefore(
                  deepBoundary,
                  selectorParser.combinator({ value: ' ' }),
                )
              }
              selector.insertBefore(deepBoundary, ancestor)
              // The ancestor must also stay a separate compound from the
              // deep target: the `:slotted` handler splices its inner
              // nodes right after the pseudo without adding a
              // combinator, so without this the ancestor would merge
              // into the slotted compound
              // (`[data-v-test].x[data-v-test-s]` — an element that
              // would have to carry both scope ids, which slotted
              // content never does). The `:deep` handler adds its own
              // combinator when missing, so this one is redundant but
              // harmless there. A combinator boundary needs no extra
              // separator: it becomes a space itself when the
              // deprecated-combinator handler converts it — and
              // adding one would leave a double space.
              if (deepBoundary.type === 'pseudo') {
                selector.insertBefore(
                  deepBoundary,
                  selectorParser.combinator({ value: ' ' }),
                )
              }
              // The ancestor compound now carries the scope; nothing
              // after the deep target (which lives in a child
              // component) may receive it.
            }
          }
        }
        // continue processing remaining nodes; do not return false
      }
    }

    if (n.type === 'universal') {
      // A spliced global universal (e.g. `:global(*)`) must stay
      // untouched: the `* {}` branch below would otherwise remove it
      // and leave an empty selector.
      if (spliced.has(n)) return
      const prev = selector.at(selector.index(n) - 1)
      const next = selector.at(selector.index(n) + 1)
      // * ... {}
      if (!prev) {
        // * .foo {} -> .foo[xxxxxxx] {}
        if (next) {
          if (next.type === 'combinator' && next.value === ' ') {
            selector.removeChild(next)
          }
          selector.removeChild(n)
          return
        } else {
          // * {} -> [xxxxxxx] {}
          node = selectorParser.combinator({
            value: '',
          })
          selector.insertBefore(n, node)
          selector.removeChild(n)
          return false
        }
      }
      // .foo * -> .foo[xxxxxxx] *
      if (node) return
    }

    if (
      !hasNestedDeep &&
      !spliced.has(n) &&
      ((n.type !== 'pseudo' && n.type !== 'combinator') ||
        (n.type === 'pseudo' &&
          (n.value === ':is' || n.value === ':where') &&
          !node) ||
        // A pseudo-only compound (e.g. `:hover`) is an anchor too — but
        // only when a deep container follows it in this selector: the
        // container would otherwise recurse with deep=false and the
        // scope id would land inside it, where it can match
        // out-of-component content (round 5 / V2). Recording it
        // unconditionally would also move the scope id onto trailing
        // pseudo-only compounds (`.foo:after` ->
        // `.foo:after[data-v-test]`, invalid CSS; `.a :hover` ->
        // `.a :hover[data-v-test]`), changing long-standing output
        // for selectors with no deep container at all.
        (n.type === 'pseudo' &&
          isPseudoOnlyAnchor(n) &&
          hasFollowingDeepContainer(selector, selector.index(n))))
    ) {
      node = n
      encounteredAnchor = true
    }
  })

  if (splitForNestedDeep) {
    return
  }

  if (rule.nodes.some(node => node.type === 'rule')) {
    const deep = (rule as any).__deep
    if (!deep) {
      extractAndWrapNodes(rule)
      const atruleNodes = rule.nodes.filter(node => node.type === 'atrule')
      for (const atnode of atruleNodes) {
        extractAndWrapNodes(atnode)
      }
    }
    // Do not undo a scope decision the :global handler already made:
    // when it inserted an ancestor compound (round 3 / R3) or settled
    // for no scope (round 4 / S3), re-enabling injection here would
    // add a second attribute next to the ancestor (round 4 / S2).
    shouldInject = deep && !globalScopeSettled
  }

  if (node && !hasNestedDeep) {
    const { type, value } = node as selectorParser.Node
    if (type === 'pseudo' && (value === ':is' || value === ':where')) {
      ;(node as selectorParser.Pseudo).nodes.forEach(value =>
        rewriteSelector(id, rule, value, selectorRoot, deep, slotted),
      )
      shouldInject = false
    }
  }

  // A pseudo-element can never carry a following attribute selector:
  // `[data-v-test]` after `::before` makes the whole selector invalid,
  // so step the insertion point back to the previous node — the node in
  // the same compound (`:hover` in `:hover::before`) or the preceding
  // combinator (`body ::before` -> `body [data-v-test]::before`).
  // A combinator keeps its own spacing, so only non-combinator nodes
  // get their trailing space cleared (fix #12404, round 2 / N2).
  let insertNode: selectorParser.Node | null = node
  while (
    insertNode &&
    insertNode.type === 'pseudo' &&
    (insertNode as selectorParser.Pseudo).value.startsWith('::')
  ) {
    const idx = selector.index(insertNode)
    insertNode = idx > 0 ? selector.at(idx - 1)! : null
  }

  if (insertNode) {
    if (insertNode.type !== 'combinator') {
      ;(insertNode as selectorParser.Node).spaces.after = ''
    }
  } else {
    // For deep selectors & standalone pseudo selectors,
    // the attribute selectors are prepended rather than appended.
    // So all leading spaces must be eliminated to avoid problems.
    selector.first.spaces.before = ''
    // A leading space combinator is never meaningful either: it is
    // only ever left behind by the :deep handler, which inserts one
    // to separate the spliced target when :deep is the first node.
    // When a scope attribute is prepended below, that space separates
    // it from the target and must stay; when nothing is injected —
    // the invocation recursed with deep=true (round 5 / V2) — it
    // would surface as `:is( .x)`. Remove it only in that case.
    if (
      !shouldInject &&
      selector.first &&
      isSpaceCombinator(selector.first)
    ) {
      selector.removeChild(selector.first)
    }
  }

  if (shouldInject) {
    const idToAdd = slotted ? id + '-s' : id
    selector.insertAfter(
      // If insertNode is null it means we need to inject [id] at the start
      // insertAfter can handle `null` here
      insertNode as any,
      selectorParser.attribute({
        attribute: idToAdd,
        value: idToAdd,
        raws: {},
        quoteMark: `"`,
      }),
    )
  }
}

function isSpaceCombinator(node: selectorParser.Node) {
  return node.type === 'combinator' && /^\s+$/.test(node.value)
}

// Whether a pseudo node can serve as the scope anchor: a pseudo-only
// compound such as `:hover`, `:focus` or `:first-child`. Excluded are
// :deep() / :slotted() / :global() (their own handlers rewrite or
// remove them), :is() / :where() / :not() / :has() (containers,
// handled separately), pseudo-elements (::...) and the legacy
// single-colon pseudo-elements (`:before`, `:after`, `:first-line`,
// `:first-letter`) — an attribute after one of those is invalid CSS
// and the browser drops the whole rule (round 2 / N2) (round 5 / V2).
function isPseudoOnlyAnchor(node: selectorParser.Node): boolean {
  if (node.type !== 'pseudo') return false
  const { value } = node as selectorParser.Pseudo
  if (value.startsWith('::')) return false
  if (
    value === ':deep' ||
    value === ':slotted' ||
    value === ':global' ||
    value === ':before' ||
    value === ':after' ||
    value === ':first-line' ||
    value === ':first-letter'
  ) {
    return false
  }
  return !isDeepContainerPseudo(node)
}

// Whether a deep container (:is() / :where() / :has() holding a
// :deep() selector) follows the node at `index` in the same selector.
// `:not()` is deliberately excluded: its handler has a separate
// skip branch (round 2 / N3) that depends on `hasScopeAnchor`, so
// recording an anchor before it would change that behavior.
function hasFollowingDeepContainer(
  selector: selectorParser.Selector,
  index: number,
): boolean {
  for (let i = index + 1; i < selector.length; i++) {
    const node = selector.at(i)!
    if (
      node.type === 'pseudo' &&
      (node.value === ':is' ||
        node.value === ':where' ||
        node.value === ':has') &&
      (node as selectorParser.Pseudo).nodes.some(selector =>
        selector.some(isDeepSelector),
      )
    ) {
      return true
    }
  }
  return false
}

// Whether the node at `index` sits after a deep boundary — a :deep() /
// :slotted() pseudo or a deprecated >>> / /deep/ combinator: it
// belongs to the deep/slotted target and must never become the scope
// anchor. The backward scan must not stop at a combinator: a suffix
// after `:deep()` across a combinator
// (`:global(body) :deep(.x) :hover`) still belongs to the deep target
// (round 3 / R4). A deprecated deep combinator is itself a boundary:
// a suffix after `>>>` belongs to the deep target just as after
// `:deep()` (round 5 / V1).
function isAfterDeepBoundary(
  selector: selectorParser.Selector,
  index: number,
): boolean {
  for (let i = index - 1; i >= 0; i--) {
    const prev = selector.at(i)!
    if (
      prev.type === 'pseudo' &&
      (prev.value === ':deep' ||
        prev.value === '::v-deep' ||
        prev.value === ':slotted' ||
        prev.value === '::v-slotted')
    ) {
      return true
    }
    if (
      prev.type === 'combinator' &&
      (prev.value === '>>>' || prev.value === '/deep/')
    ) {
      return true
    }
  }
  return false
}

function isDeepSelector(node: selectorParser.Node): boolean {
  if (
    node.type === 'pseudo' &&
    (node.value === ':deep' || node.value === '::v-deep')
  ) {
    return true
  }

  return !!(
    node as selectorParser.Node & { nodes?: selectorParser.Node[] }
  ).nodes?.some(child => isDeepSelector(child))
}

function isDeepContainerPseudo(
  node: selectorParser.Node,
): node is selectorParser.Pseudo {
  return (
    node.type === 'pseudo' &&
    (node.value === ':is' ||
      node.value === ':where' ||
      node.value === ':has' ||
      node.value === ':not')
  )
}

function canSplitDeepContainerPseudo(node: selectorParser.Pseudo): boolean {
  return (
    node.value === ':is' || node.value === ':where' || node.value === ':has'
  )
}

function splitSelectorForNestedDeep(
  id: string,
  rule: Rule,
  selector: selectorParser.Selector,
  selectorRoot: selectorParser.Root,
  pseudo: selectorParser.Pseudo,
  deep: boolean,
  slotted: boolean,
  parentSpliced?: Set<selectorParser.Node>,
) {
  const pseudoIndex = selector.index(pseudo)
  const selectors = pseudo.nodes.map((branch, index) => {
    const branchSelector = selector.clone()
    if (branchSelector.first) {
      branchSelector.first.spaces.before =
        index === 0 ? selector.first.spaces.before : ' '
    }
    const branchPseudo = branchSelector.at(pseudoIndex) as selectorParser.Pseudo
    const branchClone = branch.clone()
    if (branchClone.first) {
      branchClone.first.spaces.before = ''
    }
    branchPseudo.removeAll()
    branchPseudo.append(branchClone)
    // Carry the global-exclusion state into the clone (round 3 / R1):
    // the parent's `spliced` set holds the ORIGINAL nodes, while the
    // clone has fresh copies — map them by top-level index, or a global
    // node spliced in by :global would become a local anchor inside
    // the clone (`body` in `:global(body) :is(:deep(.child), ...)`).
    let branchSpliced: Set<selectorParser.Node> | undefined
    if (parentSpliced && parentSpliced.size > 0) {
      branchSpliced = new Set()
      for (let i = 0; i < selector.nodes.length; i++) {
        if (parentSpliced.has(selector.at(i)!)) {
          const cloned = branchSelector.at(i)
          if (cloned) branchSpliced.add(cloned)
        }
      }
    }
    rewriteSelector(
      id,
      rule,
      branchSelector,
      selectorRoot,
      deep,
      slotted,
      branchSpliced,
    )
    return branchSelector
  })

  selector.replaceWith(...selectors)
}

function extractAndWrapNodes(parentNode: Rule | AtRule) {
  if (!parentNode.nodes) return
  const nodes = parentNode.nodes.filter(
    node => node.type === 'decl' || node.type === 'comment',
  )
  if (nodes.length) {
    for (const node of nodes) {
      parentNode.removeChild(node)
    }
    const wrappedRule = new Rule({
      nodes: nodes,
      selector: '&',
    })
    parentNode.prepend(wrappedRule)
  }
}

scopedPlugin.postcss = true
export default scopedPlugin
