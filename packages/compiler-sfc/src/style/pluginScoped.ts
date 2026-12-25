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

// One policy group of branch selectors for a rule's declaration wrappers
// (rounds 12–14): selectors sharing one scope-attribute policy, in
// selector-list order, with their precomputed `:where()` qualifier.
// Round 15 / m1 adds the third policy: `global` branches (whole
// selector replaced by a top-level `:global()`) get a wrapper with NO
// scope id at all.
type BranchGroup = {
  slotted: boolean
  global: boolean
  selectors: string[]
  qualifier: string
  // Round 37 / R37-m5+m7 (4828174219 + 4828174209): the same
  // qualifier with the slot id carried onto each `:slotted()`
  // argument's injection anchor — used ONLY by the nesting anchor
  // (below) when that anchor is not the subject (`.s` in
  // `:slotted(.s *)`), so the bare `&` keeps the slot check in
  // `:where(.s[data-v-test-s] *)`. Declaration wrappers keep
  // `qualifier` (their `&` still carries the id).
  anchorQualifier?: string
  // Round 38 / R38-3 (4828844798): the qualifier and anchor
  // qualifier of EACH member, in `selectors` order — the nesting
  // anchor split (mixedParentBranches) subdivides a slotted group
  // by anchor kind, and the sub-groups rebuild their qualifiers
  // from these instead of re-resolving (the resolver is a closure
  // of the parent rule's processRule). Declaration wrappers keep
  // reading the undivided `qualifier` / `anchorQualifier`.
  qualifiers?: string[]
  anchorQualifiers?: string[]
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
    // Round 31 / R31-3 (4823256104): a declaration-only clone produced
    // by the padding split in padSplitCloneSpecificity is already
    // fully rewritten — the walker must not process it again (its
    // selector already carries the scope ids; a second rewrite would
    // inject a duplicate). Round 32 / R32-3 (4823962960): the split
    // now also produces retained-content siblings (nested rules kept
    // on an unpadded selector) — same flag, same reason. A plain
    // property on the node, not the WeakSet: the walker hands out
    // fresh proxies the WeakSet cannot recognise (cf. round 24).
    (rule as any).__padSplitDecl ||
    (rule.parent &&
      rule.parent.type === 'atrule' &&
      keyframesRE.test((rule.parent as AtRule).name))
  ) {
    return
  }
  processedRules.add(rule)
  // Round 14 / F1 (4817099909): stash the AUTHORED selector before any
  // rewriting, plus the rule's nesting context — the ancestor chain
  // resolved against itself, with scope pseudos stripped. Branch
  // qualifiers resolve their `&` against this context (see
  // resolveSelectorAgainstContext): a `&` copied verbatim into a
  // `&:where(...)` qualifier rebinds to the mixed parent list instead
  // of the rule's original parent, which deadened both intended
  // branches. Parents are processed before children, so each
  // ancestor's `__authoredSelector` is already stashed when a nested
  // rule is reached.
  ;(rule as any).__authoredSelector = rule.selector
  // Round 17 / M3 (4817906341): the nesting context is computed LAZILY
  // — only inside getSlottedBranches below, which itself runs only for
  // rules that emit branched wrappers (rules with nested style rules).
  // The eager computation here built the context for EVERY rule, so a
  // declaration-only leaf under 18 nested `.a, .b` rules paid the
  // 2^18-string ancestor enumeration (62,8 dtk for a 232-byte output)
  // without ever emitting a qualifier. Parents are processed before
  // children, so each ancestor's `__authoredSelector` is already
  // stashed when a nested rule's branches are resolved.
  let nestingContextCache: string[] | null | undefined
  const getNestingContext = (): string[] | null => {
    if (nestingContextCache === undefined) {
      nestingContextCache = computeNestingContext(rule, id)
    }
    return nestingContextCache
  }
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
  // Round 24 / M1 (4820300557): per-member deep flags, captured alongside
  // the selector list — the split below groups by them.
  let deepFlags: boolean[] = []
  selectorParser(selectors => {
    const flags = selectors.nodes.map(sel => sel.nodes.some(isDeepSelector))
    deepFlags = flags
    allDeep = flags.length > 0 && flags.every(Boolean)
    someDeep = flags.some(Boolean)
    selectorList = selectors.nodes.map(sel => sel.toString().trim())
  }).processSync(rule.selector)
  ;(rule as any).__deep = allDeep
  // A mixed selector list (some selectors slotted, some not) used to split
  // the rule per selector so each part got its own `&` declaration
  // wrapper (round 11 / 4816292195). The split deep-cloned the whole
  // nested subtree, so N nested mixed lists produced 2^N leaf copies
  // (round 12 / 4816780105). Instead, the rule stays whole and each
  // declaration run is wrapped once per branch (see the wrap block in
  // rewriteSelector): the per-branch distinction lives only in the
  // declaration wrappers, which hold copies of the declaration run only
  // — never subtrees. Branch selectors are recorded per policy, in
  // selector-list order; the wrap block uses them only when the list is
  // genuinely mixed, so every other rule behaves exactly as before.
  // Round 13 / 4816887559: a BARE `&` wrapper expands to the whole
  // parent list, so the slotted wrapper also matched slot-only `.b`
  // (and the plain wrapper own-template `.a`) — the round-12 wrappers
  // leaked across branches. Each wrapper is therefore qualified with
  // its own branches (`&:where(...)`, see extractAndWrapNodesBranched);
  // the branch selectors are grouped by policy here, in
  // first-appearance policy order.
  // Round 15 / M2 (4817303710): the branch qualifiers are computed LAZILY
  // — only when a rule actually emits branched wrappers (inside
  // rewriteSelector's hasNestedStyleRule block). The eager prepass built a
  // qualifier for EVERY selector of EVERY rule, so even a plain
  // declaration-only rule paid the cartesian `&` expansion (2 parents ×
  // 17 `&` → 131,072 combinations → RangeError, empty CSS). The context
  // is computed lazily (getNestingContext) and, per qualifier, only
  // when the qualifier can touch it at all (qualifierNeedsContext) —
  // see round 17 / M3. The selector list is captured above from
  // authored text, so deferring the computation is safe — nothing is
  // re-derived from rewritten selectors.
  let slottedBranchesCache: BranchGroup[] | null = null
  const getSlottedBranches = (): BranchGroup[] => {
    if (slottedBranchesCache) return slottedBranchesCache
    // Round 16 / F3 (4817466849): a GLOBAL branch's qualifier is
    // resolved against the nesting context as a descendant of it — a
    // bare `.b` under `.outer` is `.outer .b`, not a free `.b` that
    // the bare `&` in `&:where(.b)` would also admit through the
    // sibling branch of the parent list. The context is prepended to
    // the STRIPPED qualifier (resolving first would let
    // stripScopePseudos' whole-selector replacement discard the
    // prepended context together with the branch). A branch holding
    // `&` is exempt: its `&` already substituted the context before
    // the global replacement discarded it, and the wrapper's own `&`
    // re-supplies that context — prepending there would only restate
    // it (round-14 `& :global(.b)` keeps qualifier `.b`). Plain and
    // slotted branches keep the round-14 behavior (no prepend — only
    // `&` rebinds).
    const qualifierFor = (
      selector: string,
      global: boolean,
      // Round 37 / R37-m5+m7 (4828174219 + 4828174209): when true,
      // the slot id is carried onto the `:slotted()` argument's
      // injection anchor in the qualifier (see stripScopePseudos)
      // — the anchor qualifier for a nesting anchor whose `&`
      // stays bare. Only the anchor path reads it.
      carrySlotIdOnAnchor = false,
    ): string => {
      // Round 38 / R38-5 (4828844753): a bare nesting anchor
      // (`&`, no `[id-s]`) leaves the slot check to the qualifier
      // alone, so the qualifier must be airtight against the
      // nesting context — when the rule's selector list holds a
      // leading-combinator member (`+ .v`), the bare `&` can match
      // a sibling of the context (`.outer + .v`), and an
      // unanchored qualifier (`:where(.s[data-v-test-s] *)`)
      // admitted it although `.v` is not a descendant of
      // `.outer` (verified in Chromium 131: its `.c` took red).
      // Only the anchor qualifier (carrySlotIdOnAnchor) needs the
      // context prepended: the plain qualifier is read by
      // declaration wrappers and subject anchors, whose `&`
      // carries `[id-s]` — the id constrains the element itself —
      // and prepending there only restates the context the `&`
      // already supplies (it broke four pinned round-15/17/20
      // expectations). Top-level rules have no context, so their
      // anchor qualifiers are unchanged.
      const anchorNeedsContext =
        carrySlotIdOnAnchor &&
        selectorList.some(s => selectorStartsWithCombinator(s))
      // Round 17 / M3 (4817906341): the nesting context is resolved
      // LAZILY per qualifier — a plain/slotted branch without `&`
      // (and without a leading combinator) never touches it, so a
      // rule under 18 nested `.a, .b` rules never pays the ancestor
      // enumeration for a qualifier it never emits. Only three shapes
      // can touch the context: a selector holding `&` (substituted
      // with the grouped context), a leading combinator (the context
      // is prepended, or `:scope` at the top level), and a global
      // branch (prepended as a descendant of the context). Passing
      // null for the rest is exact — resolveSelectorAgainstContext
      // returns such a selector untouched with or without a context.
      const context =
        qualifierNeedsContext(selector, global) || anchorNeedsContext
          ? getNestingContext()
          : null
      const stripped = resolveSelectorAgainstContext(
        selector,
        context,
        // Round 38 / R38-5: `prependPlain` only moves `&`-less,
        // non-leading-combinator selectors — exactly the bare slot
        // qualifier — and is ignored for `&` / leading-combinator
        // shapes, which resolve through their own path. Guarded
        // against `global`: a global branch prepends the context a
        // second time below, so it must not prepend here too.
        anchorNeedsContext && !global,
      ).map(s => stripScopePseudos(s, false, id, carrySlotIdOnAnchor))
      if (!global || selectorHasNestingNode(selector)) {
        return stripped.join(', ')
      }
      // Round 24 / m1 (4820300620): the first resolve above already
      // anchored a leading-combinator branch against the context
      // (`.outer + .g`), so the descendant prefix below would anchor
      // it a SECOND time (`.outer .outer + .g`) and the branch would
      // never match its element. Only prepend when the branch still
      // needs an anchor — a bare global such as `:global(.x)` still
      // gets `.outer .x` here.
      // Round 25 / m2 (4821025961): that early return read the
      // STRIPPED qualifier — but stripScopePseudos' whole-selector
      // replacement for `:global()` had already discarded the
      // resolved anchor (`.outer + :global(.g)` -> `.g`), so the
      // global wrapper read `&:where(.g)` and its `&` (which also
      // carries the descendant `.outer .g` alternative) let a
      // DESCENDANT `.g` take red. Re-strip with the leading context
      // kept: `:global()` is unwrapped in place, so the wrapper reads
      // `&:where(.outer + .g)` — sibling combinator preserved, no
      // descendant prefix.
      if (selectorStartsWithCombinator(selector)) {
        return resolveSelectorAgainstContext(selector, context)
          .map(s => stripScopePseudos(s, true, id))
          .join(', ')
      }
      return stripped
        .map(s =>
          resolveSelectorAgainstContext(s, context, true).join(', '),
        )
        .join(', ')
    }
    const branches: BranchGroup[] = []
    // Round 15 / m3 (4817303704): each top-level selector is first
    // expanded into its `:is()` / `:where()` alternatives, and every
    // alternative classifies on its own — see
    // expandTopLevelAlternatives.
    for (const selector of selectorList) {
      for (const entry of expandTopLevelAlternatives(selector)) {
        const group = branches.find(
          g => g.slotted === entry.slotted && g.global === entry.global,
        )
        // Round 38 / R38-3 (4828844798): each member's own
        // qualifier, kept in `selectors` order for the anchor-kind
        // subdivision in mixedParentBranches (below).
        const memberQualifier = qualifierFor(
          entry.selector,
          entry.global,
        )
        const memberAnchorQualifier = entry.slotted
          ? qualifierFor(entry.selector, entry.global, true)
          : undefined
        if (group) {
          group.selectors.push(entry.selector)
          group.qualifier += `, ${memberQualifier}`
          ;(group.qualifiers ??= []).push(memberQualifier)
          // Round 37 / R37-m5+m7: a slotted group also tracks the
          // anchor qualifier (slot id on each argument's anchor),
          // read only by the nesting anchor when its `&` stays bare.
          if (entry.slotted && memberAnchorQualifier !== undefined) {
            group.anchorQualifier =
              (group.anchorQualifier ? `${group.anchorQualifier}, ` : '') +
              memberAnchorQualifier
            ;(group.anchorQualifiers ??= []).push(memberAnchorQualifier)
          }
        } else {
          branches.push({
            slotted: entry.slotted,
            global: entry.global,
            selectors: [entry.selector],
            qualifier: memberQualifier,
            qualifiers: [memberQualifier],
            ...(entry.slotted && memberAnchorQualifier !== undefined
              ? {
                  anchorQualifier: memberAnchorQualifier,
                  anchorQualifiers: [memberAnchorQualifier],
                }
              : {}),
          })
        }
      }
    }
    slottedBranchesCache = branches
    return branches
  }
  ;(rule as any).__getSlottedBranches = getSlottedBranches
  // Inherited deep scope (any ancestor's __deep): the generated `&`
  // wrappers sit under this rule, so they inherit the same deep context
  // and get no scope attribute at all — the two branch policies collapse
  // to one identical bare `&`, so the wrap block must not branch there.
  // Stashed per rule: the call-level `deep` argument in rewriteSelector
  // can be raised by `:is()` traversal and is not the rule's context.
  ;(rule as any).__inheritedDeep = deep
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
    // Round 24 / M1 (4820300557): group the selector list by scope
    // policy BEFORE cloning. Splitting one clone per member duplicated
    // the whole nested subtree per ordinary alternative, so N nested
    // `.a, .b, .c :deep(.d)` lists emitted 2^N − 1 leaf rules (4,095
    // at depth 12) for one declaration. Ordinary alternatives share
    // one scope policy — they all take the `&[data-v-test]` wrapper —
    // so they stay in ONE clone (`.a, .b`); only the deep branch is
    // separated (plain `&` wrapper). Each level now yields exactly two
    // clones, the deep one never splits again (inherited-deep guard),
    // so the leaf count is linear in depth (N at depth N). Each clone
    // still keeps the FULL authored parent list in
    // `__splitParentList`, so the round-24 m3 `&` expansion and m4
    // specificity padding keep seeing every member.
    const ordinary: string[] = []
    const deepMembers: string[] = []
    selectorList.forEach((sel, i) => {
      ;(deepFlags[i] ? deepMembers : ordinary).push(sel)
    })
    const groups = [ordinary, deepMembers].filter(g => g.length > 0)
    // Round 35 / R35-3 (4826409656): cloning the whole subtree per
    // policy group emits every authored `@layer` twice — the ordinary
    // clone's layers first, then the deep clone's — so a deep rule
    // from the FIRST authored layer lands AFTER an ordinary rule
    // from the SECOND, and the cascade winner flips (verified in
    // Chromium 131: the span went red where the authored order gives
    // blue). Layers cannot share an identity across blocks of
    // different names, and anonymous blocks are each their own
    // layer (ordered by first appearance), so the split is done per
    // layer instance instead: each authored `@layer` becomes ONE
    // block holding one branch rule per policy group, in authored
    // order. Unlayered children (declarations, nested rules) beat
    // layered rules regardless of document order, so moving a run
    // after a layer changes nothing against the layered rules
    // themselves — but the runs keep their authored order against
    // each other and against the layers (round 36 / R36-2 below).
    // Any rule holding another at-rule keeps the old clones (its
    // internal layer order is out of this fix's scope).
    // Round 36 / R36-4 (4827227111): the R35-3 assumption that the
    // old clones are "harmless" for NAMED layers was wrong — blocks
    // sharing one name ARE one layer, so the whole-subtree clones
    // reorder the branches inside it, and once an ordinary and a
    // deep branch overlap at equal specificity the deep clone
    // landing last flips the winner (verified in Chromium 131).
    // Named layers take the same per-layer-instance split; merging
    // per instance changes only the relative order of the branches
    // inside the shared layer, never its identity.
    const children = rule.nodes ?? []
    // Round 37 / R37-M1 (4828174135): a statement-form `@layer`
    // (`@layer theme, base;`, no block) parses with `nodes ===
    // undefined` — passing it to the block splitter below crashed
    // `removeAll()` (`this.proxyOf.nodes is not iterable`) and
    // compileStyle returned EMPTY css. Only a block-form layer has
    // children to split; the statement form falls into the unlayered
    // run and is kept verbatim (it is idempotent, so one copy per
    // policy branch is harmless).
    const isLayer = (child: ChildNode): child is AtRule =>
      child.type === 'atrule' &&
      child.name === 'layer' &&
      Array.isArray((child as AtRule).nodes)
    const hoistLayers =
      children.some(isLayer) &&
      children.every(
        child => child.type !== 'atrule' || child.name === 'layer',
      )
    if (hoistLayers) {
      const makeBranch = (group: string[], kids: readonly ChildNode[]) => {
        const branch = rule.clone()
        branch.selector = group.join(', ')
        branch.removeAll()
        for (const kid of kids) branch.append(kid.clone())
        // Same `__splitParentList` contract as the whole-subtree
        // clones below: the round-24 m3 `&` expansion and m4
        // specificity padding keep seeing every member.
        ;(branch as any).__splitParentList = selectorList
        return branch
      }
      // Round 36 / R36-2 (4827227129): emit each contiguous run of
      // non-layer children at its authored position relative to the
      // `@layer` blocks — collecting ALL non-layer children and
      // emitting them at the first such child's position dragged a
      // later run (and the `@layer` nested inside it) before an
      // earlier anonymous layer, flipping the cascade winner
      // (verified in Chromium 131: the overlap spans went blue
      // where the authored order gives red). A run is emitted as a
      // whole, so a non-layer child holding a nested `@layer` moves
      // as one unit — the run is never split in the middle.
      const replacements: (Rule | AtRule)[] = []
      let run: ChildNode[] = []
      // Round 37 / R37-m8 (4828174146): the R36-3 per-child fix
      // above only reached the `@layer` branch — this run emitted
      // the WHOLE run per policy group (every ordinary child,
      // then every deep child), so ordinary-blue landed before
      // deep-red and flipped the cascade winner at equal
      // specificity (verified in Chromium 131: the span went red
      // where the authored order gives blue). Emit both policy
      // branches PER child before moving to the next one, exactly
      // like the layer branch above. Each run still sits at its
      // authored position against the layers (R36-2), and each
      // child still moves as one unit.
      const flushRun = () => {
        if (run.length === 0) return
        for (const child of run) {
          for (const group of groups) {
            replacements.push(makeBranch(group, [child]))
          }
        }
        run = []
      }
      for (const child of children) {
        if (isLayer(child)) {
          flushRun()
          const layer = (child as AtRule).clone()
          layer.removeAll()
          // Round 36 / R36-3 (4827227120): emit both policy branches
          // PER child run before moving to the next one — emitting
          // every ordinary branch first, then every deep branch,
          // reordered the rules inside the layer (ordinary-blue
          // landed before deep-red) and flipped the cascade winner
          // at equal specificity (verified in Chromium 131: the span
          // went red where the authored order gives blue).
          // Round 37 / R37-m3+m9 (4828174171 + 4828174160): the
          // same clone-per-group shape still applied to a nested
          // `@layer` kid — `makeBranch(group, [kid])` cloned the
          // WHOLE sublayer per policy group, so each anonymous
          // sublayer became two layers (ordered by first
          // appearance) and deep-red beat ordinary-blue although
          // both were authored in ONE layer (verified in Chromium
          // 131, both for an anonymous outer layer and for a named
          // one). A nested block-form layer is emitted ONCE, holding
          // one branch per policy group per child rule inside it,
          // in authored order — the R36-3 pattern applied one level
          // deeper (recursively, for deeper nesting). Statement-form
          // kids keep the old per-group clone (they carry no block
          // to share, and the statement is idempotent).
          const appendLayerKids = (
            container: AtRule,
            kids: readonly ChildNode[],
          ) => {
            for (const kid of kids) {
              if (
                kid.type === 'atrule' &&
                kid.name === 'layer' &&
                Array.isArray((kid as AtRule).nodes)
              ) {
                const sub = (kid as AtRule).clone()
                sub.removeAll()
                appendLayerKids(sub, (kid as AtRule).nodes ?? [])
                container.append(sub)
              } else {
                for (const group of groups) {
                  container.append(makeBranch(group, [kid]))
                }
              }
            }
          }
          appendLayerKids(layer, (child as AtRule).nodes ?? [])
          replacements.push(layer)
        } else {
          run.push(child)
        }
      }
      flushRun()
      rule.replaceWith(...replacements)
      return
    }
    const clones = groups.map(group => {
      const clone = rule.clone()
      clone.selector = group.join(', ')
      // Round 24 / m3 (4820300582): a nested rule's `&` refers to the
      // WHOLE parent list, but each clone only carries its own member
      // — so a repeated `&` (`& + &`) can never match a cross-branch
      // pair (`.a` followed by `.b .c`). The clones keep the full
      // authored list, so a nested rule under a non-deep clone can
      // expand each `&` against it (see expandSplitParentAmpersands
      // below). The list is shared by reference: every clone reads the
      // same members.
      ;(clone as any).__splitParentList = selectorList
      return clone
    })
    rule.replaceWith(...clones)
    return
  }
  // Round 24 / m3 (4820300582): a nested rule directly under a split
  // clone whose selector repeats `&` (`& + &`) expands each `&`
  // against the full parent list — see expandSplitParentAmpersands
  // (the `&` itself stays inside the grouped `:is()`, so native
  // nesting still substitutes the parent clone's selector).
  // Only the non-deep clone expands: its deep sibling keeps the
  // same-branch-only form (its `&` already covers the deep branch),
  // and the expansion itself supplies the cross-branch pairs.
  if (
    !deep &&
    rule.parent &&
    rule.parent.type === 'rule' &&
    (rule.parent as any).__splitParentList
  ) {
    expandSplitParentAmpersands(
      rule,
      (rule.parent as any).__splitParentList as string[],
    )
  }
  // Round 36 / R36-1 (4827227084): a nested rule that needs a
  // nesting anchor (`> :deep(.c)`) under a genuinely mixed
  // ordinary/slotted parent list cannot take ONE anchor — the
  // uniform `&[data-v-test]` demands an ordinary id from slot
  // content that never carries one, while `&[data-v-test-s]`
  // would demand the slot id from the ordinary branch (verified
  // in Chromium 131: the `.c` under slot `.u` stayed plain). Split
  // the rule once per branch group — the declaration wrappers
  // already branch this way (round 12) — so each clone carries its
  // branch's anchor id and a `:where()` qualifier restricting `&`
  // to that branch's members (applied in rewriteSelector's
  // `scopeNestingAnchor` block below). The clones are processed by
  // the walker exactly like the mixed-list split above, and the
  // flag keeps them from splitting again.
  // Round 37 / R37-M2+m6 (4828174199 + 4828174184): the dispatch
  // above forgot the `!deep` guard the mixed-list split carries —
  // under an inherited deep scope every clone inherits `deep=true`,
  // so `scopeNestingAnchor` is false and the clones emit
  // byte-identical CSS, doubling the subtree at every level (2^N
  // leaf copies, 4,096 at depth 12, verified in Chromium 131).
  // A nested rule under a NON-deep parent still splits (the #15205
  // fix itself) — only the inherited-deep case is skipped.
  if (
    !deep &&
    !(rule as any).__nestingAnchorBranch &&
    selectorNeedsNestingAnchorSplit(
      (rule as any).__authoredSelector ?? rule.selector,
    )
  ) {
    const branches = mixedParentBranches(rule)
    if (branches) {
      const clones = branches.map(branch => {
        const clone = rule.clone()
        ;(clone as any).__nestingAnchorBranch = branch
        return clone
      })
      rule.replaceWith(...clones)
      return
    }
  }
  rule.selector = selectorParser(selectorRoot => {
    selectorRoot.each(selector => {
      // A generated `&` wrapper carries the enclosing selector's slot
      // scope (round 10 / 4816176360): its selector has no `:slotted`
      // of its own, so the flag set by extractAndWrapNodes is the only
      // record that it must use the slotted scope attribute.
      rewriteSelector(
        id,
        rule,
        selector,
        selectorRoot,
        deep,
        (rule as any).__slotted,
        (rule as any).__global,
      )
    })
  }).processSync(rule.selector)
  // Round 24 / m4 (4820300582 §2): a split clone's nested rules lose
  // the parent list's max specificity — see padSplitCloneSpecificity.
  padSplitCloneSpecificity(id, rule)
}

