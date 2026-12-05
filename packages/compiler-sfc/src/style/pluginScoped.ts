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
  // Whether EVERY selector in this rule contains :deep(). The scoped
  // plugin marks a rule deep so nested rules inherit the deep context,
  // but that must only happen when the whole selector list is deep:
  // in `.a, .b:deep(.c)` the nested rules still belong to `.a` as well,
  // so they must stay scoped (fix #15205).
  let allDeep = false
  let someDeep = false
  let selectorList: string[] = []
  selectorParser(selectors => {
    const flags = selectors.nodes.map(sel => sel.nodes.some(isDeepSelector))
    allDeep = flags.length > 0 && flags.every(Boolean)
    someDeep = flags.some(Boolean)
    selectorList = selectors.nodes.map(sel => sel.toString().trim())
  }).processSync(rule.selector)
  ;(rule as any).__deep = allDeep
  // A mixed selector list (some selectors deep, some not) shares one
  // `&` wrapper for its declarations once nested rules are present, and
  // that wrapper cannot be scoped per selector: `&[data-v-test]` would
  // force the scope attribute onto the :deep() target as well, breaking
  // the deep match (`.a, .b :deep(.c)`). Split the rule per selector
  // first, so each part gets its own wrapper — `&[data-v-test]` for the
  // non-deep part, no wrapper / a plain `&` for the deep part.
  // NOTE: do NOT process the clones here — the PostCSS walker visits
  // them (and their children) right after this return, each exactly
  // once for this purpose. Processing them recursively would double
  // process them: the walker reaches the same nodes through fresh
  // proxies, which the processedRules WeakSet cannot recognise, so the
  // deep clone would be rewritten a second time with its :deep() already
  // gone and lose its deep flag.
  if (
    someDeep &&
    !allDeep &&
    rule.nodes.some(node => node.type === 'rule')
  ) {
    // The selector of the directly enclosing rule, if any (round 3 /
    // R7): nested rules with relative selectors (`> .a`) resolve
    // against it when their `&` is expanded.
    let ancestorSelector: string | undefined
    const parentNode = rule.parent
    if (parentNode && parentNode.type === 'rule') {
      ancestorSelector = (parentNode as Rule).selector
    }
    const clones = selectorList.map(sel => {
      const clone = rule.clone()
      clone.selector = sel
      return clone
    })
    // A nested rule using `&` twice or more (e.g. `& + &`) refers to the
    // whole parent selector list, but after the split each clone only
    // sees its own branch — cross-branch matches would be lost. Expand
    // `&` in those rules to `:is()` over the standalone-scoped branches
    // and hoist them to top-level rules (round 2 / N4); see
    // expandMultiAmpNestedRules. They must NOT stay nested inside a
    // clone: without `&` the browser would read them as descendants of
    // that clone's branch instead of the full parent list.
    const { hoisted: hoistedRules, hoistedFirst } =
      expandMultiAmpNestedRules(
        id,
        clones,
        selectorList,
        deep,
        ancestorSelector,
      )
    // A clone can end up empty when its only child rules were
    // multi-`&` rules moved out of it: drop it instead of emitting an
    // empty rule.
    const nonEmptyClones = clones.filter(
      clone => clone.nodes && clone.nodes.length > 0,
    )
    // Source order decides same-specificity conflicts (round 3 / R5):
    // when every hoisted rule precedes every kept rule, the hoisted
    // rules must be emitted first — appending them last would let a
    // later hoisted rule beat an earlier kept rule.
    // Hoisted rules carry fully resolved selectors (no `&`), so they
    // must not stay nested inside an enclosing style rule: native
    // nesting would add that rule's selector as an implicit descendant
    // prefix and break the match (round 4 / T3). Emit them next to the
    // OUTERMOST enclosing style rule — before it when they precede the
    // kept rules in source order, after it otherwise — staying inside
    // any enclosing conditional at-rule. The walk up stops at at-rules:
    // a rule directly inside `@media` keeps its native relativity (a
    // leading combinator still refers to the enclosing rule) and must
    // not be moved out of the at-rule.
    if (hoistedRules.length > 0) {
      let outermost: Rule = rule
      let parent: Container | undefined = rule.parent
      while (parent && parent.type === 'rule') {
        outermost = parent as Rule
        parent = parent.parent
      }
      if (outermost === rule) {
        rule.replaceWith(
          ...(hoistedFirst
            ? [...hoistedRules, ...nonEmptyClones]
            : [...nonEmptyClones, ...hoistedRules]),
        )
      } else {
        rule.replaceWith(...nonEmptyClones)
        if (hoistedFirst) {
          outermost.before(...hoistedRules)
        } else {
          // Preserve source order across separate hoisting operations
          // targeting the same enclosing rule (round 5 / U1): every
          // operation inserts directly after the enclosing rule, so a
          // second operation's rules land before the first one's and
          // win same-specificity conflicts they should lose. Append
          // after the last rule a previous operation inserted instead.
          // The anchor lives on the enclosing rule itself: the PostCSS
          // walker hands out fresh proxies, so a Map keyed by rule
          // identity would not recognise the same enclosing rule
          // across visits (rounds 1–2 lesson); a node property like
          // `__deep` / `__splitExpanded` does survive.
          const tail = (outermost as any).__hoistTail as Rule | undefined
          if (tail && tail.parent) {
            tail.after(...hoistedRules)
          } else {
            outermost.after(...hoistedRules)
          }
          ;(outermost as any).__hoistTail =
            hoistedRules[hoistedRules.length - 1]
        }
        // The enclosing rule may be left with nothing in it once its
        // only child rules were hoisted out — drop the empty rule
        // instead of emitting dead output (round 4 / T3).
        if (!outermost.nodes || outermost.nodes.length === 0) {
          outermost.remove()
        }
      }
    } else {
      rule.replaceWith(...nonEmptyClones)
    }
    return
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
) {
  // A selector that already carries the scope id — e.g. produced by the
  // mixed-selector split expanding `&` to the full scoped parent list —
  // must not be rewritten again: re-injecting would put the id onto
  // `:deep()` targets or duplicate it (round 2 / N4). This also makes a
  // second visit to an already rewritten selector a no-op. A `:deep()` /
  // `:slotted()` that survived into such a selector (e.g. from the
  // multi-`&` expansion, round 3 / R6) is still normalized first: a
  // literal `:deep()` is dropped by the browser, while its target is a
  // real descendant of the scoped parent.
  if (selectorHasScopeId(selector, id)) {
    stripCompilerPseudos(selector, id)
    return
  }
  let node: selectorParser.Node | null = null
  let shouldInject = !deep
  let hasNestedDeep = false
  let splitForNestedDeep = false
  // Whether THIS selector contains :deep(). Captured during the loop:
  // the :deep handler removes the pseudo after splicing, so it cannot
  // be detected afterwards (fix #15205).
  let selectorHasDeep = false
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
          const hasScopeAnchor = !!node
          const hasMixedSelectors = n.nodes.some(
            selector => !selector.some(isDeepSelector),
          )
          const hasTrailingNodes = selector.index(n) < selector.length - 1
          // Also split when the rule has nested rules: without trailing
          // nodes the shared `&` wrapper and nested selectors cannot be
          // scoped per branch, so an unrelated selector (`.a` in
          // `:is(.a, .b :deep(.c)) { ...; > span {} }`) would inherit
          // both styles. Splitting gives each branch its own scope
          // (`.a[data-v-test]` / `.b[data-v-test] .c`) while the nested
          // rules stay unscoped via the rule-level deep flag.
          const hasNestedRules = rule.nodes.some(
            node => node.type === 'rule',
          )
          if (
            canSplitDeepContainerPseudo(n) &&
            !deep &&
            !hasScopeAnchor &&
            hasMixedSelectors &&
            (hasTrailingNodes || hasNestedRules)
          ) {
            splitSelectorForNestedDeep(
              id,
              rule,
              selector,
              selectorRoot,
              n,
              deep,
              slotted,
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

          // `:not()` cannot take the split path, and scope inside a
          // negated argument does not scope the matched element. When a
          // `:not()` holding `:deep()` is the whole subject of a rule
          // with nested rules, keep the scope outside the negation:
          // non-deep branches stay unscoped, deep branches keep their
          // scope before `:deep()`, and the subject gets the scope id
          // after `:not()` (round 2 / N3). Flat rules keep the
          // pre-existing behaviour.
          const isNotWithDeep =
            value === ':not' &&
            !deep &&
            !hasScopeAnchor &&
            hasNestedRules
          n.nodes.forEach(branchSelector => {
            const branchDeep = isNotWithDeep
              ? branchSelector.some(isDeepSelector)
                ? deep || hasScopeAnchor
                : true
              : deep || hasScopeAnchor
            rewriteSelector(
              id,
              rule,
              branchSelector,
              selectorRoot,
              branchDeep,
              slotted,
            )
          })
          if (!hasScopeAnchor) {
            node = n
            shouldInject = isNotWithDeep ? true : false
          }
          hasNestedDeep = true
        }
      }

      // deep: inject [id] attribute at the node before the ::v-deep
      // combinator. NOTE: do NOT set (rule).__deep here — processRule
      // pre-computes it as "every selector contains :deep" (fix #15205);
      // setting it from any single selector would leak the deep context
      // to the other selectors in the list and to nested rules.
      if (value === ':deep' || value === '::v-deep') {
        selectorHasDeep = true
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
        selector.replaceWith(n.nodes[0])
        return false
      }
    }

    if (n.type === 'universal') {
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
      ((n.type !== 'pseudo' && n.type !== 'combinator') ||
        (n.type === 'pseudo' &&
          (n.value === ':is' || n.value === ':where') &&
          !node))
    ) {
      node = n
    }
  })

  if (splitForNestedDeep) {
    return
  }

  if (rule.nodes.some(node => node.type === 'rule')) {
    // Whether THIS selector contains :deep() — captured during the loop
    // (see selectorHasDeep), not the rule-level flag, which is
    // order-dependent (it is only set once a :deep selector is
    // processed, so earlier selectors in the list would see it unset).
    // A plain selector in a mixed list (`.a` in `.a, .b:deep(.c)`) must
    // be treated as non-deep (fix #15205).
    const deep = selectorHasDeep
    if (!deep) {
      extractAndWrapNodes(rule)
      const atruleNodes = rule.nodes.filter(node => node.type === 'atrule')
      for (const atnode of atruleNodes) {
        extractAndWrapNodes(atnode)
      }
    }
    // The outer injection is suppressed only when the `&` wrapper will
    // actually carry the scope. In a deep rule the wrapper stays plain
    // (it inherits the rule-level deep flag), so the outer selector must
    // keep its own scope — otherwise an unrelated selector (`.a` in
    // `:is(.a, .b :deep(.c)) { ...; > span {} }`) inherits both styles.
    if (!(rule as any).__deep) {
      shouldInject = deep
    }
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

  if (node) {
    ;(node as selectorParser.Node).spaces.after = ''
  } else {
    // For deep selectors & standalone pseudo selectors,
    // the attribute selectors are prepended rather than appended.
    // So all leading spaces must be eliminated to avoid problems.
    selector.first.spaces.before = ''
  }

  // A rule nested under a split-expanded rule (N4) already has its scope
  // on every branch of the expanded parent selector, so it must not
  // inject another scope id here — that would put the id onto `:deep()`
  // targets of the deep branches.
  if (shouldInject && !hasSplitExpandedAncestor(rule)) {
    const idToAdd = slotted ? id + '-s' : id
    selector.insertAfter(
      // If node is null it means we need to inject [id] at the start
      // insertAfter can handle `null` here
      node as any,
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
    rewriteSelector(id, rule, branchSelector, selectorRoot, deep, slotted)
    return branchSelector
  })

  selector.replaceWith(...selectors)
}

