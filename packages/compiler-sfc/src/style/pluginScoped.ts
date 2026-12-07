import {
  type AtRule,
  type ChildNode,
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

// CSS at-rule names are case-insensitive: `@SCOPE` is a scope
// boundary exactly like `@scope` (round 18 / m2, 4822488562).
// Every scope-boundary check in this file goes through this helper
// so no site can miss the uppercase form again.
function isScopeAtRule(node: any): boolean {
  return (
    node.type === 'atrule' &&
    (node as AtRule).name.toLowerCase() === 'scope'
  )
}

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
  let selectorDeepFlags: boolean[] = []
  selectorParser(selectors => {
    const flags = selectors.nodes.map(sel => sel.nodes.some(isDeepSelector))
    allDeep = flags.length > 0 && flags.every(Boolean)
    someDeep = flags.some(Boolean)
    selectorList = selectors.nodes.map(sel => sel.toString().trim())
    selectorDeepFlags = flags
  }).processSync(rule.selector)
  // Round 7 / M2 (4817363546): a retained rule converted at the
  // `@layer` grouping site had its `:deep()` stripped by the
  // standalone rewrite, so the boundary is recorded on the rule
  // itself (`__retainedDeep`) and counts here — nested rules under
  // the deep target stay unscoped. Without it the flag is only the
  // selector's own `:deep()`s, as before.
  ;(rule as any).__deep = allDeep || !!(rule as any).__retainedDeep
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
  // A rule that inherits deep scope from an ancestor (round 8 /
  // 4815764040) must not split either: its whole subtree is already
  // deep-scoped, so per-branch wrappers change nothing semantically —
  // splitting again at every level doubles the subtree (2^N leaf
  // copies for N nested mixed lists). A nested rule under a NON-deep
  // parent still splits (that is the #15205 fix itself).
  if (someDeep && !allDeep && !deep && hasNestedStyleRule(rule)) {
    // The enclosing-rule chain (round 1 / 4816074006, round 3 / F1+F8):
    // the FULL chain of enclosing style rules provides the nesting
    // context for relative-branch resolution even across conditional
    // at-rules (`@media` is the immediate parent, but `.outer` still
    // provides it); the outermost enclosing style rule is the hoist
    // target, and the conditional at-rules between the rule and the
    // outermost rule must wrap hoisted rules so the media condition
    // survives the move out of the enclosing rule.
    const {
      nearest,
      outermost,
      atRulesBetween,
      chain,
      getScopeBase,
      scopeNode,
    } = enclosingRuleChain(rule)
    // The nesting context is the FULL enclosing-rule chain
    // (outermost → nearest), absolutised — not just the nearest rule
    // (round 3 / F1+F8): a branch starting with `&` is resolved
    // against it, and a relative branch keeps every ancestor above
    // the nearest rule instead of dropping them on hoist. Across a
    // `@scope` boundary the context is the scope selector instead
    // (`getScopeBase()`, round 5 / F5) — see `enclosingRuleChain`.
    // LAZY (round 5 / F1): the fold is Cartesian in the chain depth
    // (20 two-branch levels build 2^20 strings), so it must only run
    // when a nested rule actually uses `&` twice+ — most mixed rules
    // never reach the multi-`&` expansion and must pay nothing.
    // `expandMultiAmpNestedRules` calls the getter inside its own
    // lazy `getScopedBranches`.
    const getAncestorSelector = (): string | undefined =>
      absolutiseAncestorChain(chain, getScopeBase?.()).join(', ') ||
      undefined
    // Split by scope behavior, not per selector (round 1 /
    // 4816074013): same-scope non-deep branches stay together in one
    // clone (`.a, .b`) and all deep branches in a second clone
    // (`.c :deep(.d)`) — each group gets one `&` wrapper, which is
    // all the split exists for. Cloning per selector doubled the
    // subtree at every nesting level (2^(N+1)-1 leaf copies for N
    // nested mixed lists with two non-deep branches each); grouping
    // keeps the growth linear (N+1), the same bound the inherited-deep
    // guard already gives for one non-deep branch per level.
    const nonDeepSelectors = selectorList.filter(
      (_, i) => !selectorDeepFlags[i],
    )
    const deepSelectors = selectorList.filter((_, i) => selectorDeepFlags[i])
    const groups = [nonDeepSelectors, deepSelectors].filter(
      group => group.length > 0,
    )
    // Tag the at-rules before cloning (round 5 / F9): kept rules in
    // different clones must recognise their shared source `@layer`.
    tagSourceAtRules(rule)
    const clones = groups.map(group => {
      const clone = rule.clone()
      clone.selector = group.join(', ')
      return clone
    })
    // Round 9 / m1: a retained rule converted in the deep partition
    // carries the maximum-specificity alternative of its full list
    // (`__retainedMaxAlt`, recorded at the `@layer` conversion site).
    // The split per boundary group drops a below-max clone to its own
    // alternative's specificity, so anchor it the same way the
    // ordinary copies are anchored there — `:not(*)` never matches,
    // so matching is unchanged, but `:is()` takes the maximum
    // specificity of its arguments. A clone that already is the
    // maximum needs no anchor.
    if ((rule as any).__retainedMaxAlt) {
      const maxSpec = (rule as any).__retainedMaxSpec as [
        number,
        number,
        number,
      ]
      for (const clone of clones) {
        if (
          compareSpecificity(
            selectorSpecificity(clone.selector),
            maxSpec,
          ) < 0
        ) {
          // A deep clone must keep its anchor branch deep: a
          // standalone (non-deep) anchor makes the `:is()` wrapper
          // a mixed deep/non-deep container, and
          // `splitRuleForMixedContainerBranches` fans it out into
          // two rules — one unanchored, one anchor-only. Wrapping
          // the maximum alternative in `:deep()` keeps every
          // branch deep; the `:deep()` is spliced away by the
          // rewrite, leaving `…:not(*)` — still never-matching.
          const anchorBranch = selectorTextHasDeep(clone.selector)
            ? `:deep(${(rule as any).__retainedMaxAlt}):not(*)`
            : `${(rule as any).__retainedMaxAlt}:not(*)`
          // Round 10 / m2 (4818761375): a pseudo-element
          // alternative must not be moved inside the anchor
          // `:is()` — it would be dropped as invalid there.
          clone.selector = anchorSelectorList(clone.selector, anchorBranch)
        }
      }
    }
    // A nested rule using `&` twice or more (e.g. `& + &`) refers to the
    // whole parent selector list, but after the split each clone only
    // sees its own branch — cross-branch matches would be lost. Expand
    // `&` in those rules to `:is()` over the standalone-scoped branches
    // and hoist them to top-level rules (round 2 / N4); see
    // expandMultiAmpNestedRules. They must NOT stay nested inside a
    // clone: without `&` the browser would read them as descendants of
    // that clone's branch instead of the full parent list.
    const {
      hoistedBefore,
      hoistedAfter,
      segments,
      hasInterleavedHoisted,
    } = expandMultiAmpNestedRules(
      id,
      clones,
      selectorList,
      deep,
      getAncestorSelector,
    )
    // Emit the clones together with the hoisted rules (see
    // `emitSplitRule`): source order decides same-specificity
    // conflicts, and hoisted rules must leave the enclosing style
    // rule. Shared with the mixed-container split (round 5 / F3).
    emitSplitRule(
      rule,
      clones,
      { hoistedBefore, hoistedAfter, segments, hasInterleavedHoisted },
      outermost,
      atRulesBetween,
      scopeNode,
      getScopeBase,
    )
    return
  }
  // A rule whose selector is a single transparent container with
  // mixed deep/non-deep branches and nested style rules splits per
  // branch group (round 3 / F7, grouped round 5 / F4) — see
  // `splitRuleForMixedContainerBranches`. The walker visits the
  // clones, each with the right deep flag for its nested rules.
  const containerSplit = splitRuleForMixedContainerBranches(rule, deep)
  if (containerSplit) {
    // A nested rule using `&` twice or more refers to the whole
    // container list, but after the split each clone only sees its
    // own branch group — cross-branch matches would be lost (round 5
    // / F3). Expand those rules against the full container list and
    // hoist them first, exactly like the mixed-list split does, then
    // emit the remaining single-`&` children per clone.
    const { outermost, atRulesBetween, chain, getScopeBase, scopeNode } =
      enclosingRuleChain(rule)
    const getContainerAncestorSelector = (): string | undefined =>
      absolutiseAncestorChain(chain, getScopeBase?.()).join(', ') ||
      undefined
    const expansion = expandMultiAmpNestedRules(
      id,
      containerSplit.clones,
      containerSplit.branches,
      deep,
      getContainerAncestorSelector,
      // Round 6 / M1+M2: `:has()` / `:where()` keep their wrapper
      // in the expansion; `:is()` stays on bare arguments.
      containerSplit.wrapper,
    )
    emitSplitRule(
      rule,
      containerSplit.clones,
      expansion,
      outermost,
      atRulesBetween,
      scopeNode,
      getScopeBase,
    )
    return
  }
  rule.selector = selectorParser(selectorRoot => {
    selectorRoot.each(selector => {
      rewriteSelector(id, rule, selector, selectorRoot, deep)
    })
  }).processSync(rule.selector)
}