function rewriteSelector(
  id: string,
  rule: Rule,
  selector: selectorParser.Selector,
  selectorRoot: selectorParser.Root,
  deep: boolean,
  slotted = false,
  // Round 15 / m1: a generated `&` wrapper for a `:global()` branch
  // carries this flag (see `__global` on the wrapper rule) and must
  // inject NO scope attribute at all — the branch names an element
  // outside the component.
  global = false,
) {
  let node: selectorParser.Node | null = null
  let shouldInject = !deep && !global
  let hasNestedDeep = false
  let splitForNestedDeep = false
  // Round 27 / G1 (4821629578): the three scope-pseudo branches below
  // used to end the selector walk with `return false` — "one pseudo
  // per selector" — so a second scope pseudo later in the same
  // selector was never rewritten (`+ :global(.g) :deep(.x)` emitted
  // the `:deep()` verbatim and Chromium dropped the rule). The walk
  // now continues past each unwrap instead. Two guards keep the
  // continuation exact:
  // - `unwrappedNodes`: nodes spliced in by an earlier unwrap are
  //   already rewritten, so they must neither become the scope anchor
  //   (a `:deep` branch's `.x` would steal `[id]` from `.foo`) nor
  //   count as an authored prefix compound for a later `:global()`
  //   (`:deep(.x) + :global(.g)` keeps its in-place unwrap instead
  //   of the round-14 whole-selector replacement).
  // - `anchorFrozen`: once a scope pseudo has been processed,
  //   everything after it is unscoped content, so the anchor stays
  //   where it was (before the pseudo).
  const unwrappedNodes = new Set<selectorParser.Node>()
  // Round 36 / R36-5 (4827227138): the nodes spliced in by a
  // `:deep()` unwrap specifically — a subset of `unwrappedNodes`
  // (which also holds `:slotted()` / `:global()` splices). The
  // `deferredNotAnchor` fallback below must tell a final compound
  // that IS the deep target from an ordinary pseudo-only subject.
  const deepUnwrappedNodes = new Set<selectorParser.Node>()
  let anchorFrozen = false
  // Whether a plain `:deep()` was unwrapped earlier in this walk — a
  // later `:global()` must not suppress the scope id that deep part
  // still needs (`:deep(.x) + :global(.g)` -> `[data-v-test] .x +
  // .g`). A preceding `:slotted()` already suppresses it itself.
  let hasDeepUnwrap = false
  // Round 32 / R32-1 (4823962942): a `:deep()` with no anchor yet in
  // a selector that starts with a combinator, on the rule's OWN
  // selector (not inside a grouping argument) — see the flag set in
  // the `:deep()` branch below. The nesting anchor (`&`) is scoped
  // after the walk instead (inserting `&` mid-walk would disturb
  // the iteration).
  let scopeNestingAnchor = false
  // Round 33 / R33-2 (4824801907): the container-pseudo branch
  // below suppresses the injection for `:is()` / `:where()` (their
  // alternatives carry their own scope) — but the nested-rule wrap
  // block forces it back on for deep rules
  // (`shouldInject = ruleDeep`), re-adding the subject id the
  // suppression removed. Remember the suppression so the forcing
  // below can skip it; `:has()` never sets this (its fallback is
  // the gated one, and the subject id is harmless there — the
  // subject is a local element). Round 34 / R34-1 (4825283320):
  // `:not()` no longer suppresses — a negation does not confine
  // the match, so the subject id must stay.
  let containerPseudoSuppressed = false
  // Round 33 / R33-4 (4824801923): whether the nesting anchor below
  // refers to slot content — set when the anchor is inserted, read
  // by the injection below.
  let nestingAnchorSlotted = false
  // Round 38 / R38-2 (4828844784): whether the nesting anchor's
  // slot argument injects its id on a non-subject anchor — LOCAL
  // to this rewriteSelector call. It used to live on the rule
  // object (`__nestingAnchorBareSlot`), so a first selector's
  // `:slotted(.s *)` set it and a SIBLING selector's recursive
  // `:slotted(.y)` read the stale value before making its own
  // nesting anchor, dropping `[data-v-test-s]` from `.y` (verified
  // in Chromium 131: an untagged `.y` took red). Each call — top
  // level or recursive — now starts with its own `false`, so the
  // flag only ever suppresses the attribute on the `&` this call
  // itself synthesises, never on an explicit `:slotted()` argument.
  let nestingAnchorBareSlot = false
  // Round 35 / R35-1 (4826409712): whether a `:not()` followed by a
  // combinator deferred the injection anchor — the subject lives in
  // a later compound, and if that compound is pseudo-only the id
  // must land at its start, not at the start of the selector (see
  // the injection site below).
  let deferredNotAnchor = false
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
              global,
            )
            splitForNestedDeep = true
            return false
          }

          // Round 34 / R34-1 (4825283320): the `:not` early return
          // that used to sit here is removed — it skipped the
          // alternative rewrite entirely for a mixed `:not()` with
          // trailing nodes, leaving `:deep()` / `:global()` verbatim
          // in the output
          // (`:not(.b :deep(.c), :global(.g)):has(> .x)`). Splitting
          // is still wrong for `:not()` (`:not(A, B)` is not-A AND
          // not-B, so it cannot split like `:is()`), but the in-place
          // recursion below is exact: each alternative keeps its own
          // scope, and the subject id is handled by the suppression
          // change further down.
          // Round 25 / m3 (4821025966): `hasScopeAnchor` only says an
          // anchor node exists EARLIER in the selector — but an anchor
          // in an earlier COMPOUND (separated by a combinator) covers
          // only its own compound, not this pseudo's alternatives.
          // Passing `deep` for those alternatives dropped their scope
          // checks entirely: in the round-24 m3 `&` expansion the
          // second operand's `:is(&, .b .c)` kept no id on `.b`, so a
          // `.c` under an UNSCOPED `.b` took red. Only an anchor in
          // the SAME compound (no combinator between it and this
          // pseudo) suppresses the alternatives' own scope. The split
          // condition, and the anchor-taking below keep using
          // `hasScopeAnchor` unchanged — only the recursion depth
          // changes. (Round 34 / R34-1 removed the `:not` early
          // return that used to sit above: it skipped the alternative
          // rewrite entirely.)
          // `selector.index` only accepts non-`Selector` nodes; `node`
          // is a direct child of this selector so it is never one, but
          // the discriminant keeps `tsc` happy (cf. `NonSelectorNode`).
          const anchorIndex =
            node && node.type !== 'selector' ? selector.index(node) : -1
          const anchorInSameCompound =
            anchorIndex >= 0 &&
            selector.nodes
              .slice(anchorIndex + 1, selector.index(n))
              .every(x => x.type !== 'combinator')

          // Round 28 / R28-4 (4821948897): the `:deep()` unwrap above
          // inserts its OWN space combinator before the spliced-in
          // nodes, so `anchorInSameCompound` is false even when the
          // anchor's deep scope covers these alternatives — the
          // combinator is an artefact of the unwrap, not an authored
          // compound boundary. A `:deep()` unwrapped earlier in this
          // same selector walk (`hasDeepUnwrap`) therefore counts
          // like an anchor in the same compound: the alternatives
          // recurse with `deep=true` and stay unscoped
          // (`.host :deep(.x) :is(.y, .z :deep(.w))` ->
          // `.host[data-v-test] .x :is(.y, .z .w)`). This matches the
          // rest of the walk, which already treats everything after
          // a `:deep()` as deep scope (the anchor stays frozen on
          // `.host`, so a plain `.host :deep(.x) .y` is unscoped
          // too). The flag is per-call, so a `:deep()` that only
          // appears INSIDE an alternative — or AFTER this pseudo —
          // does not leak into the decision here.
          // Round 30 / R30-4 (4822892862): a `:has()` argument tests
          // a DESCENDANT of the subject, not the subject itself — so
          // a same-compound anchor must not suppress the scope id
          // inside it (`.host:has(> .b :deep(.c))` left `.b` bare,
          // and a scoped `.host` took red through an unscoped `.b`,
          // verified in Chromium 131). Only an actual `:deep()`
          // unwrap (`hasDeepUnwrap`, or the call's own `deep`) may
          // suppress there. `:is()` / `:where()` alternatives test
          // the SAME element as the anchor, so they keep the
          // suppression; `:not()` keeps its existing behaviour.
          const deepForRecursion =
            value === ':has'
              ? deep || hasDeepUnwrap
              : deep || anchorInSameCompound || hasDeepUnwrap
          n.nodes.forEach(selector =>
            rewriteSelector(
              id,
              rule,
              selector,
              selectorRoot,
              deepForRecursion,
              slotted,
              global,
            ),
          )
          if (!hasScopeAnchor) {
            // Round 34 / R34-1 (4825283320): a `:not()` followed by
            // a combinator sits in an EARLIER compound — the subject
            // lives in a later one (`.bar` in
            // `:not(:deep(.foo)) .bar`), so the pseudo must not claim
            // the injection anchor: the id belongs after the subject
            // (`.bar[data-v-test]`), not after `:not()` (which would
            // demand the id from the `:not`-matched ancestor and miss
            // valid matches — the upstream `::v-deep` snapshot's old
            // form was the same leak from the other side, no id at
            // all). A `:not()` with only same-compound trailing nodes
            // (`:not(...):has(...)`) still claims it — the id stays in
            // the subject compound there. `hasNestedDeep` is skipped
            // for the same case below, so the later subject can still
            // claim the anchor through the generic anchor-taking.
            const notFollowedByCombinator =
              value === ':not' &&
              selector.nodes
                .slice(selector.index(n) + 1)
                .some(x => x.type === 'combinator')
            if (!notFollowedByCombinator) node = n
            // Round 35 / R35-1 (4826409712): remember the deferral —
            // when the final compound turns out pseudo-only (`:hover`
            // cannot claim the anchor), the injection site places the
            // id at the start of that compound instead of before the
            // `:not()` (which would scope the ancestor, not the
            // subject — verified in Chromium 131).
            if (notFollowedByCombinator) deferredNotAnchor = true
            // Round 32 / R32-2 (4823962953): only suppress the
            // injection when the argument recursion actually placed
            // scope somewhere — an id on `.b` in
            // `:has(> .b :deep(.c))` already confines the match.
            // When it placed none (`:has(> :deep(.c))` — the R31-2
            // guard suppressed the argument's own injection), the
            // subject itself must carry the id, or any element with
            // a direct `.c` child matches (verified in Chromium
            // 131). Keeping `shouldInject` puts the id after the
            // pseudo (`:has(> .c)[data-v-test]`) — the same form the
            // nested-rule variant already emits, so decl-only and
            // nested agree. Every argument must carry scope for the
            // suppression: one unscoped alternative
            // (`:has(> .b :deep(.c), > :deep(.d))`) would leak
            // through it. (An id the author wrote literally is
            // indistinguishable here — not a real shape.)
            // Round 33 / R33-2 (4824801907): that fallback is for
            // `:has()` ONLY. A `:has()` argument tests a descendant
            // of the subject, so an unscoped alternative leaves the
            // subject unconfined. `:is()` / `:where()` test the
            // subject itself — each alternative already carries its
            // own scope policy, and a `:global()` alternative is
            // legitimately unscoped — so the subject id blocked both
            // the deep `.c` and the global `.g` in
            // `:is(.b :deep(.c), :global(.g))` even though `.b`
            // carried the id (verified in Chromium 131).
            // Round 34 / R34-1 (4825283320): `:not()` does NOT take
            // that suppression. A negation does not confine the
            // match — any element matching neither alternative passes
            // — so the subject itself must carry the scope id
            // (`:not(.b[data-v-test] .c,.g)[data-v-test]`, verified
            // in Chromium 131: the unsuffixed form styled elements
            // outside the component). Only `:is()` / `:where()`
            // suppress the injection here.
            if (value === ':has') {
              const argumentScoped = n.nodes.every(sel => {
                const text = sel.toString()
                // The injection serialises as `[id]` (no `="..."`),
                // so match the bracketed form (both spellings, to be
                // safe) for the ordinary and the slotted id.
                return (
                  text.includes(`[${id}]`) ||
                  text.includes(`[${id}="`) ||
                  text.includes(`[${id}-s]`) ||
                  text.includes(`[${id}-s="`)
                )
              })
              if (argumentScoped) shouldInject = false
            } else if (value === ':is' || value === ':where') {
              // Round 34 / R34-1: only `:is()` / `:where()` suppress
              // the subject injection — `:not()` keeps it (see the
              // R34-1 comment above).
              shouldInject = false
              containerPseudoSuppressed = true
            }
          }
          // Round 34 / R34-1: skip for a `:not()` followed by a
          // combinator (same case as the anchor claim above) — the
          // generic anchor-taking must still be able to claim the
          // subject in the later compound.
          if (
            !(
              value === ':not' &&
              selector.nodes
                .slice(selector.index(n) + 1)
                .some(x => x.type === 'combinator')
            )
          ) {
            hasNestedDeep = true
          }
        }
      }

      // deep: inject [id] attribute at the node before the ::v-deep
      // combinator. NOTE: do NOT set (rule).__deep here — processRule
      // pre-computes it as "every selector contains :deep" (fix #15205);
      // setting it from any single selector would leak the deep context
      // to the other selectors in the list and to nested rules.
      if (value === ':deep' || value === '::v-deep') {
        if (n.nodes.length) {
          // .foo ::v-deep(.bar) -> .foo[xxxxxxx] .bar
          // replace the current node with ::v-deep's inner selector
          let last: selectorParser.Selector['nodes'][0] = n
          n.nodes[0].each(ss => {
            selector.insertAfter(last, ss)
            unwrappedNodes.add(ss)
            // Round 36 / R36-5 (4827227138): remember that this node
            // came from a `:deep()` unwrap (see `deepUnwrappedNodes`
            // above) — it is the deep target itself, not an authored
            // node of the final compound.
            deepUnwrappedNodes.add(ss)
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
        // Round 27 / G1: keep walking — a later `:global()` /
        // `:slotted()` in the same selector still needs its rewrite
        // (`:deep(.x) + :global(.g)` left `:global(.g)` verbatim).
        // The spliced-in nodes are already rewritten: freeze the
        // anchor so they never steal it from the node before `:deep`.
        // Round 31 / R31-2 (4823256090): a `:deep()` with no anchor
        // yet (`node === null`) in a selector that starts with a
        // combinator (`> :deep(.c)` inside `:has()`) must not inject
        // the scope id — there is nothing local to carry it, and the
        // injection lands BEFORE the combinator, so `:has()` tests a
        // scoped CHILD with a `.c` child instead of the subject
        // itself (`.host:has(> :deep(.c))` emitted
        // `:has([data-v-test]>  .c)`: a scoped `.host` with an
        // unscoped direct `.c` child lost red, while a `.c` inside a
        // scoped `.b` wrongly took it — verified in Chromium 131).
        // The deep content needs no id at all; the leading combinator
        // already anchors it to the subject. Only the no-anchor case
        // is suppressed — `> .b :deep(.c)` still scopes `.b` (its
        // anchor exists before the unwrap) — and a `:deep()` that
        // does NOT start with a combinator (`:deep(.x)`,
        // `:deep(.x) .y`) keeps the usual leading injection. This
        // also covers the decl-only path (no wrap block there to
        // re-suppress it) and a top-level nested `> :deep(.c)`, which
        // had the same misplaced injection.
        // Round 32 / R32-1 (4823962942): EXCEPT when this is the
        // rule's own selector (a top-level call — the selector is a
        // direct child of the selector root, not a grouping
        // argument) and the rule is nested under another style rule:
        // then there is no outer anchor at all — the parent rule
        // carries no scope id of its own (a rule with nested rules
        // is never scoped itself) — so suppressing leaves the
        // selector fully unscoped (`.host { > .c }` paints `.c`
        // under any `.host`, verified in Chromium 131). Scope the
        // nesting anchor instead (`&[data-v-test] > .c`,
        // flattened `.host[data-v-test] > .c`) — flagged here,
        // applied after the walk (see `scopeNestingAnchor` below).
        // Inside a grouping argument (`:has()` etc.) the suppression
        // stands: the subject-id fix (R32-2) handles the anchor-less
        // case there. The anchor is only scoped when nothing has
        // suppressed the injection yet (`shouldInject` still true):
        // a preceding `:global()` already decided the whole selector
        // is a global branch (`+ :global(.g) :deep(.x)` stays
        // `+ .g .x`, round 27 G1), and under inherited deep scope
        // (`deep`, `shouldInject` false from the start) the nesting
        // anchor belongs to the child component and must stay bare.
        if (
          node === null &&
          selector.nodes[0] &&
          selector.nodes[0].type === 'combinator' &&
          (
            selector.nodes[0] as selectorParser.Combinator
          ).value.trim() !== ''
        ) {
          if (
            shouldInject &&
            // Round 32 (4823962942): type-only cast — the comparison
            // is intentional (top-level call check), but the
            // declared types do not overlap (`Container |
            // undefined` vs `Root`, TS2367). The emitted runtime
            // comparison is unchanged.
            (selector.parent as unknown as selectorParser.Root) ===
              selectorRoot &&
            hasAncestorStyleRule(rule)
          ) {
            scopeNestingAnchor = true
          } else {
            shouldInject = false
          }
        }
        hasDeepUnwrap = true
        anchorFrozen = true
        return
      }

      // slot: use selector inside `::v-slotted` and inject [id + '-s']
      // instead.
      // ::v-slotted(.foo) -> .foo[xxxxxxx-s]
      if (value === ':slotted' || value === '::v-slotted') {
        // Round 29 / R29-1 (4822399820): the argument of an EXPLICIT
        // `:slotted()` always needs its own slot attribute — never
        // inherit the `deep` propagated by the R28-4 grouping
        // recursion (`.host :deep(.x) :is(:slotted(.s), .z
        // :deep(.w))` recursed the `:slotted(.s)` alternative with
        // `deep=true`, so `shouldInject = !deep && !global` went false
        // and `.s` was emitted bare — an ordinary `.s` inside `.x`
        // then took red, verified in Chromium 131). The deep
        // suppression still applies to the ORDINARY alternatives (`.y`,
        // `.z`) — that is the R28-4 recursion's own `deep` argument,
        // untouched by this reset; only the slot argument is reset.
        rewriteSelector(
          id,
          rule,
          n.nodes[0],
          selectorRoot,
          false /* deep: an explicit :slotted() keeps its own -s id */,
          true /* slotted */,
          false /* global: inside :slotted() the content IS slotted */,
        )
        let last: selectorParser.Selector['nodes'][0] = n
        n.nodes[0].each(ss => {
          selector.insertAfter(last, ss)
          unwrappedNodes.add(ss)
          last = ss
        })
        // selector.insertAfter(n, n.nodes[0])
        selector.removeChild(n)
        // since slotted attribute already scopes the selector there's no
        // need for the non-slot attribute.
        // Round 28 / R28-5 (body-only, ac4f21db): unless an earlier
        // `:deep()` in this selector still needs its anchor — the
        // `:global()` branch got this guard in round 27, the
        // `:slotted()` branch never did, so `.host :deep(.x)
        // :slotted(.s)` lost `[data-v-test]` on `.host` (the nested
        // -rule path kept it via the wrap block's `shouldInject =
        // ruleDeep`, so decl-only and nested-rule disagreed on the
        // same selector). The guard only PRESERVES the pending
        // injection — it never sets it — so a selector using only
        // `:slotted()` (no earlier `:deep()`) still drops the
        // ordinary id, and an id the walk suppressed for another
        // reason (e.g. the leading-combinator gate) is not
        // resurrected.
        if (!hasDeepUnwrap) shouldInject = false
        // Round 27 / G1: keep walking — a later scope pseudo in the
        // same selector still needs its rewrite; the spliced-in nodes
        // are already rewritten, so freeze the anchor.
        anchorFrozen = true
        return
      }

      // global: replace with inner selector and do not inject [id].
      // ::v-global(.foo) -> .foo
      if (value === ':global' || value === '::v-global') {
        // Round 26 / F2 (4821320936): a LEADING combinator is a
        // relation to the parent, not a prefix to discard — `+ :global(.g)`
        // must stay `+ .g`, or the parent list loses the sibling
        // relation the global branch's qualifier requires (its wrapper
        // says `.outer + .g` while the parent list only matches a
        // descendant `.g`, so a sibling `.g` gets no red at all).
        // Unwrap the pseudo in place — replacing only the pseudo node
        // with its inner selector, like the `:deep` branch above —
        // when a combinator (and nothing else) precedes it. A real
        // prefix compound keeps the round-14 whole-selector
        // replacement (`.prefix :global(.b)` -> `.b`), and a
        // `:global()` with NO leading combinator keeps it too
        // (round-21: `:global(.g) .tail` -> `.g`, trailing dropped,
        // matching the decl-only path).
        const prefix = selector.nodes.slice(0, selector.index(n))
        if (
          n.nodes.length &&
          prefix.length > 0 &&
          prefix.every(
            x => x.type === 'combinator' || unwrappedNodes.has(x),
          )
        ) {
          let last: selectorParser.Selector['nodes'][0] = n
          n.nodes[0].each(ss => {
            selector.insertAfter(last, ss)
            unwrappedNodes.add(ss)
            last = ss
          })
          selector.removeChild(n)
          // The whole selector is a global branch: it names an element
          // outside the component, so no scope id is injected. (The
          // old whole-selector replacement suppressed the injection
          // accidentally — it detached the selector, so the id landed
          // on a dead node. The in-place unwrap keeps the selector
          // live, so suppress it explicitly, like the `:slotted`
          // branch does.) Round 27 / G1: unless an earlier `:deep()`
          // in this selector still needs its anchor —
          // `:deep(.x) + :global(.g)` must keep `[data-v-test] .x`.
          if (!hasDeepUnwrap) shouldInject = false
          // Round 27 / G1: keep walking — a trailing `:deep()` /
          // `:slotted()` in the same selector still needs its rewrite
          // (`+ :global(.g) :deep(.x)` left `:deep(.x)` verbatim).
          // The spliced-in nodes are already rewritten, so freeze the
          // anchor.
          anchorFrozen = true
          return
        }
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
      // Round 27 / G1: after a scope pseudo was unwrapped, the nodes
      // that follow are its (already rewritten) content — they must
      // not become the scope anchor.
      !anchorFrozen &&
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

  if (hasNestedStyleRule(rule)) {
    const ruleDeep = (rule as any).__deep
    // Round 16 / F5 (4817466856): when the selector list holds a
    // pseudo-element, declarations must NOT move into a bare `&`
    // wrapper — `&[data-v-test]` re-expands to the parent list and
    // the id lands after `::before` (`.b::before[data-v-test]`),
    // which is invalid, so the declaration disappears for that
    // branch. The declarations stay on the parent rule instead, whose
    // own selector rewrite already places the id BEFORE the
    // pseudo-element (`.b[data-v-test]::before`). Injection is NOT
    // suppressed in that case (the wrappers that would have carried
    // the scope are not created); the per-branch decl-only selector
    // already scopes mixed lists correctly, and declarations keep
    // their original position.
    const skipWrap =
      !ruleDeep &&
      selectorListHasPseudoElement(
        (rule as any).__authoredSelector ?? rule.selector,
      )
    // Round 28 / R28-1 (4821948905): a single global branch gets a
    // bare `&` wrapper (no scope id on it), so a `:slotted()`
    // recursion's own injection is the only place the slot id can
    // live — the forcing below must not clear it (see the
    // `wrappedGlobalBranch` guard there).
    let wrappedGlobalBranch = false
    // Round 29 / residual (4822399833 follow-up): a bare `&[id-s]`
    // wrapper appends the slot id to the END of the parent selector —
    // it only lands on the slotted node when the slot pseudo closes
    // the member's last compound. For a single slotted branch whose
    // wrapper cannot carry the id (`:slotted(.s) + .g` — the wrapper
    // would scope `.g`, which never carries `-s`), the wrap is
    // skipped entirely: the declarations stay on the parent rule,
    // whose main selector carries the slot id (see
    // `keepSlottedInjection` below). Remembered on the rule — the
    // first call to reach this block decides the wrap for the whole
    // rule, and later `:slotted()` recursions must keep their
    // injection too.
    let slotWrapSkipped = !!(rule as any).__slotWrapSkipped
    if (!ruleDeep && !skipWrap) {
      // A mixed slotted list wraps each declaration run once per branch
      // (round 12 / 4816780105) instead of splitting the rule: each
      // branch's wrapper holds a copy of the declaration run only, so
      // nested mixed lists grow linearly. The wrap happens on the first
      // rewriteSelector call that reaches this block — the declarations
      // are consumed then — whichever selector that is (the first
      // selector's call, or a recursive `:slotted()` / `:is()` call
      // inside it). The branch groups therefore come from the rule,
      // not from the calling selector. Under inherited deep scope the
      // wrappers get no scope attribute at all, so branching would emit
      // two identical bare `&` wrappers — branch only when the wrappers
      // can actually differ.
      // Round 15 / M2: the branches are computed lazily (see
      // __getSlottedBranches in processRule) — only rules that reach
      // this block, i.e. rules with nested style rules, ever pay for
      // qualifier resolution.
      const branches = (
        (rule as any).__getSlottedBranches
          ? (rule as any).__getSlottedBranches()
          : (rule as any).__slottedBranches
      ) as BranchGroup[] | undefined
      if (
        branches &&
        branches.length > 1 &&
        !(rule as any).__inheritedDeep
      ) {
        extractAndWrapNodesBranched(rule, branches)
      } else if (
        // Round 15 / m1: a single global branch still gets a bare `&`
        // wrapper below, whose walker pass would attach `[data-v-test]`
        // — the same wrong id the branched path drops. Mark it global.
        branches &&
        branches.length === 1 &&
        branches[0].global &&
        !(rule as any).__inheritedDeep
      ) {
        extractAndWrapNodes(rule, false, true)
        wrappedGlobalBranch = true
      } else if (
        branches &&
        branches.length === 1 &&
        branches[0].slotted &&
        !branches[0].global &&
        !(rule as any).__inheritedDeep &&
        !slottedBranchCarriedByWrapper(branches[0])
      ) {
        ;(rule as any).__slotWrapSkipped = true
        slotWrapSkipped = true
      } else {
        // Round 29 / residual: a single branch's wrapper must carry
        // the BRANCH's scope policy, not the calling recursion's
        // flag — when the `:slotted()` sits inside an intact `:is()`
        // grouping (`:is(:slotted(.a), :slotted(.b))`, no `:deep()`
        // inside so the walk never recurses), the first call to reach
        // this block is the top call with `slotted === false`, and a
        // plain `&[data-v-test]` wrapper would demand the ordinary id
        // from slot content that only carries `-s` — the declarations
        // were lost entirely. (A `:slotted()` recursion reaching first
        // already passes the same `true`, so nothing changes there;
        // multi-branch + inherited-deep keeps the call's flag, as
        // those wrappers are bare anyway.)
        extractAndWrapNodes(
          rule,
          branches && branches.length === 1
            ? branches[0].slotted
            : slotted,
        )
      }
    }
    if (!skipWrap) {
      // Round 28 / R28-1 (4821948905): inside a `:slotted()`
      // recursion (`slotted`) whose wrap just emitted a bare global
      // `&` wrapper, the forcing below would replace the recursion's
      // injection decision with `ruleDeep` (false when the rule holds
      // no `:deep()`) and the slot id would be lost entirely — the
      // wrapper carries none. Keep the recursion's decision instead:
      // `+ :global(.g) :slotted(.s)` keeps `[data-v-test-s]` on `.s`
      // while the wrapper stays a bare `&`. The gate is narrow on
      // purpose: a `:is()` / `:where()` alternative recursion under
      // the same global branch (`slotted === false`) still drops its
      // id — its content sits under the global element — and a
      // non-global wrap still lets the wrapper carry the id (the
      // `:slotted(.s)`-only control keeps `&[data-v-test-s]` with a
      // bare `.s`).
      // Round 29 / residual: the same keep applies when the wrap was
      // skipped above (the wrapper could not carry the id), and when
      // the rule inherits deep scope (its wrappers are bare `&` — they
      // carry no scope id at all — so the main selector must carry
      // the slot id itself: `.outer :deep(.x) { :slotted(.s) {...} }`
      // lost `[data-v-test-s]` entirely, wrapper and main alike).
      const keepSlottedInjection =
        slotted &&
        (wrappedGlobalBranch ||
          slotWrapSkipped ||
          !!(rule as any).__inheritedDeep)
      const first = selector.nodes[0]
      const startsWithCombinator =
        !!first &&
        first.type === 'combinator' &&
        ((first as selectorParser.Combinator).value ?? '').trim() !== ''
      if (
        !keepSlottedInjection &&
        // Round 33 / R33-2 (4824801907): do not force the injection
        // back on when the walk suppressed it in the container-pseudo
        // branch for `:is()` / `:where()` — the alternatives carry
        // their own scope, and the forced id after the pseudo would
        // block the deep and global ones. (Round 34 / R34-1: `:not()`
        // no longer suppresses, so the gate never blocks its
        // restoration.)
        !containerPseudoSuppressed &&
        // Round 29 / R29-1 nested (4822399820) + nested R28-4: the
        // forcing must not inject a plain scope id into a recursion
        // that runs under deep scope (`deep`) — its content sits in
        // the child component and carries no id. Without this guard,
        // `.host :deep(.x) :is(.y, .z :deep(.w))` with a nested rule
        // gained `[data-v-test]` on the alternatives, and the
        // `:slotted(.s)` alternative gained a `[data-v-test]` prefix
        // beside its `-s`. The rule-level decision still applies to
        // the top call, whose `deep` is only the inherited deep scope
        // — and there the walk already suppressed the injection (every
        // walk assignment is `= false`), so skipping the force
        // changes nothing.
        !deep &&
        !(node === null && !shouldInject && startsWithCombinator)
      ) {
        shouldInject = ruleDeep
      }
    }
  }

  if (node && !hasNestedDeep) {
    const { type, value } = node as selectorParser.Node
    if (type === 'pseudo' && (value === ':is' || value === ':where')) {
      ;(node as selectorParser.Pseudo).nodes.forEach(value =>
        rewriteSelector(id, rule, value, selectorRoot, deep, slotted, global),
      )
      shouldInject = false
    }
  }

  // Round 32 / R32-1 (4823962942): the `:deep()` guard above
  // suppressed the injection for a nested `> :deep(.c)` whose rule
  // has no anchor at all — scope the nesting anchor instead: a `&`
  // at the start, with the scope id landing on it below
  // (`&[data-v-test] > .c`). The guard in the wrap block above
  // could not resurrect the injection (node was still null there),
  // so the flag sets both here.
  // Round 33 / R33-3 (4824801915): the request must survive a later
  // container pseudo claiming `node` — in
  // `.host { > :deep(.c):has(> :deep(.d)) }` the `:has()` set `node`
  // to itself, so the old `!node` guard dropped the request and the
  // id landed on the deep `.c` instead (verified in Chromium 131:
  // `.c` stayed plain). A container pseudo is the only thing that
  // can set `node` after the request (the generic anchor-taking is
  // blocked by `anchorFrozen` + `hasNestedDeep`), so overwriting it
  // with the nesting anchor is exact: the id lands on `&`, and the
  // `:has()` arguments keep their own rewrite (no synthetic anchor
  // is added inside them).
  // Round 33 / R33-4 (4824801923): the anchor inherits the parent
  // branch's slot check — under `:slotted(.host)` it takes the slot
  // id (`&[id-s]`), under a plain `.host` the ordinary one.
  if (scopeNestingAnchor) {
    const nesting = selectorParser.nesting()
    selector.insertBefore(selector.first, nesting)
    node = nesting
    shouldInject = true
    // Round 36 / R36-1 (4827227084): a per-branch clone (split in
    // processRule above) carries its own branch — the anchor takes
    // that branch's id, and the `:where()` qualifier restricting `&`
    // to the branch is appended after the injection below. One
    // uniform anchor cannot serve a genuinely mixed ordinary/slotted
    // parent list.
    const anchorBranch = (rule as any).__nestingAnchorBranch as
      | BranchGroup
      | undefined
    if (anchorBranch) {
      nestingAnchorSlotted = anchorBranch.slotted
      // Round 37 / R37-m5+m7 (4828174219 + 4828174209): when the
      // branch's slot argument injects its id on a non-subject
      // anchor (`.s` in `:slotted(.s *)`), no id belongs on the
      // `&` — it would land on the `*` descendant instead of `.s`
      // (verified in Chromium 131: the `.c` under an untagged
      // descendant stayed plain, and slot fallback content lost
      // red). The `&` stays bare and the slot check moves into the
      // `:where()` qualifier (see the injection block below, which
      // reads this flag). A subject anchor (`.u` in `:slotted(.u)`)
      // keeps the `&[id-s]` form. `shouldInject` stays true so the
      // qualifier is still appended.
      if (
        anchorBranch.slotted &&
        branchHasNonSubjectSlotAnchor(anchorBranch)
      ) {
        nestingAnchorBareSlot = true
      }
    } else {
      nestingAnchorSlotted = isParentBranchSlotted(rule)
      // Round 34 / R34-5 (4825283376): when the parent branch carries
      // its slot id per alternative on its own selector, no id belongs
      // on the anchor at all — an appended `[id-s]` would land on `*`
      // for the descendant-tailed alternative, and `[id]` would demand
      // an ordinary id from the slot-only alternative. The bare `&`
      // expands to the parent selector with its per-alternative ids.
      if (isParentBranchPerAlternativeSlotted(rule)) {
        shouldInject = false
      }
      // Round 35 / R35-2 (4826409725): a MIXED parent list is bare too
      // when EVERY member already carries its own slot id — one member
      // via the trailing-slot check (`:slotted(.u)`), another via the
      // per-alternative grouping check (`:slotted(:is(.s *, .t))`).
      // Both all-or-nothing checks above fail such a list (each member
      // fails the other's check), which fell back to the ordinary
      // anchor `&[id]` and demanded an ordinary id from slot content
      // that never carries one (a regression of R34-5, verified in
      // Chromium 131). The uniformly trailing-slotted case keeps its
      // `&[id-s]` — `nestingAnchorSlotted` above already decided that
      // — so this only fires when the list is not uniformly slotted
      // that way.
      if (!nestingAnchorSlotted && isParentBranchSlottedPerMember(rule)) {
        shouldInject = false
      }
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

  if (shouldInject) {
    // Round 33 / R33-4 (4824801923): a nesting anchor under a
    // slotted parent branch takes the slot id even though this call
    // itself runs with `slotted === false`.
    const idToAdd =
      slotted || nestingAnchorSlotted ? id + '-s' : id
    // Round 35 / R35-1 (4826409712): a `:not()` followed by a
    // combinator deferred the anchor, and nothing in the final
    // compound claimed it (a pseudo-only subject such as `:hover`
    // cannot — the generic anchor-taking only claims non-pseudo
    // nodes and `:is()` / `:where()`). Prepending would scope the
    // `:not()` compound (the ancestor), not the subject: the id
    // goes right after the last combinator instead, at the start
    // of the final compound. When the final compound DOES hold an
    // anchor-eligible node, the old prepend stays — the null node
    // there means the anchor was frozen, and moving the id could
    // mis-scope the subject.
    // Round 36 / R36-5 (4827227138): EXCEPT when the final compound
    // holds a node spliced in by a `:deep()` unwrap — then the
    // compound IS the deep target itself, and the id must NOT land
    // in it: a hovered child without the attribute would never
    // match (the R35-1 fallback could not tell the two apart, so
    // `:not(:deep(.foo)) > :deep(:hover)` compiled identically to
    // the plain `:not(:deep(.foo)) > :hover`, although the two mean
    // opposite things). Any deep-unwrapped node in the compound
    // disqualifies the fallback — an authored pseudo appended to
    // the same compound (`:deep(:hover):focus`) still qualifies
    // the same deep element — so the old prepend stays and the id
    // lands on the `:not()` compound (the parent), which is the
    // correct scope for the deep target's ancestor. The fallback
    // itself stays: it is correct for ordinary pseudo-only
    // subjects (R35-1).
    let injectAfter: selectorParser.Node | null = node
    if (!injectAfter && deferredNotAnchor) {
      let lastCombinatorIndex = -1
      selector.nodes.forEach((child, i) => {
        if (child.type === 'combinator') lastCombinatorIndex = i
      })
      if (lastCombinatorIndex >= 0) {
        const finalCompound = selector.nodes.slice(lastCombinatorIndex + 1)
        const finalCompoundHasAnchor = finalCompound.some(
          child =>
            (child.type !== 'pseudo' && child.type !== 'combinator') ||
            (child.type === 'pseudo' &&
              (child.value === ':is' || child.value === ':where')),
        )
        const finalCompoundIsDeepTarget = finalCompound.some(child =>
          deepUnwrappedNodes.has(child),
        )
        if (!finalCompoundHasAnchor && !finalCompoundIsDeepTarget) {
          injectAfter = selector.nodes[lastCombinatorIndex]
        }
      }
    }
    // Round 37 / R37-m5+m7 (4828174219 + 4828174209): a nesting
    // anchor whose slot argument's injection anchor is not the
    // subject stays bare — no `[id-s]` is injected onto the `&`
    // (it would land on the `*` descendant); the slot check lives
    // in the `:where()` qualifier instead, which carries the id on
    // the argument's anchor (`.s[data-v-test-s] *`).
    const bareSlotAnchor = nestingAnchorBareSlot
    let injectedAttr: selectorParser.Attribute | null = null
    if (!bareSlotAnchor) {
      injectedAttr = selectorParser.attribute({
        attribute: idToAdd,
        value: idToAdd,
        raws: {},
        quoteMark: `"`,
      })
      selector.insertAfter(
        // If node is null it means we need to inject [id] at the start
        // insertAfter can handle `null` here
        injectAfter as any,
        injectedAttr,
      )
    }
    // Round 36 / R36-1 (4827227084): restrict a per-branch nesting
    // anchor to its own branch — `&[id-s]:where(.u)` — so the `&`
    // expansion cannot leak into the sibling branch. The guard
    // (`node` is the inserted `&`) keeps this off every other
    // injection site: when the anchor block above did not run, the
    // node is not a nesting node and no qualifier belongs here.
    const anchorBranch = (rule as any).__nestingAnchorBranch as
      | BranchGroup
      | undefined
    if (anchorBranch && node && node.type === 'nesting') {
      const where = selectorParser.pseudo({ value: ':where' })
      selectorParser(selectors => {
        selectors.each(sel => {
          where.append(sel)
        })
      }).processSync(
        bareSlotAnchor
          ? (anchorBranch.anchorQualifier ?? anchorBranch.qualifier)
          : anchorBranch.qualifier,
      )
      selector.insertAfter(
        bareSlotAnchor ? (node as any) : injectedAttr,
        where,
      )
    }
  }

  // Round 22 / M1 (4819589994), layer 2: the `node` recursion above
  // rewrites only the ONE grouping pseudo the scope anchor lands on,
  // so the emitted outer selector keeps `:global()` in every other
  // group (`:is(.a,.g) :is(.b, :global(.h)) :is(.x, :global(.q))`) —
  // and a browser's forgiving `:is()` drops those alternatives, so the
  // outer selector can never match the `.h` / `.q` branches even when
  // the qualifier names them (`.a .h .x` and `.q` stayed black in
  // Chromium 131). Unwrap the global alternatives of every top-level
  // group the same way (whole-alternative replacement, as the
  // decl-only path does) — `:global()` is a compile-time pseudo and
  // must not reach the emitted selector. Nested-rule rules only: the
  // declaration-only path keeps its existing spelling.
  if (!hasNestedDeep && hasNestedStyleRule(rule)) {
    normalizeGlobalAlternatives(selector)
  }
}

function isSpaceCombinator(node: selectorParser.Node) {
  return node.type === 'combinator' && /^\s+$/.test(node.value)
}

// Whether ONE selector's `:slotted()` argument injects its id on a
// non-subject anchor (round 38 / R38-3, 4828844798) — e.g. `.s` in
// `:slotted(.s *)`, where the subject is the `*` descendant, or a
// grouping whose alternatives need the id per alternative (round 38
// / R38-8, 4828844815). A subject anchor (`.u` in `:slotted(.u)`,
// `.t` in `:slotted(.s .t)`) returns false.
function selectorHasNonSubjectSlotAnchor(selectorStr: string): boolean {
  let found = false
  selectorParser(selectors => {
    selectors.walkPseudos(pseudo => {
      if (
        pseudo.value !== ':slotted' &&
        pseudo.value !== '::v-slotted'
      ) {
        return
      }
      const arg = (pseudo as selectorParser.Pseudo).nodes?.[0]
      if (!arg) return
      // Round 38 / R38-8 (4828844815): when the slot argument's
      // injection anchor is a grouping pseudo, the last-compound
      // check below is blind to its alternatives — `:is()` sits in
      // the last compound, but for a descendant-tailed alternative
      // (`.s *`) an id after the grouping lands on the `*`
      // descendant, not on `.s`. Such a grouping needs the id per
      // alternative, so the anchor is non-subject.
      const anchor = slotInjectionAnchor(arg.nodes)
      if (
        anchor &&
        anchor.type === 'pseudo' &&
        ((anchor as selectorParser.Pseudo).value === ':is' ||
          (anchor as selectorParser.Pseudo).value === ':where') &&
        groupingNeedsPerAlternativeSlotId(
          anchor as selectorParser.Pseudo,
        )
      ) {
        found = true
      } else if (!slotArgumentAnchorInLastCompound(arg.nodes)) {
        found = true
      }
    })
  }).processSync(selectorStr)
  return found
}

// Whether any `:slotted()` in a branch group has an injection
// anchor that is NOT its subject — e.g. `.s` in `:slotted(.s *)`,
// where the subject is the `*` descendant (round 37 / R37-m5+m7,
// 4828174219 + 4828174209). A nesting anchor for such a branch must
// stay bare (`&`, no `[id-s]` — the id would land on the `*`), with
// the slot check carried in the `:where()` qualifier instead
// (`.s[data-v-test-s] *`). A subject anchor (`.u` in
// `:slotted(.u)`, `.t` in `:slotted(.s .t)`, the grouping pseudo in
// `:slotted(:is(...))`) keeps the old `&[id-s]` form.
function branchHasNonSubjectSlotAnchor(branch: BranchGroup): boolean {
  return branch.selectors.some(selectorHasNonSubjectSlotAnchor)
}

// Whether the subject element of one node list is slotted content on
// every match path — i.e. appending `[id-s]` to the end of the list
// lands on the slotted node (round 29 / residual, 4822399833
// follow-up). The last node must be a `:slotted()` pseudo, or a
// grouping pseudo (`:is()` / `:where()`) whose EVERY alternative ends
// with slot content; any other last node (`.g`, `::before`,
// `:not(...)`) means the appended id would scope the wrong element —
// or nothing at all.
// Round 34 / R34-5 (4825283376): a `:slotted()` argument whose
// injection anchor is a grouping that needs the slot id placed PER
// alternative (a descendant-tailed alternative such as `.s *`) also
// fails the check — one id appended at the end of the parent selector
// lands on `*` for that alternative, not on `.s`. The parent rule
// then carries the id per alternative on its own selector instead
// (the wrap is skipped — see `slottedBranchCarriedByWrapper` — and
// the nesting anchor stays bare, see
// `isParentBranchPerAlternativeSlotted`).
function compoundEndsWithSlot(
  nodes: readonly selectorParser.Node[],
): boolean {
  if (nodes.length === 0) return false
  const last = nodes[nodes.length - 1]
  if (
    last.type === 'pseudo' &&
    (last.value === ':slotted' || last.value === '::v-slotted')
  ) {
    // Round 30 / R30-3 (4822892870): the pseudo itself is last, but
    // the slot id lands on the argument's injection anchor — not
    // necessarily on the argument's last compound. `:slotted(.s *)`
    // injects on `.s`, while a `&[id-s]` wrapper appends the id at
    // the END of the parent selector, i.e. on the `*` — so the wrapper
    // cannot carry it and the wrap must be skipped (the declarations
    // stay on the parent rule, whose main selector carries the id).
    const arg = (last as selectorParser.Pseudo).nodes?.[0]
    if (!arg) return true
    // Round 34 / R34-5 (4825283376): the same holds when the anchor
    // is a grouping whose alternatives need the id per alternative —
    // the grouping itself sits in the last compound, but an id after
    // it lands on the element the grouping matches, which is the
    // descendant (`*`) for a descendant-tailed alternative.
    const anchor = slotInjectionAnchor(arg.nodes)
    if (
      anchor &&
      anchor.type === 'pseudo' &&
      ((anchor as selectorParser.Pseudo).value === ':is' ||
        (anchor as selectorParser.Pseudo).value === ':where') &&
      groupingNeedsPerAlternativeSlotId(anchor as selectorParser.Pseudo)
    ) {
      return false
    }
    return slotArgumentAnchorInLastCompound(arg.nodes)
  }
  if (
    last.type === 'pseudo' &&
    (last.value === ':is' || last.value === ':where') &&
    (last as selectorParser.Pseudo).nodes
  ) {
    return (last as selectorParser.Pseudo).nodes.every(alt =>
      compoundEndsWithSlot(alt.nodes),
    )
  }
  return false
}

// Whether a bare `&[id-s]` declaration wrapper can carry the slot id
// for every member of one slotted branch (round 29 / residual): the
// wrapper appends `[id-s]` to the END of the parent selector, so it
// only lands on the slotted node when the slot pseudo closes the
// member's last compound. A member such as `:slotted(.s) + .g` fails
// the check — the wrapper would scope `.g` instead — and the rule must
// not wrap at all (its declarations stay on the parent rule, whose
// main selector carries the slot id). Conservative: a member whose
// last compound holds no slot pseudo at all (e.g. the slot sits inside
// `:not()`, which the main rewrite never unwraps) also fails, so the
// wrap is skipped rather than risking a mis-scoped wrapper.
function slottedBranchCarriedByWrapper(branch: BranchGroup): boolean {
  return branch.selectors.every(selectorStr => {
    let carried = true
    selectorParser(selectors => {
      selectors.each(selector => {
        if (!compoundEndsWithSlot(selector.nodes)) {
          carried = false
        }
      })
    }).processSync(selectorStr)
    return carried
  })
}

// Whether the selector holds a `&` (nesting node) anywhere —
// including inside `:is()` / `:where()` / `:has()` / `:not()` — so its
// qualifier already resolved the nesting context through `&`
// substitution (round 16 / F3).
function selectorHasNestingNode(selectorStr: string): boolean {
  let found = false
  selectorParser(selectors => {
    selectors.walk(node => {
      if (node.type === 'nesting') found = true
    })
  }).processSync(selectorStr)
  return found
}

// Whether a branch qualifier can touch the nesting context at all
// (round 17 / M3, 4817906341): a selector holding `&` anywhere (the
// context is substituted for it), a leading combinator (the context
// is prepended, or `:scope` at the top level), or a global branch
// (the qualifier is resolved as a descendant of the context). Any
// other selector is returned untouched by resolveSelectorAgainstContext
// with or without a context, so passing null for it is exact — and
// keeps a rule deep under multi-member ancestors from ever building
// the context for a qualifier it never emits.
function qualifierNeedsContext(
  selectorStr: string,
  global: boolean,
): boolean {
  if (global) return true
  let needs = false
  selectorParser(selectors => {
    selectors.each(selector => {
      if (selector.at(0)?.type === 'combinator') needs = true
      selector.walk(node => {
        if (node.type === 'nesting') needs = true
      })
    })
  }).processSync(selectorStr)
  return needs
}

// Whether a selector's first node is a combinator (round 24 / m1,
// 4820300620): such a selector is already anchored against the
// nesting context by the first resolveSelectorAgainstContext pass, so
// a second descendant prefix would double the anchor.
function selectorStartsWithCombinator(selectorStr: string): boolean {
  let starts = false
  selectorParser(selectors => {
    selectors.each(selector => {
      if (selector.at(0)?.type === 'combinator') starts = true
    })
  }).processSync(selectorStr)
  return starts
}

// Expand a repeated `&` against a split parent's full list (round 24
// / m3, 4820300582): in `.a, .b :deep(.c) { & + & { ... } }` the split
// leaves each clone with only its own member, so `& + &` can never
// match a cross-branch pair (a scoped `.a` immediately followed by
// `.c` inside a scoped `.b`). Each `&` is replaced by one grouped
// `:is(&, <the other parent members>)` — the same grouping
// resolveSelectorAgainstContext uses for a context — and the normal
// rewrite then scopes each alternative on its own (`.a` keeps its
// scope id, the `:deep()` branch stays unscoped), splitting the mixed
// `:is()` per branch exactly as it already does for authored `:is()`
// groups. The `&` MUST stay inside the `:is()`: the rule is still
// nested under its clone, and native nesting desugars a selector with
// no `&` by prepending the parent as a descendant (`.a :is(...)`),
// which would break every pair — with `&` kept, the browser
// substitutes the parent clone's selector and the expansion reads as
// the flat `:is(.a, .b .c) + :is(.a, .b .c)`.
// Only top-level selectors with at least two `&` occurrences, every
// one a standalone compound, and the subject itself an `&`, expand:
// a single `&` needs no expansion (the clones together already cover
// every branch), and any node after the last `&` would steal the
// scope-id injection onto a node that may belong to the deep branch
// (e.g. `& + &.x` would scope `.x` under `.c`). A selector that does
// not expand keeps the current same-branch-only form.
function expandSplitParentAmpersands(
  rule: Rule,
  parentList: string[],
): void {
  let root: selectorParser.Root
  try {
    root = selectorParser().astSync(rule.selector)
  } catch {
    return
  }
  // The clone this rule is nested under carries its own member as its
  // selector; the other members are the rest of the parent list.
  const ownMember =
    rule.parent && rule.parent.type === 'rule'
      ? (rule.parent as Rule).selector
      : ''
  const ownIndex = parentList.indexOf(ownMember)
  const others =
    ownIndex >= 0
      ? parentList.filter((_, i) => i !== ownIndex)
      : parentList
  let template: selectorParser.Pseudo
  try {
    template = groupedContextPseudo(['&', ...others])
  } catch {
    return
  }
  let changed = false
  root.each(top => {
    const nestings: selectorParser.Nesting[] = []
    top.walk(node => {
      if (node.type === 'nesting') {
        nestings.push(node as selectorParser.Nesting)
      }
    })
    if (nestings.length < 2) return
    if (!nestings.every(n => n.parent === top)) return
    const last = top.at(top.length - 1)
    if (!last || last.type !== 'nesting') return
    for (const nesting of nestings) {
      const pseudo = template.clone()
      pseudo.spaces = { ...(nesting as any).spaces }
      nesting.replaceWith(pseudo)
    }
    changed = true
  })
  if (changed) rule.selector = root.toString()
}

// ---- Round 24 / m4 (4820300582 §2): keep the split parent list's max
// specificity on every branch ----
// Splitting `.a, .b :deep(.c)` per branch drops the parent list's max
// specificity from the ordinary clone's nested rules: native nesting
// reads the parent as `:is(.a, .b[data-v-test] .c)` — max (0,3,0) —
// so `> span` is (0,3,1) and beats `.a.x > span[data-v-test]`
// (0,3,1) by source order, but the clone only carries `.a` (0,1,0)
// and its nested rule lands at (0,2,1) and loses the cascade. The
// deficit (max parent − own parent − the scope ids the rewrite
// already injected along the chain) is padded back by duplicating a
// node the subject compound already carries — a scope attribute, a
// class, an id, or `:is(<type>)` — which adds exactly that node's
// specificity without changing what the selector matches (`.a.a` ≡
// `.a`, `[data-v-test][data-v-test]` ≡ `[data-v-test]`). Only rules
// that directly carry declarations are padded: their selector is what
// the browser matches for those declarations. A non-leaf rule's
// selector is pure ancestry — padding it would lift every descendant
// a second time on top of their own padding. Components with no
// repeatable node in the subject compound (e.g. a type-level deficit
// on a class-only subject, or a bare `:is()` subject as produced by
// the m3 expansion) are left unpadded; the deficit then stays a
// documented residual instead of an over-shoot.
type Specificity = [number, number, number]

function addSpecificity(a: Specificity, b: Specificity): Specificity {
  return [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
}

function maxSpecificity(a: Specificity, b: Specificity): Specificity {
  if (a[0] !== b[0]) return a[0] > b[0] ? a : b
  if (a[1] !== b[1]) return a[1] > b[1] ? a : b
  return a[2] >= b[2] ? a : b
}

function isPseudoElementValue(value: string): boolean {
  return (
    value.startsWith('::') ||
    value === ':before' ||
    value === ':after' ||
    value === ':first-line' ||
    value === ':first-letter'
  )
}

function specificityOfNode(node: selectorParser.Node): Specificity {
  switch (node.type) {
    case 'id':
      return [1, 0, 0]
    // Round 25 / M2 (4821025974): postcss-selector-parser types class
    // nodes as `'class'` (and its runtime type is `'class'` too) —
    // there is no `'className'` node type, so the old extra case never
    // matched and broke `pnpm check` (TS2678).
    case 'class':
    case 'attribute':
      return [0, 1, 0]
    case 'tag':
      return (node as selectorParser.Tag).value === '*'
        ? [0, 0, 0]
        : [0, 0, 1]
    case 'universal':
    case 'nesting':
    case 'combinator':
      return [0, 0, 0]
    case 'pseudo': {
      const pseudo = node as selectorParser.Pseudo
      const v = pseudo.value
      if (v === ':where') return [0, 0, 0]
      if (v === ':is' || v === ':not' || v === ':has') {
        // Round 25 / m1 (4821025978): sum the nodes of EACH argument
        // into a per-argument total, then take the max across
        // arguments — per CSS, the specificity of `:is(.x.y)` is the
        // specificity of its most specific COMPLEX selector, and a
        // complex selector sums its compounds. Maxing over individual
        // nodes across all arguments undercounted `:is(.x.y)` as one
        // class level instead of two, so the split-clone padding came
        // up one level short and a later equal-specificity rule won
        // a tie it should have lost.
        let m: Specificity = [0, 0, 0]
        pseudo.nodes.forEach(arg => {
          let s: Specificity = [0, 0, 0]
          arg.each(n => {
            s = addSpecificity(s, specificityOfNode(n))
          })
          m = maxSpecificity(m, s)
        })
        return m
      }
      // Round 26 / F1 (4821320946): the legacy `::v-deep` / `::v-slotted`
      // spellings are rewritten 1-for-1 into a scope attribute (the
      // same one class level `:deep` / `:slotted` inject), so they
      // count as a pseudo-class (0,1,0), NOT as a pseudo-element
      // (0,0,1) — the old count under-read every legacy-deep member
      // by one class level and padded its split clone one type level
      // short (spurious `> span:is(span)`).
      if (v === '::v-deep' || v === '::v-slotted') return [0, 1, 0]
      if (isPseudoElementValue(v)) return [0, 0, 1]
      // Any other pseudo-class (functional or not — including the
      // compile-time `:deep` / `:slotted` / `:global`, which never
      // reach the browser) counts one class level; its arguments are
      // not counted separately.
      return [0, 1, 0]
    }
    default:
      return [0, 0, 0]
  }
}

// Specificity of one selector string (max over a top-level list).
function specificityOfSelectorString(selectorStr: string): Specificity {
  let m: Specificity = [0, 0, 0]
  try {
    selectorParser(root => {
      root.each(sel => {
        let s: Specificity = [0, 0, 0]
        sel.each(n => {
          s = addSpecificity(s, specificityOfNode(n))
        })
        m = maxSpecificity(m, s)
      })
    }).processSync(selectorStr)
  } catch {
    return [0, 0, 0]
  }
  return m
}

// Specificity of an AUTHORED parent-list member as it will read AFTER
// the rewrite: each `:deep()` / `:slotted()` (with arguments) injects
// one scope id on the preceding compound (+1 class level), `:global()`
// injects nothing, and every other node keeps its authored
// specificity. Occurrences nested inside `:not()` or `:where()` are
// excluded: the `:not` early-return in rewriteSelector can leave them
// unrewritten, and `:where()` contributes zero specificity whatever its
// arguments, so counting them would over-estimate the max.
function rewrittenSpecificityOfMember(member: string): Specificity {
  const base = specificityOfSelectorString(member)
  // Round 25 / m4 (4821025984): `base` counts `:deep()` itself as
  // one pseudo-class level — which the injected scope id replaces
  // 1-for-1 — but never counts the pseudo's ARGUMENT (`.c.d` = two
  // class levels), so `.b :deep(.c.d)` read (0,3,0) instead of the
  // rewritten (0,4,0) and the split-clone padding came up one level
  // short. Each `:deep()` / `:slotted()` outside `:not()` now also
  // adds its argument's specificity (sum within each argument, max
  // across arguments — the same per-argument rule as round-25 m1).
  // Single-class arguments are unaffected: `.b :deep(.c)` still
  // totals (0,3,0), exactly as before.
  let extra: Specificity = [0, 0, 0]
  try {
    selectorParser(root => {
      root.walk(node => {
        if (node.type !== 'pseudo') return
        const pseudo = node as selectorParser.Pseudo
        const v = pseudo.value
        if (
          (v === ':deep' ||
            v === '::v-deep' ||
            v === ':slotted' ||
            v === '::v-slotted') &&
          pseudo.nodes.length > 0
        ) {
          // Round 25 / M2 (4821025974): `Node.parent` is typed as a
          // `Container`, not a `Node` — walk with the union type so
          // the reassignment type-checks.
          let p:
            | selectorParser.Node
            | selectorParser.Container<string, selectorParser.Node>
            | undefined = node.parent
          // Round 26 / F3 (4821320939): `:where()` contributes zero
          // specificity whatever its arguments, so a `:deep()` /
          // `:slotted()` nested inside it must not add its argument
          // either — same exclusion as `:not()` above. `:is()` /
          // `:has()` are NOT skipped: their specificity is the max of
          // their arguments, so a nested `:deep()` genuinely
          // contributes there.
          let inNotOrWhere = false
          while (p) {
            if (
              p.type === 'pseudo' &&
              ((p as selectorParser.Pseudo).value === ':not' ||
                (p as selectorParser.Pseudo).value === ':where')
            ) {
              inNotOrWhere = true
              break
            }
            p = p.parent
          }
          if (!inNotOrWhere) {
            let arg: Specificity = [0, 0, 0]
            pseudo.nodes.forEach(sel => {
              let s: Specificity = [0, 0, 0]
              sel.each(n => {
                s = addSpecificity(s, specificityOfNode(n))
              })
              arg = maxSpecificity(arg, s)
            })
            extra = addSpecificity(extra, arg)
          }
        }
      })
    }).processSync(member)
  } catch {
    return base
  }
  return addSpecificity(base, extra)
}

function stripScopeAttributes(selectorStr: string, id: string): string {
  return selectorStr.replace(
    new RegExp(`\\[${id}(?:-s)?(?:\\s*=\\s*"[^"]*")?\\]`, 'g'),
    '',
  )
}

// How much of a rewritten selector's specificity comes from scope ids
// the rewrite injected (their attribute text removed and the
// specificity re-measured — the diff is exact even across `:is()`
// max-semantics, since removing an id can only lower the max).
function scopeIdContribution(
  selectorStr: string,
  id: string,
): Specificity {
  const full = specificityOfSelectorString(selectorStr)
  const stripped = specificityOfSelectorString(
    stripScopeAttributes(selectorStr, id),
  )
  return [
    Math.max(0, full[0] - stripped[0]),
    Math.max(0, full[1] - stripped[1]),
    Math.max(0, full[2] - stripped[2]),
  ]
}

function subtractSpecificity(a: Specificity, b: Specificity): Specificity {
  return [
    Math.max(0, a[0] - b[0]),
    Math.max(0, a[1] - b[1]),
    Math.max(0, a[2] - b[2]),
  ]
}

// Pad one top-level selector's subject compound by `deficit`, by
// duplicating nodes the subject already carries (matching unchanged).
// Returns the new selector string, or the input unchanged when the
// subject cannot supply a component.
// Round 25 / M1 (4821025988): the scope attribute to duplicate is the
// caller's CURRENT scope id (`id`, or its `-s` slotted form) —
// hardcoding the test id here left the deficit unpadded for every
// real id, so the split clone lost a cascade it should have won.
function padSelectorSubject(
  selectorStr: string,
  deficit: Specificity,
  id: string,
): string {
  if (deficit[0] === 0 && deficit[1] === 0 && deficit[2] === 0) {
    return selectorStr
  }
  let root: selectorParser.Root
  try {
    root = selectorParser().astSync(selectorStr)
  } catch {
    return selectorStr
  }
  let changed = false
  root.each(top => {
    const nodes = (top as selectorParser.Selector).nodes
    let start = 0
    nodes.forEach((n, i) => {
      if (n.type === 'combinator') start = i + 1
    })
    const subject = nodes.slice(start)
    if (subject.length === 0) return
    // A bare grouping pseudo as the whole subject (`:is(...)`, as
    // produced by the m3 expansion) cannot be padded exactly:
    // duplicating it would add its whole max-specificity, not the
    // deficit. Leave it — it already carries the grouped max.
    if (
      subject.length === 1 &&
      subject[0].type === 'pseudo' &&
      ((subject[0] as selectorParser.Pseudo).value === ':is' ||
        (subject[0] as selectorParser.Pseudo).value === ':where')
    ) {
      return
    }
    const scopeAttr = subject.find(
      n =>
        n.type === 'attribute' &&
        ((n as selectorParser.Attribute).attribute === id ||
          (n as selectorParser.Attribute).attribute === `${id}-s`),
    ) as selectorParser.Attribute | undefined
    const classNode = subject.find(n => n.type === 'class') as
      | selectorParser.ClassName
      | undefined
    const idNode = subject.find(
      n => n.type === 'id',
    ) as selectorParser.Identifier | undefined
    const tagNode = subject.find(
      n =>
        n.type === 'tag' &&
        (n as selectorParser.Tag).value !== '*',
    ) as selectorParser.Tag | undefined
    let [a, b, c] = deficit
    // Class level: duplicate a scope attribute first, else a class,
    // else an id (any repeated node in the same compound matches
    // exactly what the single node matches).
    while (b > 0) {
      const target = scopeAttr ?? classNode ?? idNode
      if (!target) break
      top.insertAfter(target, (target as any).clone())
      b -= 1
      changed = true
    }
    // Id level: duplicate an id node.
    while (a > 0) {
      if (!idNode) break
      top.insertAfter(idNode, (idNode as any).clone())
      a -= 1
      changed = true
    }
    // Type level: append `:is(<type>)` after the type node — a type
    // node cannot be duplicated in one compound, but `:is(<type>)`
    // adds exactly one type level and matches the same elements.
    while (c > 0) {
      if (!tagNode) break
      let isPseudo: selectorParser.Pseudo
      try {
        isPseudo = selectorParser().astSync(`:is(${(tagNode as selectorParser.Tag).value})`)
          .nodes[0].nodes[0] as selectorParser.Pseudo
      } catch {
        break
      }
      top.insertAfter(tagNode, isPseudo)
      c -= 1
      changed = true
    }
  })
  return changed ? root.toString() : selectorStr
}

// Whether a child of a rule belongs to a declaration run in the split
// pass below (round 33 / R33-6, 4824801950): a declaration or comment,
// or a conditional at-rule whose contents are (transitively) only
// declarations/comments. The round-32 check looked one level deep, so
// `@media { @supports { color:red } }` failed it (its immediate child
// is an at-rule) and the declaration stayed on the unpadded selector
// and lost to blue. A group holding an actual nested style rule at
// any depth is NOT declaration-only — it stays on the unpadded path.
function isDeclRunNode(node: ChildNode): boolean {
  if (node.type === 'decl' || node.type === 'comment') return true
  if (node.type !== 'atrule') return false
  return [...(node.nodes ?? [])].every(
    n => n.type === 'comment' || isDeclRunNode(n),
  )
}

// Split a conditional at-rule's contents at declaration-run
// boundaries (round 33 / R33-5, 4824801935): `@media all { color:red;
// > span {} }` becomes `@media all { color:red }` +
// `@media all { > span {} }`, so the declaration run can join the
// padded sibling while the nested style rule stays on the unpadded
// one — each run keeping its condition and source order. Nested
// conditionals are split first, so a mixed group inside `@supports`
// splits the outer `@media` too, and a declaration-only nested group
// (round 33 / R33-6) classifies as one declaration run via
// `isDeclRunNode` instead of being split. Returns the at-rules that
// replace the original, in order — a single element when the group
// is already one run (the original node, with its children replaced
// by the recursively split expansion when one happened).
function splitConditionalAtRule(atRule: AtRule): AtRule[] {
  const children = [...(atRule.nodes ?? [])]
  // Recursively split nested conditional children first.
  const expanded: ChildNode[] = []
  for (const child of children) {
    if (child.type === 'atrule') expanded.push(...splitConditionalAtRule(child))
    else expanded.push(child)
  }
  // Segment into runs — comments join the run around them, exactly
  // like the rule-level segmentation below.
  type RunSegment = { decl: boolean; nodes: ChildNode[] }
  const segments: RunSegment[] = []
  let prevKind: boolean | null = null
  for (const child of expanded) {
    let isDecl: boolean
    if (child.type === 'comment') {
      isDecl = prevKind ?? false
    } else {
      isDecl = isDeclRunNode(child)
    }
    if (child.type !== 'comment') prevKind = isDecl
    const last = segments[segments.length - 1]
    if (last && last.decl === isDecl) last.nodes.push(child)
    else segments.push({ decl: isDecl, nodes: [child] })
  }
  const expandedChanged =
    expanded.length !== children.length ||
    expanded.some((node, i) => node !== children[i])
  // Round 34 / R34-6 (4825283354): an UNNAMED `@layer` is returned
  // whole — never segmented. Every anonymous `@layer` block is a
  // separate cascade layer, so splitting a mixed layer (declarations
  // + nested rules) into two blocks moves its declarations into a
  // later layer that wins regardless of specificity (verified in
  // Chromium 131: `#g1` went red where one layer gives blue). The
  // guard sits here so every call path is covered, including the
  // recursion into a `@media` / `@supports` that holds the layer.
  // Nested conditionals INSIDE the layer are still split by the
  // recursion above (they create no layer), only the layer itself is
  // never segmented. A NAMED layer keeps the old behaviour: blocks
  // sharing one name are one layer, so splitting them is harmless.
  // Residual (review-flagged, no verified design yet): declarations
  // held inside the intact layer keep the unpadded selector — the
  // layer classifies as retained content — because padding them would
  // mean moving them out of the layer (changing their layer) or
  // duplicating the `@layer` block (creating a new layer). Inside one
  // layer the internal specificity order is preserved as authored,
  // which is what the native single-layer ground truth shows.
  if (atRule.name === 'layer' && !(atRule.params ?? '').trim()) {
    if (expandedChanged) {
      atRule.removeAll()
      for (const node of expanded) atRule.append(node)
    }
    return [atRule]
  }
  if (segments.length <= 1) {
    if (expandedChanged) {
      atRule.removeAll()
      for (const node of expanded) atRule.append(node)
    }
    return [atRule]
  }
  return segments.map(segment => {
    const clone = atRule.clone()
    clone.removeAll()
    for (const node of segment.nodes) clone.append(node)
    return clone
  })
}

// Whether a rule holds a declaration directly or inside a nested
// conditional group (round 34 / R34-7, 4825283345): the guard in
// `padSplitCloneSpecificity` used to look only at direct children, so
// a rule whose only declarations sit inside `@media` / `@supports`
// returned before the split — the media red stayed on the unpadded
// selector and lost to blue (verified in Chromium 131). The scan
// descends into at-rules (conditional groups) but NOT into child
// style rules: their declarations belong to the child's own selector
// and must not trigger padding this rule. (A `@layer` holding
// declarations also counts — the layer itself is never segmented by
// the round-34 R34-6 guard, so reaching the split with only a layer
// leaves the single retained segment on the unpadded selector,
// unchanged.)
function ruleHasDeclaration(rule: Rule): boolean {
  const scan = (nodes: readonly ChildNode[] | undefined): boolean => {
    if (!nodes) return false
    for (const node of nodes) {
      if (node.type === 'decl') return true
      if (node.type === 'atrule') {
        if (scan((node as AtRule).nodes)) return true
      }
    }
    return false
  }
  return scan(rule.nodes)
}

function padSplitCloneSpecificity(id: string, rule: Rule): void {
  // Only rules that carry declarations — directly, or inside a nested
  // conditional group (round 34 / R34-7, 4825283345, see
  // `ruleHasDeclaration` below): their selector is what the browser
  // matches for those declarations. A rule with nested style rules is
  // pure ancestry for its descendants (its declarations, if any, live
  // in generated `&` wrappers, which are padded on their own turn) —
  // padding it would lift every descendant a second time.
  // Round 30 / R30-1 (4822892841): EXCEPT when the wrap was skipped
  // (`__slotWrapSkipped`: a single slotted branch the wrapper cannot
  // carry, e.g. `:slotted(.s) + .g`) — then the declarations STAY on
  // the parent rule, whose own selector is what the browser matches
  // for them, so it needs the same split-list compensation as a
  // declaration-only rule (`.g` -> `.g.g` on the `.a` branch,
  // flattened (0,5,0), tying the `:global` blue). The nested rules
  // themselves are not padded on their own turn — their deficit stays
  // 0, the chain's scope ids already pay it — so the compensation
  // lands on the parent rule only and the nested `span` keeps its own
  // selector text.
  if (!ruleHasDeclaration(rule)) return
  if (hasNestedStyleRule(rule) && !(rule as any).__slotWrapSkipped)
    return
  // Collect the ancestor chain; every enclosing split clone adds its
  // own deficit (max parent − own parent), and the scope ids of the
  // chain rules between the clones and this rule already pay toward
  // the max. Ancestors above the outermost split clone are shared by
  // every branch, so they cancel out and are not counted.
  const ancestors: Rule[] = []
  let cur: any = rule.parent
  while (cur) {
    if (cur.type === 'rule') ancestors.push(cur as Rule)
    cur = cur.parent
  }
  const cloneIndexes = ancestors
    .map((r, i) => ((r as any).__splitParentList ? i : -1))
    .filter(i => i >= 0)
  // Round 38 / R38-6 + R38-7 (4828844773, one root): a
  // declaration-only split clone that carries its own
  // `__splitParentList` (a `makeBranch` clone from the layer
  // splitter — `flushRun` / `appendLayerKids` — or a whole-subtree
  // split clone) loses the full-list compensation when it has no
  // split-clone ANCESTOR: the early return below used to drop it,
  // so `.a[data-v-test]` (0,2,0) stayed unpadded against a (0,3,0)
  // blue (verified in Chromium 131). Its own selector is what the
  // browser matches for its declarations, so it needs the same
  // deficit against its own list: maxParent(selfList) − own. No
  // chainContrib reduction for this part: the rule's own scope id
  // is already inside `own`. Excluded: rules with nested style
  // rules — their declarations live in `&` wrappers padded on
  // their own turn — including `__slotWrapSkipped`, whose R31-3
  // split already padded its declaration segments (adding it here
  // would over-pad).
  let selfDeficit: Specificity = [0, 0, 0]
  if (
    (rule as any).__splitParentList &&
    !hasNestedStyleRule(rule) &&
    !(rule as any).__slotWrapSkipped
  ) {
    const members = (rule as any).__splitParentList as string[]
    let maxParent: Specificity = [0, 0, 0]
    for (const m of members) {
      maxParent = maxSpecificity(maxParent, rewrittenSpecificityOfMember(m))
    }
    selfDeficit = subtractSpecificity(
      maxParent,
      specificityOfSelectorString(rule.selector),
    )
  }
  if (
    cloneIndexes.length === 0 &&
    selfDeficit[0] === 0 &&
    selfDeficit[1] === 0 &&
    selfDeficit[2] === 0
  )
    return
  const outermost = cloneIndexes[cloneIndexes.length - 1]
  let deficit: Specificity = [0, 0, 0]
  for (const i of cloneIndexes) {
    const clone = ancestors[i]
    const members = (clone as any).__splitParentList as string[]
    let maxParent: Specificity = [0, 0, 0]
    for (const m of members) {
      maxParent = maxSpecificity(maxParent, rewrittenSpecificityOfMember(m))
    }
    const own = specificityOfSelectorString(clone.selector)
    deficit = addSpecificity(deficit, subtractSpecificity(maxParent, own))
  }
  if (cloneIndexes.length > 0) {
    let chainContrib: Specificity = [0, 0, 0]
    for (let i = 0; i < outermost; i++) {
      const r = ancestors[i]
      if ((r as any).__splitParentList) continue
      chainContrib = addSpecificity(
        chainContrib,
        scopeIdContribution(r.selector, id),
      )
    }
    chainContrib = addSpecificity(
      chainContrib,
      scopeIdContribution(rule.selector, id),
    )
    deficit = subtractSpecificity(deficit, chainContrib)
  }
  // The self part is added AFTER the chainContrib reduction: the
  // rule's own scope id already sits inside `own` above, so it
  // must not be subtracted a second time.
  deficit = addSpecificity(deficit, selfDeficit)
  if (deficit[0] === 0 && deficit[1] === 0 && deficit[2] === 0) return
  // Pad each top-level selector of this rule by the same deficit.
  let root: selectorParser.Root
  try {
    root = selectorParser().astSync(rule.selector)
  } catch {
    return
  }
  let changed = false
  const tops: string[] = []
  root.each(top => {
    const padded = padSelectorSubject(top.toString(), deficit, id)
    if (padded !== top.toString()) changed = true
    tops.push(padded)
  })
  if (!changed) return
  // Round 31 / R31-3 (4823256104): when this rule still has nested
  // style rules, its selector is ALSO the nesting anchor for its
  // children — padding it in place lifts every flattened descendant
  // by the same deficit (the nested `span` went (0,5,1) -> (0,6,1)
  // and flipped past the appended blue, verified in Chromium 131),
  // although the child's own deficit is 0. Split instead: a
  // declaration-only clone carries the padded selector — exactly the
  // declaration-only shape — while the original rule keeps the
  // unpadded selector as the anchor for its children. The clone is
  // placed before the rule when the declarations precede the first
  // nested rule, else after it, so the declarations keep their
  // source order against the nested rules. (Reaching here with
  // nested rules implies `__slotWrapSkipped` — the early return
  // above lets only that case through.) The clone is already fully
  // rewritten, so the walker must not process it again:
  // `__padSplitDecl` is a plain property on the node, read in
  // processRule's early return — the processedRules WeakSet cannot
  // recognise the fresh proxies the walker hands out, cf. round 24.
  // Round 32 / R32-3 (4823962960): the single clone below is
  // replaced by one clone per declaration run — see the segmentation
  // in the split branch (an interleaved run can no longer keep both
  // positions as one sibling, so each run gets its own sibling).
  if (hasNestedStyleRule(rule)) {
    // Round 32 / R32-3 (4823962960): a single clone holding EVERY
    // declaration cannot keep their positions against the nested
    // rules — a run interleaved with nested rules (green before,
    // red after the blue rule) was moved wholesale to the first
    // run's side, so the padded red (0,5,0) lost to blue (0,5,0)
    // on source order (verified in Chromium 131). Segment the
    // children into runs instead: each run of consecutive
    // declaration-like children gets its own padded declaration-only
    // sibling, and each run of retained content (nested style rules
    // and the conditional at-rules that hold them) stays on its own
    // unpadded sibling, so every run keeps its source order. The
    // first segment reuses the rule node itself (it is the node the
    // walker is visiting — replacing it would strand the
    // traversal); later segments are clones inserted after it, in
    // order. Every clone is already fully rewritten, so the walker
    // must not process it again — the same `__padSplitDecl` flag
    // the single-clone split used (its name is historical now:
    // retained-content siblings are skipped for the same reason —
    // a second rewrite would inject a duplicate id). postcss
    // clone() rebuilds every array as child nodes, so array-valued
    // custom props do not survive it (they come back as empty
    // strings) — the split-parent list the deficit pass reads from
    // ancestors is restored explicitly below. (String/boolean
    // props — `__authoredSelector`, `__deep`,
    // `__slotWrapSkipped` — copy intact, so descendants of a
    // retained sibling still resolve their nesting context
    // against the original authored selector.)
    const siblings: ChildNode[] = []
    // Round 33 / R33-5 + R33-6 (4824801935, 4824801950): a conditional
    // holding a mix of declarations and nested style rules is first
    // split into one at-rule per declaration run (see
    // `splitConditionalAtRule`), so each run segments — and is padded
    // — on its own instead of dragging its declarations onto the
    // unpadded sibling. A declaration-only nested group classifies
    // as one run via `isDeclRunNode`.
    for (const child of rule.nodes ?? []) {
      if (child.type === 'atrule') siblings.push(...splitConditionalAtRule(child))
      else siblings.push(child)
    }
    type Segment = { decl: boolean; nodes: ChildNode[] }
    const segments: Segment[] = []
    // A comment joins the run around it (it never starts one):
    // it takes the previous classified child's kind, or retained
    // when it comes first.
    let prevKind: boolean | null = null
    for (const child of siblings) {
      let isDecl: boolean
      if (child.type === 'comment') {
        isDecl = prevKind ?? false
      } else {
        // Round 32 / R32-4 (4823962974): a conditional at-rule
        // holding only declarations (`@media` / `@supports` / ...)
        // also belongs to the declaration run — its declarations
        // are matched by this rule's selector, so they need the
        // padded selector like a plain declaration. A conditional
        // holding nested style rules stays retained content (its
        // children need the unpadded nesting anchor). Round 33 /
        // R33-6: the check is recursive (see `isDeclRunNode`), so a
        // declaration-only NESTED conditional counts too.
        isDecl = isDeclRunNode(child)
      }
      if (child.type !== 'comment') prevKind = isDecl
      const last = segments[segments.length - 1]
      if (last && last.decl === isDecl) last.nodes.push(child)
      else segments.push({ decl: isDecl, nodes: [child] })
    }
    let prev: Rule = rule
    // Round 32 / R32-3 (4823962960): a retained sibling cloned AFTER
    // a padded declaration segment would inherit the padded selector
    // from `rule.clone()` — `rule.selector` was already rewritten to
    // `tops` by the first segment. A retained segment is the nesting
    // anchor for its children, so it must keep the ORIGINAL
    // (unpadded) selector — restore it explicitly below.
    const originalSelector = rule.selector
    segments.forEach((segment, index) => {
      const target = index === 0 ? rule : rule.clone()
      if (index > 0) {
        if ((rule as any).__splitParentList) {
          ;(target as any).__splitParentList = [
            ...((rule as any).__splitParentList as string[]),
          ]
        }
        ;(target as any).__padSplitDecl = true
        prev.after(target)
        prev = target
      }
      for (const child of [...(target.nodes ?? [])]) {
        if (!segment.nodes.includes(child)) target.removeChild(child)
      }
      for (const child of segment.nodes) {
        if (child.parent !== target) target.append(child)
      }
      if (segment.decl) {
        target.selector = tops.join(', ')
        ;(target as any).__padSplitDecl = true
      } else {
        target.selector = originalSelector
      }
    })
    return
  }
  rule.selector = tops.join(', ')
}

// Whether any selector in the list holds a real pseudo-element
// (round 16 / F5, 4817466856): `::before` / `::after` / `::selection`
// / ... at any depth, plus the legacy single-colon spellings
// (`:before`, `:after`, `:first-line`, `:first-letter`). Vue's own
// `::v-deep` / `::v-slotted` / `::v-global` are compile-time pseudos,
// not pseudo-elements, and are excluded — they are rewritten away
// before the output selector exists. A `&[data-v-test]` wrapper
// re-expands to the parent list and appends the id AFTER a trailing
// pseudo-element, which is invalid, so rules matching here keep their
// declarations on the parent rule instead of being wrapped.
function selectorListHasPseudoElement(selectorListStr: string): boolean {
  const legacyPseudoElements = new Set([
    ':before',
    ':after',
    ':first-line',
    ':first-letter',
  ])
  const vueScopePseudos = new Set([
    '::v-deep',
    '::v-slotted',
    '::v-global',
  ])
  let found = false
  selectorParser(selectors => {
    selectors.walkPseudos(pseudo => {
      if (vueScopePseudos.has(pseudo.value)) return
      if (
        pseudo.value.startsWith('::') ||
        legacyPseudoElements.has(pseudo.value)
      ) {
        found = true
      }
    })
  }).processSync(selectorListStr)
  return found
}

// Whether a branch selector has a `:global()` / `::v-global()` pseudo
// as a DIRECT child (round 15 / m1). Such a pseudo replaces the WHOLE
// selector with its inner selector in stripScopePseudos, mirroring the
// main rewrite — so the branch's qualifier names a global element and
// its wrapper must carry no scope id. A `:global()` nested inside
// `:is()` / `:where()` / `:has()` / `:not()` is unwrapped in place
// instead and does NOT count.
function hasTopLevelGlobal(selectorStr: string): boolean {
  const root = selectorParser().astSync(selectorStr)
  return root.nodes[0].nodes.some(
    node =>
      node.type === 'pseudo' &&
      (node.value === ':global' || node.value === '::v-global'),
  )
}

// One expanded branch alternative: a selector string plus its own
// scope policy (round 15 / m3).
type BranchEntry = {
  selector: string
  slotted: boolean
  global: boolean
}

// Expand one top-level selector into per-alternative entries (round 15 /
// m3, 4817303704): a top-level `:is()` / `:where()` lists ALTERNATIVES,
// and each alternative has its own slot policy — in
// `:where(.a, :slotted(.b))` the `.a` alternative belongs to the plain
// group and the `.b` alternative to the slot group; assigning the whole
// functional selector to one policy made `.a` demand `[data-v-test-s]`.
// `:has()` / `:not()` are NOT expanded — their contents are conditions,
// not alternatives — so the recursive `isSlottedSelector` check is kept
// for them. A selector without a top-level grouping pseudo yields one
// entry. An alternative may itself hold a top-level grouping pseudo
// (nested `:is()` / `:where()`), so expansion recurses to a fixpoint.
// Round 16 / F1 (4817466860): a `:global()` inside an alternative is
// unwrapped there (see splitTopLevelGlobal) and the global flag is
// threaded through the recursion, so conditions outside the grouping
// pseudo (`:hover` in `:is(.a, :global(.b)):hover`) survive in the
// branch instead of being dropped by stripScopePseudos' whole-selector
// replacement on the expanded branch.
function expandTopLevelAlternatives(selectorStr: string): BranchEntry[] {
  const root = selectorParser().astSync(selectorStr)
  return expandSelectorAlternatives(root.nodes[0], false)
}

// Uniform branch policy of one selector's `:is()` / `:where()`
// expansion (round 16 / F6, body-only perf): expanding N grouping
// pseudos enumerates the cartesian product of their alternatives —
// 2^18 combinations for 18 `:is(.a, .b)` groups — even when every
// alternative shares one scope policy, in which case all branches
// collapse into a single group and the enumeration is pure waste (the
// 18-group case OOMed the heap at ~2 GB; the 12-group mixed case
// wrote a 174 KB qualifier). When every alternative of every grouping
// pseudo has the same policy, the selector needs no expansion at all:
// the unexpanded selector in a `:where()` qualifier matches exactly
// the union of its expanded combinations, and `stripScopePseudos`
// already unwraps scope pseudos inside `:is()` / `:where()`.
// Returns the uniform policy, or null when the alternatives genuinely
// differ (expansion still runs there). Policy combination is OR-like:
// a branch is global when any chosen alternative is global, slotted
// when any chosen alternative is slotted and none is global — so one
// all-global / all-slotted pseudo fixes the whole selector's policy,
// while one differing alternative makes it mixed.
// Policy of one `:is()` / `:where()` alternative (round 16 / F6):
// 'global' when it holds a top-level `:global()` (unwrapped in place
// by splitTopLevelGlobal — the rest of the alternative is discarded,
// exactly as stripScopePseudos would discard it), else the uniform
// policy of the alternative itself, or null when the alternative is
// internally mixed.
function alternativePolicy(
  alternative: selectorParser.Selector,
): 'plain' | 'slotted' | 'global' | null {
  const { global: altGlobal } = splitTopLevelGlobal(alternative.clone())
  return altGlobal ? 'global' : uniformBranchPolicy(alternative, false)
}

// Uniform policy of one grouping pseudo's alternatives, or null when
// they differ (round 16 / F6). A pseudo whose alternatives all share
// one policy never needs expanding on its own account.
function groupingPseudoPolicy(
  pseudo: selectorParser.Pseudo,
): 'plain' | 'slotted' | 'global' | null {
  let policy: 'plain' | 'slotted' | 'global' | null = null
  for (const alternative of pseudo.nodes) {
    const altPolicy = alternativePolicy(alternative)
    if (altPolicy === null) return null
    if (policy === null) policy = altPolicy
    else if (policy !== altPolicy) return null
  }
  return policy ?? 'plain'
}

function uniformBranchPolicy(
  selector: selectorParser.Selector,
  globalFromAlternative: boolean,
): 'plain' | 'slotted' | 'global' | null {
  // The scope id attaches to the SUBJECT compound (the nodes after the
  // last top-level combinator), so only a `:global()` there — or a
  // global alternative chosen in the subject, threaded by
  // expandSelectorAlternatives — globalises the branch. A `:global()`
  // NESTED inside `:is()` / `:where()` in an ANCESTOR compound leaves
  // the subject scoped: `:is(:global(.g)) .a` is `.g .a[data-v-test]`,
  // and the merge base scopes exactly that. (Round 20 / M1,
  // 4818821313.) A DIRECT-child `:global()` is different — it
  // replaces the whole selector (see the round-21 / m1 note below),
  // so `:global(.g) .a` is just `.g`, not `.g .a[data-v-test]`.
  let lastCombinatorAt = -1
  for (let i = 0; i < selector.nodes.length; i++) {
    if (selector.nodes[i].type === 'combinator') lastCombinatorAt = i
  }
  // Round 21 / m1 (4819179597): a top-level `:global()` ANYWHERE in
  // the selector replaces the WHOLE selector with its inner selector
  // in stripScopePseudos (and in the main rewrite's
  // `selector.replaceWith(n.nodes[0])`), so the branch names a global
  // element whatever follows it — `:global(.g) .tail` is just `.g`,
  // and the wrapper must carry no scope id. The old subject-only
  // check classified the branch plain (`.tail` is plain) and the id
  // meant for `.tail` landed on the global `.g`. The subject-only
  // check stays for global alternatives inside `:is()` / `:where()`,
  // where no whole-selector replacement happens.
  if (
    globalFromAlternative ||
    selector.nodes.some(
      node =>
        node.type === 'pseudo' &&
        (node.value === ':global' || node.value === '::v-global'),
    )
  ) {
    return 'global'
  }
  let fixedSlotted = false
  let allSlottedPseudo = false
  let anyGlobalAlt = false
  let anySlottedAlt = false
  // Round 20 / M1 (4818821313): the branch policy is fixed by the
  // SUBJECT compound (the nodes after the last top-level combinator)
  // — the scope id attaches there, and a `:where()` qualifier matches
  // the union of the factored combinations, so ancestor groups may
  // stay factored in a global entry. One all-global ANCESTOR group
  // must not globalise a plain/slotted subject: `:is(:global(.g)) .a`
  // is a scoped `.a` under a global `.g`, and the merge base scopes
  // exactly that (`&[data-v-test]`). 'global' is therefore returned
  // only when the subject compound itself is uniformly global — every
  // grouping pseudo in it all-global. (The report's literal "every
  // group all-global" is insufficient on its own: the stripped
  // recursion then still classified the `.a` / `.b` branches global
  // through the threaded `globalFromAlternative` flag, and all three
  // entries collapsed into the one global branch. The threading is
  // fixed in expandSelectorAlternatives below — the flag is threaded
  // only for a global alternative chosen in the subject — so the
  // subject-compound rule above is now sufficient.)
  // Round 21 / M1 (4819179600) + M2 (4819179610): a UNIFORM group
  // (every alternative sharing one policy) holds no choice at all, so
  // it must not force expansion. Only a MIXED group holding a global
  // / slotted alternative keeps `anyGlobalAlt` / `anySlottedAlt`
  // set — a uniform all-global ANCESTOR group (`:is(:global(.g),
  // :global(.h))`, M2) leaves the subject policy untouched and stays
  // factored, and a uniform all-global SUBJECT group fixes the policy
  // to 'global' even beside uniform plain groups (M1: one required
  // global group + 18 plain groups in one compound — the matched
  // element IS `.g`, so expanding the 18 plain groups was pure waste,
  // 2^18 combinations, then a stack overflow).
  // [node index, uniform policy of the grouping pseudo, or null when mixed]
  const groupingPseudos: [
    number,
    'plain' | 'slotted' | 'global' | null,
  ][] = []
  for (let i = 0; i < selector.nodes.length; i++) {
    const node = selector.nodes[i]
    if (node.type === 'combinator') {
      continue
    }
    if (
      node.type === 'pseudo' &&
      (node.value === ':is' || node.value === ':where') &&
      (node as selectorParser.Pseudo).nodes &&
      (node as selectorParser.Pseudo).nodes.length > 0 &&
      !(node as any).__rewrapped
    ) {
      const pseudo = node as selectorParser.Pseudo
      // Round 22 / m2 (4819589986): evaluate each alternative ONCE.
      // groupingPseudoPolicy(pseudo) evaluated every alternative, and
      // the mixed-group loop below re-evaluated the same alternatives
      // — each alternative can itself be a grouping pseudo, so the
      // duplicate call repeated at every nesting level (~2^depth:
      // depth-14 took ~18–44 dtk). Derive the group policy and the
      // global/slotted flags from the single pass; a null alternative
      // still returns null, exactly as before.
      const altPolicies = pseudo.nodes.map(alternative =>
        alternativePolicy(alternative),
      )
      if (altPolicies.includes(null)) return null
      const policy = altPolicies.every(p => p === altPolicies[0])
        ? altPolicies[0]
        : null
      if (policy === null) {
        for (const altPolicy of altPolicies) {
          if (altPolicy === 'global') anyGlobalAlt = true
          if (altPolicy === 'slotted') anySlottedAlt = true
        }
      } else if (policy === 'slotted') {
        allSlottedPseudo = true
      }
      groupingPseudos.push([i, policy])
    } else if (isSlottedSelector(node)) {
      fixedSlotted = true
    }
  }
  // The subject compound's grouping pseudos are those after the last
  // top-level combinator.
  const subjectGroups = groupingPseudos.filter(
    ([idx]) => idx > lastCombinatorAt,
  )
  if (
    subjectGroups.length > 0 &&
    subjectGroups.every(([, policy]) => policy !== null) &&
    subjectGroups.some(([, policy]) => policy === 'global')
  ) {
    return 'global'
  }
  if (anyGlobalAlt) return null
  if (fixedSlotted || allSlottedPseudo) return 'slotted'
  if (anySlottedAlt) return null
  return 'plain'
}

// Whether a grouping pseudo holds a global alternative (round 17 / M1,
// 4817906325): expanding it first resolves the global choice before any
// slot enumeration — its global branch collapses the rest via the fast
// path, and its non-global branch can no longer select global.
function pseudoHasGlobalAlternative(
  pseudo: selectorParser.Pseudo,
): boolean {
  for (const alternative of pseudo.nodes) {
    if (alternativePolicy(alternative) === 'global') return true
  }
  return false
}

// Whether one `:is()` / `:where()` alternative can actually select the
// global policy (round 18 / Major, 4818389785): a top-level `:global()`
// (unwrapped in place by splitTopLevelGlobal), or a nested grouping
// pseudo holding an alternative that can. A mixed alternative such as
// `:is(.x, :slotted(.y))` holds no global choice at any depth —
// treating its null policy as global-capable blocked the round-17 / M1
// fast path for every nested slot-only group and left the expansion
// exponential (3^n for n nested `:is(:is(.x, :slotted(.y)), :slotted(.z))`
// groups). Recursion descends into `:is()` / `:where()` only, matching
// uniformBranchPolicy — a `:global()` inside `:has()` / `:not()` is a
// condition on descendants, not a global choice of the subject.
function alternativeCanSelectGlobal(
  alternative: selectorParser.Selector,
): boolean {
  if (splitTopLevelGlobal(alternative.clone()).global) return true
  let can = false
  alternative.each(node => {
    if (
      node.type === 'pseudo' &&
      (node.value === ':is' || node.value === ':where') &&
      (node as selectorParser.Pseudo).nodes
    ) {
      for (const inner of (node as selectorParser.Pseudo).nodes) {
        if (alternativeCanSelectGlobal(inner)) {
          can = true
          return false
        }
      }
    }
  })
  return can
}

// Whether the selector can still select the global policy (round 17 /
// M1): a top-level `:global()` node, or any top-level grouping pseudo
// holding a global alternative. A null alternative policy is
// conservatively treated as global-capable (a nested global may hide
// inside a mixed alternative). When false, a slotted choice fixes the
// branch policy — OR-like, slotted beats plain and only global could
// still override it — so the branch keeps its remaining groups factored
// instead of enumerating their combinations.
function canSelectGlobal(selector: selectorParser.Selector): boolean {
  let can = false
  selector.each(node => {
    if (
      node.type === 'pseudo' &&
      (node.value === ':global' || node.value === '::v-global')
    ) {
      can = true
      return false
    }
    if (
      node.type === 'pseudo' &&
      (node.value === ':is' || node.value === ':where') &&
      (node as selectorParser.Pseudo).nodes
    ) {
      for (const alternative of (node as selectorParser.Pseudo).nodes) {
        // Round 18 / Major (4818389785): do NOT treat a null policy as
        // global-capable — recurse and check whether a global choice
        // actually exists at any depth (a nested slot-only group such
        // as `:is(.x, :slotted(.y))` has none). A real nested global
        // (`:is(.x, :global(.g))`) still returns true here.
        if (alternativeCanSelectGlobal(alternative)) {
          can = true
          return false
        }
      }
    }
  })
  return can
}

// Splice replacement nodes in place of the grouping pseudo at `index`
// in a clone of `selector` (round 16 / F2 + round 18 / Minor: a complex
// alternative behind ANY preceding node stays wrapped in its functional
// pseudo so the prefix cannot re-attach to the alternative's first
// compound; only a pseudo FIRST in the selector splices raw). Returns
// the spliced selector clone, or null when the pseudo has no parent.
function splicePseudoWith(
  selector: selectorParser.Selector,
  index: number,
  pseudo: selectorParser.Pseudo,
  altNodes: selectorParser.Node[],
): selectorParser.Selector | null {
  const clone = selector.clone()
  const target = clone.at(index) as selectorParser.Pseudo
  const parent = target.parent
  if (!parent) return null
  const prev = index > 0 ? clone.at(index - 1) : undefined
  const altIsComplex = altNodes.some(node => node.type === 'combinator')
  let spliceNodes: selectorParser.Node[]
  // Round 22 / m4 (4819589998) + m6 (4819589994): a lone type
  // alternative spliced raw after a non-combinator node joins it into
  // a class (`.host:is(div)` -> `.hostdiv`, `:hover:is(div)` ->
  // `:hoverdiv`) — the qualifier then matches nothing. Keep the single
  // type alternative wrapped in its functional pseudo, exactly like a
  // complex alternative, so the compound stays intact.
  // Round 23 / m1 (4819995413): the same join happens for a MULTI-node
  // alternative whose FIRST node is a type (`.host:is(div.active)` ->
  // `.hostdiv.active`), so the wrap is not limited to singletons: any
  // tag-led alternative after a non-combinator node stays wrapped. A
  // class/pseudo-led alternative splices raw as before (its first node
  // cannot fuse with the previous node), and a tag-led alternative
  // after a combinator is already a separate compound.
  // Round 24 / m2 (4820300594): the same join happens for a
  // UNIVERSAL-led alternative (`.host:is(*.active)` ->
  // `.host*.active`, invalid — a universal must come first in its
  // compound), so universal-led alternatives stay wrapped too.
  if (
    prev &&
    (altIsComplex ||
      (altNodes.length > 0 &&
        (altNodes[0].type === 'tag' ||
          altNodes[0].type === 'universal') &&
        prev.type !== 'combinator'))
  ) {
    const wrappedRoot = selectorParser().astSync(
      `${pseudo.value}(${altNodes.map(node => node.toString()).join('')})`,
    )
    const wrappedPseudo = wrappedRoot.nodes[0]
      .nodes[0] as selectorParser.Pseudo
    ;(wrappedPseudo as any).__rewrapped = true
    spliceNodes = [wrappedPseudo]
  } else {
    spliceNodes = altNodes
  }
  let last: selectorParser.Node = target
  for (const node of spliceNodes) {
    parent.insertAfter(last, node)
    last = node
  }
  parent.removeChild(target)
  return clone
}

// Round 17 / M2 (4817906332): when several mixed groups can select the
// global policy, enumerate NOTHING — split the combination space by
// policy instead. For each (group, global alternative) emit ONE global
// entry: the global alternative spliced in, every other group kept
// factored (a `:where()` qualifier holding the intact groups matches
// the union of the factored combinations, as in the round-16 / F6 fast
// path). The remaining space — combinations choosing NO top-level
// global alternative — recurses on the selector with those alternatives
// stripped from every group, so the round-17 / M1 slotted anchor can
// fire there (it never could while a later group could still select
// global). The partition is exact: a combination with a top-level
// global choice at group j matches the global entry for j (its `.g`
// at j, factored groups elsewhere); a combination without one is
// covered by the stripped recursion, which handles nested-global
// alternatives exactly as before. Total entries for n groups: n global
// + the stripped recursion's (1 plain + n slotted anchors) — 37 for
// n18, was 2^19 − 1 = 524,287. Returns null when no mixed group holds
// a top-level-global alternative (the old loop runs unchanged).
// Strip the global alternatives out of every mixed grouping pseudo
// that holds one (round 17 / M2, 4817906332): the no-global space
// recurses on the stripped selector, and each (group, global
// alternative) pair gets its own anchor entry. Only the groups that
// emit global anchors are stripped (round 20 / M1, 4818821313 —
// stripping every group also removed the `:global()` alternatives of
// uniformly-global groups, which emit no anchor, so their choice was
// lost — and stripped groups holding no global alternative at all,
// splicing a lone alternative raw into its compound
// (`.host:is(div)` -> `.hostdiv`)). Returns the stripped selector
// plus the (group, global alternatives) pairs, or null when a group
// would be left empty (a pseudo whose alternatives are all global is
// uniform-global and never reaches expansion, so the guard is
// defensive only).
function stripGlobalAlternatives(
  selector: selectorParser.Selector,
  groupIndices: number[],
): {
  stripped: selectorParser.Selector
  globalGroups: {
    index: number
    pseudo: selectorParser.Pseudo
    globals: selectorParser.Node[][]
  }[]
} | null {
  const globalGroups: {
    index: number
    pseudo: selectorParser.Pseudo
    globals: selectorParser.Node[][]
  }[] = []
  for (const gi of groupIndices) {
    const pseudo = selector.at(gi) as selectorParser.Pseudo
    if (groupingPseudoPolicy(pseudo) !== null) continue
    const globals: selectorParser.Node[][] = []
    for (const alternative of pseudo.nodes) {
      const { nodes, global } = splitTopLevelGlobal(alternative.clone())
      if (global) globals.push(nodes)
    }
    if (globals.length > 0) globalGroups.push({ index: gi, pseudo, globals })
  }
  if (globalGroups.length === 0) {
    return { stripped: selector.clone(), globalGroups }
  }
  // Groups are stripped LAST-to-FIRST: splicing a single-alternative
  // group replaces its pseudo in place, which shifts the indices after
  // it — earlier indices stay valid.
  let stripped: selectorParser.Selector | null = selector.clone()
  for (let p = globalGroups.length - 1; p >= 0; p--) {
    const gi = globalGroups[p].index
    const pseudo = stripped!.at(gi) as selectorParser.Pseudo
    const keep = pseudo.nodes.filter(
      alternative => !splitTopLevelGlobal(alternative.clone()).global,
    )
    // A mixed pseudo always keeps >= 1 non-global alternative (a
    // pseudo whose alternatives are all global is uniform-global and
    // never reaches expansion — the fast path above returns first).
    // Guard anyway: fall back to the old loop rather than emitting an
    // empty grouping pseudo.
    if (keep.length === 0) return null
    if (keep.length === 1) {
      // One alternative left: the pseudo IS that alternative — splice
      // it in (via the shared helper, so a complex alternative stays
      // wrapped). Without this the stripped selector would keep
      // `:is(.a)` wrappers and the plain/anchor entries would spell
      // `:is(.a) :is(.x)` instead of the `.a .x` the old loop emitted
      // for the same branches (round-17 M1 test).
      const { nodes } = splitTopLevelGlobal(keep[0].clone())
      stripped = splicePseudoWith(stripped!, gi, pseudo, nodes)
      if (stripped === null) return null
    } else {
      pseudo.removeAll()
      for (const alternative of keep) pseudo.append(alternative)
    }
  }
  return { stripped: stripped!, globalGroups }
}

// Only TOP-LEVEL `:global()` alternatives are split out: an alternative
// that is global via a nested grouping pseudo stays in the stripped
// recursion, where the existing paths classify it.
function factoredPolicySplit(
  selector: selectorParser.Selector,
  groupIndices: number[],
  globalFromAlternative: boolean,
): BranchEntry[] | null {
  const split = stripGlobalAlternatives(selector, groupIndices)
  if (split === null || split.globalGroups.length === 0) return null
  const { stripped, globalGroups } = split
  const out: BranchEntry[] = expandSelectorAlternatives(
    stripped,
    globalFromAlternative,
  )
  // The scope id attaches to the SUBJECT compound, so a global anchor
  // is global only when the global alternative was chosen IN the
  // subject (or the spliced subject is itself global). A global
  // alternative chosen in an ANCESTOR compound leaves the subject
  // scoped — `:is(.p, :global(.g)) :hover` must keep
  // `&[data-v-test]` on `:hover` (round 21 / m2, 4819179604: the old
  // blanket `global: true` let an unscoped hovered element under a
  // global `.g` take red, verified in Chromium 131). When the spliced
  // subject is still mixed, the global choices of the REMAINING groups
  // are covered by their own anchors, so recurse on the spliced
  // selector with those global alternatives stripped — this branch
  // then only splits the remaining plain/slotted mixture, which stays
  // linear via the slotted-anchor fast path. Recursing on the
  // unstripped selector would re-anchor every remaining group at
  // every level (factorial: 18 groups re-split 17, then 16, ...).
  let lastCombinatorAt = -1
  for (let i = 0; i < selector.nodes.length; i++) {
    if (selector.nodes[i].type === 'combinator') lastCombinatorAt = i
  }
  for (const { index, pseudo, globals } of globalGroups) {
    for (const nodes of globals) {
      const spliced = splicePseudoWith(selector, index, pseudo, nodes)
      if (spliced === null) continue
      const subjectGlobal = index > lastCombinatorAt
      const policy = uniformBranchPolicy(spliced, subjectGlobal)
      if (policy !== null) {
        out.push({
          selector: spliced.toString().trim(),
          slotted: policy === 'slotted',
          global: policy === 'global',
        })
      } else {
        // Round 22 / M1 (4819589994), layer 1: an anchor entry must
        // keep the OTHER ancestor groups' global choices factored —
        // stripping them (as below) covered only the combinations
        // choosing NO other global, so `.g .h .x` was lost: the `.g`
        // anchor stripped `.h`, the `.h` anchor stripped `.g`, and
        // no entry named both. When the spliced selector holds no
        // slotted alternative anywhere, emit it as ONE scoped entry
        // with the remaining groups intact: a `:where()` qualifier
        // holding the intact groups matches the union of the factored
        // combinations (round-16 / F6), so `.g :is(.b,.h) .x` covers
        // both `.g .b .x` and `.g .h .x`. Global alternatives of the
        // SUBJECT groups are stripped first — their combinations are
        // covered by those groups' own (global) anchor entries, and
        // a scoped wrapper's `&[data-v-test]` gate would exclude an
        // unscoped subject anyway — so the entry keeps the old
        // spelling (`.g .p`, not `.g :is(.p,.q)`). Slotted
        // alternatives stay on the strip-and-recurse path below: a
        // factored slotted choice in a scoped wrapper would lose the
        // slot scope id, and only the recursion splits plain/slotted
        // correctly there.
        const splicedIndices: number[] = []
        spliced.each((node, idx) => {
          if (
            node.type === 'pseudo' &&
            (node.value === ':is' || node.value === ':where') &&
            (node as selectorParser.Pseudo).nodes &&
            (node as selectorParser.Pseudo).nodes.length > 0 &&
            !(node as any).__rewrapped
          ) {
            splicedIndices.push(idx)
          }
        })
        let splicedLastCombinatorAt = -1
        for (let i = 0; i < spliced.nodes.length; i++) {
          if (spliced.nodes[i].type === 'combinator') {
            splicedLastCombinatorAt = i
          }
        }
        const subjectIndices = splicedIndices.filter(
          idx => idx > splicedLastCombinatorAt,
        )
        const subjectStripped =
          !spliced.nodes.some(isSlottedSelector) &&
          stripGlobalAlternatives(spliced, subjectIndices)
        if (subjectStripped) {
          // Round 23 / m2 (4819995421): the stripped subject may still
          // hold a MANDATORY-global group — a uniform-global group is
          // never stripped (`:is(:global(.x))` stays), so the only
          // subject left under the `.g` anchor is an unscoped `.x`.
          // Hardcoding `global: false` gated that entry with
          // `&[data-v-test]` and the unscoped `.g .x` lost red
          // (verified in Chromium 131). Derive the policy from the
          // stripped selector instead: a remaining uniform-global
          // subject group globalises the entry, anything else keeps
          // the old scoped spelling. An anchor-global in the ANCESTOR
          // alone still does not globalise the subject (round 21 /
          // m2) — only global groups in the stripped SUBJECT count,
          // exactly what uniformBranchPolicy checks.
          const strippedPolicy = uniformBranchPolicy(
            subjectStripped.stripped,
            false,
          )
          out.push({
            selector: subjectStripped.stripped.toString().trim(),
            slotted: false,
            global: strippedPolicy === 'global',
          })
          continue
        }
        const splicedSplit = stripGlobalAlternatives(
          spliced,
          splicedIndices,
        )
        if (splicedSplit === null) {
          // Defensive: never drop the branch — keep the old global
          // entry rather than losing the match entirely.
          out.push({
            selector: spliced.toString().trim(),
            slotted: false,
            global: true,
          })
        } else {
          out.push(
            ...expandSelectorAlternatives(
              splicedSplit.stripped,
              subjectGlobal,
            ),
          )
        }
      }
    }
  }
  return out
}

// Round 22 / m1 (4819589990): normalize the global alternatives of a
// retained `:is()` / `:where()` group the way the decl-only path does
// (whole-alternative replacement via splitTopLevelGlobal): a global
// alternative names its `:global()` inner selector and discards
// whatever precedes it (`.prefix > :global(.g)` -> `.g`). A uniform
// group is kept intact in the entry, so without this its global
// alternatives reach the qualifier as authored — stripScopePseudos
// then unwraps `:global()` in place and keeps the prefix
// (`.prefix > .g`), so a hovered descendant of `.g` outside `.prefix`
// loses the declaration. Only top-level groups are normalized: a
// `:global()` nested inside `:has()` / `:not()` is a condition, not
// an alternative choice of the group.
function normalizeGlobalAlternatives(
  selector: selectorParser.Selector,
): void {
  for (const node of [...selector.nodes]) {
    if (
      node.type !== 'pseudo' ||
      (node.value !== ':is' && node.value !== ':where')
    ) {
      continue
    }
    const pseudo = node as selectorParser.Pseudo
    if (!pseudo.nodes) continue
    for (const alternative of [...pseudo.nodes]) {
      const idx = alternative.nodes.findIndex(
        n =>
          n.type === 'pseudo' &&
          (n.value === ':global' || n.value === '::v-global'),
      )
      if (idx === -1) continue
      const globalPseudo = alternative.nodes[idx] as selectorParser.Pseudo
      if (!globalPseudo.nodes || globalPseudo.nodes.length === 0) continue
      // Round 23 / m3 (4819995427): insert the `:global()` inner
      // selector as ONE alternative (a clone of the whole inner
      // selector), not node by node — splitting `.g.h` into the
      // separate alternatives `.g`, `.h` widened the group, so a
      // nested rule under `.a .g` (without `.h`) wrongly matched
      // (verified in Chromium 131). The prefix before `:global()` is
      // still discarded, exactly as before.
      pseudo.insertBefore(alternative, globalPseudo.nodes[0].clone())
      pseudo.removeChild(alternative)
    }
  }
}

function expandSelectorAlternatives(
  selector: selectorParser.Selector,
  globalFromAlternative: boolean,
): BranchEntry[] {
  // Round 16 / F6: a uniform selector needs no expansion at all (see
  // uniformBranchPolicy) — one entry holding the selector as authored,
  // with the `:is()` / `:where()` groups intact in its qualifier.
  const uniform = uniformBranchPolicy(selector, globalFromAlternative)
  if (uniform !== null) {
    // Round 22 / m1 (4819589990): the entry keeps the selector as
    // authored, so normalize its global alternatives first — see
    // normalizeGlobalAlternatives.
    const normalized = selector.clone()
    normalizeGlobalAlternatives(normalized)
    return [
      {
        selector: normalized.toString().trim(),
        slotted: uniform === 'slotted',
        global: uniform === 'global',
      },
    ]
  }
  // Indices of the top-level grouping pseudos, in selector order.
  // Round 16 / F2 (4817466863): a pseudo re-wrapped by the splice
  // below carries `__rewrapped` and is never expanded again — its
  // alternative is already grouped, and re-expanding it would splice
  // the complex alternative raw a second time (and loop forever).
  const groupIndices: number[] = []
  selector.each((node, index) => {
    if (
      node.type === 'pseudo' &&
      (node.value === ':is' || node.value === ':where') &&
      (node as selectorParser.Pseudo).nodes &&
      (node as selectorParser.Pseudo).nodes.length > 0 &&
      !(node as any).__rewrapped
    ) {
      groupIndices.push(index)
    }
  })
  // Round 17 / M2 (4817906332): split by policy before enumerating —
  // see factoredPolicySplit. One global entry per (group, global
  // alternative), everything else factored; the no-global space
  // recurses stripped, so the M1 slotted anchor fires there.
  const factored = factoredPolicySplit(
    selector,
    groupIndices,
    globalFromAlternative,
  )
  if (factored) return factored
  if (groupIndices.length === 0) {
    // Round 15 / m1: a top-level `:global()` is a third policy — its
    // whole-selector replacement in stripScopePseudos discards
    // everything else in the branch, including any `:slotted()` prefix,
    // so it takes precedence over the slotted flag.
    const global =
      globalFromAlternative ||
      hasTopLevelGlobal(selector.toString().trim())
    return [
      {
        selector: selector.toString().trim(),
        slotted: !global && selector.nodes.some(isSlottedSelector),
        global,
      },
    ]
  }
  // Expand ONE grouping pseudo, then recurse per spliced selector.
  // Round 17 / M1 (4817906325): the pseudo expanded is the LEFTMOST
  // MIXED one holding a GLOBAL alternative, when one exists — its
  // global branch collapses the rest via the fast path, and its
  // non-global branch can no longer select global, so the global
  // choice resolves BEFORE any slot enumeration (expanding a slot
  // group first enumerated all 2^18 slot combinations before the
  // global choice was ever reached — 76,9 dtk, then stack overflow).
  // Otherwise (round 16 / F6) the LAST MIXED one: expanding a
  // uniform pseudo first would multiply the combinations before the
  // mixed pseudo ever gets a chance to split them — the recursion's
  // fast path can only collapse uniform pseudos that REMAIN, so the
  // mixed one must go first. Uniform === null above guarantees at
  // least one mixed pseudo exists; the fallback to the last pseudo
  // covers nothing in practice. Entry order is unchanged when every
  // pseudo is mixed and none holds a global alternative (the last
  // pseudo varies slowest, as in the old last-to-first loop); when
  // some are uniform, the factored form replaces the expanded
  // enumeration by design — one entry per mixed alternative, the
  // uniform groups intact.
  let idx = -1
  for (let p = 0; p < groupIndices.length; p++) {
    const candidate = selector.at(groupIndices[p]) as selectorParser.Pseudo
    if (
      groupingPseudoPolicy(candidate) === null &&
      pseudoHasGlobalAlternative(candidate)
    ) {
      idx = groupIndices[p]
      break
    }
  }
  if (idx === -1) {
    idx = groupIndices[groupIndices.length - 1]
    for (let p = groupIndices.length - 1; p >= 0; p--) {
      const candidate = selector.at(groupIndices[p]) as selectorParser.Pseudo
      if (groupingPseudoPolicy(candidate) === null) {
        idx = groupIndices[p]
        break
      }
    }
  }
  const pseudo = selector.at(idx) as selectorParser.Pseudo
  // Round 20 / M1 (4818821313): thread the global flag only when the
  // expanded pseudo sits in the SUBJECT compound (after the last
  // top-level combinator). A global alternative chosen in an ANCESTOR
  // group (`:is(:global(.g)) .a`) must not globalise the plain
  // subject — the merge base scopes it, and threading it collapsed
  // every M1a branch into the one global entry. A global alternative
  // in the subject (`:is(.a, :global(.b)):hover` -> `.b:hover`)
  // still threads, so the leaf stays global.
  let expandCombinatorAt = -1
  for (let i = 0; i < selector.nodes.length; i++) {
    if (selector.nodes[i].type === 'combinator') expandCombinatorAt = i
  }
  const subjectGlobal = idx > expandCombinatorAt
  const out: BranchEntry[] = []
  for (const alternative of pseudo.nodes) {
    const { nodes: altNodes, global: altGlobal } =
      splitTopLevelGlobal(alternative.clone())
    // Splice via the shared helper (round 16 / F2 + round 18 / Minor:
    // a complex alternative behind ANY preceding node stays wrapped in
    // its functional pseudo; only a pseudo FIRST in the selector
    // splices raw — see splicePseudoWith).
    const clone = splicePseudoWith(selector, idx, pseudo, altNodes)
    if (!clone) continue
    // Round 17 / M1 (4817906325): a chosen SLOTTED alternative anchors
    // the branch — policy combination is OR-like (slotted beats plain,
    // only global could still override it) — so when the remaining
    // selector can no longer select global, the branch policy is fixed
    // slotted and the remaining groups stay factored in ONE entry
    // instead of enumerating their combinations. The union over anchor
    // positions is exactly the combinations with >= 1 slotted choice
    // (each qualifier keeps its `.y` at the anchor position; the
    // all-plain combination is covered by the plain branch, the
    // global one by the global branch). A `:where()` qualifier
    // holding the intact groups matches the union of the factored
    // combinations, as in the round-16 / F6 fast path.
    if (
      !altGlobal &&
      alternativePolicy(alternative) === 'slotted' &&
      !canSelectGlobal(clone)
    ) {
      out.push({
        selector: clone.toString().trim(),
        slotted: true,
        global: false,
      })
      continue
    }
    out.push(
      ...expandSelectorAlternatives(
        clone,
        globalFromAlternative || (subjectGlobal && altGlobal),
      ),
    )
  }
  return out
}

// Unwrap a top-level `:global()` inside one `:is()` / `:where()`
// alternative (round 16 / F1, 4817466860): the main rewrite applies
// whole-selector replacement to the alternative as a standalone
// selector (`:global(.b)` -> `.b`, spec "global ignores anything before
// it"), so the alternative reduces to the inner selector of its FIRST
// top-level `:global()` — exactly what stripScopePseudos would do to
// the alternative on its own. Everything OUTSIDE the grouping pseudo
// is untouched, so `:hover` in `:is(.a, :global(.b)):hover` stays on
// the expanded branch (`.b:hover`) instead of being dropped with the
// whole-selector replacement on the expanded branch. The branch is
// still global (no scope id), reported back so the caller can thread
// the flag through the expansion fixpoint — the unwrapped branch
// string no longer contains `:global()`.
function splitTopLevelGlobal(
  alternative: selectorParser.Selector,
): { nodes: selectorParser.Node[]; global: boolean } {
  const nodes: selectorParser.Node[] = []
  alternative.each(node => {
    nodes.push(node)
  })
  const idx = alternative.nodes.findIndex(
    node =>
      node.type === 'pseudo' &&
      (node.value === ':global' || node.value === '::v-global'),
  )
  if (idx === -1) return { nodes, global: false }
  const pseudo = alternative.nodes[idx] as selectorParser.Pseudo
  if (!pseudo.nodes || pseudo.nodes.length === 0) {
    return { nodes, global: true }
  }
  const inner: selectorParser.Node[] = []
  pseudo.nodes[0].each(node => {
    inner.push(node)
  })
  return { nodes: inner, global: true }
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

// Whether the selector contains a `:slotted()` / `::v-slotted()` pseudo
// anywhere (top-level or inside `:is()` / `:where()` / `:has()` /
// `:not()`): such a selector's declarations must be wrapped with the
// slotted scope attribute, so a list mixing it with ordinary selectors
// must split per selector (round 11 / 4816292195). Mirrors
// isDeepSelector.
// Round 16 / F4 (4817466847): a `:slotted()` inside a CONDITION
// (`:has()` / `:not()`) does NOT count — it tests descendants, it does
// not make the SUBJECT slotted. In `:has(:is(.a, :slotted(.b)))` the
// subject is a plain scoped element (the `.a` alternative matches it),
// so classifying the whole selector slotted demanded
// `[data-v-test-s]` on the subject and the scoped subject lost red
// (verified in Chromium 131). The recursion stops at `:has()` /
// `:not()`; `:slotted()` inside `:is()` / `:where()` still counts,
// because those list alternatives of the subject itself.
function isSlottedSelector(node: selectorParser.Node): boolean {
  if (
    node.type === 'pseudo' &&
    (node.value === ':slotted' || node.value === '::v-slotted')
  ) {
    return true
  }
  if (
    node.type === 'pseudo' &&
    (node.value === ':has' || node.value === ':not')
  ) {
    return false
  }

  return !!(
    node as selectorParser.Node & { nodes?: selectorParser.Node[] }
  ).nodes?.some(child => isSlottedSelector(child))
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
  global = false,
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
    rewriteSelector(id, rule, branchSelector, selectorRoot, deep, slotted, global)
    return branchSelector
  })

  selector.replaceWith(...selectors)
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

// Whether the rule is nested under another style rule (round 32 /
// R32-1, 4823962942): only then does a `&` nesting anchor have a
// parent selector to refer to. A rule at the top level — or under a
// bare `@media` with no enclosing style rule — has no such parent,
// so the R31-2 suppression stands there (a leading-combinator rule
// is invalid at the top level anyway).
function hasAncestorStyleRule(rule: Rule): boolean {
  let cur: any = rule.parent
  while (cur) {
    if (cur.type === 'rule') return true
    cur = cur.parent
  }
  return false
}

// Whether a `&` nesting anchor for this rule refers to slot content
// (round 33 / R33-4, 4824801923): the anchor stands in for the
// immediate parent rule's selector, so it inherits that selector's
// slot policy — a parent `:slotted(.host)` needs `&[id-s]`, a plain
// `.host` needs `&[id]`. Only the immediate parent counts: a slotted
// grandparent's id lives on its own subject, not on this anchor. The
// check is the same `compoundEndsWithSlot` predicate the declaration
// wrappers use (appending `[id-s]` at the end of the parent selector
// must land on the slotted node), applied to every member of the
// parent's AUTHORED selector — the rewritten one has already lost
// the `:slotted()` pseudo. A mixed parent list falls back to the
// ordinary id (one `&` cannot serve both policies).
// Round 34 / R34-3 (4825283364): the lookup walks up through
// conditional-group ancestors (`@media` / `@supports`) to the
// nearest style rule — the immediate parent of a nested rule inside
// a group is the at-rule, not the rule, so the old immediate-parent
// check stopped there and fell back to the ordinary id
// (`:slotted(.host) { @media all { > :deep(.c) {...} } }` gave
// `&[data-v-test]` instead of `&[data-v-test-s]`, verified in
// Chromium 131). The walk stops at the FIRST style rule it reaches
// (a slotted grandparent must not decide an ordinary parent's
// policy), mirroring `computeNestingContext`'s parent-chain walk.
// Whether EVERY top-level selector of a nested rule will ask for a
// nesting anchor (round 36 / R36-1, 4827227084): a leading
// combinator plus a top-level `:deep()` with no anchor-eligible node
// before it — mirroring the `scopeNestingAnchor` request in
// rewriteSelector (round 32 / R32-1). The prediction is deliberately
// conservative: any top-level grouping pseudo (`:is()` / `:where()` /
// `:has()` / `:not()`) anywhere in the selector disqualifies it,
// because a deep container pseudo can split the selector and return
// before the anchor block runs (`splitForNestedDeep`), which would
// leave the per-branch clones as identical duplicates; a
// `:slotted()` / `:global()` before the first `:deep()` also
// disqualifies it — both clear `shouldInject` before the `:deep()`
// is reached, so no anchor is requested. Every selector must
// qualify: a selector that needs no anchor would be duplicated
// verbatim by the split.
function selectorNeedsNestingAnchorSplit(selector: string): boolean {
  let allOk = false
  try {
    selectorParser(selectors => {
      allOk = selectors.nodes.length > 0
      for (const sel of selectors.nodes) {
        if (!topSelectorNeedsNestingAnchor(sel)) {
          allOk = false
          break
        }
      }
    }).processSync(selector)
  } catch {
    return false
  }
  return allOk
}

function topSelectorNeedsNestingAnchor(
  sel: selectorParser.Selector,
): boolean {
  const nodes = sel.nodes
  const first = nodes[0]
  if (
    !first ||
    first.type !== 'combinator' ||
    !(first as selectorParser.Combinator).value.trim()
  ) {
    return false
  }
  // Grouping pseudos anywhere disqualify (see the header comment).
  for (const node of nodes) {
    if (
      node.type === 'pseudo' &&
      ((node as selectorParser.Pseudo).value === ':is' ||
        (node as selectorParser.Pseudo).value === ':where' ||
        (node as selectorParser.Pseudo).value === ':has' ||
        (node as selectorParser.Pseudo).value === ':not')
    ) {
      return false
    }
  }
  let seenDeep = false
  for (const node of nodes) {
    if (
      node.type === 'pseudo' &&
      ((node as selectorParser.Pseudo).value === ':deep' ||
        (node as selectorParser.Pseudo).value === '::v-deep')
    ) {
      seenDeep = true
      break
    }
    // Anything that could claim the anchor before the `:deep()`, or
    // clear the injection the anchor needs, disqualifies.
    if (node.type === 'combinator') continue
    if (node.type !== 'pseudo') return false
    const value = (node as selectorParser.Pseudo).value
    if (
      value === ':global' ||
      value === '::v-global' ||
      value === ':slotted' ||
      value === '::v-slotted'
    ) {
      return false
    }
    // Plain pseudos (`:hover`, ...) claim no anchor — allowed.
  }
  return seenDeep
}

// The branch groups of a nested rule's immediate parent style rule,
// when they mix slotted and ordinary policies and carry no global
// branch (round 36 / R36-1, 4827227084): null otherwise. A global
// branch disqualifies the split — dropping it would lose the global
// alternative entirely. The groups come from the parent's own
// `__getSlottedBranches` (parents are processed before children, so
// it is assigned); a parent that never defined it (an early return
// such as a pad-split sibling) yields no split.
function mixedParentBranches(rule: Rule): BranchGroup[] | null {
  let parent: any = rule.parent
  while (parent && parent.type !== 'rule') parent = parent.parent
  if (!parent) return null
  const getBranches = (parent as any).__getSlottedBranches as
    | (() => BranchGroup[])
    | undefined
  if (!getBranches) return null
  const branches = getBranches()
  if (branches.some(b => b.global)) return null
  if (branches.length < 2) return null
  const hasSlotted = branches.some(b => b.slotted)
  const hasOrdinary = branches.some(b => !b.slotted)
  if (!hasSlotted || !hasOrdinary) return null
  // Round 38 / R38-3 (4828844798): a slotted group mixing a
  // subject anchor (`.u` in `:slotted(.u)`) with a non-subject one
  // (`.s` in `:slotted(.s *)`) cannot share one nesting anchor —
  // the group's `.some()` demoted the whole group to a bare `&`,
  // moving `.u`'s id into `:where()` (specificity 0) so red lost
  // to blue at (0,2,0) vs (0,3,0) (verified in Chromium 131).
  // Subdivide such a group by anchor kind (below), so each
  // sub-group keeps its own anchor form (`&[id-s]:where(.u)` vs
  // `&:where(.s[data-v-test-s] *)`). Declaration wrappers keep
  // the undivided groups — only this split path subdivides.
  return subdivideSlottedGroupsByAnchor(branches)
}

// Subdivide slotted groups whose members mix subject and
// non-subject slot anchors (round 38 / R38-3, 4828844798): one
// sub-group per anchor kind, in first-appearance member order, each
// rebuilding its qualifier from the per-member arrays stored on the
// group (see BranchGroup). A uniform group, a single-member group,
// or a group without per-member arrays passes through untouched.
function subdivideSlottedGroupsByAnchor(
  branches: BranchGroup[],
): BranchGroup[] {
  const out: BranchGroup[] = []
  for (const branch of branches) {
    if (
      !branch.slotted ||
      branch.selectors.length < 2 ||
      !branch.qualifiers ||
      branch.qualifiers.length !== branch.selectors.length ||
      (branch.anchorQualifiers !== undefined &&
        branch.anchorQualifiers.length !== branch.selectors.length)
    ) {
      out.push(branch)
      continue
    }
    const kinds = branch.selectors.map(selectorHasNonSubjectSlotAnchor)
    if (kinds.every(Boolean) || kinds.every(k => !k)) {
      out.push(branch)
      continue
    }
    const bare: BranchGroup = {
      slotted: branch.slotted,
      global: branch.global,
      selectors: [],
      qualifier: '',
      qualifiers: [],
    }
    const subject: BranchGroup = {
      slotted: branch.slotted,
      global: branch.global,
      selectors: [],
      qualifier: '',
      qualifiers: [],
    }
    if (branch.anchorQualifiers) {
      bare.anchorQualifiers = []
      subject.anchorQualifiers = []
    }
    branch.selectors.forEach((sel, i) => {
      const target = kinds[i] ? bare : subject
      target.selectors.push(sel)
      // Round 38 / R38-3: a member selector may carry trailing
      // whitespace from the parser (`:slotted(.u )` keeps the space
      // before `)`), which is harmless inside `:where()` but reads
      // as noise in the rebuilt qualifier — trim it here so the
      // sub-group qualifier is clean (`.u`, not `.u `).
      const q = branch.qualifiers![i].replace(/\s+$/, '')
      target.qualifiers!.push(q)
      target.qualifier = target.qualifier ? `${target.qualifier}, ${q}` : q
      const aq = branch.anchorQualifiers?.[i].replace(/\s+$/, '')
      if (aq !== undefined) {
        target.anchorQualifiers!.push(aq)
        target.anchorQualifier = target.anchorQualifier
          ? `${target.anchorQualifier}, ${aq}`
          : aq
      }
    })
    const firstBare = kinds.findIndex(Boolean)
    const firstSubject = kinds.findIndex(k => !k)
    if (firstBare < firstSubject) out.push(bare, subject)
    else out.push(subject, bare)
  }
  return out
}

function isParentBranchSlotted(rule: Rule): boolean {
  let parent: any = rule.parent
  while (parent && parent.type !== 'rule') parent = parent.parent
  if (!parent) return false
  const authored = (parent as any).__authoredSelector as string | undefined
  if (!authored) return false
  let allSlotted = true
  selectorParser(selectors => {
    selectors.each(selector => {
      if (!compoundEndsWithSlot(selector.nodes)) allSlotted = false
    })
  }).processSync(authored)
  return allSlotted
}

// Whether the nesting anchor's parent branch carries its slot id PER
// alternative on the parent selector itself (round 34 / R34-5,
// 4825283376): `:slotted(:is(.s *, .t))` cannot take a single
// `&[id-s]` anchor — the id would land on `*` for the `.s *`
// alternative and demand an ordinary id from the slot-only `.t` —
// so the parent rule carries the id per alternative (its wrap was
// skipped — see `compoundEndsWithSlot`) and the anchor stays bare:
// `&` expands to the parent selector with its per-alternative ids,
// which is exactly the flat form. Only when EVERY top-level member
// of the parent is such a grouping: a mixed list falls back to the
// ordinary anchor (the existing `isParentBranchSlotted` == false
// path). The walk through conditional-group ancestors mirrors
// `isParentBranchSlotted` (round 34 / R34-3). No extra guard on the
// parent's wrap flag is needed: whenever this shape holds, the
// parent's own rewrite injects the per-alternative ids — via the
// skipped-wrap injection when the wrap is skipped, via the
// `ruleDeep` forcing when the rule holds `:deep()`, and via the walk
// itself when the wrap is skipped for a pseudo-element — and the
// anchor block is unreachable under inherited deep scope (the
// injection is suppressed there from the start).
function isParentBranchPerAlternativeSlotted(rule: Rule): boolean {
  let parent: any = rule.parent
  while (parent && parent.type !== 'rule') parent = parent.parent
  if (!parent) return false
  const authored = (parent as any).__authoredSelector as string | undefined
  if (!authored) return false
  let allPerAlt = true
  selectorParser(selectors => {
    selectors.each(selector => {
      if (
        !selectorEndsWithPerAlternativeSlottedGrouping(selector.nodes)
      ) {
        allPerAlt = false
      }
    })
  }).processSync(authored)
  return allPerAlt
}

// Whether EVERY member of the nesting anchor's parent branch carries
// its own slot id on the parent selector — either as a trailing slot
// (`:slotted(.u)`, the `compoundEndsWithSlot` check) or per
// alternative (`:slotted(:is(.s *, .t))`, the per-alternative grouping
// check) — so no id at all belongs on the anchor (round 35 / R35-2,
// 4826409725). A mixed list such as
// `:slotted(:is(.s *, .t)), :slotted(.u)` satisfies it member by
// member even though neither all-or-nothing check does. A member with
// no slot id of its own (an ordinary member) fails both checks, so a
// rule the per-branch split does not cover (round 36 / R36-1 splits
// only direct `> :deep()` nested rules) still falls back to the
// ordinary anchor for genuinely mixed ordinary/slotted lists — the
// split handles the direct case instead of this fallback. The parent
// walk mirrors `isParentBranchSlotted` (round 34 / R34-3).
function isParentBranchSlottedPerMember(rule: Rule): boolean {
  let parent: any = rule.parent
  while (parent && parent.type !== 'rule') parent = parent.parent
  if (!parent) return false
  const authored = (parent as any).__authoredSelector as string | undefined
  if (!authored) return false
  let allSlotted = true
  selectorParser(selectors => {
    selectors.each(selector => {
      if (
        !compoundEndsWithSlot(selector.nodes) &&
        !selectorEndsWithPerAlternativeSlottedGrouping(selector.nodes)
      ) {
        allSlotted = false
      }
    })
  }).processSync(authored)
  return allSlotted
}

// Whether one node list ends with a `:slotted()` whose argument's
// injection anchor is a grouping needing the slot id placed per
// alternative (round 34 / R34-5, 4825283376).
function selectorEndsWithPerAlternativeSlottedGrouping(
  nodes: readonly selectorParser.Node[],
): boolean {
  if (nodes.length === 0) return false
  const last = nodes[nodes.length - 1]
  if (
    last.type !== 'pseudo' ||
    (last.value !== ':slotted' && last.value !== '::v-slotted')
  ) {
    return false
  }
  const arg = (last as selectorParser.Pseudo).nodes?.[0]
  if (!arg) return false
  const anchor = slotInjectionAnchor(arg.nodes)
  return (
    !!anchor &&
    anchor.type === 'pseudo' &&
    ((anchor as selectorParser.Pseudo).value === ':is' ||
      (anchor as selectorParser.Pseudo).value === ':where') &&
    groupingNeedsPerAlternativeSlotId(anchor as selectorParser.Pseudo)
  )
}

// A generated `&` wrapper stands in for its enclosing selector, so it
// inherits that selector's slot-scope policy (round 10 / 4816176360):
// declarations under `:slotted(...)` must keep matching slot content
// with the slotted scope attribute (`[id-s]`), while ordinary selectors
// keep the ordinary attribute. The flag is carried on the wrapper rule
// itself because the walker rewrites the wrapper as a fresh rule with
// no `:slotted` context of its own. Declarations at any conditional
// depth belong to the same enclosing selector, so the flag is threaded
// through the recursion unchanged.
function extractAndWrapNodes(
  parentNode: Rule | AtRule,
  slotted = false,
  // Round 15 / m1: a wrapper for a `:global()` branch carries no scope
  // attribute at all — the flag is read by the walker via `__global`.
  global = false,
) {
  if (!parentNode.nodes) return
  // Wrap each consecutive declaration run at its original position
  // (round 10 / F2): collecting all declarations into one prepended
  // wrapper hoists them before nested conditional groups, and once the
  // recursion wraps those groups' declarations at the same specificity,
  // the hoisting flips which declaration wins. Each run is inserted
  // where it sat — before the first node following the run, or at the
  // end of the container when the run is last.
  let run: ChildNode[] = []
  const flushRun = (before?: ChildNode) => {
    if (!run.length) return
    const wrappedRule = new Rule({
      nodes: run,
      selector: '&',
    })
    if (slotted) {
      ;(wrappedRule as any).__slotted = true
    }
    if (global) {
      ;(wrappedRule as any).__global = true
    }
    if (before) {
      parentNode.insertBefore(before, wrappedRule)
    } else {
      parentNode.append(wrappedRule)
    }
    run = []
  }
  for (const node of [...parentNode.nodes]) {
    if (node.type === 'decl' || node.type === 'comment') {
      run.push(node)
      parentNode.removeChild(node)
    } else {
      flushRun(node)
    }
  }
  flushRun()
  // Recurse through non-keyframes at-rules (round 9 / 4816064789):
  // declarations at any conditional-group depth (e.g. `@media` >
  // `@supports`) apply to the parent selector and must be wrapped too,
  // or the outer scope id is suppressed and they leak to unrelated
  // elements. Keyframes steps are rules, not declarations, so keyframes
  // at-rules are not traversed — same traversal as hasNestedStyleRule.
  for (const child of parentNode.nodes) {
    if (
      child.type === 'atrule' &&
      !keyframesRE.test((child as AtRule).name)
    ) {
      extractAndWrapNodes(child as AtRule, slotted, global)
    }
  }
}

// Branched variant of extractAndWrapNodes (round 12 / 4816780105, qualified
// round 13 / 4816887559): a rule whose selector list mixes slotted and
// ordinary selectors gets one `&` wrapper per branch, each holding a CLONE
// of the declaration run, at the run's original position. Nested rules are
// never copied, so growth is linear: N nested mixed lists → 2N wrapper
// copies, 1 leaf. Each wrapper is qualified with its own branch selectors
// (`&:where(...)`): a bare `&` expands against the whole parent list, so
// the round-12 wrappers leaked across branches — slot-only `.b` matched
// the slotted wrapper, own-template `.a` the plain one. `:where()` adds
// no specificity, so a wrapper keeps the specificity of the bare form
// (and of the decl-only path's per-branch selectors); the scope
// attribute itself is still supplied by the walker via `__slotted`.
function extractAndWrapNodesBranched(
  parentNode: Rule | AtRule,
  branches: BranchGroup[],
) {
  if (!parentNode.nodes) return
  let run: ChildNode[] = []
  const flushRun = (before?: ChildNode) => {
    if (!run.length) return
    for (const branch of branches) {
      // Round 14 / F1: the qualifier is precomputed in processRule
      // (branch selectors resolved against the nesting context, scope
      // pseudos stripped). Fall back to the round-13 form only if a
      // caller did not supply one.
      const qualifier =
        branch.qualifier ??
        branch.selectors.map(s => stripScopePseudos(s)).join(', ')
      const wrappedRule = new Rule({
        nodes: run.map(node => node.clone()),
        selector: `&:where(${qualifier})`,
      })
      if (branch.slotted) {
        ;(wrappedRule as any).__slotted = true
      }
      // Round 15 / m1: a global branch's wrapper carries no scope id.
      if (branch.global) {
        ;(wrappedRule as any).__global = true
      }
      if (before) {
        parentNode.insertBefore(before, wrappedRule)
      } else {
        parentNode.append(wrappedRule)
      }
    }
    run = []
  }
  for (const node of [...parentNode.nodes]) {
    if (node.type === 'decl' || node.type === 'comment') {
      run.push(node)
      parentNode.removeChild(node)
    } else {
      flushRun(node)
    }
  }
  flushRun()
  for (const child of parentNode.nodes) {
    if (
      child.type === 'atrule' &&
      !keyframesRE.test((child as AtRule).name)
    ) {
      extractAndWrapNodesBranched(child as AtRule, branches)
    }
  }
}

// Build one `:is(<context members, comma-separated>)` pseudo node —
// the grouped replacement for a single `&` occurrence (round 15 / M1).
// The pseudo is freshly parsed each call, so callers may move it into
// another tree. A one-member context that is already a single
// `:is()` / `:where()` pseudo (the factored chain of round 20 / M2)
// is returned as-is — re-wrapping it would only nest a redundant
// `:is(:is(...))` around the same union.
function groupedContextPseudo(
  context: string[] | null,
): selectorParser.Pseudo {
  const members = context ?? [':scope']
  if (members.length === 1) {
    const root = selectorParser().astSync(members[0])
    const nodes = root.nodes[0].nodes
    if (
      nodes.length === 1 &&
      nodes[0].type === 'pseudo' &&
      ((nodes[0] as selectorParser.Pseudo).value === ':is' ||
        (nodes[0] as selectorParser.Pseudo).value === ':where')
    ) {
      return nodes[0] as selectorParser.Pseudo
    }
  }
  const root = selectorParser().astSync(`:is(${members.join(', ')})`)
  return root.nodes[0].nodes[0] as selectorParser.Pseudo
}

// A selector node that is not itself a selector list: a `Selector`'s
// `prepend` / `append` take `Diff<Node, Selector>`, but the parse
// helpers type their results as plain `Node` — the top-level nodes of
// a parsed selector are never a `Selector`, so they narrow to this.
// (Round 25 / M2, 4821025974.)
type NonSelectorNode = Exclude<
  selectorParser.Node,
  selectorParser.Selector
>

// Parse one selector string and return its top-level nodes (freshly
// parsed each call, so callers may move them into another tree).
function parseSelectorNodes(selectorStr: string): NonSelectorNode[] {
  const root = selectorParser().astSync(selectorStr)
  const nodes: NonSelectorNode[] = []
  root.nodes[0].each(node => {
    nodes.push(node as NonSelectorNode)
  })
  return nodes
}

// Resolve one selector string against a nesting context — the
// fully-resolved selector list of the rule's ancestor chain (round 14 /
// F1, 4817099909). Follows CSS nesting: a `&` (nesting node, anywhere
// in the selector, including inside `:is()` / `:where()` / `:has()` /
// `:not()`) is replaced by the context; a leading combinator implies
// `&` before it. A selector WITHOUT `&` is left untouched by default —
// it needs no resolution in a branch qualifier, because inside a
// `&:where(...)` qualifier only `&` rebinds (to the mixed parent
// list), while a plain selector keeps its meaning, the wrapper's own
// `&` already supplying the ancestor chain. Leaving `&`-less selectors
// alone also keeps the context from inflating qualifiers in deeply
// nested mixed lists (round 12). Pass `prependPlain` when resolving an
// ANCESTOR member into the context itself: there a `&`-less member IS a
// descendant of the context (`.b` under `.a` is `.a .b`), or a deeper
// branch's `&` would resolve against the wrong chain.
// A multi-member context substitutes as ONE grouped `:is(...)` per `&`
// occurrence (round 15 / M1), so the qualifier keeps naming exactly the
// branch's own members without enumerating combinations. With no
// context (top-level rule) `&` is `:scope`, as in native nesting.
function resolveSelectorAgainstContext(
  selectorStr: string,
  context: string[] | null,
  prependPlain = false,
): string[] {
  const root = selectorParser().astSync(selectorStr)
  const out: string[] = []
  root.each(selector => {
    const nestingNodes: selectorParser.Nesting[] = []
    const collect = (node: selectorParser.Node) => {
      if (node.type === 'nesting') {
        nestingNodes.push(node as selectorParser.Nesting)
      }
      const kids = (node as selectorParser.Node & { nodes?: selectorParser.Node[] })
        .nodes
      if (kids) kids.forEach(collect)
    }
    selector.nodes.forEach(collect)
    if (nestingNodes.length === 0) {
      const first = selector.at(0)
      if (first && first.type === 'combinator') {
        // Leading combinator: implicit `&` — prepend the context (or
        // `:scope` at the top level) so a bare `> .b` can never reach
        // a qualifier, where Chromium's forgiving parsing would empty
        // it to `:where()` (round 14 / F1 leading-combinator case).
        const members = context ?? [':scope']
        for (const member of members) {
          const clone = selector.clone()
          const nodes = parseSelectorNodes(member)
          for (let i = nodes.length - 1; i >= 0; i--) {
            clone.prepend(nodes[i])
          }
          const combinator = clone.at(nodes.length) as
            | selectorParser.Combinator
            | undefined
          if (combinator && combinator.type === 'combinator') {
            combinator.spaces.before = ' '
          }
          out.push(clone.toString().trim())
        }
      } else if (prependPlain) {
        // Ancestor-chain resolution only: a plain member descends from
        // the context.
        if (!context) {
          out.push(selector.toString().trim())
        } else if (context.length === 1) {
          out.push(`${context[0]} ${selector.toString().trim()}`)
        } else {
          // Round 17 / M3 (4817906341): ONE grouped `:is(...)`
          // reference to the context instead of one string per member.
          // A multi-member context is a union — descending from ANY of
          // its members is descending from `:is(<members>)` — so the
          // match set is identical, but each implicit-descendant step
          // now adds one grouped reference (like an explicit `&`)
          // instead of doubling the list: 18 nested `.a, .b` rules
          // built 2^18 = 262,144 ancestor strings here (via
          // computeNestingContext) for a 232-byte output. A single
          // member keeps its old spelling (`.outer .b`), so existing
          // qualifier text is unchanged.
          out.push(
            `${groupedContextPseudo(context).toString()} ${selector.toString().trim()}`,
          )
        }
      } else {
        out.push(selector.toString().trim())
      }
      return
    }
    // Round 15 / M1 (4817303713): each `&` is replaced by ONE grouped
    // `:is(<full context list>)` — never by one context member per
    // occurrence. Substituting members independently (cartesian) is
    // semantically wrong: `&` is a single reference to the same parent
    // selector, so `.active&` against `.outer .mid` must become
    // `.active:is(.outer .mid)` (`.active` on `.mid`, the subject), not
    // `.active.outer .mid`, and `&:not(&.blocked)` must keep the whole
    // list inside the negation. One grouped selector per occurrence
    // also removes the exponential enumeration (round 15 / M2): the
    // result is a single selector, however many `&` it holds.
    const clone = selector.clone()
    // Round 15 / m2 (4817303709): a leading combinator is an implicit
    // `&` even when the selector ALSO holds an explicit `&` (e.g.
    // inside `:has()`). The old code only resolved the leading
    // combinator when the selector had NO `&` at all, so
    // `> .b:has(+ &)` kept its bare `>` and the wrapper emitted
    // `:where(> .b:has(+ .outer))`, a relative selector browsers
    // discard. Prepend the same grouped context the explicit `&`
    // occurrences get, so the implicit and the explicit anchors stay
    // correlated: `:is(.outer) > .b:has(+ :is(.outer))`.
    const first = clone.at(0)
    if (first && first.type === 'combinator') {
      clone.prepend(groupedContextPseudo(context))
      const combinator = clone.at(1) as
        | selectorParser.Combinator
        | undefined
      if (combinator && combinator.type === 'combinator') {
        combinator.spaces.before = ' '
      }
    }
    const cloneNesting: selectorParser.Nesting[] = []
    const collectClone = (node: selectorParser.Node) => {
      if (node.type === 'nesting') {
        cloneNesting.push(node as selectorParser.Nesting)
      }
      const kids = (node as selectorParser.Node & {
        nodes?: selectorParser.Node[]
      }).nodes
      if (kids) kids.forEach(collectClone)
    }
    clone.nodes.forEach(collectClone)
    cloneNesting.forEach(nesting => {
      const parent = nesting.parent
      if (!parent) return
      parent.insertBefore(nesting, groupedContextPseudo(context))
      parent.removeChild(nesting)
    })
    out.push(clone.toString().trim())
  })
  return out
}

// One factored `:is(...)` step for an ancestor level whose members are
// all plain implicit descendants (round 20 / M2, 4818821324): no `&`,
// no leading combinator, no top-level `:global()` (whose strip drops
// the context prefix — it must go through the resolving path), and no
// pseudo-element in the stripped member (a pseudo-element inside
// `:is()` is dropped by forgiving parsing, so the branch would be
// lost). Returns the new single-string context — the old context,
// grouped when multi-member, followed by the level's factor — or null
// when the level must keep the materialised path. The chain
// `:is(.a, .b) :is(.c, .d)` is the same match union as the enumerated
// combinations (a descendant combinator distributes over a union),
// and every consumer treats the context as a union, so the one-string
// chain is interchangeable with the old list. The old path built one
// full string per member, each embedding the whole previous context,
// so the text doubled per level (N=18: 3.146.046 B / 58,9 dtk, full
// variant OOM); the chain grows by one factor per level instead.
// One factored `:is(...)` step for an ancestor level whose members ALL
// start with the SAME leading combinator (round 24 / M2, 4820300631):
// `> .a, > .b` above context C factors into `C > :is(.a, .b)` — the
// combinator distributes over the `:is()` union exactly, so the match
// set is unchanged. Without this, computeNestingContext materialised
// one string per context member per alternative and the context
// doubled per level (18 nested `> .a, > .b` levels: OOM at ~432 s in
// a 2 GB heap). Returns undefined when the level is not uniformly
// relative (the caller falls through to the plain factoring path),
// null when grouping does not apply (the caller materialises the
// level as before). Grouping applies only when every member's
// remainder after the leading combinator is a single compound: a
// combinator inside the remainder (`.a .b`) would let the `.a` sit
// ABOVE the context (the round-21 over-match class), so such levels
// keep the materialised path. Members holding `&`, a top-level
// `:global()`, or a pseudo-element are rejected the same way, as are
// levels mixing relative and plain members or two different leading
// combinators.
function tryFactorRelativeLevel(
  members: string[],
  context: string[] | null,
  // Round 30 / R30-2: the scope id, threaded to stripScopePseudos so
  // a dropped leading universal in a `:slotted()` argument still
  // carries the slot id into the factored qualifier.
  id?: string,
): string | null | undefined {
  let combinator: string | null = null
  const remainders: string[] = []
  for (const member of members) {
    let parsed: selectorParser.Root
    try {
      parsed = selectorParser().astSync(member)
    } catch {
      return null
    }
    const sel = parsed.nodes[0]
    let hasNesting = false
    sel.walk(node => {
      if (node.type === 'nesting') hasNesting = true
    })
    if (hasNesting) return null
    const first = sel.at(0)
    if (!first || first.type !== 'combinator') {
      // A member without a leading combinator: the level is not
      // uniformly relative. If no member so far was relative either,
      // the level is plain — let the caller take the normal path
      // (which itself returns null if a LATER member is relative, so
      // mixed levels still materialise).
      if (combinator === null && remainders.length === 0) return undefined
      return null
    }
    const combinatorValue = (first as selectorParser.Combinator).value
    if (combinatorValue !== '>' && combinatorValue !== '+' && combinatorValue !== '~') {
      return null
    }
    if (combinator === null) {
      combinator = combinatorValue
    } else if (combinatorValue !== combinator) {
      return null
    }
    if (
      sel.nodes.some(
        node =>
          node.type === 'pseudo' &&
          (node.value === ':global' || node.value === '::v-global'),
      )
    ) {
      return null
    }
    const s = stripScopePseudos(member, false, id)
    if (!s || selectorListHasPseudoElement(s)) return null
    // The stripped member must still start with the same combinator
    // (stripping must not have dropped or rewritten it).
    let strippedRoot: selectorParser.Root
    try {
      strippedRoot = selectorParser().astSync(s)
    } catch {
      return null
    }
    const sSel = strippedRoot.nodes[0]
    const sFirst = sSel.at(0)
    if (
      !sFirst ||
      sFirst.type !== 'combinator' ||
      (sFirst as selectorParser.Combinator).value !== combinator
    ) {
      return null
    }
    // The remainder must be a single compound: any combinator in it
    // (at any depth, including inside `:is()` / `:not()` / `:has()`)
    // would let its left part sit above the context.
    const rest = sSel.nodes.slice(1)
    if (rest.length === 0) return null
    let remainderHasCombinator = false
    const walkRest = (node: selectorParser.Node) => {
      if (node.type === 'combinator') remainderHasCombinator = true
      const kids = (node as selectorParser.Node & {
        nodes?: selectorParser.Node[]
      }).nodes
      if (kids) kids.forEach(walkRest)
    }
    rest.forEach(walkRest)
    if (remainderHasCombinator) return null
    remainders.push(rest.map(n => n.toString()).join('').trim())
  }
  if (combinator === null) return undefined
  const factor =
    remainders.length === 1
      ? remainders[0]
      : `:is(${remainders.join(', ')})`
  const prefix =
    context === null
      ? ':scope'
      : context.length === 1
        ? context[0]
        : groupedContextPseudo(context).toString()
  return `${prefix} ${combinator} ${factor}`
}

function tryFactorLevel(
  members: string[],
  context: string[] | null,
  // Round 24 / m5 (body-only, L2071): the 1-based ancestor level in
  // computeNestingContext's chain (outermost first) — see the guard
  // below.
  depth: number,
  // Round 30 / R30-2: the scope id, threaded to stripScopePseudos.
  id?: string,
): string | null {
  // Round 24 / M2 (4820300631): a uniformly relative level factors
  // here — see tryFactorRelativeLevel. `undefined` means "not a
  // relative level": fall through to the plain factoring path below.
  // `null` means grouping does not apply: materialise as before.
  const relative = tryFactorRelativeLevel(members, context, id)
  if (relative !== undefined) return relative
  const stripped: string[] = []
  for (const member of members) {
    let parsed: selectorParser.Root
    try {
      parsed = selectorParser().astSync(member)
    } catch {
      return null
    }
    const sel = parsed.nodes[0]
    let hasNesting = false
    sel.walk(node => {
      if (node.type === 'nesting') hasNesting = true
    })
    const first = sel.at(0)
    if (hasNesting || (first && first.type === 'combinator')) return null
    if (
      sel.nodes.some(
        node =>
          node.type === 'pseudo' &&
          (node.value === ':global' || node.value === '::v-global'),
      )
    ) {
      return null
    }
    const s = stripScopePseudos(member, false, id)
    if (!s || selectorListHasPseudoElement(s)) return null
    // Round 21 / m3 (4819179617): a member holding a top-level
    // combinator (`.a .b`) must be resolved against the prefix
    // per-member FIRST — factoring it into `:is(...)` AFTER the prefix
    // (`.outer :is(.a .b, .c)`) lets the `.a` sit ABOVE `.outer`,
    // while the per-member form (`.outer .a .b`) keeps it below (an
    // unscoped `.e` that only matches `+ .e` took the global red,
    // verified in Chromium 131). The stripped member is checked, so
    // a combinator exposed by stripping (e.g. `:deep(.a .b)` ->
    // `.a .b`) counts too. A null context (outermost level) needs no
    // prefix, so the compact factoring stays correct there; single-
    // compound members are unaffected.
    // Round 22 / m5 (4819590004): the per-member path doubles the
    // context text per level — every member embeds the whole previous
    // context, so 18 levels of `.a .b, .c .d` above `+ .e` wrote a
    // ~9,4 MB qualifier in 127 dtk. The guard below therefore returns
    // null ONLY while the exact expansion fits a budget
    // (`members × context bytes <= 2048` — shallow nesting keeps the
    // round-21 prefix exactly); past the budget the level factors
    // instead, so the context grows by one factor per level and the
    // qualifier stays bounded (N=18: a few KB, milliseconds). The
    // factored chain past the cap is a SUPERSET for combinator
    // members — `.a` may sit above the context, the same over-match
    // class the round-21 guard removed — accepted ONLY past the cap,
    // where exactness is exponentially expensive and the alternative
    // is a multi-megabyte qualifier. The budget counts the exact
    // expansion's own output, so it also bounds the fallback in
    // computeNestingContext, which never sees a context larger than
    // the cap plus one level.
    // Round 24 / m5 (body-only, L2071): the budget counts TEXT, not
    // nesting depth — a single 1.025-character context entry
    // (`.LONG`) at depth 2 already reads `2 × 1.025 = 2.050 > 2048`,
    // so the level factored (`.LONG :is(.a .b, .c)`) and an unscoped
    // `.e` that only matches `+ .e` took the global red (verified in
    // Chromium 131) — even though the exact expansion there is just
    // 2 members and the old comment's "it never fires for shallow
    // nesting" was false for it. The doubling the budget exists to
    // stop only compounds over DEPTH, so a shallow level stays exact
    // however long one context entry is: the guard below returns null
    // while `depth <= 2` regardless of bytes. Past depth 2 the byte
    // budget applies as before, so deep nesting still factors and
    // stays bounded (round-22 N=18 unchanged). Residual: a long
    // context entry at depth 3+ still factors — the exemption covers
    // shallow nesting only.
    if (context !== null) {
      const strippedRoot = selectorParser().astSync(s)
      if (
        strippedRoot.nodes[0].nodes.some(
          node => node.type === 'combinator',
        )
      ) {
        const contextBytes = context.reduce(
          (total, entry) => total + entry.length,
          0,
        )
        if (members.length * contextBytes <= 2048 || depth <= 2)
          return null
      }
    }
    stripped.push(s)
  }
  // A single member needs no grouping — the member itself is the
  // factor, so one-level contexts keep their old spelling (`:is(.a)`
  // would only add a redundant wrapper around it).
  const factor =
    stripped.length === 1 ? stripped[0] : `:is(${stripped.join(', ')})`
  if (context === null) return factor
  if (context.length === 1) return `${context[0]} ${factor}`
  return `${groupedContextPseudo(context).toString()} ${factor}`
}

// Round 27 / G2 (4821629568): whether the authored member's FIRST
// top-level `:global()` is preceded only by combinators — the same
// condition the main rewrite's in-place unwrap uses (round 26 / F2).
// Such a member names a relation to the context (`.outer +
// :global(.g)`), not a prefix to discard, so the context strip must
// keep the resolved anchor (`.outer + .g`) instead of reducing it to
// `.g` — otherwise the descendant qualifier admits an unscoped
// sibling through the outermost `.g`. A prefix compound
// (`.prefix :global(.b)`) or a `:global()` with no leading combinator
// keeps the round-14 / round-21 whole-selector replacement.
// Round 28 / R28-2 (4821948910): the prefix may also hold a scope
// pseudo the main rewrite unwraps IN PLACE before it ever reaches
// the `:global()` — `:slotted(.s)` / `:deep(.x)` splice their inner
// selector into the selector (and the spliced nodes land in
// `unwrappedNodes`, so the main rewrite's prefix test accepts them).
// Such a pseudo is not an authored prefix compound: `:slotted(.s) +
// :global(.g)` must keep `.outer .s + .g`, like `+ :global(.g)`
// keeps `.outer + .g`. A `:global()` / `:is()` / class in the prefix
// still fails the test, so a real authored prefix
// (`.foo :global(.g)`) keeps the whole-selector replacement.
function hasLeadingCombinatorGlobal(member: string): boolean {
  let result = false
  try {
    selectorParser(selectors => {
      selectors.each(selector => {
        const globalIndex = selector.nodes.findIndex(
          n =>
            n.type === 'pseudo' &&
            (n.value === ':global' || n.value === '::v-global'),
        )
        if (globalIndex === -1) return
        const prefix = selector.nodes.slice(0, globalIndex)
        result =
          prefix.length > 0 &&
          prefix.every(
            x =>
              x.type === 'combinator' ||
              (x.type === 'pseudo' &&
                (x.value === ':slotted' ||
                  x.value === '::v-slotted' ||
                  x.value === ':deep' ||
                  x.value === '::v-deep')),
          )
      })
    }).processSync(member)
  } catch {
    return false
  }
  return result
}

// The nesting context of a rule: its ancestor rules' selectors,
// outermost first, each resolved against the context built so far and
// scope-pseudo stripped (round 14 / F1). At-rules in the chain
// (`@media` / `@supports`) contribute nothing — they are not selector
// nesting. An ancestor's AUTHORED selector is used (stashed as
// `__authoredSelector` when it was processed), because by the time a
// nested rule is reached the ancestor's selector is already rewritten.
// Resolution runs BEFORE stripping: an ancestor `& :global(.x)` must
// resolve `&` first and only then let `:global()` discard the prefix
// (otherwise the strip would drop the `&` and the context would wrongly
// gain the outer ancestor — `.a .x` instead of `.x`).
function computeNestingContext(
  rule: Rule,
  // Round 30 / R30-2: the scope id, threaded to stripScopePseudos.
  id?: string,
): string[] | null {
  const chain: Rule[] = []
  let parent: Container | Document | undefined = rule.parent
  while (parent && parent.type !== 'root') {
    if (parent.type === 'rule') {
      chain.unshift(parent as Rule)
    }
    parent = parent.parent
  }
  if (chain.length === 0) return null
  let context: string[] | null = null
  for (let i = 0; i < chain.length; i++) {
    const ancestor = chain[i]
    const authored =
      (ancestor as any).__authoredSelector ?? ancestor.selector
    const members: string[] = []
    selectorParser(selectors => {
      selectors.each(sel => {
        members.push(sel.toString().trim())
      })
    }).processSync(authored)
    const factored = tryFactorLevel(members, context, i + 1, id)
    if (factored !== null) {
      context = [factored]
      continue
    }
    const resolved: string[] = []
    for (const member of members) {
      // Round 27 / G2 (4821629568): a member whose `:global()` is
      // preceded only by a leading combinator names a relation to
      // the context (`.outer + :global(.g)`), not a prefix to discard
      // — strip it with the leading context kept, like the
      // global-branch qualifier already does (round 25 / m2), so the
      // context keeps `.outer + .g` instead of reducing to `.g`.
      const keepLeading = hasLeadingCombinatorGlobal(member)
      for (const r of resolveSelectorAgainstContext(member, context, true)) {
        resolved.push(stripScopePseudos(r, keepLeading, id))
      }
    }
    context = resolved
  }
  return context
}

// Strip compile-time scope pseudos from one authored branch selector
// (round 13 / 4816887559), so it can be used as the `:where()`
// qualifier of a branched declaration wrapper: `:slotted(.a)` becomes
// `.a`, `:global(.a)` becomes `.a`, `:deep(.a)` becomes `.a` (with the
// space combinator the main rewrite inserts), and the deprecated `>>>` /
// `/deep/` combinators become a plain space. Scope pseudos nested inside
// `:is()` / `:where()` / `:has()` / `:not()` are stripped too. The
// scope attribute itself is NOT added here — the wrapper supplies it
// (`&[data-v-test-s]` / `&[data-v-test]`), which is exactly the
// decl-only path's per-branch form minus the attribute. Mirrors the
// main rewrite's handling (including taking only the first inner
// selector of `:slotted()`); the parsed tree is throwaway, so inner
// nodes are moved, not cloned.
//
// Round 14 / F2 (4817099915): a `:global()` / `::v-global` that is a
// DIRECT child of the branch selector replaces the WHOLE selector with
// its inner selector — exactly like the main rewrite's
// `selector.replaceWith(n.nodes[0])`, which drops everything before
// AND after the pseudo ("global ignores anything before it", spec
// L~237; verified decl-only: `.prefix :global(.b) .c` -> `.b`,
// `:global(.a) :global(.b)` -> `.a`). Only a direct child counts: a
// `:global()` nested inside `:is()` / `:where()` / `:has()` / `:not()`
// is unwrapped in place by the walk below, mirroring the main rewrite
// (`:is(.a, :global(.b))` -> `:is(.a, .b)` decl-only). `:slotted()` /
// `:deep()` keep in-place unwrapping — their prefixes are semantically
// part of the branch.
// Round 25 / m2 (4821025961): when `keepLeadingContext` is set, the
// whole-selector replacement for a top-level `:global()` is skipped
// and the pseudo is unwrapped in place by the splice pass below, so a
// resolved anchor in front of it (`.outer + :global(.g)` ->
// `.outer + .g`) survives instead of being discarded with the rest of
// the selector. Only the global-branch qualifier for a
// leading-combinator selector uses this — every other caller keeps the
// whole-selector replacement.
// The injection anchor of a `:slotted()` argument's node list, mirroring
// the main rewrite's anchor rule (round 30 / R30-2, 4822892879): the last
// node the walk would inject the slot id after — the last tag / class /
// attribute / id / nesting node (a `:is()` / `:where()` pseudo counts
// only when nothing precedes it); a universal or combinator never takes
// it. A list with no such node (a lone `*`) injects at its own end
// position, so the last node is the anchor there.
function slotInjectionAnchor(
  nodes: readonly selectorParser.Node[],
): selectorParser.Node | undefined {
  let anchor: selectorParser.Node | undefined
  for (const n of nodes) {
    if (
      (n.type !== 'pseudo' &&
        n.type !== 'combinator' &&
        n.type !== 'universal') ||
      (n.type === 'pseudo' &&
        ((n as selectorParser.Pseudo).value === ':is' ||
          (n as selectorParser.Pseudo).value === ':where') &&
        anchor === undefined)
    ) {
      anchor = n
    }
  }
  return anchor ?? nodes[nodes.length - 1]
}

// Whether a `:slotted()` argument's injection anchor — the node the
// main rewrite puts the slot id on — sits in the argument's last
// compound (round 30 / R30-3, 4822892870). The `&[id-s]` wrapper
// appends the id at the END of the parent selector, so it only lands
// on the slotted node when the anchor is the argument's last compound
// (after the last combinator). A lone `*` argument injects at its own
// end position, so it counts as carried.
function slotArgumentAnchorInLastCompound(
  argNodes: readonly selectorParser.Node[],
): boolean {
  const anchor = slotInjectionAnchor(argNodes)
  if (!anchor) return true
  let lastCombinator = -1
  argNodes.forEach((n, i) => {
    if (n.type === 'combinator') lastCombinator = i
  })
  return argNodes.indexOf(anchor) > lastCombinator
}

// Whether a grouping pseudo (`:is()` / `:where()`) used as a slot
// argument's injection anchor needs the slot id placed per
// alternative (round 31 / R31-4, 4823256116). An id appended AFTER
// the grouping lands on the element the grouping matches — its last
// compound — which is the anchor only when every alternative's
// anchor sits in its last compound. A descendant-tailed alternative
// (`.s *`) matches the descendant, not the slotted `.s`, so the
// after-grouping id rejects matches the main rewrite admits. Nested
// groupings recurse: the decision is made per alternative.
function groupingNeedsPerAlternativeSlotId(
  grouping: selectorParser.Pseudo,
): boolean {
  return grouping.nodes.some(alt => {
    const anchor = slotInjectionAnchor(alt.nodes)
    if (!anchor) return false
    if (
      anchor.type === 'pseudo' &&
      ((anchor as selectorParser.Pseudo).value === ':is' ||
        (anchor as selectorParser.Pseudo).value === ':where')
    ) {
      // Round 32 / R32-5 (4823962984): a nested grouping that is NOT
      // in the enclosing alternative's last compound (e.g.
      // `:is(.s, .t) *` — the grouping is followed by `*`) matches
      // the descendant, not the slotted node — the slot id must be
      // placed per alternative. Recursing into the nested grouping
      // would check the nested alternatives' own compounds (`.s` /
      // `.t` are in theirs) and wrongly return false, so the id
      // would fall after the outer grouping.
      if (!slotArgumentAnchorInLastCompound(alt.nodes)) return true
      return groupingNeedsPerAlternativeSlotId(
        anchor as selectorParser.Pseudo,
      )
    }
    return !slotArgumentAnchorInLastCompound(alt.nodes)
  })
}

// Place the slot id on each alternative's own injection anchor inside
// a grouping pseudo (round 31 / R31-4, 4823256116), mirroring the
// main rewrite's per-alternative recursion (`.s[data-v-test-s] *`,
// `.t[data-v-test-s]`). A leading universal in an alternative is
// dropped first (+ its space combinator), like the main rewrite's
// `universal` branch and the R29-2 normalisation — a lone `*`
// alternative is kept. Nested groupings recurse.
function injectSlotIdInGroupingAlternatives(
  grouping: selectorParser.Pseudo,
  id: string,
): void {
  grouping.nodes.forEach(alt => {
    if (
      alt.nodes.length >= 2 &&
      alt.nodes[0].type === 'universal'
    ) {
      const second = alt.nodes[1]
      alt.removeChild(alt.nodes[0])
      if (
        second.type === 'combinator' &&
        (second as selectorParser.Combinator).value === ' '
      ) {
        alt.removeChild(second)
      }
    }
    const anchor = slotInjectionAnchor(alt.nodes)
    if (!anchor) return
    if (
      anchor.type === 'pseudo' &&
      ((anchor as selectorParser.Pseudo).value === ':is' ||
        (anchor as selectorParser.Pseudo).value === ':where')
    ) {
      injectSlotIdInGroupingAlternatives(anchor as selectorParser.Pseudo, id)
      return
    }
    // Round 32 / R32-6 (4823963006): the parser keeps the whitespace
    // before `)` / `,` as the anchor's trailing spaces — inserting
    // the attribute after the anchor would serialise it as
    // `.t [data-v-test-s]` (a descendant combinator) instead of
    // `.t[data-v-test-s]`. Clear it first (the main rewrite already
    // cleans this whitespace on its own path).
    ;(anchor as selectorParser.Node).spaces.after = ''
    alt.insertAfter(
      // Nodes of a parsed selector are never a `Selector` (see
      // `NonSelectorNode` above); the anchor comes from `alt.nodes`.
      anchor as NonSelectorNode,
      selectorParser.attribute({
        attribute: `${id}-s`,
        value: `${id}-s`,
        raws: {},
        quoteMark: `"`,
      }),
    )
  })
}

function stripScopePseudos(
  branchSelector: string,
  keepLeadingContext = false,
  // Round 30 / R30-2 (4822892879): the scope id, when known — needed
  // to carry the slot id onto a `:slotted()` argument's injection
  // anchor in the reconstructed qualifier. Without it the qualifier
  // stays ID-free (its old behaviour, kept for callers that cannot
  // supply an id).
  id?: string,
  // Round 37 / R37-m5+m7 (4828174219 + 4828174209): when true, the
  // slot id is carried onto the argument's injection anchor even
  // without a dropped leading universal — the anchor qualifier for
  // a nesting anchor whose `&` stays bare (`.s[data-v-test-s] *`).
  // Only the anchor qualifier passes true; the plain qualifier
  // keeps the old gate, so wrapper expectations (round 30) are
  // untouched.
  carrySlotIdOnAnchor = false,
): string {
  return selectorParser(selectors => {
    selectors.each(selector => {
      if (keepLeadingContext) return
      const globalIndex = selector.nodes.findIndex(
        n =>
          n.type === 'pseudo' &&
          (n.value === ':global' || n.value === '::v-global'),
      )
      if (globalIndex === -1) return
      const globalPseudo = selector.nodes[globalIndex] as selectorParser.Pseudo
      if (!globalPseudo.nodes || globalPseudo.nodes.length === 0) return
      const inner = stripScopePseudos(
        globalPseudo.nodes[0].toString().trim(),
        false,
        id,
      )
      selector.removeAll()
      const innerRoot = selectorParser().astSync(inner)
      const innerNodes: NonSelectorNode[] = []
      innerRoot.nodes[0].each(node => {
        innerNodes.push(node as NonSelectorNode)
      })
      for (const node of innerNodes) {
        selector.append(node)
      }
    })
    // Collect the scope pseudos first: splicing while walking would
    // skip nodes. Processed last-to-first, earlier indices stay valid,
    // and a scope pseudo nested inside another is stripped before its
    // container is spliced out.
    const pseudos: selectorParser.Pseudo[] = []
    selectors.walkPseudos(pseudo => {
      const value = pseudo.value
      if (
        value === ':slotted' ||
        value === '::v-slotted' ||
        value === ':deep' ||
        value === '::v-deep' ||
        value === ':global' ||
        value === '::v-global'
      ) {
        pseudos.push(pseudo)
      }
    })
    selectors.walkCombinators(combinator => {
      if (combinator.value === '>>>' || combinator.value === '/deep/') {
        combinator.value = ' '
        combinator.spaces.before = combinator.spaces.after = ''
      }
    })
    for (const pseudo of pseudos.reverse()) {
      const parent = pseudo.parent
      if (!parent) continue
      if (pseudo.nodes && pseudo.nodes.length > 0) {
        const innerNodes: selectorParser.Node[] = []
        pseudo.nodes[0].each(node => {
          innerNodes.push(node)
        })
        // Round 29 / R29-2 (4822399833): the main rewrite drops a
        // leading `*` (+ its space combinator) at the start of a
        // `:slotted()` argument (its `universal` branch: `* .s` ->
        // `.s[xxx-s]`), but this strip kept the raw `* ` in the
        // preserved nesting context — so a branch qualifier demanded
        // `.outer * .s + .g .e`, which cannot match a direct-child
        // `.s` (verified in Chromium 131). Mirror that normalisation
        // here: drop a leading universal at the start of the slot
        // argument, plus the space combinator after it. A `*` that is
        // NOT first in the argument (`:slotted(.s *)`) is untouched,
        // and a lone `*` argument is kept (dropping it would empty
        // the splice).
        let start = 0
        if (
          (pseudo.value === ':slotted' ||
            pseudo.value === '::v-slotted') &&
          innerNodes.length >= 2 &&
          innerNodes[0].type === 'universal'
        ) {
          const second = innerNodes[1]
          start = 1
          if (
            second.type === 'combinator' &&
            (second as selectorParser.Combinator).value === ' '
          ) {
            start = 2
          }
        }
        let last: selectorParser.Node = pseudo
        for (let i = start; i < innerNodes.length; i++) {
          parent.insertAfter(last, innerNodes[i])
          last = innerNodes[i]
        }
        // Round 30 / R30-2 (4822892879): when a leading universal was
        // dropped from a `:slotted()` argument, the main rewrite still
        // injects the slot id on the argument's injection anchor
        // (`.s[data-v-test-s]`) — but this strip left the qualifier
        // ID-free (`.outer .s + .g .e`), so it matched through an
        // outer `.g` and an untagged `.s`, giving `.e` red though it
        // is not a descendant of the `.g` the slot branch selected
        // (verified in Chromium 131). Carry the slot id onto the
        // anchor in the reconstructed qualifier. Inside `:where()` the
        // attribute adds no specificity — it only narrows the match to
        // slotted content.
        // Round 31 / R31-4 (4823256116): when the anchor is a
        // grouping pseudo (`:is()` / `:where()`), an id appended
        // after it lands on the element the grouping matches — for a
        // descendant-tailed alternative (`.s *`) that is the
        // descendant, not the slotted `.s`, so the qualifier rejected
        // matches the main rewrite admits (verified in Chromium 131).
        // Recurse into the alternatives instead, placing the id on
        // each alternative's own anchor — but only when some
        // alternative needs it; plain alternatives (`.s`, `.t`)
        // keep the after-grouping form, which is equivalent there
        // and already pinned by existing expectations.
        // Round 37 / R37-m5+m7 (4828174219 + 4828174209): the same
        // carry applies when the caller asks for it even without a
        // dropped leading universal — a `:slotted(.s *)` qualifier
        // for a bare nesting anchor needs `.s[data-v-test-s] *`,
        // not the ID-free `.s *` (the anchor is `.s`, not the `*`
        // subject the bare `&` would otherwise leave unchecked).
        if (
          id !== undefined &&
          (pseudo.value === ':slotted' ||
            pseudo.value === '::v-slotted') &&
          (start > 0 || carrySlotIdOnAnchor)
        ) {
          const anchor = slotInjectionAnchor(innerNodes.slice(start))
          if (anchor) {
            if (
              anchor.type === 'pseudo' &&
              ((anchor as selectorParser.Pseudo).value === ':is' ||
                (anchor as selectorParser.Pseudo).value === ':where') &&
              groupingNeedsPerAlternativeSlotId(
                anchor as selectorParser.Pseudo,
              )
            ) {
              injectSlotIdInGroupingAlternatives(
                anchor as selectorParser.Pseudo,
                id,
              )
            } else {
              // Round 38 / R38-1 (4828844837): the parser keeps the
              // whitespace before `)` / `,` as the anchor's trailing
              // spaces — inserting the attribute after the anchor
              // would serialise it as `.u [data-v-test-s]` (a
              // descendant combinator) instead of `.u[data-v-test-s]`
              // (verified in Chromium 131: the `.c` under a
              // slot-tagged `.u` stayed plain). Clear it first,
              // like the grouping path above (round 32 / R32-6).
              ;(anchor as selectorParser.Node).spaces.after = ''
              parent.insertAfter(
                anchor,
                selectorParser.attribute({
                  attribute: `${id}-s`,
                  value: `${id}-s`,
                  raws: {},
                  quoteMark: `"`,
                }),
              )
            }
          }
        }
        if (pseudo.value === ':deep' || pseudo.value === '::v-deep') {
          const prev = parent.at(parent.index(pseudo) - 1)
          if (!prev || !isSpaceCombinator(prev)) {
            parent.insertAfter(
              pseudo,
              selectorParser.combinator({ value: ' ' }),
            )
          }
        }
        parent.removeChild(pseudo)
      } else {
        parent.removeChild(pseudo)
      }
    }
  }).processSync(branchSelector)
}

scopedPlugin.postcss = true
export default scopedPlugin