// Whether any attribute node in the selector already carries this
// component's scope id (plain or slotted form).
function selectorHasScopeId(
  selector: selectorParser.Selector,
  id: string,
): boolean {
  let found = false
  selector.walk(node => {
    if (
      node.type === 'attribute' &&
      ((node as selectorParser.Attribute).attribute === id ||
        (node as selectorParser.Attribute).attribute === id + '-s')
    ) {
      found = true
      return false
    }
  })
  return found
}

// Legacy single-colon pseudo-elements: the only pseudo-elements with a
// single-colon spelling. `:before` / `:after` / `:first-line` /
// `:first-letter` behave exactly like their `::` forms, including that an
// attribute selector placed after one invalidates the whole rule.
const LEGACY_PSEUDO_ELEMENTS = new Set([
  ':before',
  ':after',
  ':first-line',
  ':first-letter',
])

function isPseudoElementNode(node: selectorParser.Node): boolean {
  return (
    node.type === 'pseudo' &&
    ((node as selectorParser.Pseudo).value.startsWith('::') ||
      LEGACY_PSEUDO_ELEMENTS.has((node as selectorParser.Pseudo).value))
  )
}

// Unwrap `:deep(x)` / `:slotted(x)` pseudos in place, splicing their
// inner selectors into the parent (round 3 / R6). The scope itself is
// already carried by the selector, so only the pseudo wrapper is
// removed — the same unwrapping the `:deep` handler performs, but
// usable on a selector that must not be rewritten again.
function stripCompilerPseudos(
  selector: selectorParser.Selector,
  id: string,
): void {
  const pseudos: selectorParser.Pseudo[] = []
  selector.walkPseudos(pseudo => {
    if (
      (pseudo.value === ':deep' ||
        pseudo.value === '::v-deep' ||
        pseudo.value === ':slotted' ||
        pseudo.value === '::v-slotted') &&
      pseudo.nodes.length > 0
    ) {
      pseudos.push(pseudo)
    }
  })
  for (const pseudo of pseudos) {
    const parent = pseudo.parent
    if (!parent) continue
    let last: selectorParser.Node = pseudo
    const spliced: selectorParser.Node[] = []
    pseudo.nodes[0].each(ss => {
      parent.insertAfter(last, ss)
      last = ss
      spliced.push(ss)
    })
    // Only `:deep()` targets are descendants of the preceding compound,
    // so only they need a descendant combinator here. A `:slotted()`
    // target shares the compound with it — the `:slotted` handler in
    // rewriteSelector splices its inner nodes in place without one —
    // so adding a space would break adjacent matches such as
    // `& + &:slotted(.d)` (round 4 / T2).
    const isDeep = pseudo.value === ':deep' || pseudo.value === '::v-deep'
    const prev = parent.at(parent.index(pseudo) - 1)
    if (isDeep && prev && !isSpaceCombinator(prev)) {
      parent.insertAfter(pseudo, selectorParser.combinator({ value: ' ' }))
    }
    // A `:slotted()` target shares the compound, so no combinator —
    // but it must still carry the `[id-s]` scope attribute the
    // ordinary `:slotted` handler injects, or the expanded selector
    // would also match elements that are not slotted into this
    // component (round 5 / U2). The anchor mirrors the ordinary
    // handler, whose traversal stops at the first `:deep()` boundary:
    // it is the last compound before that boundary, never the deep
    // target itself — a child-component element never carries the slot
    // attribute (round 6 / W2). Without a deep boundary the anchor is
    // the last compound of the argument, as before — a plain
    // descendant `:slotted(.d .e)` still scopes `.e`. Either way the
    // scan steps back past pseudo-elements, `::` and the legacy
    // single-colon forms, because an attribute after a pseudo-element
    // invalidates the rule (round 6 / W1).
    const isSlotted =
      pseudo.value === ':slotted' || pseudo.value === '::v-slotted'
    if (isSlotted) {
      let anchor: selectorParser.Node | null = null
      const deepIdx = spliced.findIndex(
        n =>
          n.type === 'pseudo' &&
          ((n as selectorParser.Pseudo).value === ':deep' ||
            (n as selectorParser.Pseudo).value === '::v-deep'),
      )
      const limit = deepIdx >= 0 ? deepIdx : spliced.length
      for (let i = limit - 1; i >= 0; i--) {
        const n = spliced[i]
        if (n.type === 'combinator') continue
        if (isPseudoElementNode(n)) continue
        anchor = n
        break
      }
      // No compound before the deep boundary (e.g. `:slotted(:deep(.e))`):
      // keep the previous behavior so the output is unchanged.
      if (!anchor) {
        for (let i = spliced.length - 1; i >= 0; i--) {
          const n = spliced[i]
          if (
            n.type === 'pseudo' &&
            (n as selectorParser.Pseudo).value.startsWith('::')
          ) {
            continue
          }
          anchor = n
          break
        }
      }
      if (anchor && anchor.type !== 'combinator') {
        ;(anchor as selectorParser.Node).spaces.after = ''
        parent.insertAfter(
          anchor,
          selectorParser.attribute({
            attribute: id + '-s',
            value: id + '-s',
            raws: {},
            quoteMark: `"`,
          }),
        )
      }
    }
    parent.removeChild(pseudo)
  }
}