// Emit the clones of a split rule together with the rules hoisted out
// of them by `expandMultiAmpNestedRules` — shared by the mixed-list
// split and the mixed-container split (round 5 / F3). Source order
// decides same-specificity conflicts (round 3 / R5): hoisted and kept
// rules are merged back in source order (round 8 / 4815764066) — a
// hoisted rule that precedes every kept rule is emitted first, one
// that follows every kept rule last; a hoisted rule interleaved
// between kept rules (round 1 / 4816074046) is emitted between the
// kept runs around it, splitting each clone per kept child rule. That
// exact interleaving is only possible without an enclosing style rule:
// with one, hoisted rules must leave the rule and kept rules must
// stay, so the nested path below keeps the before/after partition.
// Hoisted rules carry fully resolved selectors (no `&`), so they must
// not stay nested inside an enclosing style rule: native nesting would
// add that rule's selector as an implicit descendant prefix and break
// the match (round 4 / T3). Emit them next to the OUTERMOST enclosing
// style rule — before it when they precede the kept rules in source
// order, after it otherwise — staying inside any conditional at-rule
// ABOVE that rule, and wrapped in clones of the conditional at-rules
// BETWEEN the rule and the outermost rule (round 1 / 4816074006), so
// the media condition survives the move. The walk up stops at
// at-rules above the outermost rule: a rule directly inside `@media`
// keeps its native relativity (a leading combinator still refers to
// the enclosing rule) and must not be moved out of the at-rule.
function emitSplitRule(
  rule: Rule,
  clones: Rule[],
  expansion: {
    hoistedBefore: Array<Rule | AtRule>
    hoistedAfter: Array<Rule | AtRule>
    segments: Array<EmissionSegment>
    hasInterleavedHoisted: boolean
  },
  outermost: Rule | undefined,
  atRulesBetween: AtRule[],
  // Round 6 / M7: the `@scope` node in `atRulesBetween` (if any) and
  // a lazy getter for its resolved prelude branches. A hoisted rule
  // leaves the scope context, so its wrapper keeps the resolved
  // prelude instead of the original `&` text (which would mean
  // `:scope` at the top level and bind the rule to the wrong scope
  // root). Round 8 / F4: the getter folds the ancestors above
  // `@scope` only when a hoisted rule actually needs the resolved
  // wrapper — with no hoisted rules the fold never runs, so a nested
  // rule that needs no hoisting cannot trip the expansion backstop.
  scopeNode?: AtRule,
  getScopeBase?: () => string[] | undefined,
): void {
  const { hoistedBefore, hoistedAfter, segments, hasInterleavedHoisted } =
    expansion
  const hoistedRules = [...hoistedBefore, ...hoistedAfter]
  // The at-rules hoisted rules are wrapped in, with the `@scope`
  // prelude resolved (round 6 / M7). Other at-rules pass through
  // unchanged — `wrapInAtRules` clones them when wrapping. The base
  // resolves only here, and only when a hoisted rule exists (round
  // 8 / F4); a missing base leaves the prelude untouched, as before.
  const hoistAtRules =
    scopeNode && hoistedRules.length > 0
      ? atRulesBetween.map(at => {
          if (at !== scopeNode) return at
          const scopeBase = getScopeBase?.()
          if (!scopeBase) return at
          const clone = at.clone()
          clone.params = resolveScopePrelude(at.params, scopeBase)
          return clone
        })
      : atRulesBetween
  // A clone can end up empty when its only child rules were
  // multi-`&` rules moved out of it: drop it instead of emitting an
  // empty rule.
  const nonEmptyClones = clones.filter(
    clone => clone.nodes && clone.nodes.length > 0,
  )
  if (hoistedRules.length > 0) {
    if (!outermost) {
      // A hoisted rule interleaved between kept rules (round 1 /
      // 4816074046) cannot be placed by the before/after partition:
      // emit kept rules in source-order runs around each hoisted
      // rule instead, splitting each clone per kept child rule.
      // With an enclosing style rule the exact interleaving is not
      // representable (hoisted rules must leave the rule, kept rules
      // must stay), so that path keeps the partition below.
      if (hasInterleavedHoisted) {
        const interleaved = buildInterleavedEmission(
          nonEmptyClones,
          segments,
        )
        if (interleaved) {
          rule.replaceWith(...interleaved)
        } else {
          rule.replaceWith(
            ...[...hoistedBefore, ...nonEmptyClones, ...hoistedAfter],
          )
        }
      } else {
        // No kept child rule at all: order the hoisted rules against
        // the clones' staying declarations by source position (round
        // 14 / m7, 4820427271) instead of always emitting the clones
        // first — a hoisted rule that precedes a declaration must
        // stay before it. Falls back to the previous placement when
        // any position is missing. With kept rules present the
        // before/after partition below stays as designed.
        const ordered =
          segments.every(segment => segment.kind === 'hoisted')
            ? buildNoKeptEmission(nonEmptyClones, [
                ...hoistedBefore,
                ...hoistedAfter,
              ])
            : undefined
        rule.replaceWith(
          ...(ordered ?? [...hoistedBefore, ...nonEmptyClones, ...hoistedAfter]),
        )
      }
    } else {
      // Both earlier and later sibling rules inside the outermost
      // rule (round 5 / F2): one before/after choice cannot place the
      // hoisted group between them — split the outermost rule at the
      // mixed rule's position (earlier part, hoisted group, later
      // part) instead. Only for a direct child; a mixed rule nested
      // inside a conditional at-rule keeps the before/after choice.
      const splitIndex = directChildIndex(outermost, rule)
      if (
        splitIndex >= 0 &&
        hasEarlierSiblingRule(outermost, rule) &&
        hasLaterSiblingRule(outermost, rule)
      ) {
        // The clones replace the mixed rule in place first, so the
        // split point stays the rule's source position.
        rule.replaceWith(...nonEmptyClones)
        const afterIndex = splitIndex + nonEmptyClones.length
        const laterNodes = [...(outermost.nodes || [])].slice(afterIndex)
        for (const node of laterNodes) node.remove()
        for (const clone of nonEmptyClones) clone.remove()
        const afterPart = outermost.clone()
        afterPart.removeAll()
        afterPart.append(...laterNodes)
        // Insert after the (now earlier-only) outermost rule:
        // earlier siblings, hoisted-before group, clones,
        // hoisted-after group, later siblings — full source order.
        // `after()` takes the array as ONE argument (round 8 /
        // 4815764051: spreading inserts only the first node).
        const following: Array<Rule | AtRule> = [
          ...wrapInAtRules(hoistedBefore, hoistAtRules),
        ]
        if (nonEmptyClones.length > 0) {
          const middlePart = outermost.clone()
          middlePart.removeAll()
          middlePart.append(...nonEmptyClones)
          following.push(middlePart)
        }
        following.push(...wrapInAtRules(hoistedAfter, hoistAtRules))
        following.push(afterPart)
        outermost.after(following)
        // The outermost rule is now the earlier part; later
        // operations on the later part anchor on that part itself.
        if (!(outermost as any).__hoistHead) {
          ;(outermost as any).__hoistHead = following[0]
        }
        ;(outermost as any).__hoistTail = afterPart
        return
      }
      // A hoisted rule that precedes a later sibling rule inside
      // the outermost rule in source order must be emitted BEFORE
      // the outermost rule (round 3 / F3) — emitting it after lets
      // it override the later sibling at equal specificity.
      // Trade-off: before-placement also precedes EARLIER siblings
      // and kept children of the mixed rule, so exact interleaving
      // is not representable by one before/after choice.
      const hoistedAfterBefore =
        hoistedAfter.length > 0 && hasLaterSiblingRule(outermost, rule)
      rule.replaceWith(...nonEmptyClones)
      // Insert one hoisted group relative to the enclosing rule's
      // tracked hoisted anchors (round 8 / 4815764049): a before-group
      // appends after the last hoisted rule a previous operation
      // inserted (so it never lands ahead of an earlier after-group),
      // an after-group only appends after a tail that already sits
      // after the enclosing rule, or it would be dragged in front of
      // the rule. The anchors live on the enclosing rule itself: the
      // PostCSS walker hands out fresh proxies, so a Map keyed by
      // rule identity would not recognise the same enclosing rule
      // across visits (rounds 1–2 lesson); a node property like
      // `__deep` / `__splitExpanded` does survive. A group wrapped
      // in at-rule clones anchors on its wrapper, which is the
      // sibling of the enclosing rule.
      const insertHoistedGroup = (
        group: Array<Rule | AtRule>,
        before: boolean,
      ) => {
        if (group.length === 0) return
        const hoistTail = (outermost as any).__hoistTail as
          | Rule
          | AtRule
          | undefined
        if (before) {
          if (hoistTail && hoistTail.parent) {
            hoistTail.after(group)
          } else {
            outermost.before(group)
          }
        } else {
          const outerParent = outermost.parent
          const tailAfterOutermost =
            !!outerParent &&
            !!hoistTail &&
            !!hoistTail.parent &&
            outerParent.index(hoistTail) > outerParent.index(outermost)
          if (tailAfterOutermost) {
            ;(hoistTail as Rule | AtRule).after(group)
          } else {
            outermost.after(group)
          }
        }
        if (!(outermost as any).__hoistHead) {
          ;(outermost as any).__hoistHead = group[0]
        }
        ;(outermost as any).__hoistTail = group[group.length - 1]
      }
      insertHoistedGroup(wrapInAtRules(hoistedBefore, hoistAtRules), true)
      insertHoistedGroup(
        wrapInAtRules(hoistedAfter, hoistAtRules),
        hoistedAfterBefore,
      )
      // The split may have emptied the conditional at-rules between
      // the rule and the enclosing rule (their only child rules were
      // hoisted out) — drop them innermost-first, or an empty
      // `@media` is left behind inside the enclosing rule.
      for (const atRule of atRulesBetween) {
        if (!atRule.nodes || atRule.nodes.length === 0) {
          atRule.remove()
        }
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
}

function rewriteSelector(
  id: string,
  rule: Rule,
  selector: selectorParser.Selector,
  selectorRoot: selectorParser.Root,
  deep: boolean,
  slotted = false,
) {
  // A selector that already carries the scope id must not be rewritten
  // again — but only when the id is the compiler's own work (round 8 /
  // 4815764053): an id the author wrote in one branch of `:is()` must
  // not skip rewriting the other branches, or an unrelated selector
  // (`.b` in `:is(.a[data-v-test], .b)`) matches unscoped. The guard
  // therefore fires when the selector was produced by the compiler's
  // own expansion (the `__splitExpanded` flag on hoisted rules) or
  // when the injection target itself already carries the id required
  // by the current mode (`id`, or `id + '-s'` when slotted) — i.e. a
  // second visit to an already rewritten selector or a branch the
  // `:is`/`:where` handler recurses into. Only the LAST compound is
  // checked (round 1 / 4816074016): an id on an ancestor compound
  // (`[data-v-test] .leaf`) must not suppress injection on the target,
  // and an id inside a pseudo argument belongs to one branch only.
  // A `:deep()` / `:slotted()` that survived into such a selector
  // (e.g. from the multi-`&` expansion, round 3 / R6) is still
  // normalized first: a literal `:deep()` is dropped by the browser,
  // while its target is a real descendant of the scoped parent.
  // Round 10 / M1 (4818761382): a split-expanded rule partitioned
  // per subject branch carries the scope id on its substituted
  // operands, but its own subject (e.g. `em` in `& + & > em`) still
  // needs the id in the ORDINARY copy — an id on an ancestor
  // compound is not a substitute for the ordinary subject's own id.
  // The guard must therefore only fire for an ordinary-partition
  // copy when the target compound itself already carries the id, so
  // the injection below can scope the subject — but ONLY when the
  // rule's own declarations apply to that subject. A hoisted rule
  // with only nested rules leaves its subject unscoped (round 9 /
  // M2: `.child` stays bare while its nested `> span` is scoped);
  // scoping it would newly constrain the nested rules' subjects.
  // The relaxation is limited to extracted multi-`&` hoisted rules
  // (`__multiAmpHoisted`): a retained copy's subject can itself be
  // a `:deep()` target (`.anchor :deep(.widget)`), which must stay
  // unscoped — scoping it would newly fail to match deep widgets.
  // Deep-partition and unpartitioned copies keep the old guard:
  // their subjects must stay unscoped.
  const splitExpandedOrdinary =
    (rule as any).__splitExpanded &&
    (rule as any).__multiAmpHoisted &&
    (rule as any).__splitExpandedPartition === 'ordinary' &&
    hasOwnDeclarations(rule)
  if (
    selectorHasScopeId(selector, id) &&
    (((rule as any).__splitExpanded && !splitExpandedOrdinary) ||
      selectorTargetHasScopeId(selector, id, slotted))
  ) {
    stripCompilerPseudos(selector, id)
    return
  }
  let node: selectorParser.Node | null = null
  // Index of the node that set `node` (round 8 / F3): a subject
  // `:is()` / `:where()` after a combinator replaces a plain-compound
  // target, but one in the same compound does not.
  let nodeIndex = -1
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
          // The check is recursive through conditional at-rules
          // (round 1 / 4816074020): a nested rule that only sits inside
          // `@media` must split the container too, or the single outer
          // scope id constrains the deep branch as well.
          const hasNestedRules = hasNestedStyleRule(rule)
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
          // The subject pseudo is the LAST top-level :is()/:where()
          // (round 5 / F7): in `:is(.left, .right) + :is(.left,
          // .right)` the first pseudo is the preceding sibling and
          // the second is the subject — scoping the first left the
          // subject unscoped. A later :is()/:where() therefore
          // replaces an earlier one as the target, but it never
          // replaces a plain compound (`.a:is(.b, .c)` keeps its id
          // on `.a`).
          // Round 8 / F3 (4817778689): it DOES replace a plain
          // compound when a combinator intervenes (`.seed >
          // :is(.a, .b)`) — the pseudo then starts the subject
          // compound instead of sharing the ancestor's compound,
          // so the id lands inside the group
          // (`:is(.a[data-v-test], .b[data-v-test])`) rather than
          // on the ancestor. This is the M6 shape (round 7 /
          // 4817363530) returning through the fold: the fold's
          // subject group is now the injection target, and the
          // plain-compound case (`.a:is(.b, .c)`, no combinator
          // between) is unchanged.
          // EXCEPTION: when the plain target already carries the
          // required id itself (`.a[data-v-test] :is(.b, .c)`),
          // keep it — the reinjection guard (round 1 / 4816074016)
          // would suppress injection there, and the `:is()`
          // branches stay unscoped as before. Only the target's
          // own id counts: an id on an earlier compound
          // (`[data-v-test] .a :is(.b, .c)`) still lets the group
          // take the id.
          (!node ||
            (node.type === 'pseudo' &&
              ((node as selectorParser.Pseudo).value === ':is' ||
                (node as selectorParser.Pseudo).value === ':where')) ||
            (nodeIndex >= 0 &&
              !(
                node.type === 'attribute' &&
                (node as selectorParser.Attribute).attribute ===
                  (slotted ? id + '-s' : id)
              ) &&
              selector.nodes
                .slice(nodeIndex + 1, selector.index(n))
                .some(child => child.type === 'combinator')))))
    ) {
      node = n
      nodeIndex = selector.index(n)
    }
  })

  if (splitForNestedDeep) {
    return
  }

  if (hasNestedStyleRule(rule)) {
    // Whether THIS selector contains :deep() — captured during the loop
    // (see selectorHasDeep), not the rule-level flag, which is
    // order-dependent (it is only set once a :deep selector is
    // processed, so earlier selectors in the list would see it unset).
    // A plain selector in a mixed list (`.a` in `.a, .b:deep(.c)`) must
    // be treated as non-deep (fix #15205).
    // NOTE: this is the selector's OWN :deep(), not the inherited deep
    // flag from the `deep` parameter — do not shadow it (round 1 /
    // 4816074027): a branch that merely contains `:deep()` must not
    // re-enable injection when the whole rule lives inside a deep
    // ancestor, or the branch would require an id no element in the
    // deep subtree can carry.
    const selectorDeep = selectorHasDeep
    if (!selectorDeep) {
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
    // That suppression applies only to the rule's OWN selector: a
    // branch of `:is()` / `:where()` rewritten by the recursion below
    // is scoped on its own terms, and clobbering its `shouldInject`
    // here would leave it unscoped (round 8 / 4815764053 — the nested
    // variant of `:is(.a[data-v-test], .b)`). The wrapping above still
    // runs for branches (it is a no-op after the first call).
    if (!(rule as any).__deep && selectorRoot.nodes.includes(selector)) {
      // In an inherited deep context the branch stays unscoped even
      // when it contains its own `:deep()` (round 1 / 4816074027).
      shouldInject = selectorDeep && !deep
    }
    // But when the subject is itself a deep container (`:has()` /
    // `:is()` / `:where()` / `:not()` holding `:deep()`), the rule-level
    // deep flag must not suppress the subject's scope id: the base
    // restored it here (`shouldInject = deep` with the rule-level deep
    // flag), and without it an unscoped ancestor of the deep target
    // matches (round 8 / 4815764058). The deep traversal to the target
    // above is untouched — only the outer subject regains its id.
    // EXCEPTION (round 1 / 4816074030): a detached branch of a split
    // transparent container (`:is()` / `:where()`) must NOT regain it —
    // there the id lands on the deep target itself, which can never
    // carry it, so the branch could never match. `:has()` branches
    // keep the restoration: there the id lands on the subject, an
    // in-component ancestor of the deep target. `:not()` never splits,
    // so its subject injection is unaffected.
    if (
      (rule as any).__deep &&
      hasNestedDeep &&
      !(selector as any).__splitTransparentBranch &&
      // A rule split per transparent-container branch (round 3 / F7)
      // carries the mark on the rule itself — its selector is
      // re-parsed from text, so the selector flag is lost.
      !(rule as any).__splitTransparentBranch
    ) {
      shouldInject = true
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
  // targets of the deep branches. EXCEPTION (round 1 / 4816074035): a
  // hoisted rule split per subject branch carries an `ordinary` copy
  // whose nested rules DO inject — see `splitExpandedSuppressesScope`.
  // Also skip when the injection point itself already carries the id
  // (round 1 / 4816074016): the reinjection guard checks only the last
  // compound, so an author-written id on an earlier compound that is
  // the injection target (`.a[data-v-test] :is(.b, .c)`) would
  // otherwise duplicate it here.
  const alreadyScopedAtNode =
    !!node &&
    node.type === 'attribute' &&
    (node as selectorParser.Attribute).attribute ===
      (slotted ? id + '-s' : id)
  if (shouldInject && !splitExpandedSuppressesScope(rule) && !alreadyScopedAtNode) {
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

// Build one selector per branch of a transparent-container pseudo,
// each holding only that branch (round 3 / F7): shared by the
// selector split in `splitSelectorForNestedDeep` and the rule split
// in `splitRuleForMixedContainerBranches`. The branch selectors are
// returned unrewritten — the caller rewrites them, or uses them as
// clone selectors for the walker to rewrite.
function containerBranchSelectors(
  selector: selectorParser.Selector,
  pseudo: selectorParser.Pseudo,
): selectorParser.Selector[] {
  const pseudoIndex = selector.index(pseudo)
  return pseudo.nodes.map((branch, index) => {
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
    return branchSelector
  })
}

// Build one selector per same-scope GROUP of branches of a
// transparent-container pseudo (round 5 / F4): all non-deep branches
// share one clone, all deep branches another — the same grouping the
// top-level selector list uses (round 1 / 4816074013). Cloning per
// branch doubled the subtree at every nesting level (2^N leaf copies
// for N nested mixed containers); grouping keeps the growth linear
// (N+1), like the list path. Each group keeps the container wrapper,
// so the clone shape (`:is(.a, .b)` / `:is(.c :deep(.d))`) and the
// per-branch scoping of nested rules are unchanged.
function containerBranchGroupSelectors(
  selector: selectorParser.Selector,
  pseudo: selectorParser.Pseudo,
  flags: boolean[],
): selectorParser.Selector[] {
  const pseudoIndex = selector.index(pseudo)
  const groups: Array<{ deep: boolean; branches: selectorParser.Selector[] }> =
    []
  pseudo.nodes.forEach((branch, index) => {
    const deep = flags[index]
    let group = groups.find(g => g.deep === deep)
    if (!group) {
      group = { deep, branches: [] }
      groups.push(group)
    }
    group.branches.push(branch)
  })
  return groups.map((group, groupIndex) => {
    const groupSelector = selector.clone()
    if (groupSelector.first) {
      groupSelector.first.spaces.before =
        groupIndex === 0 ? selector.first.spaces.before : ' '
    }
    const groupPseudo = groupSelector.at(
      pseudoIndex,
    ) as selectorParser.Pseudo
    groupPseudo.removeAll()
    group.branches.forEach(branch => {
      const branchClone = branch.clone()
      if (branchClone.first) {
        branchClone.first.spaces.before = ''
      }
      groupPseudo.append(branchClone)
    })
    return groupSelector
  })
}

// Split a rule whose selector is a single transparent container
// (`:is()` / `:where()` / `:has()`) with mixed deep/non-deep
// branches into one clone per same-scope branch group (round 3 / F7,
// grouped round 5 / F4 — non-deep branches share a clone, deep
// branches another). A rule split only at the selector level cannot scope its nested rules per
// branch: the rule-wide `__deep` flag leaves the ordinary branch's
// nested rules unscoped — a scoping leak (a child-component root
// element under `.a` gets styled by this component's CSS). Per-branch
// clones let each clone's nested rules inherit the right deep flag.
// Returns null unless the rule has nested style rules and is not
// already in an inherited deep context (there the whole subtree is
// deep-scoped, so per-branch clones change nothing). Multi-selector
// lists and containers with trailing nodes keep the existing
// selector-split path in `rewriteSelector`.
function splitRuleForMixedContainerBranches(
  rule: Rule,
  deep: boolean,
): {
  clones: Rule[]
  branches: string[]
  wrapper: ':has' | ':where' | undefined
} | null {
  if (deep || !hasNestedStyleRule(rule)) return null
  let parsed: selectorParser.Root
  try {
    parsed = selectorParser().astSync(rule.selector)
  } catch {
    return null
  }
  if (parsed.nodes.length !== 1) return null
  const selector = parsed.first
  if (selector.nodes.length !== 1) return null
  const only = selector.nodes[0]
  if (!isDeepContainerPseudo(only) || !canSplitDeepContainerPseudo(only)) {
    return null
  }
  const branches = only.nodes
  const flags = branches.map(branch => branch.nodes.some(isDeepSelector))
  if (!flags.some(Boolean) || !flags.some(flag => !flag)) return null
  // A detached branch of a split transparent container (`:is()` /
  // `:where()`): the 4058 restoration must not add an outer scope id
  // to it — for a transparent container the id lands on the deep
  // target itself, which can never carry it (round 1 / 4816074030).
  // The mark lives on the RULE here (the selector is re-parsed from
  // text when the walker visits the clone), so `rewriteSelector`
  // checks the rule flag as well as the selector flag. `:has()`
  // clones are not marked: there the id lands on the subject, an
  // in-component ancestor of the deep target, so the restoration
  // stays correct for them.
  const markTransparent = only.value === ':is' || only.value === ':where'
  // Tag the at-rules before cloning (round 5 / F9): kept rules in
  // different clones must recognise their shared source `@layer`.
  tagSourceAtRules(rule)
  const clones = containerBranchGroupSelectors(selector, only, flags).map(
    branchSelector => {
      const clone = rule.clone()
      clone.selector = branchSelector.toString().trim()
      if (markTransparent) {
        ;(clone as any).__splitTransparentBranch = true
      }
      return clone
    },
  )
  // The branch texts are the full parent list a nested multi-`&`
  // rule expands against (round 5 / F3) — the split alone would
  // confine `&` to one branch group per clone. The wrapper is passed
  // through so the expansion can rebuild the complete container
  // selectors (round 6 / M1+M2); `:is()` needs none.
  return {
    clones,
    branches: branches.map(branch => branch.toString().trim()),
    wrapper:
      only.value === ':has' || only.value === ':where'
        ? only.value
        : undefined,
  }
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
  const selectors = containerBranchSelectors(selector, pseudo)
  selectors.forEach(branchSelector => {
    // A detached branch of a split transparent container (`:is()` /
    // `:where()`): the 4058 restoration must not add an outer scope id
    // to it — for a transparent container the id lands on the deep
    // target itself, which can never carry it (round 1 / 4816074030).
    // `:has()` branches are not marked: there the id lands on the
    // subject, an in-component ancestor of the deep target, so the
    // restoration stays correct for them.
    if (pseudo.value === ':is' || pseudo.value === ':where') {
      ;(branchSelector as any).__splitTransparentBranch = true
    }
    rewriteSelector(id, rule, branchSelector, selectorRoot, deep, slotted)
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

// Whether the last compound of the selector — the injection target,
// i.e. the compound after the final combinator — directly carries the
// scope id required by the current mode (`id`, or `id + '-s'` when
// slotted). An id on an earlier compound (an ancestor, as in
// `[data-v-test] .leaf`) must not suppress injection on the target
// (round 1 / 4816074016), and an id buried inside a `:is()` /
// `:where()` / `:has()` / `:not()` argument belongs to one branch only
// and must not skip the whole selector (round 8 / 4815764053). Only a
// direct attribute child of the last compound counts.
function selectorTargetHasScopeId(
  selector: selectorParser.Selector,
  id: string,
  slotted: boolean,
): boolean {
  const requiredId = slotted ? id + '-s' : id
  const nodes = selector.nodes
  let start = 0
  for (let i = 0; i < nodes.length; i++) {
    if (nodes[i].type === 'combinator') start = i + 1
  }
  for (let i = start; i < nodes.length; i++) {
    const node = nodes[i]
    if (
      node.type === 'attribute' &&
      (node as selectorParser.Attribute).attribute === requiredId
    ) {
      return true
    }
  }
  return false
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

// Round 10 / m2 (4818761375): an alternative carrying a
// pseudo-element (`::before`, `::after`, `::placeholder`, ...)
// is NOT valid inside `:is()` — the forgiving selector list drops
// that branch, so the alternative never matches and its direct
// declarations (e.g. `content`) are lost. Split such alternatives
// out of an anchor `:is()`: the plain alternatives keep the
// `:not(*)` anchor, the pseudo-element ones are emitted as separate
// top-level alternatives at their own specificity — the finding
// accepts that, since no source-supported way exists to give them
// the list maximum. With no plain alternative left there is
// nothing to anchor, so the list is returned bare. `:deep()` /
// `::v-deep` are compile-time only and are rewritten away before
// the browser sees them, so they are not pseudo-elements here.
function anchorSelectorList(selector: string, anchorBranch: string): string {
  const root = selectorParser().astSync(selector)
  const plain: string[] = []
  const pseudo: string[] = []
  root.each(sel => {
    let hasPseudoElement = false
    sel.walk(node => {
      if (
        node.type === 'pseudo' &&
        (node as selectorParser.Pseudo).value !== '::v-deep' &&
        isPseudoElementNode(node)
      ) {
        hasPseudoElement = true
      }
    })
    ;(hasPseudoElement ? pseudo : plain).push(sel.toString().trim())
  })
  if (pseudo.length === 0) return `:is(${selector}, ${anchorBranch})`
  if (plain.length === 0) return selector
  return `:is(${plain.join(', ')}, ${anchorBranch}), ${pseudo.join(', ')}`
}

// Find the `:slotted()` anchor in one selector's nodes: the last
// compound before the first top-level `:deep()` boundary, or — with no
// deep boundary — the last compound of the argument. The scan steps
// back past pseudo-elements, `::` and the legacy single-colon forms,
// because an attribute after a pseudo-element invalidates the rule
// (round 6 / W1).
function findSlottedAnchor(
  nodes: selectorParser.Node[],
): selectorParser.Node | null {
  const deepIdx = nodes.findIndex(
    n =>
      n.type === 'pseudo' &&
      ((n as selectorParser.Pseudo).value === ':deep' ||
        (n as selectorParser.Pseudo).value === '::v-deep'),
  )
  const limit = deepIdx >= 0 ? deepIdx : nodes.length
  for (let i = limit - 1; i >= 0; i--) {
    const n = nodes[i]
    if (n.type === 'combinator') continue
    if (isPseudoElementNode(n)) continue
    return n
  }
  // No compound before the deep boundary (e.g. `:slotted(:deep(.e))`):
  // keep the previous behavior so the output is unchanged.
  for (let i = nodes.length - 1; i >= 0; i--) {
    const n = nodes[i]
    if (
      n.type === 'pseudo' &&
      (n as selectorParser.Pseudo).value.startsWith('::')
    ) {
      continue
    }
    return n
  }
  return null
}

// Insert the `[id-s]` scope attribute after the `:slotted()` anchor of
// `nodes` (the nodes of one selector, spliced into `container`). A
// `:slotted()` target shares the compound, so no combinator — but it
// must still carry the `[id-s]` scope attribute the ordinary
// `:slotted` handler injects, or the expanded selector would also
// match elements that are not slotted into this component (round 5 /
// U2). The anchor mirrors the ordinary handler, whose traversal stops
// at the first `:deep()` boundary: it is the last compound before that
// boundary, never the deep target itself — a child-component element
// never carries the slot attribute (round 6 / W2). Without a deep
// boundary the anchor is the last compound of the argument, as before
// — a plain descendant `:slotted(.d .e)` still scopes `.e`.
//
// When the anchor is itself a container pseudo (`:is()` / `:where()` /
// `:has()` / `:not()`), the `:deep()` boundary hides inside its
// argument — a flat scan would attach the id after the whole container
// and constrain the deep target instead of the slotted element (round
// 2 #16588 / 4816268446: `:slotted(:is(.d :deep(.e)))` emitted
// `:is(.d .e)[id-s]`). Apply the same anchor rule recursively per
// branch instead, so each branch carries the id before its own deep
// boundary, like the ordinary `:slotted` handler does — but only
// through the transparent containers (`:is()` / `:where()`). A
// `:not()` / `:has()` argument is a condition on the subject, not the
// subject itself: recursing into it moves the slot restriction off the
// subject and onto the argument's nodes (round 4 #16588 / 4816396127:
// `:slotted(:not(.d))` emitted `:not(.d[id-s])`, which matches
// non-slotted subjects and misses slotted ones). For those the id
// stays on the subject compound, after the container pseudo, exactly
// as the ordinary handler does.
function insertSlottedScopeId(
  nodes: selectorParser.Node[],
  container: selectorParser.Container,
  id: string,
): void {
  const anchor = findSlottedAnchor(nodes)
  if (!anchor || anchor.type === 'combinator') return
  if (
    isDeepContainerPseudo(anchor) &&
    (anchor.value === ':is' || anchor.value === ':where')
  ) {
    anchor.nodes.forEach(branch => {
      insertSlottedScopeId(branch.nodes, branch, id)
    })
    return
  }
  anchor.spaces.after = ''
  container.insertAfter(
    anchor,
    selectorParser.attribute({
      attribute: id + '-s',
      value: id + '-s',
      raws: {},
      quoteMark: `"`,
    }),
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
  // `:global(x)` / `::v-global(x)` is a whole-selector replacement in
  // the ordinary handler (`selector.replaceWith(n.nodes[0])` — "global
  // ignores anything before it"), but this helper only unwrapped
  // `:deep()` / `:slotted()`, so a `:global()` in an expanded selector
  // survived verbatim and the browser dropped the whole rule (round 8 /
  // 4815764061). Replace the selector directly containing the
  // `:global()` with its inner selector, exactly like the ordinary
  // handler. Pseudos detached by an earlier replacement in this loop
  // are skipped (their ancestor chain no longer reaches this selector).
  const globals: selectorParser.Pseudo[] = []
  selector.walkPseudos(pseudo => {
    if (
      (pseudo.value === ':global' || pseudo.value === '::v-global') &&
      pseudo.nodes.length > 0
    ) {
      globals.push(pseudo)
    }
  })
  for (const pseudo of globals) {
    let ancestor: selectorParser.Node | undefined = pseudo.parent
    while (ancestor && ancestor !== selector) {
      ancestor = ancestor.parent
    }
    if (ancestor !== selector) continue
    const parent = pseudo.parent as selectorParser.Selector | undefined
    if (!parent || parent.type !== 'selector') continue
    parent.replaceWith(pseudo.nodes[0])
    // The whole selector was replaced: nothing else in it survives.
    if (parent === selector) return
  }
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
    const isSlotted =
      pseudo.value === ':slotted' || pseudo.value === '::v-slotted'
    if (isSlotted) {
      insertSlottedScopeId(spliced, parent, id)
    }
    parent.removeChild(pseudo)
  }
}

// Whether a style rule inside `outermost` precedes `rule` in
// document order (round 5 / F2) — the mirror of
// `hasLaterSiblingRule`. Rules inside `rule`'s own subtree are
// skipped — they are the mixed rule's children, not its siblings.
// Conditional at-rules are traversed; keyframe steps are not style
// rules.
function hasEarlierSiblingRule(outermost: Rule, rule: Rule): boolean {
  let seenRule = false
  let found = false
  const walk = (container: Container) => {
    for (const node of container.nodes || []) {
      if (found) return
      if ((node as any).__earlierSiblingAnchor) {
        seenRule = true
        continue
      }
      if (node.type === 'rule') {
        if (!seenRule) {
          found = true
          return
        }
      } else if (
        node.type === 'atrule' &&
        !keyframesRE.test((node as AtRule).name)
      ) {
        walk(node as AtRule)
      }
    }
  }
  ;(rule as any).__earlierSiblingAnchor = true
  walk(outermost)
  delete (rule as any).__earlierSiblingAnchor
  return found
}

// The direct-child index of `rule` inside `container`, or -1 when it
// is nested deeper (round 5 / F2): the walker hands out fresh proxies,
// so identity comparison fails — match on a node property instead,
// like `hasLaterSiblingRule`.
function directChildIndex(container: Container, rule: Rule): number {
  const nodes = container.nodes || []
  ;(rule as any).__directChildAnchor = true
  let index = -1
  for (let i = 0; i < nodes.length; i++) {
    if ((nodes[i] as any).__directChildAnchor) {
      index = i
      break
    }
  }
  delete (rule as any).__directChildAnchor
  return index
}

// Whether a style rule that stays inside `outermost` follows `rule`
// in document order (round 3 / F3): a hoisted rule that precedes such
// a sibling in source must be emitted before the outermost rule, or
// it overrides the later sibling at equal specificity. Rules inside
// `rule`'s own subtree are skipped — they are the mixed rule's
// children, not its siblings. Conditional at-rules are traversed (a
// sibling inside `@media` still follows in source order); keyframe
// steps are not style rules.
function hasLaterSiblingRule(outermost: Rule, rule: Rule): boolean {
  let seenRule = false
  let found = false
  // The PostCSS walker hands out fresh proxies, so `rule` is not
  // `===` the child node in `outermost.nodes` (rounds 1–2 lesson):
  // mark the rule with a node property — properties survive across
  // proxies, like `__deep` / `__splitExpanded` — and match on that.
  // The mark is deleted right after the walk; the rule is replaced
  // immediately afterwards, so it never leaks into output.
  const walk = (container: Container) => {
    for (const node of container.nodes || []) {
      if (found) return
      if ((node as any).__laterSiblingAnchor) {
        seenRule = true
        continue
      }
      if (node.type === 'rule') {
        if (seenRule) {
          found = true
          return
        }
      } else if (
        node.type === 'atrule' &&
        !keyframesRE.test((node as AtRule).name)
      ) {
        walk(node as AtRule)
      }
    }
  }
  ;(rule as any).__laterSiblingAnchor = true
  walk(outermost)
  delete (rule as any).__laterSiblingAnchor
  return found
}

// Walk up from a rule through enclosing style rules and conditional
// at-rules (`@media` / `@supports`, never keyframes). Returns the
// nearest enclosing style rule (the nesting context relative branches
// resolve against — round 1 / 4816074006: `@media` may be the
// immediate parent, but `.outer` above it still provides the
// context), the outermost enclosing style rule (the hoist target),
// and the conditional at-rules between the rule and the outermost
// rule, innermost first (a hoisted rule must stay inside those
// conditions while leaving the enclosing rule). At-rules ABOVE the
// outermost rule are not listed: a hoisted rule inserted next to the
// outermost rule is already inside them.
// `@scope` is a boundary for the nesting context (round 5 / F5 — the
// same boundary `collectExpandableRules` uses): inside `@scope`,
// `&` refers to the scope root, not the enclosing style rule, so the
// chain ends at the scope and `&` resolves against the scope
// selector instead — the `@scope` prelude, relativized to the nearest
// enclosing rule above the scope (`getScopeBase()`, the absolutised
// prelude branches, resolved lazily — round 8 / F4). `outermost` /
// `atRulesBetween` still cross the boundary: the hoisted rule is
// emitted next to the outermost rule, and its `@scope` wrapper keeps
// the RESOLVED prelude (round 6 / M7 — the original prelude's `&`
// would mean `:scope` at the top level, binding the hoisted rule to
// the wrong scope root); `scopeNode` identifies the scope whose
// prelude `getScopeBase()` resolves.
function enclosingRuleChain(rule: Rule): {
  nearest?: Rule
  outermost?: Rule
  atRulesBetween: AtRule[]
  chain: Rule[]
  getScopeBase?: () => string[] | undefined
  scopeNode?: AtRule
} {
  const path: Array<Rule | AtRule> = []
  let parent: Container | undefined = rule.parent
  while (parent && parent.type !== 'root') {
    if (parent.type === 'rule') {
      path.push(parent as Rule)
      parent = parent.parent
    } else if (
      parent.type === 'atrule' &&
      !keyframesRE.test((parent as AtRule).name)
    ) {
      path.push(parent as AtRule)
      parent = parent.parent
    } else {
      break
    }
  }
  const rules = path.filter((node): node is Rule => node.type === 'rule')
  const nearest = rules[0]
  const outermost = rules[rules.length - 1]
  // The innermost `@scope` bounds the nesting context: rules below
  // it (nearer the rule) form the chain; rules above it only
  // relativize the scope prelude.
  const scopeIndex = path.findIndex(node => isScopeAtRule(node))
  let chain: Rule[]
  let getScopeBase: (() => string[] | undefined) | undefined
  let scopeNode: AtRule | undefined
  if (scopeIndex >= 0) {
    // Outermost first: the order `absolutiseAncestorChain` folds in.
    chain = [
      ...path
        .slice(0, scopeIndex)
        .filter((node): node is Rule => node.type === 'rule'),
    ].reverse()
    scopeNode = path[scopeIndex] as AtRule
    const aboveChain = [
      ...path
        .slice(scopeIndex + 1)
        .filter((node): node is Rule => node.type === 'rule'),
    ].reverse()
    // Round 8 / F4 (4817778692): resolving the scope base folds the
    // ancestor chain above `@scope` — an eager fold throws at the
    // expansion backstop for deep ungroupable chains even when no
    // child rule needs hoisting (the child stays nested and never
    // uses the expanded selector). Defer the fold until a caller
    // actually needs the base: a multi-`&` hoist resolving its
    // ancestors, or a hoisted rule's resolved `@scope` wrapper.
    // Memoized: the fold runs at most once per chain.
    const scopeParams = scopeNode.params
    let cachedScopeBase: string[] | undefined
    let scopeBaseComputed = false
    getScopeBase = (): string[] | undefined => {
      if (scopeBaseComputed) return cachedScopeBase
      scopeBaseComputed = true
      const ancestorAbove =
        absolutiseAncestorChain(aboveChain).join(', ') || undefined
      const preludeBranches = scopePreludeBranches(scopeParams)
      if (preludeBranches) {
        cachedScopeBase = preludeBranches.flatMap(branch =>
          resolveRelativeBranches(branch, ancestorAbove),
        )
      } else {
        // No scope-start (`@scope` / `@scope to (...)`): the scope
        // root is the enclosing rule itself, so `&` resolves against
        // the chain above the scope.
        const above = absolutiseAncestorChain(aboveChain)
        cachedScopeBase = above.length > 0 ? above : undefined
      }
      return cachedScopeBase
    }
  } else {
    // Outermost first: the order `absolutiseAncestorChain` folds in.
    chain = [...rules].reverse()
  }
  const atRulesBetween: AtRule[] = []
  if (outermost) {
    for (const node of path) {
      if (node === outermost) break
      if (node.type === 'atrule') atRulesBetween.push(node)
    }
  }
  return { nearest, outermost, atRulesBetween, chain, getScopeBase, scopeNode }
}

// The scope-start selector list of an `@scope` prelude
// (`(.zone)` → [`.zone`], `(.a, .b) to (.c)` → [`.a`, `.b`]), or
// undefined when the prelude has no scope-start (`@scope` /
// `@scope to (...)` — the scope root is then the enclosing rule).
function scopePreludeBranches(params: string): string[] | undefined {
  const end = scopePreludeStartEnd(params)
  if (end < 0) return undefined
  return splitSelectorList(params.trim().slice(1, end))
}

// The index of the `)` closing the scope-start group of an `@scope`
// prelude, or -1 when there is none. Tracks quote state (round 6 /
// m2): a `)` inside a quoted attribute value does not close the
// group. A `\` escapes the next character anywhere (round 7 / m4):
// an escaped `(` outside a quote (`.zone\(`) does not open a group,
// or a valid prelude is reported as unterminated.
function scopePreludeStartEnd(params: string): number {
  const trimmed = params.trim()
  if (!trimmed || !trimmed.startsWith('(')) return -1
  let depth = 0
  // Round 6 / m2 (4817007681): a `)` inside a quoted attribute value
  // (`@scope ([data-zone=")"])`) is not the prelude's closing paren —
  // track quote state (with `\` escapes) while scanning, or the
  // unterminated `[data-zone="` reaches the selector parser and the
  // whole compile fails with "Unclosed quote".
  let quote: string | undefined
  for (let i = 0; i < trimmed.length; i++) {
    const char = trimmed[i]
    if (char === '\\') {
      // Escaped character: neither a quote boundary nor a paren.
      i++
    } else if (quote) {
      if (char === quote) quote = undefined
    } else if (char === '"' || char === "'") {
      quote = char
    } else if (char === '(') depth++
    else if (char === ')') {
      depth--
      if (depth === 0) return i
    }
  }
  return -1
}

// Rewrite an `@scope` prelude for a hoisted rule (round 6 / M7):
// inside the original nesting, `&` in the prelude refers to the
// enclosing style rule (`.outer`), but the hoisted wrapper is emitted
// next to the outermost rule, where `&` means `:scope` — and a bare
// `(.zone)` would match any `.zone` in the document. The wrapper
// keeps the RESOLVED prelude (`scopeBase`, the same list the hoisted
// selectors were resolved against), so the scope root stays
// `.outer > .zone`. The `to (...)` part, if any, is kept verbatim.
function resolveScopePrelude(params: string, scopeBase: string[]): string {
  const trimmed = params.trim()
  const end = scopePreludeStartEnd(params)
  if (end < 0) return params
  return `(${scopeBase.join(', ')})${trimmed.slice(end + 1)}`
}

// Whether two at-rule nodes are the same source at-rule: identical
// objects, or clones of one source node (round 5 / F9 — clones carry
// the `__srcId` tag `tagSourceAtRules` assigns before splitting, so a
// `@layer` in one clone matches the same layer in another clone).
function sameAtRule(a: AtRule, b: AtRule): boolean {
  if (a === b) return true
  const aId = (a as any).__srcId
  const bId = (b as any).__srcId
  return aId !== undefined && aId === bId
}

// Tag every at-rule in a rule's subtree with the id of its source node
// (round 5 / F9): `rule.clone()` copies the tag (PostCSS clones carry
// custom properties), so clones of one source at-rule compare equal
// under `sameAtRule` even across different split clones, while two
// separate source `@layer` blocks keep distinct ids. Idempotent — a
// node already tagged keeps its id, so re-tagging a subtree whose
// clones were tagged earlier changes nothing. Call before any
// `rule.clone()` that the split machinery compares across clones.
let nextSrcAtRuleId = 1
function tagSourceAtRules(container: Container): void {
  for (const node of container.nodes || []) {
    if (node.type === 'atrule') {
      if ((node as any).__srcId === undefined) {
        ;(node as any).__srcId = nextSrcAtRuleId++
      }
      tagSourceAtRules(node as AtRule)
    } else if (node.type === 'rule') {
      tagSourceAtRules(node as Rule)
    }
  }
}

// The longest common suffix (outermost part) of two innermost-first
// at-rule paths, compared with `sameAtRule`.
function commonAtRuleSuffix(a: AtRule[], b: AtRule[]): AtRule[] {
  let i = 0
  while (
    i < a.length &&
    i < b.length &&
    sameAtRule(a[a.length - 1 - i], b[b.length - 1 - i])
  ) {
    i++
  }
  return a.slice(a.length - i)
}

// Wrap hoisted rules in clones of the conditional at-rules between
// the mixed rule and its outermost enclosing rule (round 1 /
// 4816074006): the hoisted rules leave the enclosing style rule but
// must keep the media/supports condition. Innermost at-rule first,
// so the nesting order of the conditions is preserved.
function wrapInAtRules(
  rules: Rule[],
  atRules: AtRule[],
): Array<Rule | AtRule> {
  if (rules.length === 0 || atRules.length === 0) return rules
  let current: Array<Rule | AtRule> = rules
  for (const atRule of atRules) {
    const wrapper = atRule.clone()
    wrapper.removeAll()
    wrapper.append(...current)
    current = [wrapper]
  }
  return current
}

// Whether the rule has declarations of its own — directly or
// inside conditional at-rules (`@media` / `@supports` / `@layer`),
// but not inside nested style rules (round 10 / M1): only then does
// the scope id belong on the rule's own subject. A declaration
// inside `@scope` belongs to the scope root, not to the subject,
// and keyframe steps are not style rules, so neither is traversed.
function hasOwnDeclarations(container: Container): boolean {
  if (!container.nodes) return false
  for (const node of container.nodes) {
    if (node.type === 'decl') return true
    if (
      node.type === 'atrule' &&
      !keyframesRE.test((node as AtRule).name) &&
      !isScopeAtRule(node) &&
      hasOwnDeclarations(node as AtRule)
    ) {
      return true
    }
  }
  return false
}

// Partition a rule's children into declaration-like nodes (which
// apply to the rule's own subject) and nested-rule-like nodes (which
// desugar against the parent selector, taking its maximum
// specificity) — round 10 / M3 (4818761390). Conditional at-rules
// are split recursively when mixed; `@keyframes` and `@scope` never
// contain nested style rules that desugar against the subject, so
// they stay whole on the declaration side. Comments travel with the
// declarations. Nodes are returned by reference; callers re-append
// them after clearing the source rule.
//
// Round 11 / M1 (4819132076): a mixed `@layer` is NOT cloned per
// side — the clones become two separate anonymous layers and
// `!important` in the earlier one newly wins. When the layer is the
// rule's only non-comment child and nothing inside it split a deeper
// layer, its partitioned children are inlined instead and the source
// layer node is returned in `layers`, so the caller can re-wrap both
// split copies in that one layer (via their at-rule path, which the
// hoisted-grouping below merges into a single wrapper). `splitLayer`
// reports whether `decls`/`nested` still contain two clones of one
// `@layer` (a deeper or sibling layer that fell back to cloning).
// Hoisting is only offered for direct children: a layer nested inside
// another at-rule (e.g. `@media`) must stay conditional on it, so
// recursive calls pass `allowLayerHoist = false` and always clone.
function partitionRuleChildren(
  container: Container,
  allowLayerHoist = true,
): {
  decls: ChildNode[]
  nested: ChildNode[]
  layers: AtRule[]
  splitLayer: boolean
  // Round 12 / M2 (4819518872): the children as maximal runs of
  // declaration-side vs nested-rule-side nodes, in source order —
  // the flat `decls` / `nested` arrays lose the interleaving, so a
  // nested rule that precedes a declaration in source was emitted
  // after it and flipped same-specificity winners in one shared
  // layer. A hoisted mixed `@layer` splices its inner runs in place.
  // Round 13 / m2 (4819850316): a non-hoisted mixed at-rule now
  // also emits one wrapper per ordered run instead of a declaration
  // clone first and a nested clone second — the clones are separate
  // wrappers, so their order is the source order of the runs.
  runs: Array<{ kind: 'decl' | 'nested'; nodes: ChildNode[] }>
} {
  const decls: ChildNode[] = []
  const nested: ChildNode[] = []
  const layers: AtRule[] = []
  const runs: Array<{ kind: 'decl' | 'nested'; nodes: ChildNode[] }> = []
  const pushRun = (kind: 'decl' | 'nested', nodes: ChildNode[]): void => {
    if (nodes.length === 0) return
    const last = runs[runs.length - 1]
    if (last && last.kind === kind) last.nodes.push(...nodes)
    else runs.push({ kind, nodes: [...nodes] })
  }
  let splitLayer = false
  type ChildClass =
    | { kind: 'decl'; node: ChildNode }
    | { kind: 'nested'; node: ChildNode }
    | { kind: 'whole'; node: AtRule; side: 'decl' | 'nested' }
    | {
        kind: 'mixed'
        node: AtRule
        inner: {
          decls: ChildNode[]
          nested: ChildNode[]
          splitLayer: boolean
          runs: Array<{ kind: 'decl' | 'nested'; nodes: ChildNode[] }>
        }
      }
  const classes: ChildClass[] = []
  for (const node of [...(container.nodes || [])]) {
    if (node.type === 'decl') {
      classes.push({ kind: 'decl', node })
    } else if (node.type === 'rule') {
      classes.push({ kind: 'nested', node })
    } else if (
      node.type === 'atrule' &&
      !keyframesRE.test((node as AtRule).name) &&
      !isScopeAtRule(node)
    ) {
      const inner = partitionRuleChildren(node as AtRule, false)
      if (inner.nested.length === 0) {
        classes.push({ kind: 'whole', node: node as AtRule, side: 'decl' })
      } else if (inner.decls.length === 0) {
        classes.push({ kind: 'whole', node: node as AtRule, side: 'nested' })
      } else {
        classes.push({ kind: 'mixed', node: node as AtRule, inner })
      }
    } else {
      classes.push({ kind: 'decl', node })
    }
  }
  // Round 11 / M1: hoist at most one mixed `@layer`, and only when
  // it is the rule's only non-comment child — otherwise the shared
  // wrapper would swallow siblings that never lived in the layer
  // (a direct declaration would gain layer membership, a nested rule
  // outside the layer would lose its unlayered status).
  const hoistable = classes.filter(
    (c): c is Extract<ChildClass, { kind: 'mixed' }> =>
      c.kind === 'mixed' &&
      c.node.name === 'layer' &&
      !c.inner.splitLayer,
  )
  const hoist =
    allowLayerHoist &&
    hoistable.length === 1 &&
    classes.every(
      c =>
        c.node.type === 'comment' ||
        (c.kind === 'mixed' && c.node === hoistable[0].node),
    )
  const hoistedNode = hoist ? hoistable[0].node : null
  // Round 14 / m3 (4820427222): the same hoist through one
  // conditional wrapper — a mixed wrapper (e.g. `@media`) whose only
  // non-comment child is a mixed `@layer`. The inner split cloned
  // that layer once per run, so this level's runs hold layer clones
  // instead of the layer's own children; unwrap the clones and hoist
  // the (now empty) source layer, so every split copy shares the one
  // authored layer instead of each gaining its own anonymous layer.
  // The wrapper itself is not a layer (a layer wrapper falls back
  // to per-run cloning — hoisting the inner layer while the outer
  // one splits would lose the outer layer's membership), and every
  // run node must be a clone of that one source layer (same params)
  // or a comment, or the runs hold content from elsewhere and the
  // hoist must not fire.
  const unwrapLayer = (
    c: Extract<ChildClass, { kind: 'mixed' }>,
  ): AtRule | null => {
    if (c.node.name === 'layer' || !c.inner.splitLayer) return null
    const wrapperChildren = [...(c.node.nodes || [])].filter(
      n => n.type !== 'comment',
    )
    if (wrapperChildren.length !== 1) return null
    const source = wrapperChildren[0]
    if (source.type !== 'atrule' || (source as AtRule).name !== 'layer') {
      return null
    }
    const sourceLayer = source as AtRule
    let foundLayerClone = false
    for (const run of c.inner.runs) {
      for (const n of run.nodes) {
        if (n.type === 'comment') continue
        if (
          n.type !== 'atrule' ||
          (n as AtRule).name !== 'layer' ||
          (n as AtRule).params !== sourceLayer.params
        ) {
          return null
        }
        foundLayerClone = true
      }
    }
    return foundLayerClone ? sourceLayer : null
  }
  const unwrappable = classes.filter(
    (c): c is Extract<ChildClass, { kind: 'mixed' }> =>
      c.kind === 'mixed' && unwrapLayer(c) !== null,
  )
  const unwrap =
    allowLayerHoist &&
    unwrappable.length === 1 &&
    classes.every(
      c =>
        c.node.type === 'comment' ||
        (c.kind === 'mixed' && c.node === unwrappable[0].node),
    )
  const unwrappedNode = unwrap ? unwrappable[0] : null
  const unwrappedLayer = unwrappedNode ? unwrapLayer(unwrappedNode) : null
  // The children of a layer clone, or the node itself otherwise —
  // used to splice unwrapped runs back into the caller's runs.
  const unwrapNodes = (nodes: ChildNode[]): ChildNode[] =>
    nodes.flatMap(n =>
      n.type === 'atrule' && (n as AtRule).name === 'layer'
        ? [...((n as AtRule).nodes || [])]
        : [n],
    )
  for (const c of classes) {
    if (c.kind === 'decl') {
      decls.push(c.node)
      pushRun('decl', [c.node])
    } else if (c.kind === 'nested') {
      nested.push(c.node)
      pushRun('nested', [c.node])
    } else if (c.kind === 'whole') {
      if (c.side === 'decl') {
        decls.push(c.node)
        pushRun('decl', [c.node])
      } else {
        nested.push(c.node)
        pushRun('nested', [c.node])
      }
    } else if (hoist && c.node === hoistedNode) {
      decls.push(...c.inner.decls)
      nested.push(...c.inner.nested)
      layers.push(c.node)
      for (const run of c.inner.runs) pushRun(run.kind, run.nodes)
    } else if (unwrap && c.node === unwrappedNode?.node && unwrappedLayer) {
      // Round 14 / m3: the source layer's children were moved into
      // the per-run clones by the inner split; move them back out
      // and hoist the empty source layer, so the caller re-wraps
      // every split copy in that one layer. The layer is hoisted,
      // not cloned, so `splitLayer` is not set for it here (any
      // deeper cloned layer still reports through the inner flag,
      // which the recursive hoist check reads — this call's own
      // flag is only read by the run-split caller, which ignores
      // it).
      // Round 15 / m2 (4820981821): the conditional wrapper itself
      // must come along — hoisting the layer without it drops the
      // condition (the anchor copy's layer escaped its `@media`,
      // so the red applied under a FALSE query). Push the wrapper
      // after the layer: `layers` is innermost-first in the
      // at-rule path, so the wrapper lands OUTSIDE the layer
      // (`@media` > `@layer`), and the condition is kept.
      layers.push(unwrappedLayer)
      layers.push(c.node)
      decls.push(...unwrapNodes(c.inner.decls))
      nested.push(...unwrapNodes(c.inner.nested))
      for (const run of c.inner.runs) {
        pushRun(run.kind, unwrapNodes(run.nodes))
      }
    } else {
      // Round 13 / m2 (4819850316): emit one wrapper per ordered
      // run of `c.inner.runs`, mirroring the hoisted path — the
      // previous decl-first/nested-second split emitted the
      // declaration wrapper before the nested-rule wrapper whatever
      // their source order, so a nested rule that precedes a
      // declaration in a non-hoisted `@media` / `@supports` landed
      // after it and flipped same-specificity winners in one shared
      // layer (verified in Chromium).
      for (const run of c.inner.runs) {
        const at = c.node.clone()
        at.removeAll()
        at.append(...run.nodes)
        if (run.kind === 'decl') decls.push(at)
        else nested.push(at)
        pushRun(run.kind, [at])
      }
      if (c.node.name === 'layer' || c.inner.splitLayer) {
        splitLayer = true
      }
    }
  }
  return { decls, nested, layers, splitLayer, runs }
}

// Whether the rule contains a nested style rule, looking through
// conditional at-rules (`@media` / `@supports`) as well as direct
// children (round 8 / 4815764042): a rule whose only nested rule sits
// inside `@media` must still split per branch, or the nested rule
// inherits the mixed list's scope. Keyframe steps are rules but not
// style rules, so keyframes at-rules are not traversed.
function hasNestedStyleRule(container: Container): boolean {
  if (!container.nodes) return false
  for (const node of container.nodes) {
    if (node.type === 'rule') return true
    if (
      node.type === 'atrule' &&
      !keyframesRE.test((node as AtRule).name) &&
      hasNestedStyleRule(node as AtRule)
    ) {
      return true
    }
  }
  return false
}

// Whether a rule nested under a split-expanded rule must NOT inject a
// scope id. A hoisted rule's nested rules inherit their scope from the
// expanded parent selector — except when the hoisted rule was split
// per subject branch (round 1 / 4816074035): an `ordinary` copy's
// nested rules DO inject (their subject is an in-component element
// carrying the id), a `deep` copy's do not (their subject is a deep
// target that can never carry it). A hoisted rule without partition
// info suppresses, as before — its nested rules cannot tell which
// branch matched.
function splitExpandedSuppressesScope(rule: Rule): boolean {
  let parent: Document | Container | undefined = rule.parent
  while (parent && parent.type !== 'root') {
    if ((parent as any).__splitExpanded) {
      return (parent as any).__splitExpandedPartition !== 'ordinary'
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

// Whether a selector string contains `:deep()` anywhere (round 1 /
// 4816074035): used to partition standalone-scoped branches into the
// ordinary and deep groups a hoisted rule with nested rules splits
// by. NOTE: the classification is per SOURCE selector — a branch that
// a `:is()` / `:where()` split detaches from a mixed container keeps
// the container's deep flag, so its ordinary alternative is treated
// as deep (known residual: that alternative's descendants stay
// unscoped, the same leak the unsplit guard had).
function selectorTextHasDeep(selectorText: string): boolean {
  let hasDeep = false
  selectorParser(selectors => {
    hasDeep = selectors.nodes.some(sel => sel.nodes.some(isDeepSelector))
  }).processSync(selectorText)
  return hasDeep
}

// Split a selector list into its ordinary and deep alternative groups,
// in source order (round 8 / F5, 4817778702): a retained rule whose
// list mixes both (`.leaf, .anchor :deep(.widget)`) must not be
// marked deep as a whole — the boundary belongs to the deep
// alternatives only. Returns null unless the list is genuinely
// mixed, so single-boundary lists keep the existing one-rule path.
function splitSelectorByDeep(
  selectorText: string,
): Array<{ deep: boolean; selectors: string[] }> | null {
  const groups: Array<{ deep: boolean; selectors: string[] }> = []
  selectorParser(selectors => {
    selectors.nodes.forEach(selector => {
      const deep = selector.nodes.some(isDeepSelector)
      const last = groups[groups.length - 1]
      if (last && last.deep === deep) {
        last.selectors.push(selector.toString().trim())
      } else {
        groups.push({ deep, selectors: [selector.toString().trim()] })
      }
    })
  }).processSync(selectorText)
  if (groups.length < 2) return null
  return groups
}

// Maximum-specificity standalone-scoped alternative of a selector
// list, or null when the list is empty (round 9 / m1): the deep
// partition keeps `:deep()` in the selector and `processRule` splits
// it per alternative on its own, so the `@layer` conversion site
// cannot use the ordinary-copy anchor there — it records the maximum
// on the copy instead, and the split anchors below-max clones.
function retainedListMax(
  id: string,
  selectorText: string,
): { alt: string; spec: [number, number, number] } | null {
  let maxSpec: [number, number, number] = [0, 0, 0]
  let maxAlt: string | null = null
  selectorParser(selectors => {
    selectors.each(selector => {
      for (const form of rewriteSelectorStandalone(
        id,
        selector.toString().trim(),
        false,
      )) {
        const spec = selectorSpecificity(form)
        if (compareSpecificity(spec, maxSpec) > 0) {
          maxSpec = spec
          maxAlt = form
        }
      }
    })
  }).processSync(selectorText)
  return maxAlt ? { alt: maxAlt, spec: maxSpec } : null
}

// Compare two (a, b, c) specificities lexicographically.
function compareSpecificity(
  left: [number, number, number],
  right: [number, number, number],
): number {
  for (let i = 0; i < 3; i++) {
    if (left[i] !== right[i]) return left[i] - right[i]
  }
  return 0
}

// Specificity of a selector list (the maximum over its alternatives),
// per css-selectors-4: `:is()` / `:not()` / `:has()` take the maximum
// specificity of their arguments, `:where()` contributes nothing,
// and `:nth-child()` / `:nth-last-child()` take the maximum
// specificity of their `of <selector-list>` argument on top of
// their pseudo-class point (round 16 / R16-2, 4821398700). Only
// the relative order matters here (round 9 / m1).
function selectorSpecificity(
  selectorText: string,
): [number, number, number] {
  let max: [number, number, number] = [0, 0, 0]
  selectorParser(selectors => {
    selectors.each(selector => {
      const spec = specificityOfContainer(selector)
      if (compareSpecificity(spec, max) > 0) max = spec
    })
  }).processSync(selectorText)
  return max
}

function specificityOfContainer(
  container: selectorParser.Container,
): [number, number, number] {
  let a = 0
  let b = 0
  let c = 0
  const add = (spec: [number, number, number]): void => {
    a += spec[0]
    b += spec[1]
    c += spec[2]
  }
  container.each(node => {
    if (!node) return
    if (node.type === 'id') {
      a++
    } else if (
      node.type === 'class' ||
      node.type === 'attribute'
    ) {
      b++
    } else if (node.type === 'tag') {
      c++
    } else if (node.type === 'pseudo') {
      const value = (node as selectorParser.Pseudo).value.toLowerCase()
      if (value === ':where') {
        // Zero specificity, and its arguments contribute nothing.
      } else if (value === ':deep' || value === '::v-deep') {
        // Round 9 / m1: `:deep()` is stripped by the compiler — the
        // compiled selector keeps only its argument, so its
        // specificity is the argument's (not a pseudo-class point).
        let best: [number, number, number] = [0, 0, 0]
        ;(node as selectorParser.Pseudo).each(branch => {
          const spec = specificityOfContainer(
            branch as selectorParser.Container,
          )
          if (compareSpecificity(spec, best) > 0) best = spec
        })
        add(best)
      } else if (
        value === ':is' ||
        value === ':not' ||
        value === ':has'
      ) {
        let best: [number, number, number] = [0, 0, 0]
        ;(node as selectorParser.Pseudo).each(branch => {
          const spec = specificityOfContainer(
            branch as selectorParser.Container,
          )
          if (compareSpecificity(spec, best) > 0) best = spec
        })
        add(best)
      } else if (
        value === ':nth-child' ||
        value === ':nth-last-child'
      ) {
        // Round 16 / R16-2 (4821398700): `:nth-child(An+B of
        // <selector-list>)` takes the maximum specificity of the
        // `of` list on top of its pseudo-class point
        // (css-selectors-4). The plugin never generates an `of`
        // list, but the padding gate runs on AUTHOR branches — a
        // bare pseudo-class point let a dropped `#a` inside `of`
        // escape the gate, so the deep copy lost the ID point.
        b++
        let best: [number, number, number] = [0, 0, 0]
        let inOf = false
        for (const branch of (node as selectorParser.Pseudo).nodes ||
          []) {
          const sel = branch as selectorParser.Container
          if (!sel || sel.type !== 'selector') continue
          if (!inOf) {
            const kids = [...(sel.nodes || [])]
            const ofIndex = kids.findIndex(
              n =>
                n.type === 'tag' &&
                (n as any).value.toLowerCase() === 'of',
            )
            if (ofIndex === -1) continue
            inOf = true
            // The tail of this branch after `of` is the first
            // selector of the `of` list; reparse it so its
            // specificity is computed by the same path (building a
            // container by hand trips the selector-parser types).
            const tailText = kids
              .slice(ofIndex + 1)
              .map(n => n.toString())
              .join('')
            if (tailText.trim().length > 0) {
              selectorParser(selectors => {
                selectors.each(sel => {
                  const spec = specificityOfContainer(
                    sel as selectorParser.Container,
                  )
                  if (compareSpecificity(spec, best) > 0) best = spec
                })
              }).processSync(tailText)
            }
            continue
          }
          const spec = specificityOfContainer(sel)
          if (compareSpecificity(spec, best) > 0) best = spec
        }
        add(best)
      } else if (
        value.startsWith('::') ||
        value === ':before' ||
        value === ':after' ||
        value === ':first-line' ||
        value === ':first-letter'
      ) {
        c++
      } else {
        b++
      }
    }
    // universal, combinator, nesting, string, comment: no specificity
  })
  return [a, b, c]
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
// When `lastBranches` is given, the LAST `&` — the one the subject
// (and therefore any nested rule's descendants) hangs off — is
// replaced with `:is()` over that partition only (round 1 /
// 4816074035): a hoisted rule split per subject branch restricts its
// subject to the ordinary branches in one copy and the deep branches
// in the other, so nested rules can scope per branch. The earlier
// `&`s keep the full list: cross-branch pairs for them are preserved.
function expandAmpSelector(
  selector: selectorParser.Selector,
  scopedBranches: string[],
  lastBranches?: string[],
  // Round 9 / m3: expanding for the DEEP partition. A sibling `&`
  // inside a disjunctive `:is()` / `:where()` alternative then takes
  // the partition too (see `collectSubjectPartitionTargets`); the
  // ordinary expansion keeps the full list (round 8 / F1).
  deepPartition = false,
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
  const lastPseudo =
    lastBranches && lastBranches.length > 0
      ? (selectorParser().astSync(
          `:is(${lastBranches.join(', ')})`,
        ).first.first as selectorParser.Pseudo)
      : null
  // Round 15 / m4 (4820981818): the restricted operand drops the
  // other partition's branches — and with them their specificity.
  // When a dropped branch carries an ID the kept branches lack,
  // the restricted copy loses ID specificity it had unpartitioned
  // (e.g. `#a` in the deep copy of `#a, .b :deep(.c) { & + & >
  // em }`: (2,2,1) → (1,4,1), flipping the winner against a
  // (2,0,1) competitor). Pad the operand with the dropped
  // branches, each suffixed `:not(*)` so it never matches (the
  // partition's matching is unchanged) — `:is()` takes the maximum
  // specificity of its arguments, so the operand keeps the full
  // list's ID contribution. The gate is ID-only on purpose: a
  // class/element-only drop is the partition's long-accepted
  // behaviour (21 existing tests encode the unpadded restricted
  // operand for it), and padding there would churn them without
  // fixing a reported finding.
  if (lastPseudo && lastBranches) {
    const dropped = scopedBranches.filter(b => !lastBranches.includes(b))
    if (dropped.length > 0) {
      const keptSpec = selectorSpecificity(lastBranches.join(', '))
      const droppedSpec = selectorSpecificity(dropped.join(', '))
      if (droppedSpec[0] > keptSpec[0]) {
        for (const branch of dropped) {
          const pad = selectorParser().astSync(`${branch}:not(*)`).first as
            | selectorParser.Selector
            | undefined
          if (pad) lastPseudo.append(pad)
        }
      }
    }
  }
  const nestingNodes: selectorParser.Node[] = []
  selector.walk(node => {
    if (node.type === 'nesting') nestingNodes.push(node)
  })
  // The partition restricts the SUBJECT — the `&` the rule's subject
  // (and therefore any nested rule's descendants) hangs off — not
  // the last `&` in document order (round 3 / F6): in
  // `& + &:not(&)` the last `&` sits inside `:not()`, so partitioning
  // it left the subject unrestricted and both copies matched elements
  // the original (never-matching) selector excludes. Only the last
  // TOP-LEVEL `&` (a direct child of the selector) takes the
  // partition; `&`s inside `:not()` / `:has()` arguments keep the
  // full branch list. With no top-level `&` at all, EVERY `&` inside
  // a transparent-container argument of the subject compound is
  // partitioned (round 5 / F6): in `:is(&, &)` partitioning only the
  // last argument left the first accepting the full list in the deep
  // copy, which then suppressed the span's scope id and styled an
  // unscoped span under an ordinary `.a`.
  const partitionTargets = subjectPartitionTargets(
    selector,
    nestingNodes,
    deepPartition,
  )
  nestingNodes.forEach(nestingNode => {
    const replacement = (
      partitionTargets.has(nestingNode) && lastPseudo ? lastPseudo : isPseudo
    ).clone()
    replacement.spaces.before = nestingNode.spaces.before
    replacement.spaces.after = nestingNode.spaces.after
    nestingNode.replaceWith(replacement)
  })
  return selector.toString().trim()
}

// Whether a nesting node sits inside a `:not()` / `:has()` argument —
// a condition on the subject, not the subject itself (round 7 / M4).
// Such a reference must never become the partition key: partitioning
// it left the deep copy excluding only the deep alternatives.
function isInsidePredicateArg(node: selectorParser.Node): boolean {
  let parent: any = node.parent
  while (parent) {
    if (
      parent.type === 'pseudo' &&
      ((parent as selectorParser.Pseudo).value === ':not' ||
        (parent as selectorParser.Pseudo).value === ':has')
    ) {
      return true
    }
    parent = parent.parent
  }
  return false
}

// The `&`s the subject partition restricts, for `expandAmpSelector`.
// A top-level `&` in the subject compound takes precedence (round 3 /
// F6 — the last one); with no top-level `&` at all (e.g. `:is(&, &)`)
// every `&` inside a transparent-container argument of the subject
// compound is partitioned (round 5 / F6). `&`s inside `:not()` /
// `:has()` arguments are conditions on the subject, not the subject
// itself, and keep the full list; so do `&`s in earlier compounds.
// With no `&` in the subject compound at all (e.g. `& + span`), the
// fallback is the last `&` overall, as before — except a reference
// inside `:not()` / `:has()` (round 7 / M4, see above); with no
// eligible `&` at all, nothing is partitioned and every `&` keeps
// the full branch list.
function subjectPartitionTargets(
  selector: selectorParser.Selector,
  nestingNodes: selectorParser.Node[],
  deepPartition = false,
): Set<selectorParser.Node> {
  const targets = new Set<selectorParser.Node>()
  collectSubjectPartitionTargets(selector, targets, deepPartition)
  if (targets.size > 0) return targets
  const eligible = nestingNodes.filter(node => !isInsidePredicateArg(node))
  return new Set(
    eligible.length > 0 ? [eligible[eligible.length - 1]] : [],
  )
}

// Find the `&`s to partition inside ONE selector: the last top-level
// `&` of its subject compound (after the last combinator). With no
// top-level `&` in the subject compound, recurse into the
// transparent-container (`:is()` / `:where()`) arguments of the
// subject compound, so each argument's OWN subject is partitioned
// (round 5 / F6) — but a preceding sibling's `&`s keep the full list
// (round 6 / M3): in `:is(& + &, &.never)` only the second `&` of
// `& + &` is the subject, so partitioning the first too forced the
// ordinary copy to require both siblings ordinary and the deep copy
// both deep, losing the deep-then-ordinary pair.
function collectSubjectPartitionTargets(
  selector: selectorParser.Selector,
  targets: Set<selectorParser.Node>,
  deepPartition = false,
): void {
  let start = 0
  selector.nodes.forEach((node, i) => {
    if (node.type === 'combinator') start = i + 1
  })
  const subjectNodes = selector.nodes.slice(start)
  const direct = subjectNodes.filter(node => node.type === 'nesting')
  if (direct.length > 0) {
    targets.add(direct[direct.length - 1])
    return
  }
  for (const node of subjectNodes) {
    if (
      node.type === 'pseudo' &&
      ((node as selectorParser.Pseudo).value === ':is' ||
        (node as selectorParser.Pseudo).value === ':where')
    ) {
      ;(node as selectorParser.Pseudo).nodes.forEach(branch => {
        const before = targets.size
        collectSubjectPartitionTargets(branch, targets, deepPartition)
        if (targets.size === before) {
          // Round 7 / M5 (4817363518): an argument with no subject
          // `&` of its own (e.g. `& > .child`) still hangs its nested
          // rules off the `&` in an earlier compound — that `&` is
          // the argument's branch key, so it takes the partition too:
          // without it the deep copy matched `.child` under an
          // ordinary `.a` through the full list and styled an unscoped
          // span there. An argument WITH its own subject `&` returns
          // above, so a preceding sibling keeps the full list there
          // (round 6 / M3); a `&` inside `:not()` / `:has()` is a
          // condition, not a branch key, and stays out (round 7 / M4).
          // Round 8 / F1 (4817778673): only a reference that
          // determines descendant scoping takes the partition — the
          // combinator after its compound must be a descendant
          // combinator (` ` / `>`), so the subject hangs off it as a
          // descendant. A sibling reference (`& + .child`) leaves
          // the subject's component membership untouched: the subject
          // is a sibling of `&`, not its descendant, so it keeps the
          // full parent list in both copies — partitioning it forced
          // the ordinary copy to require an ordinary sibling and the
          // deep copy a deep parent, and no copy matched a `.child`
          // that is a child of scoped `.a` and follows deep `.c`.
          // Every such ancestor reference qualifies, not just the
          // last: in `& > .x & + .child` the first `&` is the
          // subject's ancestor while the last is its sibling.
          // Round 9 / M2: only the NEAREST qualifying
          // reference takes the partition — the last in document
          // order. Earlier qualifying references keep the full
          // parent list: in `:is(& .middle & > .child)` partitioning
          // both forced the ordinary copy to require an ordinary
          // middle ancestor and the deep copy a deep one, and no
          // copy matched a cross pair (ordinary `.a` ancestor, deep
          // `.b :deep(.c)` subject). The subject hangs off the
          // nearest reference; earlier operands only route to it.
          // Round 9 / m3: in the DEEP partition only, a sibling
          // reference (`& + .child` / `& ~ .child`) inside a
          // DISJUNCTIVE alternative also takes the partition — but
          // only when this `:is()` / `:where()` is the sole
          // transparent container of the subject compound. In
          // `:is(& > .child, & + .child)` the alternatives are
          // independent match paths: the ordinary copy already
          // matches a `.child` following an ordinary `.a` with a
          // scoped span, so the deep copy keeping the full list
          // there only adds unscoped-span matches for it (the
          // leak). Restricting the deep copy's sibling to the deep
          // branches loses nothing — a `.child` under a deep
          // ancestor still matches through the descendant
          // alternative. In a CONJUNCTION
          // (`:is(& > .child):where(& + .child)`, round 8 / F1)
          // the two references must hold on the SAME element, so a
          // cross pair (deep parent, ordinary preceding sibling)
          // would match in NO copy — the sibling keeps the full
          // list there, in both partitions.
          const containerCount = subjectNodes.filter(
            n =>
              n.type === 'pseudo' &&
              ((n as selectorParser.Pseudo).value === ':is' ||
                (n as selectorParser.Pseudo).value === ':where'),
          ).length
          const siblingQualifies =
            deepPartition && containerCount === 1
          const topLevel = branch.nodes.filter(
            n => n.type === 'nesting' && !isInsidePredicateArg(n),
          )
          // Round 10 / M5 (4818761379): the subject hangs off its
          // nearest qualifying ANCESTOR — a sibling operand must not
          // replace it. In `:is(& > .x & + .child)` the deep copy
          // restricted the sibling `&` (second) instead of the
          // ancestor `&` (first), so a cross pair (deep `.c` parent
          // of `.x`, scoped `.a` preceding `.child`) matched in no
          // copy. Track each class separately and prefer the
          // ancestor; a sibling only takes the partition when no
          // ancestor qualifies (the sibling-only alternative,
          // round 9 / m3). The nearest (last in document order)
          // still wins within each class (round 9 / M2).
          let nearestAncestor: selectorParser.Node | null = null
          let nearestSibling: selectorParser.Node | null = null
          for (const ref of topLevel) {
            const refIndex = branch.nodes.indexOf(ref)
            let next = refIndex + 1
            while (
              next < branch.nodes.length &&
              branch.nodes[next].type !== 'combinator'
            ) {
              next++
            }
            const combinator = branch.nodes[next] as
              | selectorParser.Combinator
              | undefined
            if (combinator) {
              if (combinator.value === ' ' || combinator.value === '>') {
                nearestAncestor = ref
              } else if (
                siblingQualifies &&
                (combinator.value === '+' || combinator.value === '~')
              ) {
                nearestSibling = ref
              }
            }
          }
          const nearestQualifying = nearestAncestor ?? nearestSibling
          if (nearestQualifying) targets.add(nearestQualifying)
        }
      })
    }
    // `:not()` / `:has()` / `:deep()` / `:slotted()` arguments are
    // not the subject — leave their `&`s on the full list.
  }
}

// Resolve a KEPT rule's selector against one clone's standalone
// branches (round 5 / F9): the rule leaves the clone for the shared
// `@layer` group, so `&` must be replaced by that clone's branches
// instead of the full parent list. A selector without `&` is relative
// to the parent as a descendant (`& <selector>` per css-nesting-1) —
// materialize that before expanding, or the hoisted rule loses its
// nesting context. A leading combinator already implies `&` and is
// materialized by `expandAmpSelector` itself. Always grouped through
// `:is()` (never spliced raw): a combinator before `&` (`.lead + &`)
// must bind to the branch's subject, not its first compound.
function absolutiseKeptSelector(rule: Rule, branches: string[]): string {
  const root = selectorParser().astSync(rule.selector)
  const texts: string[] = []
  root.each(selector => {
    let target = selector
    const first = selector.first
    if (
      countNestingNodes(selector) === 0 &&
      !(first && first.type === 'combinator')
    ) {
      target = selectorParser().astSync(
        `& ${selector.toString().trim()}`,
      ).first
    }
    texts.push(expandAmpSelector(target, branches))
  })
  return texts.join(', ')
}

// Replace every `&` (nesting node) in `selectorText` with the given
// ancestor selector text, returning the resulting selector string.
// Per css-nesting-1, `&` is equivalent to `:is(<parent selector>)`,
// so a multi-node ancestor (`.outer .middle`) or a multi-alternative
// one (`.left, .right`) is wrapped in `:is()` (round 5 / F7): splicing
// it raw lets a combinator before `&` (`.lead + &`) bind to the
// ancestor's FIRST compound (`.outer`) instead of its subject
// (`.middle`), and lets a comma split the selector. A single-compound
// ancestor (`.outer`) splices raw, as before — it cannot be mis-bound.
function substituteNestingNodes(
  selectorText: string,
  ancestorText: string,
): string {
  const root = selectorParser().astSync(selectorText)
  // A selector starting with a combinator (`> &`) implies an initial
  // `&` (`& > &`, round 5 / F8): CSS nesting reads a leading
  // combinator as relative to the parent, but after substitution there
  // is no parent to be relative to — materialize the implied nesting
  // node first, mirroring `expandAmpSelector` (round 3 / R8), or the
  // branch resolves to a relative selector (`> .outer`) that `:is()`
  // silently drops.
  root.each(selector => {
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
  })
  const ancestorRoot = selectorParser().astSync(ancestorText)
  const needsGrouping =
    ancestorRoot.nodes.length > 1 ||
    (ancestorRoot.first?.nodes.some(node => node.type === 'combinator') ??
      false)
  const nestingNodes: selectorParser.Node[] = []
  root.walk(node => {
    if (node.type === 'nesting') nestingNodes.push(node)
  })
  for (const nestingNode of nestingNodes) {
    if (needsGrouping) {
      const grouped = selectorParser().astSync(
        `:is(${ancestorText})`,
      ).first.first as selectorParser.Pseudo
      grouped.spaces.before = nestingNode.spaces.before
      grouped.spaces.after = nestingNode.spaces.after
      nestingNode.replaceWith(grouped)
      continue
    }
    const ancestorNodes = ancestorRoot.first.nodes
    const clones = ancestorNodes.map(node => node.clone())
    if (clones.length > 0) {
      clones[0].spaces.before = nestingNode.spaces.before
      clones[clones.length - 1].spaces.after = nestingNode.spaces.after
    }
    nestingNode.replaceWith(...clones)
  }
  return root.toString().trim()
}

// Split a selector list into its comma-separated branch texts.
function splitSelectorList(selectorText: string): string[] {
  const root = selectorParser().astSync(selectorText)
  return root.nodes.map(sel => sel.toString().trim())
}

// Group explicit-`&` branches that share the same head (round 7 /
// M7, 4817363524): `& > .a, & > .b` used to substitute the whole
// accumulated ancestor text once per branch, so the text doubled per
// two-branch level (20 levels ≈ 109M chars, ~15 min). Branches with
// the same head — the nodes up to and including the first `&` plus
// the combinator after it — now share one substitution as
// `& > :is(.a, .b)`: the same union, and `:is()` takes the max
// specificity of its arguments, the same grouping the plain-branch
// fold already applies. Only branches whose tail (after the head)
// has no `&` of its own group: a tail `&` (e.g. `& + &`) is a second
// reference that must keep its own substitution (round 6 / M3), and
// a bare `&` has no tail to group. The merged branch takes the
// position of its group's first branch, preserving source order.
function groupSameHeadNestingBranches(branches: string[]): string[] {
  const items: Array<
    { text: string } | { head: string; tails: string[]; single: string }
  > = []
  const groups = new Map<
    string,
    { head: string; tails: string[]; single: string }
  >()
  for (const branch of branches) {
    const root = selectorParser().astSync(branch)
    const selector = root.first
    let nestingIndex = -1
    selector.each((node, i) => {
      if (nestingIndex < 0 && node.type === 'nesting') nestingIndex = i
    })
    if (nestingIndex < 0) {
      items.push({ text: branch })
      continue
    }
    let headEnd = nestingIndex
    if (selector.at(headEnd + 1)?.type === 'combinator') headEnd++
    const headNodes = selector.nodes.slice(0, headEnd + 1)
    const tailNodes = selector.nodes.slice(headEnd + 1)
    const tailText = tailNodes.map(n => n.toString()).join('')
    let tailHasNesting = false
    if (tailNodes.length > 0) {
      selectorParser(selectors => {
        selectors.walk(node => {
          if (node.type === 'nesting') tailHasNesting = true
        })
      }).processSync(tailText)
    }
    // Round 8 / F2 (4817778682): a tail with a top-level combinator
    // (`.x .a`) is a multi-compound tail — factoring it into
    // `& > :is(.x .a, .y .b)` makes `>` test `.a` / `.b` instead of
    // `.x` / `.y`, wrong in both directions (a false negative for
    // `.a` siblings inside `.x`, a false positive for `.seed.x`).
    // Only single-compound tails group; a complex tail keeps its
    // branch, so the combinator still connects the compound the
    // author wrote. A combinator inside a pseudo argument
    // (`:is(.x .a)`) is not a top-level node and does not block
    // grouping.
    const tailHasCombinator = tailNodes.some(n => n.type === 'combinator')
    if (tailNodes.length === 0 || tailHasNesting || tailHasCombinator) {
      items.push({ text: branch })
      continue
    }
    const head = headNodes.map(n => n.toString()).join('')
    const group = groups.get(head)
    if (group) {
      group.tails.push(tailText.trim())
    } else {
      const created = { head, tails: [tailText.trim()], single: branch }
      groups.set(head, created)
      items.push(created)
    }
  }
  return items.map(item =>
    'tails' in item
      ? item.tails.length > 1
        ? `${item.head}:is(${item.tails.join(', ')})`
        : item.single
      : item.text,
  )
}

// Absolutise the enclosing-rule chain (outermost first) into the
// fully resolved selector list of the NEAREST enclosing rule (round
// 3 / F8): each level is resolved against the levels above it, so a
// relative ancestor (`.middle` under `.outer`) becomes `.outer
// .middle` instead of being dropped. A level starting with `&` is
// substituted, a level starting with a combinator or a plain selector
// is prefixed with the accumulated context as a descendant — the same
// resolution `resolveRelativeBranches` applies to branches, folded
// outward-in. Ancestors are raw author text at split time (their
// selectors stay bare — the `&` wrapper carries their scope), so the
// fold uses them as-is.
function absolutiseAncestorChain(chain: Rule[], base: string[] = []): string[] {
  let acc: string[] = [...base]
  for (const rule of chain) {
    const branches = groupSameHeadNestingBranches(
      splitSelectorList(rule.selector),
    )
    if (acc.length === 0) {
      acc = branches
      continue
    }
    // Grouped, not Cartesian (round 5 / F1): each level resolves its
    // branches against the WHOLE accumulated list at once — one
    // `:is(...)` substitution per `&` branch, one `:is(...)` prefix
    // per descendant branch — so the result stays linear in the
    // branch count of one level instead of multiplying per level
    // (2^20 strings for 20 two-branch levels). `:is(a, b) .x` matches
    // exactly `.a .x, .b .x`, and `substituteNestingNodes` groups a
    // multi-node / multi-alternative ancestor the same way.
    const ancestorText = acc.join(', ')
    // Round 6 / M4 (4817007690): the accumulated ancestor text used
    // to be embedded once per branch of every level, so the text
    // doubled per two-branch level — 20 levels above a multi-`&`
    // leaf OOM'd the heap (~2 GB, ~1M copies of the outermost
    // alternative). Factor the shared ancestor once per level: plain
    // descendant branches share one `:is(...)` group appended to the
    // ancestor instead of repeating it per branch, so the result
    // stays linear in the level count. `:is(A) :is(B)` is the same
    // union as `:is(A) b1, :is(A) b2`, with the same specificity
    // (max of the alternatives on both sides). Nesting branches
    // (`&`) and branches starting with a combinator cannot be
    // grouped that way and keep one substitution each — against the
    // factored ancestor text, so they grow linearly too.
    const next: string[] = []
    const plain: string[] = []
    let plainAt = -1
    for (const branch of branches) {
      const branchRoot = selectorParser().astSync(branch)
      let hasNesting = false
      branchRoot.walk(node => {
        if (node.type === 'nesting') hasNesting = true
      })
      if (hasNesting) {
        next.push(substituteNestingNodes(branch, ancestorText))
        continue
      }
      const first = branchRoot.first?.first
      if (first && first.type === 'combinator') {
        // A leading combinator cannot stand inside `:is()` — resolve
        // it against the ancestor on its own, as before.
        next.push(
          acc.length === 1
            ? `${acc[0]} ${branch.trim()}`
            : `:is(${ancestorText}) ${branch.trim()}`,
        )
        continue
      }
      if (plainAt < 0) plainAt = next.length
      plain.push(branch.trim())
    }
    // Emit the shared plain group at the first plain branch's
    // position, preserving source order.
    const plainText =
      plain.length === 1
        ? plain[0]
        : plain.length > 1
          ? `:is(${plain.join(', ')})`
          : ''
    if (plainText) {
      // Round 7 / M6 (4817363530): with a single ancestor the factored
      // form is `.outer :is(.a, .b)`, and the rewrite keeps the plain
      // compound as the injection target — the scope id lands on the
      // ancestor (`.outer`) instead of the subjects (`.a` / `.b`).
      // Wrap the single ancestor in `:is()` too
      // (`:is(.outer) :is(.a, .b)`): the same union with the same
      // specificity, and a later `:is()` replaces an earlier one as
      // the rewrite target, so the id lands inside the last group.
      // With several ancestors the factored form already groups them
      // (`:is(...) ...`), and a single plain branch already takes the
      // id on its own subject — both keep the old form. The wrap adds
      // a constant per level, so the fold stays linear (round 6 / M4).
      const resolved =
        acc.length === 1
          ? plain.length > 1
            ? `:is(${acc[0]}) ${plainText}`
            : `${acc[0]} ${plainText}`
          : `:is(${ancestorText}) ${plainText}`
      next.splice(plainAt, 0, resolved)
    }
    acc = next
    // Round 7 / M7 (4817363524): backstop — grouping above keeps the
    // known shapes linear, but other explicit-`&` shapes (a tail `&`
    // that cannot group, or a new expansion path) can still grow the
    // text per level. Fail loudly instead of hanging or OOMing the
    // heap: 500000 characters is far above any legitimate scoped
    // selector (20 grouped levels are a few hundred), and the error
    // surfaces through `compileStyle`'s `errors`.
    if (acc.reduce((n, s) => n + s.length, 0) > 500000) {
      throw new Error(
        `[@vue/compiler-sfc] scoped CSS nesting expansion exceeded ` +
          `500000 characters: deeply nested explicit '&' references ` +
          `expand the selector text on every level. Flatten the ` +
          `nesting or reduce the number of '&' branches per level.`,
      )
    }
  }
  return acc
}

// Resolve one branch of a mixed selector list against the enclosing
// rule's selector (round 3 / R7, round 1 / 4816074039). A relative
// branch (`> .a`) is only valid nested under its ancestor — inside
// `:is()` it has no context — so it is resolved to an absolute
// selector (`.outer > .a`). A branch with NO leading combinator has an
// IMPLICIT descendant combinator to the ancestor (`.a` nested under
// `.outer` means `.outer .a`), so it is resolved the same way —
// otherwise hoisting drops the nesting context and the expanded rule
// matches elements outside the ancestor. The ancestor may itself be
// a chain (round 3 / F8): `ancestorSelector` is the comma-joined
// absolutised chain (outermost → nearest), so a branch resolves
// against every level, not just the nearest rule. A branch that
// contains `&` anywhere is an explicit self-reference: every `&` is
// substituted with each ancestor branch (round 3 / F1) — leaving it
// literal would hoist a `&` that no longer refers to the ancestor.
// With no ancestor the branch is genuinely top-level and is returned
// unchanged.
function resolveRelativeBranches(
  branch: string,
  ancestorSelector?: string,
): string[] {
  if (!ancestorSelector) return [branch]
  const branchRoot = selectorParser().astSync(branch)
  let hasNesting = false
  branchRoot.walk(node => {
    if (node.type === 'nesting') hasNesting = true
  })
  if (hasNesting) {
    // A branch containing `&` refers to the WHOLE ancestor list at
    // once (round 5 / F7): substituting one alternative at a time
    // resolved `& + &` per branch and lost cross-alternative pairs
    // (`.left + .right` never formed), and `substituteNestingNodes`
    // groups the list in `:is()` so a combinator before `&` binds to
    // the ancestor's subject. Alternatives starting with a combinator
    // are relative and cannot stand inside `:is()` — drop them, as
    // the per-alternative loop did before.
    const ancestors = splitSelectorList(ancestorSelector).filter(text => {
      const first = selectorParser().astSync(text).first?.first
      return !(first && first.type === 'combinator')
    })
    if (ancestors.length === 0) return [branch]
    return [substituteNestingNodes(branch, ancestors.join(', '))]
  }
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
// Multi-`&` rules nested inside conditional at-rules are expanded too
// (round 1 / 4816074043), and the hoisted rule is wrapped in a clone of
// the enclosing at-rule so the media condition is preserved.
// Returns the hoisted rules split by source position (round 8 /
// 4815764066): `hoistedBefore` precedes every kept rule and is emitted
// first, `hoistedAfter` follows the kept group — same-specificity
// conflicts resolve by source order, so a single boolean cannot
// express an interleaved order. `segments` is the full source-ordered
// emission plan (round 1 / 4816074046): hoisted rules and kept child
// rules interleaved by source index, so a hoisted rule between kept
// rules can be emitted between them instead of after the whole kept
// group; `hasInterleavedHoisted` says whether such a rule exists. A
// rule with no kept siblings at all lands in `hoistedAfter`,
// preserving the previous hoisted-last placement.
// One run of the source-ordered emission plan: either hoisted rules at
// one source position, or one kept child rule (by its flattened source
// index in the original rule — see `collectExpandableRules`).
type EmissionSegment =
  | { kind: 'hoisted'; rules: Array<Rule | AtRule> }
  | { kind: 'kept'; index: number }

// Round 9 / M1: hoist a retained rule's multi-`&` children out
// BEFORE the per-boundary split below expands them, so cross-boundary
// pairs survive. A nested child using `&` twice+ (e.g. `& + &`)
// refers to the whole retained selector list, but after the split
// each copy only sees its own boundary — `& + &` in the `.leaf` copy
// then resolves to `:is(.leaf) + :is(.leaf)` and the cross pair
// (`.leaf` + `.anchor .widget`) matches in no copy. Expanding the
// child against the FULL retained list first (the standalone-scoped
// branches, partitioned per subject branch exactly like
// `expandMultiAmpNestedRules` does) and hoisting the expanded rules
// alongside the copies keeps the cross pairs. Only direct children
// (through conditional at-rules) are touched: a rule nested deeper
// has `&` referring to an intermediate rule, not to this one. The
// hoisted rules keep the retained rule's at-rules, so they land in
// the same source `@layer` as the copies.
// Whether a `:is()` / `:where()` branch is just the substituted
// parent reference (round 12 / M1, 4819518876): the branch is either
// one of the parent branches itself, or a single `:is()` / `:where()`
// group over parent branches, optionally extended within the same
// compound (`.hot` in `:is(&.hot)`). A combinator after the reference
// (`> em` in `:is(& > em)`) adds new subject material beyond the
// parent, so the branch is NOT a substituted reference — the scope id
// then sits on an ancestor of the subject, not on the subject itself,
// and the subject still needs scoping. Node text is compared
// whitespace-insensitively; node boundaries are preserved, so
// `.a .b` never conflates with `.a.b`.
function branchIsSubstitutedReference(
  branch: selectorParser.Selector,
  parentBranches: Array<selectorParser.Selector>,
): boolean {
  const nodeText = (node: selectorParser.Node): string =>
    node.toString().replace(/\s/g, '')
  const nodes = branch.nodes
  let prefixLen = 0
  for (const parent of parentBranches) {
    const parentNodes = parent.nodes
    if (parentNodes.length > nodes.length) continue
    let matches = true
    for (let i = 0; i < parentNodes.length; i++) {
      if (nodeText(parentNodes[i]) !== nodeText(nodes[i])) {
        matches = false
        break
      }
    }
    if (matches) {
      prefixLen = parentNodes.length
      break
    }
  }
  if (prefixLen === 0 && nodes.length > 0) {
    const first = nodes[0]
    if (first.type === 'pseudo') {
      const value = (first as selectorParser.Pseudo).value
      if (value === ':is' || value === ':where') {
        const inner = (first as selectorParser.Pseudo).nodes || []
        if (
          inner.length > 0 &&
          inner.every((sel: any) =>
            branchIsSubstitutedReference(sel, parentBranches),
          )
        ) {
          prefixLen = 1
        }
      }
    }
  }
  if (prefixLen === 0) return false
  // Everything after the reference must stay in the same compound.
  for (let i = prefixLen; i < nodes.length; i++) {
    if (nodes[i].type === 'combinator') return false
  }
  return true
}

// Whether the subject of an expanded selector still needs the
// scope id (round 10 / M1, 4818761382): a plain subject compound
// without the id (e.g. `em` in `& + & > em`) needs it in the
// ordinary copy but not in the deep copy, so the extraction must
// partition even without nested rules. A subject that IS the
// substituted branch group (`:is()` / `:where()`) already carries
// the id on its branches and needs nothing — the injection in
// `rewriteSelector` recurses into such a subject instead of
// appending the id.
function expandedSubjectNeedsScope(
  expandedText: string,
  id: string,
  parentBranches: string[],
): boolean {
  const parsedParents: Array<selectorParser.Selector> = []
  for (const text of parentBranches) {
    selectorParser(selectors => {
      selectors.each(sel => parsedParents.push(sel))
    }).processSync(text)
  }
  let needs = false
  selectorParser(selectors => {
    selectors.each(selector => {
      if (needs) return
      const nodes = selector.nodes
          let start = 0
      for (let i = 0; i < nodes.length; i++) {
        if (nodes[i].type === 'combinator') start = i + 1
      }
      const subject = nodes.slice(start)
      if (subject.length === 0) return
      // Round 14 / m6 (4820427267): a subject governed by `:deep()` /
      // `:slotted()` stays unscoped in BOTH partitions — the target
      // is deep / slotted-scoped by its own logic, not by the
      // partition — so splitting only drops cross-branch pairs
      // (round 3: `& + & :deep(.d)` must stay one rule; round 6:
      // `& + & :slotted(...)` likewise). Never partition for it.
      // Round 15 / m3 (4820981820): unless a NEW local element
      // precedes the deep pseudo in the selector (e.g. `.local` in
      // `& + & > .local :deep(.inner)`) — that element is an
      // ordinary subject that needs its scope anchor in the
      // ordinary copy, and the early return was dropping it. Only
      // return early when no local anchor (tag / class / id /
      // attribute, other than the scope id itself) precedes the
      // deep pseudo. Substituted parent references always arrive
      // wrapped in `:is()` (see `expandAmpSelector`), so a bare
      // tag / class / id / attribute here is always new local
      // content. A `:is(.x)` group before the deep pseudo is NOT
      // an anchor (residual): it stays unpartitioned.
      const subjectDeepIndex = subject.findIndex(
        node =>
          node.type === 'pseudo' &&
          ((node as selectorParser.Pseudo).value === ':deep' ||
            (node as selectorParser.Pseudo).value === ':slotted'),
      )
      if (subjectDeepIndex !== -1) {
        const deepIndex = start + subjectDeepIndex
        const hasLocalAnchor = nodes.slice(0, deepIndex).some(node => {
          if (
            node.type === 'tag' ||
            node.type === 'class' ||
            node.type === 'id'
          )
            return true
          if (node.type === 'attribute') {
            return (node as selectorParser.Attribute).attribute !== id
          }
          return false
        })
        if (!hasLocalAnchor) return
      }
      // Round 14 / m6 (4820427267): a `:is()` / `:where()` group
      // whose every branch ENDS in the substituted reference (e.g.
      // `:where(& + &)` — the subject element is the right-hand
      // `&`, already id-carrying) is not a new subject either: the
      // id sits on the subject element itself in every branch, so
      // partitioning only drops cross-branch pairs (round 1 /
      // 4816074046: `:where(& + &).x` must stay one rule). Unlike
      // `hasSubstitutedReference` below, the branch may contain a
      // combinator — only its terminal compound (after the last
      // combinator) must be the reference. A branch ending in a
      // plain subject (`em` in `:is(& > em)`, round 13 / m2) still
      // needs the partition.
      const endsInSubstitutedReference = subject.some(node => {
        if (node.type !== 'pseudo') return false
        const value = (node as selectorParser.Pseudo).value
        if (value !== ':is' && value !== ':where') return false
        const inner = (node as selectorParser.Pseudo).nodes || []
        if (inner.length === 0) return false
        return inner.every((sel: any) => {
          const branchNodes: selectorParser.Node[] =
            (sel as selectorParser.Selector).nodes || []
          let tailStart = 0
          for (let i = 0; i < branchNodes.length; i++) {
            if (branchNodes[i].type === 'combinator') tailStart = i + 1
          }
          const tail = branchNodes.slice(tailStart)
          if (tail.length === 0) return false
          const tailSelector = selectorParser().astSync(
            tail.map(n => n.toString()).join(''),
          ).first as selectorParser.Selector
          return branchIsSubstitutedReference(tailSelector, parsedParents)
        })
      })
      if (endsInSubstitutedReference) return
      // Round 13 / m2 (4819850321): NO early return for a terminal
      // `:is()` / `:where()` group — the substituted-reference check
      // below must run for it too. The group may carry a NEW subject
      // (`em` in `:is(& > em)`), whose id sits on `&`, an ancestor
      // of the subject, not on the subject itself; returning early
      // left such an `em` unscoped. A group over parent branches
      // only still returns early via `hasSubstitutedReference`
      // below, so `:is(<list>).hot` stays unpartitioned (round 11 /
      // M2).
      // Round 11 / M2 (4819132080): a `:is()` / `:where()` group
      // whose EVERY branch is the substituted parent reference is
      // not a new subject — a modifier after it (`.hot` in
      // `:is(<list>).hot`) does not make the subject unscoped, so
      // the extraction must not partition for it (partitioning
      // drops the ID from the specificity, (2,1,0) → (1,2,0)).
      // Round 12 / M1 (4819518876): the reference must be the whole
      // branch (or a group over parent branches) — an id merely
      // present somewhere in the branch is not enough, e.g.
      // `:is(& > em)` carries the id on `&`, an ancestor of the
      // subject `em`, so the subject still needs scoping. A group
      // with a non-reference branch does not anchor: a match
      // through that branch needs no id, so the subject still
      // needs scoping. A plain subject with no such group (e.g.
      // `em` in `& + & > em`, round 10 / M1) is unaffected.
      const hasSubstitutedReference = subject.some(node => {
        if (node.type !== 'pseudo') return false
        const value = (node as selectorParser.Pseudo).value
        if (value !== ':is' && value !== ':where') return false
        const inner = (node as selectorParser.Pseudo).nodes || []
        if (inner.length === 0) return false
        return inner.every((sel: any) =>
          branchIsSubstitutedReference(sel, parsedParents),
        )
      })
      if (hasSubstitutedReference) return
      const hasId = subject.some(
        node =>
          node.type === 'attribute' &&
          (node as selectorParser.Attribute).attribute === id,
      )
      if (!hasId) needs = true
    })
  }).processSync(expandedText)
  return needs
}

function extractRetainedMultiAmpRules(
  id: string,
  retainedRule: Rule,
  branches: {
    all: string[]
    ordinary: string[]
    deep: string[]
  },
  baseAtRules: AtRule[],
): Array<{ rule: Rule; atRules: AtRule[]; childIndex: number }> {
  const hoisted: Array<{
    rule: Rule
    atRules: AtRule[]
    childIndex: number
  }> = []
  // Round 10 / M4 (4818761394): the source position of every child
  // rule, in walk (document) order — the conversion loop below emits
  // the retained fragments and the extracted rules in this order, so
  // a multi-`&` child keeps its place among its siblings instead of
  // landing after all of the retained copies.
  let childIndex = 0
  const walk = (container: Container, atRules: AtRule[]) => {
    for (const node of [...(container.nodes || [])]) {
      if (node.type === 'decl') {
        // Round 11 / M3 (4819132082): stamp direct declarations too —
        // a declaration's source position must be its own, not
        // borrowed from the next surviving rule, or a hoisted rule
        // extracted from a later child is emitted before it and
        // flips the cascade (red declared before a blue `:is(&, &)`
        // child must stay before it). The stamp is only read by
        // `buildRetainedFragments` via `stampedIndex`.
        ;(node as any).__sourceChildIndex = childIndex++
      } else if (node.type === 'rule') {
        const childRule = node as Rule
        ;(childRule as any).__sourceChildIndex = childIndex++
        const root = selectorParser().astSync(childRule.selector)
        const kept: string[] = []
        // Whether this rule must split per subject branch: only when
        // it has nested rules whose scope depends on the matched
        // branch, and both partitions are non-empty — same condition
        // as `expandMultiAmpNestedRules` — OR (round 10 / M1) when
        // the extracted selector's own subject needs different scope
        // treatment per partition (a plain subject compound without
        // the scope id, e.g. `em` in `& + & > em`), even without
        // nested rules.
        // Round 13 / m3 (4819850324): decided PER SELECTOR, not per
        // rule — a selector whose expanded subject needs no scope
        // split (e.g. `& + &.hot`) stays in the full-parent list
        // even when a sibling selector (e.g. `& + & >
        // :is(& > em).new`) partitions. Each selector is expanded
        // independently into its own hoist group (grouped with
        // adjacent same-decision selectors, in source order), so an
        // already-expanded earlier selector is never stranded by a
        // later selector's decision. The nested-rule force stays
        // rule-wide: nested rules' scope depends on the matched
        // branch whichever selector they hang under.
        const partitionable =
          branches.ordinary.length > 0 && branches.deep.length > 0
        const nestedForcesPartition =
          partitionable && hasNestedStyleRule(childRule)
        const selectorNeedsPartition = (
          selector: selectorParser.Selector,
        ): boolean => {
          if (!partitionable) return false
          if (nestedForcesPartition) return true
          // Probe on a clone: `expandAmpSelector` rewrites its
          // input in place, and the real expansion below needs the
          // untouched selector.
          const probe = expandAmpSelector(selector.clone(), branches.all)
          return expandedSubjectNeedsScope(probe, id, branches.all)
        }
        type HoistGroup =
          | { kind: 'full'; texts: string[] }
          | { kind: 'split'; ordinary: string[]; deep: string[] }
        const hoistGroups: HoistGroup[] = []
        root.each(selector => {
          // A selector starting with a combinator (`+ &`) implies an
          // initial `&` (`& + &`, round 8 / 4815764063): count it
          // before dispatch, or the rule never reaches the expansion
          // path and cross-branch pairs are lost after the split.
          const firstNode = selector.first
          const impliedNesting =
            firstNode &&
            firstNode.type === 'combinator' &&
            !/^\s+$/.test(firstNode.value)
              ? 1
              : 0
          if (countNestingNodes(selector) + impliedNesting >= 2) {
            if (selectorNeedsPartition(selector)) {
              // `expandAmpSelector` rewrites its input in place, so
              // each partition gets its own clone of the selector.
              const ordinaryText = expandAmpSelector(
                selector.clone(),
                branches.all,
                branches.ordinary,
              )
              const deepText = expandAmpSelector(
                selector.clone(),
                branches.all,
                branches.deep,
                true,
              )
              const last = hoistGroups[hoistGroups.length - 1]
              if (last && last.kind === 'split') {
                last.ordinary.push(ordinaryText)
                last.deep.push(deepText)
              } else {
                hoistGroups.push({
                  kind: 'split',
                  ordinary: [ordinaryText],
                  deep: [deepText],
                })
              }
            } else {
              const text = expandAmpSelector(selector, branches.all)
              const last = hoistGroups[hoistGroups.length - 1]
              if (last && last.kind === 'full') {
                last.texts.push(text)
              } else {
                hoistGroups.push({ kind: 'full', texts: [text] })
              }
            }
          } else {
            kept.push(selector.toString().trim())
          }
        })
        const producedHoisted = hoistGroups.length > 0
        if (!producedHoisted) continue
        const hoistSets: Array<{
          texts: string[]
          partition?: 'ordinary' | 'deep'
        }> = []
        for (const group of hoistGroups) {
          if (group.kind === 'full') {
            hoistSets.push({ texts: group.texts, partition: undefined })
          } else {
            hoistSets.push({
              texts: group.ordinary,
              partition: 'ordinary',
            })
            hoistSets.push({ texts: group.deep, partition: 'deep' })
          }
        }
        if (kept.length === 0) {
          container.removeChild(childRule)
          removeEmptyAtRules(container, retainedRule)
          hoistSets.forEach((set, setIndex) => {
            const hoistedRule =
              setIndex === 0 ? childRule : childRule.clone()
            hoistedRule.selector = set.texts.join(', ')
            ;(hoistedRule as any).__splitExpanded = true
            ;(hoistedRule as any).__multiAmpHoisted = true
            ;(hoistedRule as any).__sourceChildIndex = (
              childRule as any
            ).__sourceChildIndex
            // Round 14 / M1 (4820427246): assign the partition
            // unconditionally — the first set reuses `childRule`
            // itself, so a later full set cloned from it would
            // otherwise inherit `__splitExpandedPartition =
            // 'ordinary'` from a partitioned set and get scoped as
            // if it were partitioned. The same unconditional
            // assignment applies at the three sibling sites below.
            ;(hoistedRule as any).__splitExpandedPartition = set.partition
            // Round 10 / M2 (4818761386): `walk` accumulates the
            // path outermost-first (`[layer, media]`), but the
            // grouping/wrapping code expects innermost-first
            // (`[media, layer]`, as the main expansion records it
            // at L2941) — without the reversal a conditional nested
            // in a layer is emitted as `@media { @layer { ... } }`
            // (a NEW anonymous layer) instead of inside its source
            // layer.
            hoisted.push({
              rule: hoistedRule,
              atRules: [...atRules].reverse(),
              childIndex: (childRule as any).__sourceChildIndex,
            })
          })
        } else {
          childRule.selector = kept.join(', ')
          hoistSets.forEach(set => {
            const hoistedRule = childRule.clone()
            hoistedRule.selector = set.texts.join(', ')
            ;(hoistedRule as any).__splitExpanded = true
            ;(hoistedRule as any).__multiAmpHoisted = true
            ;(hoistedRule as any).__sourceChildIndex = (
              childRule as any
            ).__sourceChildIndex
            ;(hoistedRule as any).__splitExpandedPartition = set.partition
            hoisted.push({
              rule: hoistedRule,
              atRules: [...atRules].reverse(),
              childIndex: (childRule as any).__sourceChildIndex,
            })
          })
        }
      } else if (
        node.type === 'atrule' &&
        !keyframesRE.test((node as AtRule).name) &&
        // `@scope` rebinds `&` to the scope root: a rule inside it
        // must not be expanded against the retained rule, mirroring
        // `collectExpandableRules`.
        !isScopeAtRule(node)
      ) {
        walk(node as AtRule, [...atRules, node as AtRule])
      }
    }
  }
  walk(retainedRule, baseAtRules)
  return hoisted
}

// Emission fragments of a retained rule after its multi-`&`
// children were extracted — round 10 / M4 (4818761394). The pruned
// rule's direct children form maximal runs of staying children,
// split wherever an extracted child sat between them in source
// order; each extracted child is its own fragment. A staying run is
// a contiguous slice `[start, end)` of the pruned rule's children
// (the extracted children are already gone). Declarations and other
// position-less nodes ride with the nearest run — their order
// against extracted rules is unobservable (different targets).
// Round 12 / M4 (4819518884): a straddle INSIDE a conditional
// at-rule IS split now — a staying `@media` whose children sit on
// both sides of an extracted child is cloned per run of its direct
// children around the hoisted stamps inside it, so the fragments
// emit early content, the extracted rule, then late content, each
// under its own copy of the condition. A wrapper no extraction
// splits stays whole. The fragments are emitted in source order;
// the caller numbers them `order`.
type RetainedFragment =
  | { kind: 'stay'; start: number; end: number }
  | {
      kind: 'hoist'
      items: Array<{ rule: Rule; atRules: AtRule[]; childIndex: number }>
    }

// Conditional at-rules a staying wrapper may split across (round 12
// / M4): they neither rebind `&` nor create a cascade layer, so one
// clone per run keeps the condition and the order. `@layer` must not
// split — two anonymous layers are two different layers, which
// would flip `!important` winners — and `@scope` / `@keyframes` are
// never walked into by the extraction, so they never straddle.
const SPLITTABLE_WRAPPER_ATRULES = new Set([
  'media',
  'supports',
  'container',
])

function buildRetainedFragments(
  retainedRule: Rule,
  hoisted: Array<{ rule: Rule; atRules: AtRule[]; childIndex: number }>,
): RetainedFragment[] {
  let children = [...(retainedRule.nodes || [])]
  const hoistedByStamp = new Map<
    number,
    Array<{ rule: Rule; atRules: AtRule[]; childIndex: number }>
  >()
  for (const h of hoisted) {
    const list = hoistedByStamp.get(h.childIndex) || []
    list.push(h)
    hoistedByStamp.set(h.childIndex, list)
  }
  const stamps = [...hoistedByStamp.keys()].sort((a, b) => a - b)
  if (children.length === 0) {
    // Every child was extracted (e.g. the retained rule's only
    // child is a multi-`&` rule, or its only child sat in an
    // emptied conditional): there are no staying runs, but the
    // hoisted rules must still be emitted, in source order —
    // returning [] here silently deleted them (round 10 / M1, M2).
    return stamps.map(h => ({
      kind: 'hoist' as const,
      items: hoistedByStamp.get(h)!,
    }))
  }
  if (hoisted.length === 0) {
    return [{ kind: 'stay', start: 0, end: children.length }]
  }
  // Position of a direct child: its own stamped source index, or
  // the minimum stamped index among its descendant rules (for
  // conditional at-rules); position-less nodes take the next
  // positioned sibling's position (trailing ones the previous).
  const stampedIndex = (node: any): number | undefined => {
    if (typeof node.__sourceChildIndex === 'number') {
      return node.__sourceChildIndex as number
    }
    if (node.type === 'atrule' && node.nodes) {
      let min: number | undefined
      for (const child of node.nodes) {
        const i = stampedIndex(child)
        if (i !== undefined) min = min === undefined ? i : Math.min(min, i)
      }
      return min
    }
    return undefined
  }
  // Round 12 / M4 (4819518884): split a staying conditional
  // wrapper whose direct children sit on both sides of an
  // extracted child — the wrapper's own position is only the
  // minimum of its descendants' stamps, so the interval scan below
  // would otherwise emit the whole wrapper (green included) before
  // the hoisted rule (blue). Clone the wrapper once per maximal run
  // of its direct children around the hoisted stamps strictly
  // inside it, in place, so the scan emits early content, the
  // hoisted rule, then late content, each under its own copy of the
  // condition. A wrapper no hoisted stamp splits stays whole; a
  // child sharing a hoisted stamp stays in the run BEFORE the
  // hoist (same rule as the top-level scan: the hoist lands after
  // the staying child sharing its stamp), and a child with a later
  // stamp moves to the run after it — so the fragments keep source
  // order. The minimum stamp is itself a split point: a kept child
  // that is the wrapper's first child still splits the wrapper.
  // Round 13 / M2 (4819850329): split RECURSIVELY — the round-12
  // split only looked at a wrapper's DIRECT children, so a nested
  // splittable wrapper (`@supports` inside `@media`, or the
  // inverse) was a single direct child with a single stamp and
  // never split: the extracted rule between its children was
  // emitted after content that should come after it. Recurse
  // first: a nested wrapper that splits becomes several direct
  // children of the outer wrapper, each with its own position
  // range, and the outer split then clones the outer condition per
  // run too — every fragment keeps every enclosing condition, and
  // the interval-stamp logic per level is unchanged. A wrapper no
  // extraction splits returns itself, uncloned.
  const splitWrapper = (wrapper: AtRule): AtRule[] => {
    for (const child of [...(wrapper.nodes || [])]) {
      if (
        child.type !== 'atrule' ||
        !SPLITTABLE_WRAPPER_ATRULES.has(
          (child as AtRule).name.toLowerCase(),
        ) ||
        !(child as AtRule).nodes?.length
      ) {
        continue
      }
      const parts = splitWrapper(child as AtRule)
      if (parts.length !== 1 || parts[0] !== child) {
        for (const part of parts) wrapper.insertBefore(child, part)
        wrapper.removeChild(child)
      }
    }
    const direct = [...(wrapper.nodes || [])]
    const directPositions: Array<number | undefined> = direct.map(c =>
      stampedIndex(c as any),
    )
    let next: number | undefined
    for (let i = direct.length - 1; i >= 0; i--) {
      if (directPositions[i] !== undefined) next = directPositions[i]
      else directPositions[i] = next
    }
    let prev: number | undefined
    for (let i = 0; i < direct.length; i++) {
      if (directPositions[i] !== undefined) prev = directPositions[i]
      else directPositions[i] = prev
    }
    for (let i = 0; i < direct.length; i++) {
      if (directPositions[i] === undefined) directPositions[i] = 0
    }
    const filled = directPositions as number[]
    const min = Math.min(...filled)
    const max = Math.max(...filled)
    const splitPoints = stamps.filter(h => h >= min && h < max)
    if (splitPoints.length === 0) return [wrapper]
    const runs: Array<Array<(typeof direct)[number]>> = []
    direct.forEach((node, i) => {
      const runIndex = splitPoints.filter(h => h < filled[i]).length
      ;(runs[runIndex] ??= []).push(node)
    })
    const nonEmpty = runs.filter(run => run.length > 0)
    if (nonEmpty.length <= 1) return [wrapper]
    return nonEmpty.map(run => {
      const part = wrapper.clone()
      part.removeAll()
      part.append(...run)
      return part
    })
  }
  for (const child of [...children]) {
    if (
      child.type !== 'atrule' ||
      !SPLITTABLE_WRAPPER_ATRULES.has((child as AtRule).name.toLowerCase()) ||
      !(child as AtRule).nodes?.length
    ) {
      continue
    }
    const parts = splitWrapper(child as AtRule)
    if (parts.length === 1 && parts[0] === child) continue
    for (const part of parts) retainedRule.insertBefore(child, part)
    retainedRule.removeChild(child)
  }
  children = [...(retainedRule.nodes || [])]
  const positions: Array<number | undefined> = children.map(c =>
    stampedIndex(c as any),
  )
  let next: number | undefined
  for (let i = children.length - 1; i >= 0; i--) {
    if (positions[i] !== undefined) next = positions[i]
    else positions[i] = next
  }
  let prev: number | undefined
  for (let i = 0; i < children.length; i++) {
    if (positions[i] !== undefined) prev = positions[i]
    else positions[i] = prev
  }
  for (let i = 0; i < children.length; i++) {
    if (positions[i] === undefined) positions[i] = 0
  }
  const fragments: RetainedFragment[] = []
  let runStart = 0
  let prevPos = -Infinity
  for (let i = 0; i <= children.length; i++) {
    const p = i < children.length ? positions[i]! : Infinity
    for (const h of stamps) {
      // Round 11 / m3 (4819132086): a hoisted child shares its source
      // index with the staying child it was extracted from, so the
      // interval must accept a stamp equal to the previous child's
      // position — otherwise the extracted part is appended after
      // the whole stay run (after a later sibling) instead of
      // landing in the gap before it. The upper bound is unchanged.
      if (h >= prevPos && h < p) {
        if (i > runStart) {
          fragments.push({ kind: 'stay', start: runStart, end: i })
        }
        fragments.push({ kind: 'hoist', items: hoistedByStamp.get(h)! })
        runStart = i
      }
    }
    if (i < children.length) prevPos = p
  }
  if (runStart < children.length) {
    fragments.push({ kind: 'stay', start: runStart, end: children.length })
  }
  // Fallback: a hoisted child the interval scan missed — it can only
  // hide among position-less nodes, whose default position (0)
  // collides with the first stamp — must still be emitted, or the
  // rule is silently deleted (e.g. a retained rule with only direct
  // declarations plus one extracted child). Append it after the
  // staying runs; declarations and nested rules target different
  // things, so their order against an extracted rule is
  // unobservable.
  const emittedStamps = new Set<number>()
  for (const frag of fragments) {
    if (frag.kind === 'hoist') {
      for (const item of frag.items) emittedStamps.add(item.childIndex)
    }
  }
  for (const h of stamps) {
    if (!emittedStamps.has(h)) {
      fragments.push({ kind: 'hoist', items: hoistedByStamp.get(h)! })
    }
  }
  return fragments
}

function expandMultiAmpNestedRules(
  id: string,
  clones: Rule[],
  selectorList: string[],
  deep: boolean,
  getAncestorSelector?: () => string | undefined,
  // Round 6 / M1+M2 (4817007675): the transparent container the
  // branches came from, when it is `:has()` or `:where()`. `&` then
  // means the complete container selector, not the bare arguments —
  // `:has()` tests the subject's descendants (bare arguments test
  // the arguments themselves, so adjacency was checked on `.a`
  // instead of its host) and `:where()` must stay zero-specificity
  // (bare arguments wrapped in `:is()` gain specificity). `:is()`
  // passes nothing: it is transparent, so bare arguments are exact.
  containerWrapper?: ':has' | ':where',
): {
  hoistedBefore: Array<Rule | AtRule>
  hoistedAfter: Array<Rule | AtRule>
  segments: Array<EmissionSegment>
  hasInterleavedHoisted: boolean
} {
  // Round 14 / m7 (4820427271): stamp every child of every clone in
  // document order — declarations, comments and rules, through
  // conditional at-rules but not into style rules — so the no-kept
  // emission can order a hoisted rule against the declarations
  // around it. This mirrors the retained path's `__sourceChildIndex`
  // walk (round 11 / M3), but under its own property: these clones
  // are never retained rules, and the retained walk re-stamps the
  // nodes it processes. The stamp is only read by
  // `buildNoKeptEmission` (via the hoisted rules below and the
  // clones' remaining children).
  const stampMainHoistChildren = (container: Container): void => {
    let index = 0
    const walk = (c: Container): void => {
      for (const node of [...(c.nodes || [])]) {
        if (
          node.type === 'decl' ||
          node.type === 'comment' ||
          node.type === 'rule'
        ) {
          ;(node as any).__mainHoistChildIndex = index++
        } else if (
          node.type === 'atrule' &&
          !keyframesRE.test((node as AtRule).name)
        ) {
          walk(node as AtRule)
        }
      }
    }
    walk(container)
  }
  for (const clone of clones) stampMainHoistChildren(clone)
  // Lazily computed: only needed when a nested rule uses `&` twice+.
  // Each branch carries whether its source selector contained
  // `:deep()` (round 1 / 4816074035): a hoisted rule with nested rules
  // is split per subject branch, so the ordinary and deep partitions
  // are needed alongside the full list.
  let scopedBranches:
    | {
        all: string[]
        ordinary: string[]
        deep: string[]
      }
    | undefined
  const getScopedBranches = (): {
    all: string[]
    ordinary: string[]
    deep: string[]
  } => {
    if (!scopedBranches) {
      const all: string[] = []
      const ordinary: string[] = []
      const deepBranches: string[] = []
      const ancestor = getAncestorSelector?.()
      // One ancestor alternative at a time: a multi-alternative
      // ancestor distributes over the wrapped branches (`.l1 a
      // :has(...)`, `.l1 b :has(...)`), like the bare path.
      const ancestorAlts = ancestor ? splitSelectorList(ancestor) : []
      for (const sel of selectorList) {
        const branchDeep = selectorTextHasDeep(sel)
        if (!containerWrapper) {
          for (const resolved of resolveRelativeBranches(sel, ancestor)) {
            for (const text of rewriteSelectorStandalone(
              id,
              resolved,
              deep,
            )) {
              all.push(text)
              ;(branchDeep ? deepBranches : ordinary).push(text)
            }
          }
          continue
        }
        // Scope the bare argument on its own, then re-wrap it — the
        // scoped form of the branch as it appears in the flat
        // container rule (`:has(.a[data-v-test], .b[data-v-test]
        // .c)`), not the standalone form of the wrapped selector
        // (`[data-v-test]:has(.a)` puts the id on the subject and
        // leaves the argument unscoped). The enclosing ancestor stays
        // OUTSIDE the wrapper (`.outer :has(.a)`): the wrapper's
        // arguments are descendants of the subject, not of the
        // ancestor — distributing the ancestor inside would test the
        // wrong elements.
        const hasNesting = selectorParser()
          .astSync(sel)
          .nodes.some(selector => countNestingNodes(selector) > 0)
        const alts = ancestorAlts.length > 0 ? ancestorAlts : [undefined]
        for (const alt of alts) {
          for (const resolved of resolveRelativeBranches(sel, alt)) {
            // Whether the branch still holds a literal `&` (round 7 /
            // M3): a leading-combinator ancestor cannot be substituted
            // into the branch, so `resolveRelativeBranches` returns it
            // unchanged and the branch still needs its nesting context
            // outside the wrapper. A substituted `&` needs none.
            const stillNested = selectorParser()
              .astSync(resolved)
              .nodes.some(
                selector => countNestingNodes(selector) > 0,
              )
            for (const text of rewriteSelectorStandalone(
              id,
              resolved,
              deep,
            )) {
              let finalText: string
              if (!hasNesting && alt && text.startsWith(alt + ' ')) {
                // Plain branch: the ancestor is a prefix of the
                // resolved text — move it outside the wrapper.
                finalText = `${alt} ${containerWrapper}(${text.slice(
                  alt.length + 1,
                )})`
              } else if (hasNesting && alt && stillNested) {
                // Unsubstituted `&` branch: the substitution could
                // not embed the ancestor, so keep the nesting context
                // outside the wrapper.
                finalText = `${alt} ${containerWrapper}(${text})`
              } else {
                // A substituted `&` branch needs no descendant
                // context: the substitution already embedded the
                // ancestor inside the argument, and prepending it
                // outside would demand a second copy of it (round 7 /
                // M3): `.outer :where(.outer)` requires a scoped
                // `.outer` inside another `.outer`. The implicit
                // branch (no `&`) keeps its prefix via the
                // plain-branch case above.
                finalText = `${containerWrapper}(${text})`
              }
              // Round 7 / M1 (4817363537): a `:has()` argument is a
              // descendant test, not the subject — the ID inside the
              // argument satisfies the expanded-selector guard, so the
              // host itself never gets an ID and two adjacent unscoped
              // hosts match when each contains the tested descendant.
              // Put the host ID on the re-wrapped alternative itself
              // (`:has(.b[data-v-test] .c)[data-v-test]`), keeping the
              // deep target unscoped. Both alternatives need it: the
              // ordinary `:has(.a[data-v-test])` has the same hole.
              // `:where()` needs none — its argument IS the subject.
              // In an inherited deep context the host stays unscoped.
              if (containerWrapper === ':has' && !deep) {
                finalText += `[${id}]`
              }
              all.push(finalText)
              ;(branchDeep ? deepBranches : ordinary).push(finalText)
            }
          }
        }
      }
      scopedBranches = { all, ordinary, deep: deepBranches }
    }
    return scopedBranches
  }

  // Hoisted rules collected unwrapped, with the conditional at-rules
  // between the clone and the rule (innermost first) and the rule's
  // flattened source index. They are wrapped (and grouped — see below)
  // after the loop, once the kept indices are known.
  // Source indices (flattened child-rule position in the original
  // rule, through conditional at-rules) of the hoisted vs kept nested
  // rules, from the first clone — all clones share the original child
  // order, and later clones are duplicates (the early `continue`
  // below already skipped them).
  const hoistedItems: Array<{
    rule: Rule
    atRules: AtRule[]
    index: number
    order?: number
  }> = []
  const keptIndices: number[] = []
  clones.forEach((clone, cloneIndex) => {
    const entries = collectExpandableRules(clone)
    for (const entry of entries) {
      const childRule = entry.rule
      const childRuleIndex = entry.index
      // The conditional at-rules between the clone and this rule,
      // innermost first: a hoisted rule is wrapped in clones of them
      // (round 1 / 4816074043) so the media condition survives the
      // move out of the clone.
      const atRules = [...entry.atRules].reverse()
      const root = selectorParser().astSync(childRule.selector)
      // Hoist groups in source order (round 14 / m6): a selector
      // whose expanded subject needs different scope treatment per
      // partition splits into an ordinary/deep pair, while a sibling
      // selector whose subject IS the substituted reference stays in
      // a full set — adjacent same-kind selectors group, like the
      // retained path (round 13 / m3).
      type HoistGroup =
        | { kind: 'full'; texts: string[] }
        | { kind: 'split'; ordinary: string[]; deep: string[] }
      const hoistGroups: HoistGroup[] = []
      const kept: string[] = []
      // Whether this rule must split per subject branch (round 1 /
      // 4816074035): only when it has nested rules whose scope depends
      // on the matched branch, and both partitions are non-empty.
      // Computed lazily on the first multi-`&` selector so the
      // standalone-branch work stays lazy. The nested-rule force is
      // rule-wide: nested rules' scope depends on the matched branch
      // whichever selector they hang under.
      let nestedForcesPartition: boolean | undefined
      root.each(selector => {
        // A selector starting with a combinator (`+ &`) implies an
        // initial `&` (`& + &`, round 8 / 4815764063): count it before
        // dispatch, or the rule never reaches the expansion path and
        // cross-branch pairs are lost after the split. Plain `&`
        // (count 1, no leading combinator) stays on the
        // single-reference path.
        const firstNode = selector.first
        const impliedNesting =
          firstNode &&
          firstNode.type === 'combinator' &&
          !/^\s+$/.test(firstNode.value)
            ? 1
            : 0
        if (countNestingNodes(selector) + impliedNesting >= 2) {
          if (cloneIndex === 0) {
            const branches = getScopedBranches()
            if (nestedForcesPartition === undefined) {
              nestedForcesPartition =
                hasNestedStyleRule(childRule) &&
                branches.ordinary.length > 0 &&
                branches.deep.length > 0
            }
            // Round 14 / m6 (4820427267): decided PER SELECTOR, like
            // the retained path (round 13 / m3) — a selector whose
            // expanded subject needs different scope treatment per
            // partition (a plain subject compound without the scope
            // id, e.g. `em` in `& + & > em`, round 10 / M1)
            // partitions even without nested rules, while a sibling
            // selector whose subject IS the substituted reference
            // (e.g. `& + &.hot`, round 11 / M2) stays in the full
            // set. Probe on a clone: `expandAmpSelector` rewrites
            // its input in place, and the real expansion below
            // needs the untouched selector.
            const partitionThis =
              nestedForcesPartition ||
              (branches.ordinary.length > 0 &&
                branches.deep.length > 0 &&
                expandedSubjectNeedsScope(
                  expandAmpSelector(selector.clone(), branches.all),
                  id,
                  branches.all,
                ))
            if (partitionThis) {
              // `expandAmpSelector` rewrites its input in place, so
              // each partition gets its own clone of the selector.
              const ordinaryText = expandAmpSelector(
                selector.clone(),
                branches.all,
                branches.ordinary,
              )
              const deepText = expandAmpSelector(
                selector.clone(),
                branches.all,
                branches.deep,
                true,
              )
              const last = hoistGroups[hoistGroups.length - 1]
              if (last && last.kind === 'split') {
                last.ordinary.push(ordinaryText)
                last.deep.push(deepText)
              } else {
                hoistGroups.push({
                  kind: 'split',
                  ordinary: [ordinaryText],
                  deep: [deepText],
                })
              }
            } else {
              const text = expandAmpSelector(selector, branches.all)
              const last = hoistGroups[hoistGroups.length - 1]
              if (last && last.kind === 'full') {
                last.texts.push(text)
              } else {
                hoistGroups.push({ kind: 'full', texts: [text] })
              }
            }
          }
          // other clones drop this selector entirely
        } else {
          kept.push(selector.toString().trim())
        }
      })
      const producedHoisted = hoistGroups.length > 0
      if (!producedHoisted && cloneIndex !== 0) {
        // No multi-`&` selector in this rule: nothing to do here unless
        // selectors were dropped above (kept < original count).
        if (kept.length !== root.nodes.length) {
          if (kept.length === 0) {
            entry.parent.removeChild(childRule)
            removeEmptyAtRules(entry.parent, clone)
          } else {
            childRule.selector = kept.join(', ')
          }
        }
        continue
      }
      // Source-order tracking (first clone only).
      if (!producedHoisted) {
        keptIndices.push(childRuleIndex)
        continue
      }
      if (kept.length > 0) keptIndices.push(childRuleIndex)
      // First clone: split the rule — the kept selectors stay nested in
      // the clone, the expanded ones are hoisted as top-level rules.
      // A rule with nested rules is hoisted once per subject-branch
      // partition (round 1 / 4816074035); each copy carries its
      // partition so its nested rules scope per branch. Both copies
      // share the source index, so they stay adjacent in the
      // before/after partition. A selector whose subject needs
      // different scope treatment per partition (round 14 / m6)
      // likewise splits, while a full-set selector stays one rule —
      // the groups above keep source order across the two kinds.
      const hoistSets: Array<{
        texts: string[]
        partition?: 'ordinary' | 'deep'
      }> = []
      for (const group of hoistGroups) {
        if (group.kind === 'split') {
          hoistSets.push({ texts: group.ordinary, partition: 'ordinary' })
          hoistSets.push({ texts: group.deep, partition: 'deep' })
        } else {
          hoistSets.push({ texts: group.texts, partition: undefined })
        }
      }
      if (kept.length === 0) {
        // Repurpose the rule itself as the first hoisted rule.
        entry.parent.removeChild(childRule)
        removeEmptyAtRules(entry.parent, clone)
        hoistSets.forEach((set, setIndex) => {
          const hoistedRule =
            setIndex === 0 ? childRule : childRule.clone()
          hoistedRule.selector = set.texts.join(', ')
          ;(hoistedRule as any).__splitExpanded = true
          ;(hoistedRule as any).__multiAmpHoisted = true
          ;(hoistedRule as any).__splitExpandedPartition = set.partition
          // Round 14 / m7 (4820427271): carry the source position
          // (stamped above; a PostCSS clone carries it, but copy
          // explicitly so the no-kept emission never depends on it).
          ;(hoistedRule as any).__mainHoistChildIndex = (
            childRule as any
          ).__mainHoistChildIndex
          hoistedItems.push({
            rule: hoistedRule,
            atRules,
            index: childRuleIndex,
          })
        })
      } else {
        childRule.selector = kept.join(', ')
        hoistSets.forEach(set => {
          const hoistedRule = childRule.clone()
          hoistedRule.selector = set.texts.join(', ')
          ;(hoistedRule as any).__splitExpanded = true
          ;(hoistedRule as any).__multiAmpHoisted = true
          ;(hoistedRule as any).__splitExpandedPartition = set.partition
          // Round 14 / m7 (4820427271): see above.
          ;(hoistedRule as any).__mainHoistChildIndex = (
            childRule as any
          ).__mainHoistChildIndex
          hoistedItems.push({
            rule: hoistedRule,
            atRules,
            index: childRuleIndex,
          })
        })
      }
    }
  })
  // A kept rule that shares a source `@layer` with a hoisted rule
  // must join the hoisted group (round 5 / F9, 4816540947): the
  // grouping below only merges hoisted items, so a retained rule
  // would stay nested in each split clone inside its own clone of
  // the layer — one layer per clone plus one for the hoisted rule —
  // and `!important` in the earlier (hoisted) layer would beat the
  // retained one although source order requires the reverse. Hoist
  // each clone's copy with its selector resolved against that
  // clone's own branches, so all copies land in the one shared
  // layer wrapper in source order. Only a shared `@layer` triggers
  // this: for other shared at-rules the before/after partition keeps
  // the designed ordering, and moving kept rules out of the clones
  // would change it.
  if (keptIndices.length > 0 && hoistedItems.length > 0) {
    const keptEntriesPerClone = clones.map(clone =>
      collectExpandableRules(clone),
    )
    const aligned =
      keptEntriesPerClone.length > 0 &&
      keptEntriesPerClone.every(
        entries => entries.length === keptIndices.length,
      )
    if (aligned) {
      const sharesLayerWithHoisted = (atRules: AtRule[]): boolean =>
        hoistedItems.some(item =>
          commonAtRuleSuffix(atRules, item.atRules).some(
            at => at.name === 'layer',
          ),
        )
      // The clone's standalone-scoped branches (the same resolution
      // as `getScopedBranches`, but for this clone's selector group
      // only), plus the partition its nested rules scope by. A clone
      // group is homogeneous — all deep or all ordinary — so one
      // partition per clone is exact.
      const cloneBranchCache = new Map<
        number,
        { branches: string[]; partition: 'ordinary' | 'deep' }
      >()
      const getCloneBranches = (
        cloneIndex: number,
      ): { branches: string[]; partition: 'ordinary' | 'deep' } => {
        const cached = cloneBranchCache.get(cloneIndex)
        if (cached) return cached
        const branchTexts: string[] = []
        selectorParser(selectors => {
          branchTexts.push(
            ...selectors.nodes.map(sel => sel.toString().trim()),
          )
        }).processSync(clones[cloneIndex].selector)
        const branches: string[] = []
        for (const sel of branchTexts) {
          for (const resolved of resolveRelativeBranches(
            sel,
            getAncestorSelector?.(),
          )) {
            branches.push(...rewriteSelectorStandalone(id, resolved, deep))
          }
        }
        const result = {
          branches,
          partition:
            branchTexts.length > 0 &&
            branchTexts.every(branch => selectorTextHasDeep(branch))
              ? 'deep'
              : 'ordinary',
        }
        cloneBranchCache.set(cloneIndex, result)
        return result
      }
      const converted: Array<{
        rule: Rule
        atRules: AtRule[]
        index: number
        order: number
      }> = []
      const convertedIndices = new Set<number>()
      keptIndices.forEach((keptIndex, j) => {
        const firstEntry = keptEntriesPerClone[0][j]
        if (!sharesLayerWithHoisted(firstEntry.atRules)) return
        // All-or-nothing per kept rule: resolve every clone's copy
        // first — a failure in one clone leaves all copies nested
        // (the old split-layer shape) instead of a half move.
        const planned: Array<{
          entry: (typeof keptEntriesPerClone)[number][number]
          clone: Rule
          selector: string
          partition: 'ordinary' | 'deep'
        }> = []
        for (let cloneIndex = 0; cloneIndex < clones.length; cloneIndex++) {
          const entry = keptEntriesPerClone[cloneIndex][j]
          const { branches, partition } = getCloneBranches(cloneIndex)
          let selector: string
          try {
            selector = absolutiseKeptSelector(entry.rule, branches)
          } catch {
            return
          }
          planned.push({ entry, clone: clones[cloneIndex], selector, partition })
        }
        convertedIndices.add(keptIndex)
        // Round 10 / M4: fragment numbers are clone-major — all of
        // one clone's fragments before the next clone's. A deep
        // clone's single (unextracted) stay fragment would otherwise
        // number 0 and sort ahead of the ordinary clone's stay
        // fragment (numbered 1, after its hoist fragment), flipping
        // the ordinary/deep copy order the suite expects.
        let nextFragmentOrder = 0
        for (const item of planned) {
          item.entry.parent.removeChild(item.entry.rule)
          removeEmptyAtRules(item.entry.parent, item.clone)
          // Round 8 / F5 (4817778702): a retained rule whose selector
          // list mixes ordinary and deep alternatives (`.leaf,
          // .anchor :deep(.widget)`) splits per deep boundary BEFORE
          // the standalone rewrite strips `:deep()` — one copy per
          // boundary group, in source order, each in the same source
          // layer, so the ordinary copy's nested rules stay scoped
          // while the deep copy's stay unscoped. A single-boundary
          // list, a rule with no nested rules (no boundary to
          // observe), and deep partitions keep the existing one-rule
          // path — deep partitions keep `:deep()` in the selector and
          // `processRule` splits them per alternative on its own.
          const boundaryGroups =
            item.partition === 'ordinary' &&
            hasNestedStyleRule(item.entry.rule)
              ? splitSelectorByDeep(item.selector)
              : null
          // Round 11 / M3 (4819132082): the boundary groups are also
          // needed to expand a deep partition's multi-`&` children
          // in source order — without them the extraction falls to
          // the later per-clone pass, whose before/after buckets put
          // a hoisted rule before the copy's direct declarations (a
          // hoisted blue before a declared red). The groups feed
          // only the extraction here; the copy split below stays
          // ordinary-only, so a deep partition keeps its one-rule
          // path and `processRule` still splits it per alternative.
          const extractionGroups =
            boundaryGroups ??
            (hasNestedStyleRule(item.entry.rule)
              ? splitSelectorByDeep(item.selector)
              : null)
          // Round 9 / M1: the standalone-scoped branches of the FULL
          // retained list, per boundary — the multi-`&` children
          // expand against these before the split, and (round 9 /
          // m1) the maximum-specificity alternative anchors the
          // copies below.
          const retainedBranches: {
            all: string[]
            ordinary: string[]
            deep: string[]
          } = { all: [], ordinary: [], deep: [] }
          if (extractionGroups) {
            for (const group of extractionGroups) {
              for (const sel of group.selectors) {
                // Round 12 / M3 (4819518884): pass the CLONE's deep
                // state, not the boundary group's — a deep branch
                // rewritten as ordinary gained `[data-v-test]` on
                // its subject (`.leaf.leaf` under deep `.c`), so the
                // extracted blue rule never matched the unscoped
                // leaf the retained red rule matches, and the
                // declaration-order fix had no effect in the deep
                // copy. The boundary group only says whether THIS
                // alternative contains `:deep()`; the anchor group
                // still needs `false` in the ordinary clone (its
                // anchor is scoped, only `.widget` stays unscoped —
                // `rewriteSelector` handles `:deep()` internally),
                // while the leaf group needs `true` in the deep
                // clone (the leaf sits under deep `.c`).
                const forms = rewriteSelectorStandalone(
                  id,
                  sel,
                  item.partition === 'deep',
                )
                retainedBranches.all.push(...forms)
                ;(group.deep
                  ? retainedBranches.deep
                  : retainedBranches.ordinary
                ).push(...forms)
              }
            }
          }
          // Round 9 / m1: the maximum-specificity alternative of the
          // full retained list (standalone-scoped form) — a copy
          // whose own specificity is lower gets anchored to it below.
          let retainedMaxSpec: [number, number, number] = [0, 0, 0]
          let retainedMaxAlt: string | null = null
          for (const alt of retainedBranches.all) {
            const spec = selectorSpecificity(alt)
            if (compareSpecificity(spec, retainedMaxSpec) > 0) {
              retainedMaxSpec = spec
              retainedMaxAlt = alt
            }
          }
          // Round 9 / M1: expand the retained rule's multi-`&`
          // children against the full list BEFORE the copies below
          // clone the rule — afterwards each copy only sees its own
          // boundary and cross pairs would be lost. The hoisted
          // rules join the copies in the same layer, after them.
          // Round 11 / M3: a deep partition's extraction is a
          // single-partition copy — its hoisted rules expand against
          // the full list without splitting per boundary (the
          // per-alternative split happens later in `processRule`).
          // Passing a non-empty deep group would partition them
          // here and change their selectors (round-10 M4's deep red
          // expects one unpartitioned rule).
          const extractionBranches =
            item.partition === 'deep'
              ? {
                  all: retainedBranches.all,
                  ordinary: retainedBranches.all,
                  deep: [] as string[],
                }
              : retainedBranches
          const retainedMultiAmp =
            extractionGroups && extractionGroups.length > 0
              ? extractRetainedMultiAmpRules(
                  id,
                  item.entry.rule,
                  extractionBranches,
                  item.entry.atRules,
                )
              : []
          // Round 10 / M4 (4818761394): emit the retained rule's
          // fragments and its extracted children in source order —
          // a multi-`&` child keeps its place among its siblings
          // instead of landing after all of the retained copies.
          // Each fragment is numbered `order`; the merge below sorts
          // converted items by it within one kept rule.
          const fragments = buildRetainedFragments(
            item.entry.rule,
            retainedMultiAmp,
          )
          const copySpecs: Array<{
            selector: string
            retainedDeep: boolean
          }> = boundaryGroups
            ? boundaryGroups.map(group => ({
                selector: group.selectors.join(', '),
                retainedDeep: group.deep,
              }))
            : [
                {
                  selector: item.selector,
                  retainedDeep: selectorTextHasDeep(item.selector),
                },
              ]
          // One job per (fragment × boundary group) for staying runs,
          // one job per extracted rule for hoisted children — in
          // fragment (source) order.
          const jobs: Array<
            | {
                kind: 'copy'
                spec: { selector: string; retainedDeep: boolean }
                start: number
                end: number
                order: number
              }
            | {
                kind: 'hoist'
                item: (typeof retainedMultiAmp)[number]
                order: number
              }
          > = []
          fragments.forEach(frag => {
            const fragmentOrder = nextFragmentOrder++
            if (frag.kind === 'hoist') {
              for (const hoistedItem of frag.items) {
                jobs.push({
                  kind: 'hoist',
                  item: hoistedItem,
                  order: fragmentOrder,
                })
              }
            } else {
              for (const spec of copySpecs) {
                jobs.push({
                  kind: 'copy',
                  spec,
                  start: frag.start,
                  end: frag.end,
                  order: fragmentOrder,
                })
              }
            }
          })
          for (const job of jobs) {
            if (job.kind === 'hoist') {
              converted.push({
                rule: job.item.rule,
                atRules: job.item.atRules,
                index: keptIndex,
                order: job.order,
              })
              continue
            }
            const copy = {
              rule: item.entry.rule.clone(),
              selector: job.spec.selector,
              retainedDeep: job.spec.retainedDeep,
            }
            // Keep only this fragment's slice of the pruned rule's
            // children (runs are contiguous — the extracted children
            // are already gone).
            const fragNodes = [...(copy.rule.nodes || [])]
            fragNodes.forEach((n, idx) => {
              if (idx < job.start || idx >= job.end) {
                copy.rule.removeChild(n)
              }
            })
            copy.rule.selector = copy.selector
            // Round 6 / M5 (4817007694): scope the retained rule's own
            // subject BEFORE marking it expanded. The reinjection guard
            // sees the ancestor branch's id and would skip rewriting
            // the rule entirely, leaving an ordinary subject such as
            // `.leaf` unscoped (`:is(.a[data-v-test]) .leaf`) — a
            // `.leaf` from a child component could then take the
            // ordinary branch's style. Deep partitions stay bare (the
            // subject is a deep descendant), and a bare `&` gains
            // nothing: it already denotes the scoped parent, and the
            // standalone rewrite leaves it alone.
            //
            // Round 7 / M2 (4817363546): the standalone rewrite above
            // also strips `:deep()` from the retained selector, so
            // `processRule` can no longer see the deep boundary inside
            // it — a nested rule under the deep target (e.g. `> span`
            // inside `.leaf :deep(.widget)`) would be scoped, although
            // it lives in a child component. Record the boundary before
            // the rewrite; `processRule` honours it when computing
            // `__deep`, so nested rules under the deep target stay
            // unscoped while `.leaf` itself keeps its new id.
            // Round 10 / M3 (4818761390): when the copy below is
            // split, its nested rules ride on extra rules (see the
            // anchor block below) instead of sharing the
            // declarations' rule. Round 12 / M2: the extra rules
            // are one per ordered run.
            let runCopies: Rule[] | null = null
            if (item.partition === 'ordinary') {
              if (copy.retainedDeep) {
                ;(copy.rule as any).__retainedDeep = true
              }
              copy.rule.selector = rewriteSelectorStandalone(
                id,
                copy.selector,
                false,
              ).join(', ')
              // Round 9 / m1: CSS nesting desugars `&` as `:is()`
              // over the parent list, so a nested rule's specificity
              // is the MAXIMUM over the whole list — splitting the
              // list per boundary drops a copy to its own
              // alternative's specificity, and a competing rule can
              // newly win against it. Anchor a below-max copy to the
              // maximum alternative with a never-matching branch:
              // `:not(*)` can never match, so matching is unchanged,
              // but `:is()` takes the maximum specificity of its
              // arguments. A copy that already is the maximum needs
              // no anchor. Deep-partition copies keep `:deep()` in
              // the selector and are re-split per alternative by
              // `processRule`, which would strip an anchor applied
              // here — their maximum is recorded on the rule above
              // (`__retainedMaxAlt`) and the split anchors them
              // instead.
              // Round 10 / M3 (4818761390): the anchor must boost
              // only the nested rules — CSS nesting desugars them
              // against the parent selector at maximum specificity —
              // while the copy's own declarations keep the copy's
              // own specificity, or a competing rule can newly lose
              // against a boosted direct declaration. Split the copy
              // in two: declarations under the plain selector,
              // nested rules under the anchored one. A copy with only
              // one side keeps a single rule (a declarations-only
              // copy needs no anchor at all).
              const needsAnchor =
                retainedMaxAlt &&
                compareSpecificity(
                  selectorSpecificity(copy.rule.selector),
                  retainedMaxSpec,
                ) < 0
              // Round 12 / M2 (4819518872): the split emits one rule
              // per ordered run — declaration runs under the plain
              // selector, nested-rule runs under the anchored one —
              // so a nested rule that precedes a declaration in
              // source keeps its place in the shared layer instead
              // of landing after all declarations.
              if (needsAnchor && retainedMaxAlt) {
                const { decls, nested, layers, runs } =
                  partitionRuleChildren(copy.rule)
                if (decls.length > 0 && nested.length > 0) {
                  runCopies = runs.map(run => {
                    const part = copy.rule.clone()
                    if ((copy.rule as any).__retainedDeep) {
                      ;(part as any).__retainedDeep = true
                    }
                    part.selector =
                      run.kind === 'nested'
                        ? anchorSelectorList(
                            copy.rule.selector,
                            `${retainedMaxAlt}:not(*)`,
                          )
                        : copy.rule.selector
                    part.removeAll()
                    part.append(...run.nodes)
                    // Round 11 / M1 (4819132076): a hoisted `@layer`
                    // must wrap every split copy in one layer —
                    // record it on each part so the converted push
                    // below prepends it to their at-rule path, and
                    // the hoisted-grouping merges them into a single
                    // wrapper instead of two anonymous layers.
                    if (layers.length > 0) {
                      ;(part as any).__hoistedLayers = layers
                    }
                    return part
                  })
                } else if (nested.length > 0) {
                  copy.rule.selector = anchorSelectorList(
                    copy.rule.selector,
                    `${retainedMaxAlt}:not(*)`,
                  )
                }
                // Declarations-only: no anchor — nothing needs it.
              }
            } else if (item.partition === 'deep') {
              // Round 9 / m1: a deep-partition copy keeps `:deep()`
              // in the selector and `processRule` splits it per
              // alternative on its own, so it cannot be wrapped
              // here — record the maximum-specificity alternative
              // of the full retained list (standalone-scoped form)
              // on the rule; the split anchors a below-max clone.
              const deepMax = retainedListMax(id, item.selector)
              if (deepMax) {
                ;(copy.rule as any).__retainedMaxAlt = deepMax.alt
                ;(copy.rule as any).__retainedMaxSpec = deepMax.spec
              }
            }
            // Round 10 / M3: the split above may have produced
            // extra rules (`runCopies`); all parts carry the same
            // split flags and position, in source order.
            const copyRules = runCopies ?? [copy.rule]
            for (const part of copyRules) {
              ;(part as any).__splitExpanded = true
              ;(part as any).__splitExpandedPartition = item.partition
              // Round 9 / M1: a copy left with no declarations and no
              // nested rules (its only child was a multi-`&` rule, now
              // hoisted above) is dead output — drop it instead of
              // emitting an empty rule.
              if (!part.nodes || part.nodes.length === 0) {
                continue
              }
              // Round 11 / M1: a part carrying hoisted `@layer`
              // nodes shares them innermost-first in its at-rule
              // path, so the hoisted-grouping wraps both split
              // copies in one layer.
              const hoistedLayers = (part as any).__hoistedLayers as
                | AtRule[]
                | undefined
              converted.push({
                rule: part,
                atRules: hoistedLayers
                  ? [...hoistedLayers, ...item.entry.atRules]
                  : item.entry.atRules,
                index: keptIndex,
                order: job.order,
              })
            }
          }
        }
      })
      if (converted.length > 0) {
        // Merge converted (kept) copies into the hoisted items in
        // source order; on an index tie a converted copy precedes
        // the hoisted copy, as a kept copy precedes its hoisted copy
        // in the segment order below. Round 10 / M4 (4818761394):
        // within one kept rule, converted fragments sort by their
        // source-order number (`order`) first — an extracted child
        // keeps its place among the retained copies.
        const sorted = [
          // Round 10 / M4: a hoisted item carries no fragment
          // number, so give it +Infinity on an index tie — every
          // converted fragment of the same kept rule precedes it,
          // as before this change (the converted-first tiebreak
          // below only breaks exact ties).
          ...hoistedItems.map(item => ({
            ...item,
            converted: false,
            order: Number.POSITIVE_INFINITY,
          })),
          ...converted.map(item => ({ ...item, converted: true })),
        ].sort(
          (a, b) =>
            a.index - b.index ||
            (a.order ?? 0) - (b.order ?? 0) ||
            (a.converted === b.converted ? 0 : a.converted ? -1 : 1),
        )
        const merged = sorted.map(({ rule, atRules, index }) => ({
          rule,
          atRules,
          index,
        }))
        hoistedItems.splice(0, hoistedItems.length, ...merged)
        for (let i = keptIndices.length - 1; i >= 0; i--) {
          if (convertedIndices.has(keptIndices[i])) {
            keptIndices.splice(i, 1)
          }
        }
      }
    }
  }
  // Group consecutive hoisted rules that share a source `@layer` into
  // one wrapper (round 3 / F2, keyed on the layer node round 5 /
  // F10): wrapping each rule separately splits one source `@layer`
  // into N layers, and `!important` in an earlier layer beats
  // `!important` in a later one, flipping the winner. Identity is by
  // source node, not by name/params — two separate anonymous `@layer`
  // blocks must stay separate. Items whose at-rule paths share a
  // `@layer` node group together even when their INNER wrappers
  // differ (`@media` vs `@supports` inside one layer): the shared
  // layer wraps each item's differing inner wrappers in source
  // order. Grouping only spans consecutive items with no kept rule
  // between their source indices, or the before/after partition below
  // would misplace one of them. With no at-rules there is nothing to
  // share, so each rule is emitted on its own (with its own index,
  // keeping `hoisted`/`hoistedIndices` parallel).
  const hoisted: Array<Rule | AtRule> = []
  const hoistedIndices: number[] = []
  // One pending group: the shared at-rule suffix (`tail`, the
  // outermost part, innermost-first) plus one subgroup per distinct
  // inner wrapper prefix (`head`). The tail must contain a `@layer`
  // for items with different heads to group; identical paths group
  // with the whole path as the tail and empty heads.
  let pendingGroup: {
    tail: AtRule[]
    subgroups: Array<{ head: AtRule[]; rules: Rule[]; indices: number[] }>
    indices: number[]
  } | null = null
  const flushHoistedGroup = () => {
    if (!pendingGroup) return
    if (pendingGroup.tail.length === 0) {
      // No at-rules at all: each rule stands on its own.
      pendingGroup.subgroups.forEach(subgroup => {
        subgroup.rules.forEach((rule, i) => {
          hoisted.push(rule)
          hoistedIndices.push(subgroup.indices[i])
        })
      })
    } else {
      // Round 6 / M6 (4817007698): emit the subgroups through a
      // wrapper stack instead of wrapping each subgroup in its own
      // copy of its head. Consecutive subgroups sharing an outer
      // wrapper (e.g. `@media` red and `@supports` blue inside one
      // inner anonymous `@layer`) stay in ONE copy of it — splitting
      // the layer flips `!important` winners, since earlier layers
      // win for important declarations. The stack opens wrappers
      // outermost-first, keeps the common prefix with the previous
      // subgroup open, and closes the rest, so source order is
      // preserved and only consecutive runs share wrappers. The tail
      // is common to every subgroup, so the emission is still a
      // single top-level node.
      let root: AtRule | null = null
      let stack: AtRule[] = []
      const openPath = (path: AtRule[]) => {
        let common = 0
        while (
          common < stack.length &&
          common < path.length &&
          sameAtRule(stack[common], path[common])
        ) {
          common++
        }
        stack = stack.slice(0, common)
        for (let i = common; i < path.length; i++) {
          const wrapper = path[i].clone()
          wrapper.removeAll()
          if (stack.length === 0) {
            root = wrapper
          } else {
            stack[stack.length - 1].append(wrapper)
          }
          stack.push(wrapper)
        }
      }
      for (const subgroup of pendingGroup.subgroups) {
        // Full wrapper path, outermost-first: the subgroup head
        // (innermost-first) plus the shared tail, reversed.
        const path = [...subgroup.head, ...pendingGroup.tail].reverse()
        openPath(path)
        stack[stack.length - 1].append(...subgroup.rules)
      }
      // Round 14 / m7 (4820427271): the wrapper stands in for its
      // first rule in the no-kept emission, so it carries that
      // rule's source position.
      ;(root as any).__mainHoistChildIndex = (
        pendingGroup.subgroups[0].rules[0] as any
      ).__mainHoistChildIndex
      hoisted.push(root!)
      hoistedIndices.push(pendingGroup.indices[0])
    }
    pendingGroup = null
  }
  for (const item of hoistedItems) {
    // The shared suffix of the pending group's tail and this item's
    // path (both innermost-first, so the shared part is the tail).
    let canGroup = false
    let newTail: AtRule[] = []
    if (pendingGroup !== null) {
      newTail = commonAtRuleSuffix(pendingGroup.tail, item.atRules)
      const sharesLayer = newTail.some(at => at.name === 'layer')
      const samePath =
        newTail.length === pendingGroup.tail.length &&
        newTail.length === item.atRules.length
      canGroup =
        (sharesLayer || samePath) &&
        !keptIndices.some(
          k =>
            k > pendingGroup!.indices[pendingGroup!.indices.length - 1] &&
            k < item.index,
        )
    }
    if (canGroup && pendingGroup) {
      // The tail may have shortened: the dropped (innermost) part of
      // the old tail moves into each subgroup's head. Round 6 / m3
      // (4817007701): heads are innermost-first and the dropped
      // wrapper sits OUTSIDE the head, so it is APPENDED — prepending
      // it reversed the wrapper order on the second reduction
      // (`@media` outside `@layer inner` instead of inside it).
      const dropped = pendingGroup.tail.slice(
        0,
        pendingGroup.tail.length - newTail.length,
      )
      for (const subgroup of pendingGroup.subgroups) {
        subgroup.head = [...subgroup.head, ...dropped]
      }
      pendingGroup.tail = newTail
      const head = item.atRules.slice(
        0,
        item.atRules.length - newTail.length,
      )
      const lastSubgroup =
        pendingGroup.subgroups[pendingGroup.subgroups.length - 1]
      if (
        lastSubgroup &&
        lastSubgroup.head.length === head.length &&
        lastSubgroup.head.every((at, i) => sameAtRule(at, head[i]))
      ) {
        lastSubgroup.rules.push(item.rule)
        lastSubgroup.indices.push(item.index)
      } else {
        pendingGroup.subgroups.push({
          head,
          rules: [item.rule],
          indices: [item.index],
        })
      }
      pendingGroup.indices.push(item.index)
    } else {
      flushHoistedGroup()
      pendingGroup = {
        tail: item.atRules,
        subgroups: [{ head: [], rules: [item.rule], indices: [item.index] }],
        indices: [item.index],
      }
    }
  }
  flushHoistedGroup()
  const hoistedBefore: Array<Rule | AtRule> = []
  const hoistedAfter: Array<Rule | AtRule> = []
  // `hoisted` and `hoistedIndices` are parallel: a hoisted rule whose
  // source index precedes every kept rule goes first, the rest after
  // the kept group. With no kept rules the first-kept index is -1, so
  // every hoisted rule lands after the clones (as before).
  const firstKeptIndex =
    keptIndices.length > 0 ? Math.min(...keptIndices) : -1
  hoisted.forEach((rule, i) => {
    if (hoistedIndices[i] < firstKeptIndex) {
      hoistedBefore.push(rule)
    } else {
      hoistedAfter.push(rule)
    }
  })
  // The full source-ordered emission plan (round 1 / 4816074046):
  // hoisted rules and kept child rules interleaved by source index,
  // kept first on a tie (a rule with both kept and expanded selectors
  // keeps its nested copy ahead of its hoisted copy, as above), with
  // consecutive hoisted rules at one index grouped into one segment.
  // The sort is stable, so hoisted rules sharing an index (the
  // ordinary/deep partitions of one rule) keep their order.
  const segments: Array<EmissionSegment> = []
  const items: Array<{
    index: number
    kind: 'kept' | 'hoisted'
    rule?: Rule | AtRule
  }> = [
    ...hoisted.map((rule, i) => ({
      index: hoistedIndices[i],
      kind: 'hoisted' as const,
      rule,
    })),
    ...keptIndices.map(index => ({ index, kind: 'kept' as const })),
  ]
  items.sort(
    (a, b) =>
      a.index - b.index || (a.kind === b.kind ? 0 : a.kind === 'kept' ? -1 : 1),
  )
  for (const item of items) {
    if (item.kind === 'hoisted') {
      const last = segments[segments.length - 1]
      if (last && last.kind === 'hoisted') {
        last.rules.push(item.rule!)
      } else {
        segments.push({ kind: 'hoisted', rules: [item.rule!] })
      }
    } else {
      segments.push({ kind: 'kept', index: item.index })
    }
  }
  // A hoisted rule interleaved between kept rules (round 1 /
  // 4816074046): the two-bucket partition cannot express it, so the
  // caller splits the kept group per child rule and emits the segments
  // in source order instead. Both index lists are in ascending source
  // order, so the first and last kept indices bound the check.
  const hasInterleavedHoisted =
    keptIndices.length >= 2 &&
    hoistedIndices.some(
      index =>
        index > keptIndices[0] &&
        index < keptIndices[keptIndices.length - 1],
    )
  return { hoistedBefore, hoistedAfter, segments, hasInterleavedHoisted }
}

// Emit hoisted rules and the clones' staying content in source
// order when NO child rule was kept (round 14 / m7, 4820427271):
// the clones carry only direct declarations/comments and conditional
// at-rules with declarations in them, so each maximal run of staying
// children between two hoisted rules becomes one fragment per clone,
// and the hoisted rules land at their stamped source positions
// instead of always after the clones. A hoisted rule that precedes
// a declaration (`:is(&, &) { blue } color: green`) is then emitted
// before it, and a declaration that precedes a hoisted rule stays
// before it — neither is moved wholesale. Returns undefined when any
// position is missing (unstamped node), so the caller can fall back
// to the previous hoisted-last placement. With kept rules present
// the caller keeps the before/after partition (and the interleaved
// emission when a hoisted rule sits between kept rules), so this
// only ever replaces the no-kept emission.
// Merge adjacent emission items that share one authored anonymous
// `@layer` into a single wrapper (round 15 / M2, 4820981816): the
// no-kept emission splits hoisted rules and staying declarations
// into separate items, and each item carries its own copy of the
// authored layer — separate anonymous layers flip `!important`
// winners (the earlier layer wins), so content the source holds in
// one layer must stay in one layer, in source order. Identity is by
// source node (`sameAtRule` on the `__srcId` tag): two separate
// anonymous `@layer` blocks never merge. A staying fragment whose
// only child is the shared layer is unwrapped into the fragment
// rule, which is then appended to the shared wrapper — the fragment
// rule itself is the staying content, the layer is just its
// container. A fragment may also open the merge (staying content
// precedes the hoisted rule in source order).
// Round 16 / R16-1 (4821398711): the layer need not be a DIRECT
// child — a fragment may wrap it in conditionals (`@media` /
// `@supports` / `@container`), so the merge keys on the authored
// wrapper PATH (conditionals + layer, by `__srcId`) instead of the
// direct-child shape, and the payload is the fragment with that
// path stripped. Fragments with different wrapper paths stay
// separate, as do distinct authored layers.
// Round 16 / R16-3 (4821398732): a staying fragment arriving while
// a DIFFERENT layer is open flushes the open layer and opens its
// OWN layer, so its later same-layer siblings merge into it
// instead of leaving the fragment stranded in a private layer.
function mergeSharedLayers(
  emission: Array<Rule | AtRule>,
): Array<Rule | AtRule> {
  // The authored layer path of an emission item, when the item is a
  // single chain of wrappers ending in one anonymous `@layer`: the
  // conditionals between the item and the layer (outermost first)
  // plus the layer itself. A direct `@layer` item has no wrappers;
  // a rule whose sole child is the layer has none either; a layer
  // nested under `@media` has that `@media` as its wrapper.
  // Whether a node is an empty conditional that declares nothing —
  // only (possibly nested) childless conditionals and comments
  // (round 18 / M1, 4822488585): such a piece cannot affect the
  // cascade, so for layer-path purposes it is transparent — an
  // empty `@supports {}` riding with the staying content that
  // follows it (round 17 / F11) must not make the fragment look
  // like it has two children and split the next anonymous layer.
  // A `@layer` (named or anonymous, any case) is NEVER neutral:
  // even empty, it participates in layer order (round 17 / F10),
  // so it still blocks the path.
  const isNeutralEmpty = (node: any): boolean => {
    if (node.type === 'decl' || node.type === 'rule') return false
    if (node.type === 'atrule') {
      if ((node as AtRule).name.toLowerCase() === 'layer') return false
      return (node.nodes || []).every((c: any) => isNeutralEmpty(c))
    }
    return node.type === 'comment'
  }
  const layerPathOf = (
    item: any,
  ): { wrappers: AtRule[]; keep: AtRule[]; layer: AtRule } | undefined => {
    const wrappers: AtRule[] = []
    // `@scope` wrappers the descent passes through: they stay in
    // the payload (round 18 / m3) — they rebind `&` to the scope
    // root, so they are not transparent wrappers, but the layer
    // inside them is still the fragment's authored layer.
    const keep: AtRule[] = []
    let node: any = item
    for (;;) {
      if (
        node.type === 'atrule' &&
        (node as AtRule).name === 'layer' &&
        !(node as AtRule).params
      ) {
        return { wrappers, keep, layer: node as AtRule }
      }
      // Round 18 / m3 (4822488573): `@scope` no longer stops the
      // descent — a layer inside a scope is still the fragment's
      // authored layer, so the ordinary and deep scope fragments
      // share one layer instead of landing in separate anonymous
      // layers. The scope is recorded in `keep` and stays nested
      // in the fragment rule (`payloadOf` never unwraps it), so
      // the scope prelude keeps resolving against the fragment's
      // subject — the round 17 / F9 invariant (4821818253). A
      // scope that IS the item itself still stops the descent:
      // lifting a top-level scope into a shared layer would move
      // its prelude out of its own context.
      const isScope = isScopeAtRule(node)
      if (isScope && node === item) return undefined
      // Round 18 / M1: only the LIVE children count — neutral
      // empty conditionals are skipped, so a fragment holding an
      // empty `@supports {}` next to the shared layer still has a
      // single-child path.
      const children = [...(node.nodes || [])].filter(
        c => !isNeutralEmpty(c),
      )
      if (children.length !== 1) return undefined
      const child = children[0]
      if (child.type !== 'atrule' && child.type !== 'rule') return undefined
      if (node.type === 'atrule') {
        if (isScope) keep.push(node as AtRule)
        else wrappers.push(node as AtRule)
      }
      node = child
    }
  }
  // The payload a fragment contributes to the shared layer: the
  // item with its wrapper path stripped — the layer's children take
  // the layer's place, each wrapper is replaced by its (single)
  // child — so `.a { @media { @layer { color: red } } }`
  // contributes the rule `.a { color: red }` to the shared
  // `@media { @layer { ... } }`. A fragment that IS the layer (or a
  // wrapper) contributes its children directly.
  const payloadOf = (item: any): any[] => {
    const clone = item.clone()
    let node: any = clone
    const chain: any[] = [clone]
    for (;;) {
      if (
        node.type === 'atrule' &&
        node.name === 'layer' &&
        !node.params
      ) {
        break
      }
      // Round 18 / M1: follow the same live-child descent as
      // `layerPathOf` — a neutral empty conditional next to the
      // layer is not on the path, so it must not be descended
      // into (it stays in the payload fragment, untouched).
      node = [...(node.nodes || [])].filter(c => !isNeutralEmpty(c))[0]
      chain.push(node)
    }
    const layer = chain[chain.length - 1]
    const kids = [...(layer.nodes || [])]
    if (!layer.parent) return kids
    layer.replaceWith(...kids)
    for (let i = chain.length - 2; i >= 0; i--) {
      const wrapper = chain[i]
      if (wrapper.type !== 'atrule') continue
      // Round 18 / m3: a `@scope` wrapper stays in the payload —
      // it rebinds `&` to the scope root, so unwrapping it would
      // lift the layer's content out of the scope (round 17 / F9).
      // Only the transparent conditionals (`@media` / `@supports`)
      // are unwrapped; the shared layer wrapper is built from
      // those alone.
      if (isScopeAtRule(wrapper)) continue
      if (!wrapper.parent) return [...(wrapper.nodes || [])]
      wrapper.replaceWith(...[...(wrapper.nodes || [])])
    }
    return [clone]
  }
  const samePath = (
    a: { wrappers: AtRule[]; keep: AtRule[]; layer: AtRule },
    b: { wrappers: AtRule[]; keep: AtRule[]; layer: AtRule },
  ): boolean => {
    if (a.wrappers.length !== b.wrappers.length) return false
    for (let i = 0; i < a.wrappers.length; i++) {
      if (!sameAtRule(a.wrappers[i], b.wrappers[i])) return false
    }
    // Round 18 / m3: the kept `@scope` wrappers are part of the
    // path identity too — fragments under different scopes never
    // merge, even when they share the layer.
    if (a.keep.length !== b.keep.length) return false
    for (let i = 0; i < a.keep.length; i++) {
      if (!sameAtRule(a.keep[i], b.keep[i])) return false
    }
    return sameAtRule(a.layer, b.layer)
  }
  const merged: Array<Rule | AtRule> = []
  let open: {
    wrappers: AtRule[]
    keep: AtRule[]
    layer: AtRule
    root: Rule | AtRule
    inner: AtRule
  } | null = null
  const flush = () => {
    if (open) {
      merged.push(open.root)
      open = null
    }
  }
  for (const item of emission) {
    const path = layerPathOf(item)
    if (!path) {
      flush()
      merged.push(item)
      continue
    }
    if (open && samePath(open, path)) {
      open.inner.append(...payloadOf(item))
      continue
    }
    // Round 16 / R16-3 (4821398732): a staying fragment arriving
    // while a DIFFERENT layer is open flushes the open layer and
    // opens its OWN layer, so its later same-layer siblings merge
    // into it instead of leaving the fragment stranded in a
    // private layer (which reordered `!important` from one
    // authored layer).
    flush()
    // Fresh copies of the wrapper chain ending in an empty layer.
    // Round 18 / m3: only the transparent wrappers (`path.wrappers`)
    // are rebuilt here — a kept `@scope` (`path.keep`) is NOT part
    // of the shared wrapper; it stays nested in each fragment's
    // payload, so the layer wraps the fragments without lifting
    // anything out of its scope.
    let root: any = path.layer.clone()
    root.removeAll()
    const inner = root as AtRule
    for (let i = path.wrappers.length - 1; i >= 0; i--) {
      const copy: any = path.wrappers[i].clone()
      copy.removeAll()
      copy.append(root)
      root = copy
    }
    open = {
      wrappers: path.wrappers,
      keep: path.keep,
      layer: path.layer,
      root,
      inner,
    }
    open.inner.append(...payloadOf(item))
  }
  flush()
  return merged
}

function buildNoKeptEmission(
  clones: Rule[],
  hoisted: Array<Rule | AtRule>,
): Array<Rule | AtRule> | undefined {
  // Position of a staying child: its own stamp, or the minimum
  // stamp among its descendants for a conditional at-rule (same
  // rule as the retained path's `stampedIndex`).
  const positionOf = (node: any): number | undefined => {
    if (typeof node.__mainHoistChildIndex === 'number') {
      return node.__mainHoistChildIndex as number
    }
    if (node.type === 'atrule' && node.nodes) {
      let min: number | undefined
      for (const child of node.nodes) {
        const i = positionOf(child)
        if (i !== undefined) min = min === undefined ? i : Math.min(min, i)
      }
      return min
    }
    return undefined
  }
  // Whether a node carries no declarations or rules at all —
  // only (possibly nested) childless conditionals and comments.
  // Such a piece cannot affect the cascade, so it is neutral.
  const isEmptyConditional = (node: any): boolean => {
    if (node.type === 'decl' || node.type === 'rule') return false
    if (node.type === 'atrule') {
      return (node.nodes || []).every((c: any) => isEmptyConditional(c))
    }
    return node.type === 'comment'
  }
  if (clones.length === 0) return [...hoisted]
  // Round 15 / M1+M3: every stamped descendant of the first clone
  // is a staying position (hoisted rules were extracted from the
  // clones), and every hoisted stamp is a split point for staying
  // wrappers. Hoisted rules sharing one source rule (ordinary /
  // deep copies) share a stamp.
  const stayingStamps = new Set<number>()
  const collectStamps = (node: any): void => {
    if (typeof node.__mainHoistChildIndex === 'number') {
      stayingStamps.add(node.__mainHoistChildIndex as number)
    }
    for (const child of node.nodes || []) collectStamps(child)
  }
  for (const node of [...(clones[0].nodes || [])]) collectStamps(node)
  const hoistedStamps: number[] = []
  // Round 15 / M1 (4820981810): a hoisted wrapper is atomic in the
  // old emission — it carries its FIRST rule's stamp, so a group
  // spanning a staying declaration sorts before it (the staying
  // declaration was emitted after both hoisted rules, although it
  // sits between them in source). Split the wrapper into one
  // wrapper per maximal run of rules with no staying content
  // between consecutive rules; adjacent hoists stay grouped. A
  // wrapper with an unstamped rule, or a single rule, is left
  // whole (the caller falls back on any missing stamp).
  const splitHoisted = (
    node: Rule | AtRule,
  ): Array<{ node: Rule | AtRule; stamp: number }> | undefined => {
    const stamp = positionOf(node)
    if (typeof stamp !== 'number') return undefined
    if (node.type !== 'atrule' || !node.nodes) return [{ node, stamp }]
    const rules: Rule[] = []
    const walk = (n: any): void => {
      for (const c of n.nodes || []) {
        if (c.type === 'rule') rules.push(c as Rule)
        else if (c.type === 'atrule') walk(c)
      }
    }
    walk(node)
    if (rules.length <= 1) return [{ node, stamp }]
    const stamps = rules.map(r => (r as any).__mainHoistChildIndex as number)
    if (stamps.some(s => typeof s !== 'number')) return [{ node, stamp }]
    const runs: Rule[][] = [[rules[0]]]
    for (let i = 1; i < rules.length; i++) {
      let gap = false
      for (const t of stayingStamps) {
        if (t > stamps[i - 1] && t < stamps[i]) {
          gap = true
          break
        }
      }
      if (gap) runs.push([rules[i]])
      else runs[runs.length - 1].push(rules[i])
    }
    if (runs.length === 1) return [{ node, stamp }]
    return runs.map(run => {
      const copy: any = node.clone()
      const keep = new Set(
        run.map(r => (r as any).__mainHoistChildIndex as number),
      )
      const prune = (n: any): void => {
        for (const c of [...(n.nodes || [])]) {
          if (c.type === 'rule') {
            if (!keep.has((c as any).__mainHoistChildIndex)) n.removeChild(c)
          } else if (c.type === 'atrule') {
            prune(c)
            if (!c.nodes || c.nodes.length === 0) n.removeChild(c)
          }
        }
      }
      prune(copy)
      copy.__mainHoistChildIndex = (run[0] as any).__mainHoistChildIndex
      return {
        node: copy as Rule | AtRule,
        stamp: (run[0] as any).__mainHoistChildIndex as number,
      }
    })
  }
  const orderedHoisted: Array<{ node: Rule | AtRule; stamp: number }> = []
  for (const node of hoisted) {
    const pieces = splitHoisted(node)
    if (!pieces) return undefined
    orderedHoisted.push(...pieces)
  }
  // Stable sort: hoisted rules sharing one source rule (ordinary /
  // deep copies) keep their order.
  orderedHoisted.sort((a, b) => a.stamp - b.stamp)
  for (const h of orderedHoisted) hoistedStamps.push(h.stamp)
  hoistedStamps.sort((a, b) => a - b)
  // Round 15 / M3 (4820981813): a staying conditional wrapper is
  // atomic in the old emission too — it sorts by its minimum stamp,
  // so a wrapper spanning a hoisted rule sorts before it (the
  // hoisted rule was emitted after content that should come after
  // it). Split it, recursively, at hoisted stamps: each piece is
  // one maximal run of children with no hoisted rule between
  // consecutive children, cloned under its own copy of the
  // condition — the same split the retained path does (round 12 /
  // M4, round 13 / M2), but here the split points are the hoisted
  // stamps of this emission. A child without a stamp aborts the
  // whole emission (the caller falls back). `@layer` wrappers split
  // like any other: the pieces share the source layer's identity
  // (`__srcId`), and `mergeSharedLayers` reunites them with the
  // hoisted wrapper into one layer, in source order — splitting
  // without the merge would flip `!important` winners.
  const splitStaying = (
    node: any,
  ): Array<{ node: any; stamp: number }> | undefined => {
    const stamp = positionOf(node)
    if (typeof stamp !== 'number') {
      // Round 16 / R16-9 (4821398751): a childless conditional
      // (`@supports {}`) has no position — but it holds no
      // declarations or rules, so it is neutral: keep it as a piece
      // stamped after everything else instead of aborting the whole
      // staying plan (which fell back to an order-blind emission
      // and let blue win over the later green). Anything else
      // without a position still aborts.
      if (node.type === 'atrule' && isEmptyConditional(node)) {
        return [{ node, stamp: Number.POSITIVE_INFINITY }]
      }
      return undefined
    }
    if (node.type !== 'atrule' || !node.nodes) return [{ node, stamp }]
    const expanded: Array<{ node: any; stamp: number }> = []
    for (const child of [...node.nodes]) {
      const pieces = splitStaying(child)
      if (!pieces) return undefined
      expanded.push(...pieces)
    }
    // Round 17 / F11 (4821818263): a childless conditional
    // (`@supports {}`) carries the infinite stamp, but it holds no
    // declarations — it rides with the staying content that follows
    // it, so it inherits the NEXT piece's stamp (right to left).
    // Without this, a run starting with such a piece sorts after
    // every hoisted rule, and the hoisted rule is emitted before
    // the staying content that should precede it.
    for (let i = expanded.length - 2; i >= 0; i--) {
      if (expanded[i].stamp === Number.POSITIVE_INFINITY) {
        expanded[i].stamp = expanded[i + 1].stamp
      }
    }
    const runs: Array<Array<{ node: any; stamp: number }>> = []
    let run: Array<{ node: any; stamp: number }> = []
    for (const item of expanded) {
      if (run.length > 0) {
        const prev = run[run.length - 1].stamp
        if (hoistedStamps.some(h => h > prev && h < item.stamp)) {
          runs.push(run)
          run = []
        }
      }
      run.push(item)
    }
    if (run.length > 0) runs.push(run)
    if (runs.length === 1) {
      // No split at this level — rebuild from the expanded items
      // so a nested split is preserved in the returned node.
      const copy = node.clone()
      copy.removeAll()
      copy.append(...expanded.map(i => i.node.clone()))
      return [{ node: copy, stamp }]
    }
    return runs.map(r => {
      const copy = node.clone()
      copy.removeAll()
      copy.append(...r.map(i => i.node.clone()))
      return { node: copy, stamp: r[0].stamp }
    })
  }
  // The staying children of the first clone, in source order — every
  // clone carries the same staying content, so one template suffices.
  // Each top-level child maps to its split pieces (usually one).
  const staying: Array<{ node: any; stamp: number }> = []
  const stayingPieces: Array<Array<{ node: any; stamp: number }>> = []
  for (const node of [...(clones[0].nodes || [])]) {
    const pieces = splitStaying(node)
    if (!pieces) return undefined
    stayingPieces.push(pieces)
    staying.push(...pieces)
  }
  // Round 17 / F10 + F11 (4821818258, 4821818263): an empty
  // conditional (`@supports {}`, `@layer base {}`) carries the
  // infinite stamp, but it holds no declarations — it rides with
  // the staying content that follows it, so it inherits the NEXT
  // piece's stamp (right to left). A piece that is LAST has no
  // following staying content: if it (recursively) declares a
  // named layer, it takes the stamp of the next hoisted rule
  // whose outermost wrapper follows it in source order
  // (`__srcId`, assigned in document order) — the layer must be
  // declared before a theme hoist that follows it, and after one
  // that precedes it. Otherwise it stays infinite (neutral).
  // Mutating the piece objects in place keeps `staying` and
  // `stayingPieces` in sync (flushRun matches pieces by stamp).
  const containsNamedLayer = (node: any): boolean => {
    if (node.type === 'atrule' && node.name === 'layer' && node.params) {
      return true
    }
    for (const child of node.nodes || []) {
      if (containsNamedLayer(child)) return true
    }
    return false
  }
  for (let i = staying.length - 2; i >= 0; i--) {
    if (staying[i].stamp === Number.POSITIVE_INFINITY) {
      staying[i].stamp = staying[i + 1].stamp
    }
  }
  const lastStaying = staying[staying.length - 1]
  if (
    lastStaying &&
    lastStaying.stamp === Number.POSITIVE_INFINITY &&
    containsNamedLayer(lastStaying.node)
  ) {
    const pSrcId = (lastStaying.node as any).__srcId
    if (typeof pSrcId === 'number') {
      let nextStamp: number | undefined
      for (const h of orderedHoisted) {
        const hNode: any = h.node
        const hSrcId =
          hNode.type === 'atrule' ? hNode.__srcId : undefined
        if (typeof hSrcId === 'number' && hSrcId > pSrcId) {
          nextStamp =
            nextStamp === undefined
              ? h.stamp
              : Math.min(nextStamp, h.stamp)
        }
      }
      if (nextStamp !== undefined) lastStaying.stamp = nextStamp
    }
  }
  const emission: Array<Rule | AtRule> = []
  let run: Array<{ node: any; stamp: number }> = []
  let hi = 0
  const flushRun = () => {
    if (run.length === 0) return
    const stamps = new Set(run.map(r => r.stamp))
    for (const clone of clones) {
      const fragment = clone.clone()
      const children = [...(fragment.nodes || [])]
      for (let i = 0; i < children.length; i++) {
        const child = children[i]
        const pieces = stayingPieces[i]
        if (!pieces || pieces.length === 0) {
          fragment.removeChild(child)
          continue
        }
        if (pieces.length === 1) {
          // A neutral empty-conditional piece (round 16 / R16-9)
          // has no position of its own — keep it when its piece
          // stamp is in this run.
          const s = positionOf(child) ?? pieces[0].stamp
          if (s === undefined || !stamps.has(s)) fragment.removeChild(child)
          continue
        }
        // Split child: replace it with the pieces of this run.
        const kept = pieces.filter(p => stamps.has(p.stamp))
        for (const p of kept) fragment.insertBefore(child, p.node.clone())
        fragment.removeChild(child)
      }
      if (fragment.nodes && fragment.nodes.length > 0) {
        emission.push(fragment)
      }
    }
    run = []
  }
  for (const child of staying) {
    while (
      hi < orderedHoisted.length &&
      orderedHoisted[hi].stamp < child.stamp
    ) {
      flushRun()
      emission.push(orderedHoisted[hi].node)
      hi++
    }
    run.push(child)
  }
  flushRun()
  while (hi < orderedHoisted.length) {
    emission.push(orderedHoisted[hi].node)
    hi++
  }
  return mergeSharedLayers(emission)
}

// Emit hoisted rules and kept child rules in source order (round 1 /
// 4816074046): each kept segment becomes one fragment per clone,
// containing only that kept child rule. The first kept segment's
// fragments keep the clone's declarations (they belong to the parent
// rule and are wrapped into `&` by the walker exactly once); later
// fragments drop them. Returns undefined when the kept indices do not
// line up with the clones' remaining child rules, so the caller can
// fall back to the before/after partition.
function buildInterleavedEmission(
  clones: Rule[],
  segments: Array<EmissionSegment>,
): Array<Rule | AtRule> | undefined {
  const keptIndices: number[] = []
  for (const segment of segments) {
    if (segment.kind === 'kept') keptIndices.push(segment.index)
  }
  const emission: Array<Rule | AtRule> = []
  let firstKept = true
  for (const segment of segments) {
    if (segment.kind === 'hoisted') {
      emission.push(...segment.rules)
      continue
    }
    for (const clone of clones) {
      const fragment = fragmentForKeptRule(
        clone,
        segment.index,
        keptIndices,
        firstKept,
      )
      if (!fragment) return undefined
      emission.push(fragment)
    }
    firstKept = false
  }
  return emission
}

// One clone fragment holding a single kept child rule: clone the clone
// and drop every other expandable child rule (cleaning up conditional
// at-rules left empty), so the fragment can be emitted at its own
// source position. The kept indices are the sorted flattened indices
// from `expandMultiAmpNestedRules`; the clone's remaining child rules
// are exactly those, in the same order. Returns undefined when the
// index does not line up.
function fragmentForKeptRule(
  clone: Rule,
  keptIndex: number,
  keptIndices: number[],
  keepDeclarations: boolean,
): Rule | undefined {
  const position = keptIndices.indexOf(keptIndex)
  if (position < 0) return undefined
  const entries = collectExpandableRules(clone)
  if (entries.length !== keptIndices.length) return undefined
  // Tag each conditional declaration with the fragment that owns it
  // (round 5 / F11) before cloning: the tag rides on the decl node
  // into the fragment (PostCSS clones carry custom properties).
  tagConditionalDeclarationOwners(clone, keptIndices)
  const fragment = clone.clone()
  const fragEntries = collectExpandableRules(fragment)
  if (fragEntries.length !== entries.length) return undefined
  fragEntries.forEach((entry, i) => {
    if (i !== position) {
      entry.parent.removeChild(entry.rule)
      removeEmptyAtRules(entry.parent, fragment)
    }
  })
  if (!keepDeclarations) {
    for (const node of [...(fragment.nodes || [])]) {
      if (node.type === 'decl' || node.type === 'comment') {
        fragment.removeChild(node)
      }
    }
  }
  // Declarations nested inside conditional at-rules belong to the
  // fragment at their source position (round 5 / F11, 4816540955) —
  // strip the ones owned by other fragments from EVERY fragment,
  // first included. The old blanket rule (first fragment keeps all,
  // later fragments strip all — round 4 #16588 / 4816396130) kept a
  // declaration whose source position is AFTER the hoisted rule in
  // the first fragment, so it was emitted before the hoisted rule
  // and won at equal specificity although it comes later.
  stripMisplacedConditionalDeclarations(fragment, position)
  return fragment
}

// Tag every declaration/comment nested inside a conditional at-rule
// (`@media` / `@supports` / `@layer` / `@scope`, never keyframes)
// with the kept fragment that owns it: the position of the first
// kept rule following the declaration in document order, or the last
// fragment when no kept rule follows it. The walk mirrors
// `collectExpandableRules` for kept-rule counting (rules inside
// `@scope` are not entries and do not advance the cursor), but it
// still descends into `@scope` for declarations — a whole `@scope`
// block sits at one source position, so its declarations belong to
// the fragment after the block. Direct declarations of the clone
// itself are not tagged: they belong to the parent rule and are
// handled by `keepDeclarations` in `fragmentForKeptRule`. Idempotent
// — re-tagging recomputes the same owners.
function tagConditionalDeclarationOwners(
  clone: Rule,
  keptIndices: number[],
): void {
  const entries = collectExpandableRules(clone)
  if (entries.length === 0) return
  const last = entries.length - 1
  let keptCursor = 0
  const walk = (
    container: Container,
    inConditional: boolean,
    inScope: boolean,
  ) => {
    for (const node of container.nodes || []) {
      if (node.type === 'rule') {
        if (!inScope) keptCursor++
      } else if (node.type === 'decl' || node.type === 'comment') {
        if (inConditional) {
          ;(node as any).__condOwner = Math.min(keptCursor, last)
        }
      } else if (
        node.type === 'atrule' &&
        !keyframesRE.test((node as AtRule).name)
      ) {
        walk(
          node as AtRule,
          true,
          inScope || isScopeAtRule(node),
        )
      }
    }
  }
  walk(clone, false, false)
}

// Remove declaration/comment nodes nested inside conditional
// at-rules that belong to another fragment (see
// `tagConditionalDeclarationOwners`), recursing into nested
// conditional at-rules — including `@scope`, whose declarations were
// tagged by their block position — and drop at-rules left empty.
// Declarations inside nested style rules are untouched: they belong
// to the kept rule itself, and this walk never descends into a style
// rule. Untagged declarations are kept: every conditional
// declaration the tag walk can see carries an owner.
function stripMisplacedConditionalDeclarations(
  fragment: Rule,
  position: number,
): void {
  const walk = (container: Container) => {
    for (const node of [...(container.nodes || [])]) {
      if (
        node.type === 'atrule' &&
        !keyframesRE.test((node as AtRule).name)
      ) {
        const atRule = node as AtRule
        for (const child of [...(atRule.nodes || [])]) {
          if (
            (child.type === 'decl' || child.type === 'comment') &&
            (child as any).__condOwner !== undefined &&
            (child as any).__condOwner !== position
          ) {
            atRule.removeChild(child)
          }
        }
        walk(atRule)
        removeEmptyAtRules(atRule, fragment)
      }
    }
  }
  walk(fragment)
}

// Collect the style rules inside a clone that the multi-`&`
// expansion must visit, in flattened document order — direct children
// and rules nested inside conditional at-rules (`@media` /
// `@supports`, never keyframes), the same traversal
// `hasNestedStyleRule` uses (round 1 / 4816074043). Each entry records
// its direct parent container, the conditional at-rules between the
// clone and the rule (outermost first), and a running source index
// used for the before/after partition.
function collectExpandableRules(
  clone: Rule,
): Array<{
  rule: Rule
  parent: Container
  atRules: AtRule[]
  index: number
}> {
  const entries: Array<{
    rule: Rule
    parent: Container
    atRules: AtRule[]
    index: number
  }> = []
  const walk = (container: Container, atRules: AtRule[]) => {
    for (const node of container.nodes || []) {
      if (node.type === 'rule') {
        entries.push({
          rule: node as Rule,
          parent: container,
          atRules,
          index: entries.length,
        })
      } else if (
        node.type === 'atrule' &&
        !keyframesRE.test((node as AtRule).name) &&
        // `@scope` rebinds `&` to the scope root (round 3 / F5): a
        // rule inside it must not be expanded against the enclosing
        // style rule, or its `&` stops referring to the scope root.
        // `@media` / `@supports` do not rebind `&` and are still
        // traversed.
        !isScopeAtRule(node)
      ) {
        walk(node as AtRule, [...atRules, node as AtRule])
      }
    }
  }
  walk(clone, [])
  return entries
}

// Drop conditional at-rules left empty when their only style rule was
// hoisted out (round 1 / 4816074043), walking outward from the rule's
// parent up to (but not including) the clone.
function removeEmptyAtRules(
  container: Container,
  clone: Rule,
): void {
  let current: Container | undefined = container
  while (
    current &&
    current !== clone &&
    current.type === 'atrule' &&
    (!current.nodes || current.nodes.length === 0)
  ) {
    const up = current.parent as Container | undefined
    current.remove()
    current = up
  }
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