// Whether any ancestor rule was produced by the mixed-selector split
// expanding `&` to the full scoped parent list: its selector already
// carries the scope for every branch, so nested rules under it must not
// inject another scope id.
function hasSplitExpandedAncestor(rule: Rule): boolean {
  let parent: Document | Container | undefined = rule.parent
  while (parent && parent.type !== 'root') {
    if ((parent as any).__splitExpanded) {
      return true
    }
    parent = parent.parent
  }
  return false
}

// Rewrite one selector string as if it stood alone and return every
// resulting selector string (a :is/:where split can produce several).
// Used to compute the standalone-scoped form of each branch of a mixed
// selector list, so nested `&` can expand to the full parent list. The
// scratch rule has no children, so the nested-rule wrapping logic never
// runs and the result is the branch scoped on its own.
function rewriteSelectorStandalone(
  id: string,
  selectorText: string,
  deep: boolean,
): string[] {
  const scratchRule = new Rule({ nodes: [] })
  const root = selectorParser().astSync(selectorText)
  root.each(selector => {
    rewriteSelector(id, scratchRule, selector, root, deep, false)
  })
  return root.nodes.map(sel => sel.toString().trim())
}

function countNestingNodes(selector: selectorParser.Selector): number {
  let count = 0
  selector.walk(node => {
    if (node.type === 'nesting') count++
  })
  return count
}

// Replace every `&` in the selector with `:is()` over the given
// (already scoped) branches, and return the resulting selector string.
// `:is()` preserves the grouping that a textual substitution would
// break for branches containing a combinator (`.b[data-v-test] .c`).
function expandAmpSelector(
  selector: selectorParser.Selector,
  scopedBranches: string[],
): string {
  // A selector starting with a combinator (`> & + &`) implies an
  // initial `&` (`& > & + &`): CSS nesting reads a leading combinator
  // as relative to the parent, but after expansion there is no parent
  // to be relative to — materialize the implied nesting node first
  // (round 3 / R8), or the output starts with a combinator and the
  // browser drops the rule.
  const firstNode = selector.first
  if (firstNode && firstNode.type === 'combinator') {
    const implied = selectorParser.nesting()
    implied.spaces.before = ''
    implied.spaces.after = ''
    // Keep the combinator separated from the materialized `&`:
    // `> &` must become `& > &`, not `&> &`. A whitespace combinator
    // already carries its own separation.
    if (!/^\s+$/.test(firstNode.value)) {
      firstNode.spaces.before = ' '
    }
    selector.insertBefore(firstNode, implied)
  }
  const isPseudo = selectorParser().astSync(
    `:is(${scopedBranches.join(', ')})`,
  ).first.first as selectorParser.Pseudo
  const nestingNodes: selectorParser.Node[] = []
  selector.walk(node => {
    if (node.type === 'nesting') nestingNodes.push(node)
  })
  for (const nestingNode of nestingNodes) {
    const replacement = isPseudo.clone()
    replacement.spaces.before = nestingNode.spaces.before
    replacement.spaces.after = nestingNode.spaces.after
    nestingNode.replaceWith(replacement)
  }
  return selector.toString().trim()
}

// Resolve one branch of a mixed selector list against the directly
// enclosing rule's selector (round 3 / R7). A relative branch
// (`> .a`) is only valid nested under its ancestor — inside `:is()`
// it has no context — so it is resolved to an absolute selector
// (`.outer > .a`). Absolute branches are returned unchanged. Only one
// parent level is resolved: when the ancestor is itself relative it
// cannot anchor the branch, and the branch is left as-is.
function resolveRelativeBranches(
  branch: string,
  ancestorSelector?: string,
): string[] {
  if (!ancestorSelector) return [branch]
  const branchRoot = selectorParser().astSync(branch)
  const branchFirst = branchRoot.first?.first
  if (!branchFirst || branchFirst.type !== 'combinator') return [branch]
  const ancestorRoot = selectorParser().astSync(ancestorSelector)
  const resolved: string[] = []
  for (const ancestor of ancestorRoot.nodes) {
    const ancestorText = ancestor.toString().trim()
    const ancestorFirst = selectorParser().astSync(ancestorText).first?.first
    if (ancestorFirst && ancestorFirst.type === 'combinator') continue
    resolved.push(`${ancestorText} ${branch.trim()}`)
  }
  return resolved.length > 0 ? resolved : [branch]
}

// Expand `&` in nested rules that use it twice or more, and hoist them
// out of the split clones as top-level rules. After the per-branch
// split, `&` in a clone only refers to that clone's branch, so
// `& + &` would lose cross-branch matches. In the hoisted rule every
// `&` becomes `:is()` over the standalone-scoped branches (which is
// exactly what `&` means for a selector list); the declarations are
// emitted once. Hoisting (instead of leaving the expanded rule nested
// in the first clone) is required: without `&` the browser would read
// it as a descendant of that clone's branch. Nested rules using `&` at
// most once keep their per-branch scoping inside the clones.
// Returns the hoisted rules plus whether they must be emitted BEFORE
// the clones: same-specificity conflicts resolve by source order, so
// when every hoisted rule precedes every kept rule (round 3 / R5) the
// hoisted rules go first — appending them last would let a later
// hoisted rule beat an earlier kept rule.
function expandMultiAmpNestedRules(
  id: string,
  clones: Rule[],
  selectorList: string[],
  deep: boolean,
  ancestorSelector?: string,
): { hoisted: Rule[]; hoistedFirst: boolean } {
  // Lazily computed: only needed when a nested rule uses `&` twice+.
  let scopedBranches: string[] | undefined
  const getScopedBranches = (): string[] => {
    if (!scopedBranches) {
      scopedBranches = selectorList.flatMap(sel =>
        resolveRelativeBranches(sel, ancestorSelector).flatMap(resolved =>
          rewriteSelectorStandalone(id, resolved, deep),
        ),
      )
    }
    return scopedBranches
  }

  const hoisted: Rule[] = []
  // Source indices (child-rule position in the original rule) of the
  // hoisted vs kept nested rules, from the first clone — all clones
  // share the original child order, and later clones are duplicates
  // (the early `continue` below already skipped them).
  const hoistedIndices: number[] = []
  const keptIndices: number[] = []
  clones.forEach((clone, cloneIndex) => {
    const childRules = (clone.nodes || []).filter(
      (node): node is Rule => node.type === 'rule',
    )
    for (
      let childRuleIndex = 0;
      childRuleIndex < childRules.length;
      childRuleIndex++
    ) {
      const childRule = childRules[childRuleIndex]
      const root = selectorParser().astSync(childRule.selector)
      const expanded: string[] = []
      const kept: string[] = []
      root.each(selector => {
        if (countNestingNodes(selector) >= 2) {
          if (cloneIndex === 0) {
            expanded.push(expandAmpSelector(selector, getScopedBranches()))
          }
          // other clones drop this selector entirely
        } else {
          kept.push(selector.toString().trim())
        }
      })
      if (expanded.length === 0 && cloneIndex !== 0) {
        // No multi-`&` selector in this rule: nothing to do here unless
        // selectors were dropped above (kept < original count).
        if (kept.length !== root.nodes.length) {
          if (kept.length === 0) {
            clone.removeChild(childRule)
          } else {
            childRule.selector = kept.join(', ')
          }
        }
        continue
      }
      // Source-order tracking (first clone only).
      if (expanded.length === 0) {
        keptIndices.push(childRuleIndex)
      } else {
        hoistedIndices.push(childRuleIndex)
        if (kept.length > 0) keptIndices.push(childRuleIndex)
      }
      if (expanded.length === 0) continue
      // First clone: split the rule — the kept selectors stay nested in
      // the clone, the expanded ones are hoisted as a top-level rule.
      if (kept.length === 0) {
        // Repurpose the rule itself as the hoisted rule.
        clone.removeChild(childRule)
        childRule.selector = expanded.join(', ')
        ;(childRule as any).__splitExpanded = true
        hoisted.push(childRule)
      } else {
        childRule.selector = kept.join(', ')
        const hoistedRule = childRule.clone()
        hoistedRule.selector = expanded.join(', ')
        ;(hoistedRule as any).__splitExpanded = true
        hoisted.push(hoistedRule)
      }
    }
  })
  const hoistedFirst =
    hoistedIndices.length > 0 &&
    keptIndices.length > 0 &&
    Math.max(...hoistedIndices) < Math.min(...keptIndices)
  return { hoisted, hoistedFirst }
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
