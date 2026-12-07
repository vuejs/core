import {
  type SFCStyleCompileOptions,
  compileStyle,
  compileStyleAsync,
} from '../src/compileStyle'
import path from 'node:path'
import postcss, { type AtRule, type Declaration, type Rule } from 'postcss'

export function compileScoped(
  source: string,
  options?: Partial<SFCStyleCompileOptions>,
): string {
  const res = compileStyle({
    source,
    filename: 'test.css',
    id: 'data-v-test',
    scoped: true,
    ...options,
  })
  if (res.errors.length) {
    res.errors.forEach(err => {
      console.error(err)
    })
    expect(res.errors.length).toBe(0)
  }
  return res.code
}

// Round 20 / n1 (nitpick): the declaration lookup shared by the
// three round-12 fixtures — they used to carry three identical
// copies of it. The lookup takes the declarations collected for
// one output (one walk, once per output) and returns every
// `color: <value>` declaration under a rule whose selector list
// matches exactly; the ancestry and layer assertions in the
// fixtures reuse these same nodes.
// Round 17 / F7 (4821818240): a duplicated declaration in a rule
// whose selector LIST contains the expected selector plus an extra
// (e.g. `expected, .other` outside the condition) applies when
// the condition is false — the lookup matches the selector list
// EXACTLY, so a widened list never counts.
// Round 18 / m4 (4822488554): match the selector list EXACTLY
// (same parts, same length) — a rule whose list was widened
// (`.foreign, ` prepended) must not count, or its stray copy
// applies to `.foreign` and is never seen.
// Round 19 / m6 (4823065875): only declarations whose NEAREST
// enclosing rule is the matched rule count — declarations under
// `@media`/`@supports` still count, because at-rules are not
// rules; a stray copy in a nested `.foreign` rule does not.
const selectorList = (selector: string): string[] => {
  const parts: string[] = []
  let depth = 0
  let start = 0
  for (let i = 0; i < selector.length; i++) {
    const ch = selector[i]
    if (ch === '(') depth++
    else if (ch === ')') depth--
    else if (ch === ',' && depth === 0) {
      parts.push(selector.slice(start, i).trim())
      start = i + 1
    }
  }
  parts.push(selector.slice(start).trim())
  return parts
}
const declsFor = (
  colorDecls: Declaration[],
  selector: string,
  value: string,
): Declaration[] => {
  const expected = selectorList(selector)
  return colorDecls.filter(decl => {
    if (decl.value !== value) return false
    let owner: any = decl.parent
    while (owner && owner.type !== 'rule') owner = owner.parent
    if (!owner) return false
    const parts = selectorList(owner.selector)
    return (
      parts.length === expected.length &&
      expected.every(part => parts.includes(part))
    )
  })
}

describe('SFC scoped CSS', () => {
  test('simple selectors', () => {
    expect(compileScoped(`h1 { color: red; }`)).toMatch(
      `h1[data-v-test] { color: red;`,
    )
    expect(compileScoped(`.foo { color: red; }`)).toMatch(
      `.foo[data-v-test] { color: red;`,
    )
  })

  test('descendent selector', () => {
    expect(compileScoped(`h1 .foo { color: red; }`)).toMatch(
      `h1 .foo[data-v-test] { color: red;`,
    )

    // #13387
    expect(
      compileScoped(`main {
  width: 100%;
  > * {
    max-width: 200px;
  }
}`),
    ).toMatchInlineSnapshot(`
      "main {
&[data-v-test] {
  width: 100%;
}
> *[data-v-test] {
    max-width: 200px;
}
}"`)
  })

  test('nesting selector', () => {
    expect(compileScoped(`h1 { color: red; .foo { color: red; } }`)).toMatch(
      `h1 {\n&[data-v-test] { color: red;\n}\n.foo[data-v-test] { color: red;`,
    )
  })

  test('nesting selector with atrule and comment', () => {
    expect(
      compileScoped(
        `h1 {
color: red;
/*background-color: pink;*/
@media only screen and (max-width: 800px) {
  background-color: green;
  .bar { color: white }
}
.foo { color: red; }
}`,
      ),
    ).toMatch(
      `h1 {
&[data-v-test] {
color: red
/*background-color: pink;*/
}
@media only screen and (max-width: 800px) {
&[data-v-test] {
  background-color: green
}
.bar[data-v-test] { color: white
}
}
.foo[data-v-test] { color: red;
}
}`,
    )
  })

  test('multiple selectors', () => {
    expect(compileScoped(`h1 .foo, .bar, .baz { color: red; }`)).toMatch(
      `h1 .foo[data-v-test], .bar[data-v-test], .baz[data-v-test] { color: red;`,
    )
  })

  test('pseudo class', () => {
    expect(compileScoped(`.foo:after { color: red; }`)).toMatch(
      `.foo[data-v-test]:after { color: red;`,
    )
  })

  test('pseudo element', () => {
    expect(compileScoped(`::selection { display: none; }`)).toMatch(
      '[data-v-test]::selection {',
    )
  })

  test('spaces before pseudo element', () => {
    const code = compileScoped(`.abc, ::selection { color: red; }`)
    expect(code).toMatch('.abc[data-v-test],')
    expect(code).toMatch('[data-v-test]::selection {')
  })

  test('::v-deep', () => {
    expect(compileScoped(`:deep(.foo) { color: red; }`)).toMatchInlineSnapshot(`
      "[data-v-test] .foo { color: red;
      }"
    `)
    expect(compileScoped(`::v-deep(.foo) { color: red; }`))
      .toMatchInlineSnapshot(`
      "[data-v-test] .foo { color: red;
      }"
    `)
    expect(compileScoped(`::v-deep(.foo .bar) { color: red; }`))
      .toMatchInlineSnapshot(`
      "[data-v-test] .foo .bar { color: red;
      }"
    `)
    expect(compileScoped(`.baz .qux ::v-deep(.foo .bar) { color: red; }`))
      .toMatchInlineSnapshot(`
      ".baz .qux[data-v-test] .foo .bar { color: red;
      }"
    `)
    expect(compileScoped(`:is(.foo :deep(.bar)) { color: red; }`))
      .toMatchInlineSnapshot(`
      ":is(.foo[data-v-test] .bar) { color: red;
      }"
    `)
    expect(compileScoped(`:where(.foo :deep(.bar)) { color: red; }`))
      .toMatchInlineSnapshot(`
      ":where(.foo[data-v-test] .bar) { color: red;
      }"
    `)
    expect(compileScoped(`:is(:deep(.foo)) .bar { color: red; }`))
      .toMatchInlineSnapshot(`
      ":is([data-v-test] .foo) .bar { color: red;
      }"
    `)
    expect(compileScoped(`:where(:deep(.foo)) .bar { color: red; }`))
      .toMatchInlineSnapshot(`
      ":where([data-v-test] .foo) .bar { color: red;
      }"
    `)
    expect(compileScoped(`:is(:deep(.foo), .bar) .baz { color: red; }`))
      .toMatchInlineSnapshot(`
      ":is([data-v-test] .foo) .baz, :is(.bar) .baz[data-v-test] { color: red;
      }"
    `)
    expect(compileScoped(`:where(:deep(.foo), .bar) .baz { color: red; }`))
      .toMatchInlineSnapshot(`
      ":where([data-v-test] .foo) .baz, :where(.bar) .baz[data-v-test] { color: red;
      }"
    `)
    expect(compileScoped(`:not(:deep(.foo)) .bar { color: red; }`))
      .toMatchInlineSnapshot(`
      ":not([data-v-test] .foo) .bar { color: red;
      }"
    `)
    expect(compileScoped(`:has(:deep(.foo)) .bar { color: red; }`))
      .toMatchInlineSnapshot(`
      ":has([data-v-test] .foo) .bar { color: red;
      }"
    `)
    expect(compileScoped(`:has(:deep(.foo), .bar) .baz { color: red; }`))
      .toMatchInlineSnapshot(`
      ":has([data-v-test] .foo) .baz, :has(.bar) .baz[data-v-test] { color: red;
      }"
    `)
    expect(compileScoped(`:deep(.foo) { color: red; .bar { color: red; } }`))
      .toMatchInlineSnapshot(`
      "[data-v-test] .foo { color: red;
      .bar { color: red;
      }
      }"
    `)
  })

  test('::v-slotted', () => {
    expect(compileScoped(`:slotted(.foo) { color: red; }`))
      .toMatchInlineSnapshot(`
    ".foo[data-v-test-s] { color: red;
    }"
  `)
    expect(compileScoped(`::v-slotted(.foo) { color: red; }`))
      .toMatchInlineSnapshot(`
      ".foo[data-v-test-s] { color: red;
      }"
    `)
    expect(compileScoped(`::v-slotted(.foo .bar) { color: red; }`))
      .toMatchInlineSnapshot(`
      ".foo .bar[data-v-test-s] { color: red;
      }"
    `)
    expect(compileScoped(`.baz .qux ::v-slotted(.foo .bar) { color: red; }`))
      .toMatchInlineSnapshot(`
      ".baz .qux .foo .bar[data-v-test-s] { color: red;
      }"
    `)
  })

  test('::v-global', () => {
    expect(compileScoped(`:global(.foo) { color: red; }`))
      .toMatchInlineSnapshot(`
    ".foo { color: red;
    }"
  `)
    expect(compileScoped(`::v-global(.foo) { color: red; }`))
      .toMatchInlineSnapshot(`
      ".foo { color: red;
      }"
    `)
    expect(compileScoped(`::v-global(.foo .bar) { color: red; }`))
      .toMatchInlineSnapshot(`
      ".foo .bar { color: red;
      }"
    `)
    // global ignores anything before it
    expect(compileScoped(`.baz .qux ::v-global(.foo .bar) { color: red; }`))
      .toMatchInlineSnapshot(`
      ".foo .bar { color: red;
      }"
    `)
  })

  test(':is() and :where() with multiple selectors', () => {
    expect(compileScoped(`:is(.foo) { color: red; }`)).toMatchInlineSnapshot(`
      ":is(.foo[data-v-test]) { color: red;
      }"
    `)
    expect(compileScoped(`:where(.foo, .bar) { color: red; }`))
      .toMatchInlineSnapshot(`
      ":where(.foo[data-v-test], .bar[data-v-test]) { color: red;
      }"
    `)
    expect(compileScoped(`:is(.foo, .bar) div { color: red; }`))
      .toMatchInlineSnapshot(`
      ":is(.foo, .bar) div[data-v-test] { color: red;
      }"
    `)
  })

  // #10511
  test(':is() and :where() in compound selectors', () => {
    expect(
      compileScoped(`.div { color: red; } .div:where(:hover) { color: blue; }`),
    ).toMatchInlineSnapshot(`
      ".div[data-v-test] { color: red;
      }
      .div[data-v-test]:where(:hover) { color: blue;
      }"
    `)

    expect(
      compileScoped(`.div { color: red; } .div:is(:hover) { color: blue; }`),
    ).toMatchInlineSnapshot(`
      ".div[data-v-test] { color: red;
      }
      .div[data-v-test]:is(:hover) { color: blue;
      }"
    `)

    expect(
      compileScoped(
        `.div { color: red; } .div:where(.foo:hover) { color: blue; }`,
      ),
    ).toMatchInlineSnapshot(`
      ".div[data-v-test] { color: red;
      }
      .div[data-v-test]:where(.foo:hover) { color: blue;
      }"
    `)

    expect(
      compileScoped(
        `.div { color: red; } .div:is(.foo:hover) { color: blue; }`,
      ),
    ).toMatchInlineSnapshot(`
      ".div[data-v-test] { color: red;
      }
      .div[data-v-test]:is(.foo:hover) { color: blue;
      }"
    `)
  })

  test('media query', () => {
    expect(compileScoped(`@media print { .foo { color: red }}`))
      .toMatchInlineSnapshot(`
      "@media print {
      .foo[data-v-test] { color: red
      }}"
    `)
  })

  test('supports query', () => {
    expect(compileScoped(`@supports(display: grid) { .foo { display: grid }}`))
      .toMatchInlineSnapshot(`
      "@supports(display: grid) {
      .foo[data-v-test] { display: grid
      }}"
    `)
  })

  test('scoped keyframes', () => {
    const style = compileScoped(
      `
.anim {
  animation: color 5s infinite, other 5s;
}
.anim-2 {
  animation-name: color;
  animation-duration: 5s;
}
.anim-3 {
  animation: 5s color infinite, 5s other;
}
.anim-multiple {
  animation: color 5s infinite, opacity 2s;
}
.anim-multiple-2 {
  animation-name: color, opacity;
  animation-duration: 5s, 2s;
}

@keyframes color {
  from { color: red; }
  to { color: green; }
}
@-webkit-keyframes color {
  from { color: red; }
  to { color: green; }
}
@keyframes opacity {
  from { opacity: 0; }
  to { opacity: 1; }
}
@-webkit-keyframes opacity {
  from { opacity: 0; }
  to { opacity: 1; }
}
    `,
      { id: 'data-v-test' },
    )

    expect(style).toContain(
      `.anim[data-v-test] {\n  animation: color-test 5s infinite, other 5s;`,
    )
    expect(style).toContain(
      `.anim-2[data-v-test] {\n  animation-name: color-test`,
    )
    expect(style).toContain(
      `.anim-3[data-v-test] {\n  animation: 5s color-test infinite, 5s other;`,
    )
    expect(style).toContain(`@keyframes color-test {`)
    expect(style).toContain(`@-webkit-keyframes color-test {`)

    expect(style).toContain(
      `.anim-multiple[data-v-test] {\n  animation: color-test 5s infinite,opacity-test 2s;`,
    )
    expect(style).toContain(
      `.anim-multiple-2[data-v-test] {\n  animation-name: color-test,opacity-test;`,
    )
    expect(style).toContain(`@keyframes opacity-test {\nfrom { opacity: 0;`)
    expect(style).toContain(
      `@-webkit-keyframes opacity-test {\nfrom { opacity: 0;`,
    )
  })

  // vue-loader/#1370
  test('spaces after selector', () => {
    expect(compileScoped(`.foo , .bar { color: red; }`)).toMatchInlineSnapshot(`
      ".foo[data-v-test], .bar[data-v-test] { color: red;
      }"
    `)
  })

  describe('deprecated syntax', () => {
    test('::v-deep as combinator', () => {
      expect(compileScoped(`::v-deep .foo { color: red; }`))
        .toMatchInlineSnapshot(`
        "[data-v-test] .foo { color: red;
        }"
      `)
      expect(compileScoped(`.bar ::v-deep .foo { color: red; }`))
        .toMatchInlineSnapshot(`
        ".bar[data-v-test] .foo { color: red;
        }"
      `)
      expect(
        `::v-deep usage as a combinator has been deprecated.`,
      ).toHaveBeenWarned()
    })

    test('>>> (deprecated syntax)', () => {
      const code = compileScoped(`>>> .foo { color: red; }`)
      expect(code).toMatchInlineSnapshot(`
        "[data-v-test] .foo { color: red;
        }"
      `)
      expect(
        `the >>> and /deep/ combinators have been deprecated.`,
      ).toHaveBeenWarned()
    })

    test('/deep/ (deprecated syntax)', () => {
      const code = compileScoped(`/deep/ .foo { color: red; }`)
      expect(code).toMatchInlineSnapshot(`
        "[data-v-test] .foo { color: red;
        }"
      `)
      expect(
        `the >>> and /deep/ combinators have been deprecated.`,
      ).toHaveBeenWarned()
    })
  })

test('fix #15205: scoped selector list with :deep and nesting', () => {
  const css = `
.a,
.b :deep(.c) {
  color: red;
  > span { color: blue; }
}
`
  const result = compileScoped(css)
  expect(result).toMatch('.b[data-v-test] .c')
  // `.a`'s scope is carried by the &[data-v-test] wrapper (Vue's nesting
  // convention: outer selectors stay bare, cf. the 'nesting selector'
  // test). Before the fix the wrapper was a bare `&`, so `.a`'s
  // declarations leaked globally.
  expect(result).toMatch('&[data-v-test]')
  expect(result).not.toMatch('& {')
  expect(result).toMatch('> span[data-v-test]')
  // The mixed list is split per selector, so the shared wrapper can no
  // longer force the scope attribute onto the :deep() target: `.c` in a
  // child component must still match.
  expect(result).not.toMatch('.c[data-v-test]')
})

test('fix #15205: :is() with mixed :deep branches and nesting splits per branch', () => {
  const css = `
:is(.a, .b :deep(.c)) {
  color: red;
  > span { color: blue; }
}
`
  const result = compileScoped(css)
  // Each branch carries its own scope, so an unrelated `.a` no longer
  // inherits the declarations. Round 3 #16588 F7 (4816356598): the
  // rule itself splits per branch now, so the nested rules scope per
  // branch too — the ordinary branch's `> span` takes the id, the
  // deep branch's stays bare (previously both stayed unscoped via the
  // rule-level deep flag, leaking the style onto child-component root
  // elements under `.a`). The deep branch carries no trailing id
  // either (round 1 / 4816074030): it would land on the `.c` target
  // itself, which can never carry it.
  expect(result).toMatch(':is(.a[data-v-test])')
  expect(result).toMatch(':is(.b[data-v-test] .c)')
  expect(result).not.toMatch('.c[data-v-test]')
  expect(result).not.toMatch(/:is\(\.b\[data-v-test\] \.c\)\[data-v-test\]/)
  const ordinaryStart = result.indexOf(':is(.a[data-v-test])')
  const deepStart = result.indexOf(':is(.b[data-v-test] .c)')
  const ordinaryBlock = result.slice(ordinaryStart, deepStart)
  const deepBlock = result.slice(deepStart)
  expect(ordinaryBlock).toMatch('> span[data-v-test]')
  expect(ordinaryBlock).not.toMatch('> span {')
  expect(deepBlock).toMatch('> span {')
  expect(deepBlock).not.toMatch('> span[data-v-test]')
  const whereResult = compileScoped(
    `:where(.a, .b :deep(.c)) { color: red; > span { color: blue; } }`,
  )
  expect(whereResult).toMatch(':where(.a[data-v-test])')
  expect(whereResult).toMatch(':where(.b[data-v-test] .c)')
  expect(whereResult).not.toMatch('.c[data-v-test]')
  expect(whereResult).not.toMatch(
    /:where\(\.b\[data-v-test\] \.c\)\[data-v-test\]/,
  )
  const whereOrdinaryStart = whereResult.indexOf(':where(.a[data-v-test])')
  const whereDeepStart = whereResult.indexOf(':where(.b[data-v-test] .c)')
  const whereOrdinaryBlock = whereResult.slice(
    whereOrdinaryStart,
    whereDeepStart,
  )
  const whereDeepBlock = whereResult.slice(whereDeepStart)
  expect(whereOrdinaryBlock).toMatch('> span[data-v-test]')
  expect(whereOrdinaryBlock).not.toMatch('> span {')
  expect(whereDeepBlock).toMatch('> span {')
  expect(whereDeepBlock).not.toMatch('> span[data-v-test]')
})

test('fix #15205 (round 1): :is() with mixed :deep branches and a nested rule only inside @media splits per branch', () => {
  const css = `
:is(.a, .b :deep(.c)) {
  @media (min-width: 1px) {
    > span { color: red; }
  }
}
`
  const result = compileScoped(css)
  // The nested rule sits inside @media, so the direct-child check used
  // to miss it and the container kept one outer scope id that also
  // constrained the deep `.c` branch. The recursive check splits per
  // branch, like the direct-child case.
  expect(result).toMatch(':is(.a[data-v-test])')
  expect(result).toMatch(':is(.b[data-v-test] .c)')
  expect(result).not.toMatch('.c[data-v-test]')
  // The detached deep branch carries no outer id either (round 1 /
  // 4816074030): an id after the closing paren would land on the deep
  // `.c` target itself.
  expect(result).not.toMatch(/:is\(\.b\[data-v-test\] \.c\)\[data-v-test\]/)
})

test('fix #15205 (round 1): a split deep branch keeps no outer scope id, a split :has() branch keeps its subject id', () => {
  // 4816074030: the detached `.b` branch kept the original rule's
  // `__deep` flag, so the 4058 restoration added an id outside the
  // rewritten pseudo — `:is(.b[data-v-test] .c)[data-v-test]` — and
  // the deep branch could never match.
  const result = compileScoped(
    `:is(.a, .b :deep(.c)) { color: red; > span { color: blue } }`,
  )
  expect(result).toMatch(':is(.a[data-v-test])')
  expect(result).toMatch(':is(.b[data-v-test] .c)')
  expect(result).not.toMatch(/:is\(\.b\[data-v-test\] \.c\)\[data-v-test\]/)
  // A split `:has()` branch is different: there the outer id lands on
  // the subject, an in-component ancestor of the deep target, so the
  // 4058 restoration still applies to it.
  const hasResult = compileScoped(
    `:has(.a, .b :deep(.c)) { color: red; > span { color: blue } }`,
  )
  expect(hasResult).toMatch(':has(.b[data-v-test] .c)[data-v-test]')
  // The unsplit `:has()` subject injection (round 8 / 4815764058) is
  // unchanged.
  expect(
    compileScoped(`:has(.b :deep(.c)) { color: red; > span { color: blue } }`),
  ).toMatch(':has(.b[data-v-test] .c)[data-v-test]')
})

test('fix #15205 (round 1): the reinjection guard checks the target compound, not any ancestor id', () => {
  // 4816074016: an id on an ancestor compound must not suppress
  // injection on the target — the base scopes `.leaf`, which keeps
  // the selector from matching internals of a child component.
  expect(compileScoped(`[data-v-test] .leaf { color: red }`)).toMatch(
    '[data-v-test] .leaf[data-v-test]',
  )
  // The same guard must require the slotted id on a `:slotted()`
  // target: a plain id there does not satisfy the slotted path.
  expect(compileScoped(`:slotted(.x[data-v-test]) { color: red }`)).toMatch(
    '.x[data-v-test][data-v-test-s]',
  )
  // No-duplicate behavior is preserved: a target that already
  // carries the required id is left alone.
  expect(compileScoped(`.leaf[data-v-test] { color: red }`)).toMatch(
    '.leaf[data-v-test] {',
  )
  expect(compileScoped(`.leaf[data-v-test] { color: red }`)).not.toMatch(
    '.leaf[data-v-test][data-v-test]',
  )
  expect(
    compileScoped(`:slotted(.x[data-v-test-s]) { color: red }`),
  ).toMatch('.x[data-v-test-s] {')
  expect(
    compileScoped(`:slotted(.x[data-v-test-s]) { color: red }`),
  ).not.toMatch('.x[data-v-test-s][data-v-test-s]')
  // An author-written id on an earlier compound that is the injection
  // target does not duplicate either (`.a` keeps its single id; the
  // `:is()` branches were unscoped before as well).
  expect(
    compileScoped(`.a[data-v-test] :is(.b, .c) { color: red }`),
  ).toMatch('.a[data-v-test] :is(.b, .c)')
  expect(
    compileScoped(`.a[data-v-test] :is(.b, .c) { color: red }`),
  ).not.toMatch('.a[data-v-test][data-v-test]')
})

test('fix #15205 (round 1): a branch with its own :deep() stays unscoped under an inherited deep ancestor', () => {
  // 4816074027: the inner mixed rule correctly skips splitting under
  // the deep ancestor, but the `.b` branch used to regain a scope id
  // just because it contains `:deep()` — no `.b` inside the deep
  // `.outside` subtree can carry that id, so the branch could never
  // match.
  const result = compileScoped(
    `.host :deep(.outside) { .a, .b :deep(.c) { > span { color: red } } }`,
  )
  expect(result).toMatch('.host[data-v-test] .outside')
  expect(result).toMatch('.a, .b .c')
  expect(result).not.toMatch('.b[data-v-test]')
  expect(result).toMatch('> span {')
})

test('fix #15205 (round 1): descendant scoping follows the expanded branch', () => {
  // 4816074035: the expanded ancestor can match two ordinary `.a`
  // elements, and the ancestor's scope id says nothing about the
  // child span — but the same hoisted rule can also match through
  // the deep `.c` branch, whose spans must stay unscoped. The
  // hoisted rule splits per subject branch: the ordinary copy's
  // subject is `.a`, so its span takes the id; the deep copy's
  // subject is `.c`, so its span stays bare.
  const result = compileScoped(
    `.a, .b :deep(.c) { & + & { > span { color: red } } }`,
  )
  // The first `&` keeps the full list in both copies, so a scoped
  // `.a` followed by a deep `.c` still matches.
  const ordinarySel =
    ':is(.a[data-v-test], .b[data-v-test] .c) + :is(.a[data-v-test])'
  const deepSel =
    ':is(.a[data-v-test], .b[data-v-test] .c) + :is(.b[data-v-test] .c)'
  expect(result).toMatch(ordinarySel)
  expect(result).toMatch(deepSel)
  // Round 3 #16588 F4 (4816356588): the old test only asserted that
  // both span forms appear SOMEWHERE in the output, so it still
  // passed when the compiler swapped the ordinary/deep partition
  // markers (ordinary parent accepting an unscoped span, deep parent
  // demanding a scope id). Parse the output per rule instead and
  // assert OWNERSHIP: the ordinary copy's rule contains the scoped
  // span and no bare span; the deep copy's rule contains the bare
  // span and no scoped span.
  const ordinaryStart = result.indexOf(ordinarySel)
  const deepStart = result.indexOf(deepSel)
  expect(ordinaryStart).toBeGreaterThanOrEqual(0)
  expect(deepStart).toBeGreaterThanOrEqual(0)
  const ordinaryFirst = ordinaryStart < deepStart
  const firstBlock = result.slice(
    Math.min(ordinaryStart, deepStart),
    Math.max(ordinaryStart, deepStart),
  )
  const secondBlock = result.slice(Math.max(ordinaryStart, deepStart))
  const ordinaryBlock = ordinaryFirst ? firstBlock : secondBlock
  const deepBlock = ordinaryFirst ? secondBlock : firstBlock
  expect(ordinaryBlock).toMatch('> span[data-v-test]')
  expect(ordinaryBlock).not.toMatch('> span {')
  expect(deepBlock).toMatch('> span {')
  expect(deepBlock).not.toMatch('> span[data-v-test]')
})

test('fix #15205 (round 1): multi-& rules expand inside conditional at-rules', () => {
  // 4816074043: the `& + &` sits inside `@media`, so the old filter
  // (direct rule children only) never reached it and each media block
  // was copied verbatim into a single-branch clone — a scoped `.a`
  // followed by a deep `.c` matched neither copy.
  const result = compileScoped(
    `.a, .b :deep(.c) { @media (min-width: 1px) { & + & { color: red } } }`,
  )
  expect(result).toMatch('@media (min-width: 1px)')
  expect(result).toMatch(
    ':is(.a[data-v-test], .b[data-v-test] .c) + :is(.a[data-v-test], .b[data-v-test] .c)',
  )
  expect(result).not.toMatch('& + &')
  // No empty clones or empty `@media` blocks are left behind.
  expect(result).not.toMatch('.a {')
  expect((result.match(/@media \(min-width: 1px\)/g) || []).length).toBe(1)
  // A kept rule inside the same `@media` stays put, per branch.
  const kept = compileScoped(
    `.a, .b :deep(.c) { @media (min-width: 1px) { & + & { color: red } > span { color: blue } } }`,
  )
  expect(kept).toMatch('@media (min-width: 1px)')
  expect(kept).toMatch('> span[data-v-test]')
  expect(kept).toMatch('> span {')
  expect(kept).toMatch(
    ':is(.a[data-v-test], .b[data-v-test] .c) + :is(.a[data-v-test], .b[data-v-test] .c)',
  )
})

test('fix #15205 (round 1): relative branches resolve across conditional at-rules', () => {
  // 4816074006: in the media fixture `@media` is the immediate
  // parent, but `.outer` still provides the nesting context. The old
  // expansion emitted `:is(+ .a[data-v-test], ...)` — both arguments
  // invalid inside `:is()`, so the rule could never match.
  const media = compileScoped(
    `.outer { @media (min-width: 100px) { + .a, + .b :deep(.c) { & + & { color: red; } } } }`,
  )
  expect(media).toMatch('@media (min-width: 100px)')
  expect(media).toMatch(
    ':is(.outer + .a[data-v-test], .outer + .b[data-v-test] .c) + :is(.outer + .a[data-v-test], .outer + .b[data-v-test] .c)',
  )
  expect(media).not.toMatch(':is(+ ')
  // With kept rules, the clones stay inside `.outer`'s `@media`
  // while the hoisted rule moves to a cloned `@media` outside it —
  // two `@media` blocks with the same condition, in source order.
  const kept = compileScoped(
    `.outer { @media (min-width: 100px) { + .a, + .b :deep(.c) { :where(&).x { color: blue; } :where(& + &).x { color: red; } } } }`,
  )
  expect((kept.match(/@media \(min-width: 100px\)/g) || []).length).toBe(2)
  expect(kept).toMatch('.outer {')
  expect(kept.indexOf('color: blue')).toBeLessThan(
    kept.indexOf('color: red'),
  )
  expect(kept).not.toMatch(':is(+ ')
})

test('fix #15205 (round 1): same-scope branches stay together when splitting nested rules', () => {
  // 4816074013: with two non-deep branches per level, cloning per
  // selector doubled the subtree at every level — 2^(N+1)-1 copies of
  // one leaf declaration for N nested `.a, .b, .c :deep(.d)` lists.
  // Grouping same-scope branches keeps the growth linear (N+1), the
  // same bound the inherited-deep guard gives for one non-deep branch
  // per level (round 8 / 4815764040).
  const nest = (n: number): string => {
    if (n === 0) return `.leaf { color: red; }`
    return `.a, .b, .c :deep(.d) {\n${nest(n - 1)}\n}`
  }
  const result = compileScoped(nest(10))
  expect((result.match(/color: red/g) || []).length).toBe(11)
  // One level: the non-deep branches share a clone, the deep branch
  // gets its own — the outer selectors stay unscoped (pre-existing:
  // with only nested rules, the scope lives on the nested rule), the
  // leaf is scoped under `.a, .b` and bare under `.d`.
  const grouped = compileScoped(
    `.a, .b, .c :deep(.d) { .leaf { color: red } }`,
  )
  expect(grouped).toMatch('.a, .b {')
  expect(grouped).toMatch('.c[data-v-test] .d')
  expect(grouped).toMatch('.leaf[data-v-test]')
  expect(grouped).toMatch('.leaf {')
  expect((grouped.match(/color: red/g) || []).length).toBe(2)
})

test('fix #15205: :not() with mixed :deep branches and nesting keeps the subject scoped', () => {
  const css = `
:not(.a, .b :deep(.c)) {
  color: red;
  > span { color: blue; }
}
`
  const result = compileScoped(css)
  // The subject carries the scope outside :not(), as on the merge
  // base: an unscoped element must not match the negation, so the
  // nested rules stay plain `&` / `> span`.
  expect(result).toMatch(':not(.a, .b[data-v-test] .c)[data-v-test]')
  expect(result).toMatch('& {')
  expect(result).toMatch('> span {')
  // The flat variant keeps the pre-existing base quirk (scope inside
  // the negation) — it is identical on the base and is out of scope.
  const flat = compileScoped(`:not(.a, .b :deep(.c)) { color: red; }`)
  expect(flat).toMatch(':not(.a[data-v-test], .b[data-v-test] .c)')
  // A plain :not() without :deep() is unchanged.
  const simple = compileScoped(
    `:not(.a) { color: red; > span { color: blue; } }`,
  )
  expect(simple).toMatch('&[data-v-test]')
  expect(simple).toMatch('> span[data-v-test]')
})

test('fix #15205: nested `& + &` in a mixed :deep list expands to the full parent list', () => {
  const css = `
.a, .b :deep(.c) {
  & + & { margin-left: 1rem; }
}
`
  const result = compileScoped(css)
  // `&` means the whole parent list, so the nested rule expands to
  // :is() over every standalone-scoped branch and is hoisted as a
  // top-level rule — cross-branch pairs keep the margin.
  expect(result).toMatch(
    ':is(.a[data-v-test], .b[data-v-test] .c) + :is(.a[data-v-test], .b[data-v-test] .c)',
  )
  // No empty clone rules are left behind.
  expect(result).not.toMatch('.b[data-v-test] .c {\n}')
  // Single-`&` and `& > span` nested rules keep per-branch scoping.
  const single = compileScoped(`.a, .b :deep(.c) { & { color: red; } }`)
  expect(single).toMatch('&[data-v-test]')
  const child = compileScoped(
    `.a, .b :deep(.c) { & > span { color: blue; } }`,
  )
  expect(child).toMatch('& > span[data-v-test]')
  expect(child).toMatch('& > span {')
  // Flat declarations are unchanged.
  const flat = compileScoped(`.a, .b :deep(.c) { color: red; }`)
  expect(flat).toMatch('.a[data-v-test], .b[data-v-test] .c')
})

test('fix #15205 (round 3): hoisted multi-& rules keep source order', () => {
  // R5: same-specificity hoisted and kept rules resolve by source
  // order — when the hoisted rule comes first, it must be emitted
  // first, or it would beat the later kept rule.
  const result = compileScoped(
    `.a, .b :deep(.c) { :where(& + &).x { color: red; } :where(&).x { color: blue; } }`,
  )
  const redAt = result.indexOf('color: red')
  const blueAt = result.indexOf('color: blue')
  expect(redAt).toBeGreaterThan(-1)
  expect(blueAt).toBeGreaterThan(redAt)
  // Reversed source order keeps the current hoisted-last placement.
  const reversed = compileScoped(
    `.a, .b :deep(.c) { :where(&).x { color: blue; } :where(& + &).x { color: red; } }`,
  )
  expect(reversed.indexOf('color: blue')).toBeLessThan(
    reversed.indexOf('color: red'),
  )
})

test('fix #15205 (round 3): :deep() inside an already-scoped selector is unwrapped', () => {
  // R6: the multi-& expansion can leave a :deep() in a selector that
  // already carries the scope id — the guard must normalize it instead
  // of returning early, or the browser drops the whole rule.
  const result = compileScoped(
    `.a, .b :deep(.c) { & + & :deep(.d) { color: red; } }`,
  )
  expect(result).not.toMatch(':deep(')
  expect(result).toMatch(
    ':is(.a[data-v-test], .b[data-v-test] .c) + :is(.a[data-v-test], .b[data-v-test] .c) .d',
  )
})

test('fix #15205 (round 3): relative branches resolve against the ancestor rule', () => {
  // R7: a relative branch (`> .a`) is invalid inside :is() — it is
  // resolved against the directly enclosing rule's selector.
  const result = compileScoped(
    `.outer { > .a, > .b :deep(.c) { & + & { color: red; } } }`,
  )
  expect(result).not.toMatch(':is(> ')
  expect(result).toMatch(
    ':is(.outer > .a[data-v-test], .outer > .b[data-v-test] .c) + :is(.outer > .a[data-v-test], .outer > .b[data-v-test] .c)',
  )
  // Absolute branches resolve against the ancestor too (round 1 /
  // 4816074039): `.a` nested under `.outer` means `.outer .a` — an
  // implicit descendant combinator — so the hoisted expansion must
  // carry `.outer`, or adjacent `.a` elements outside `.outer` match.
  const absolute = compileScoped(
    `.outer { .a, .b :deep(.c) { & + & { color: red; } } }`,
  )
  expect(absolute).toMatch(
    ':is(.outer .a[data-v-test], .outer .b[data-v-test] .c) + :is(.outer .a[data-v-test], .outer .b[data-v-test] .c)',
  )
  expect(absolute).not.toMatch('.outer > .a')
  // Genuinely top-level branches (no enclosing rule) stay unchanged.
  const topLevel = compileScoped(
    `.a, .b :deep(.c) { & + & { color: red; } }`,
  )
  expect(topLevel).toMatch(
    ':is(.a[data-v-test], .b[data-v-test] .c) + :is(.a[data-v-test], .b[data-v-test] .c)',
  )
  expect(topLevel).not.toMatch('.outer')
})

test('fix #15205 (round 3 #16588): explicit & references resolve against the full ancestor chain', () => {
  // F1 (4816356591): an explicit `&` in a branch was left literal in
  // the hoisted `:is()` — after the hoist it no longer referred to
  // `.outer`, so the rule matched nothing. F8 (body-only): only the
  // nearest rule (`.middle`) was used as the nesting context, so
  // `.outer` was dropped and the hoisted rule matched `.a` elements
  // under a `.middle` that `.outer` does not contain.
  const explicit = compileScoped(
    `.outer { @media (min-width: 1px) { & > .a, & > .b :deep(.c) { & + & { color: red } } } }`,
  )
  expect(explicit).not.toMatch(':is(&')
  expect(explicit).toMatch(
    ':is(.outer > .a[data-v-test], .outer > .b[data-v-test] .c) + :is(.outer > .a[data-v-test], .outer > .b[data-v-test] .c)',
  )
  expect(explicit).toMatch('@media (min-width: 1px)')
  const chain = compileScoped(
    `.outer { .middle { @media (min-width: 1px) { .a, .b :deep(.c) { & + & { color: red } } } } }`,
  )
  expect(chain).toMatch(
    ':is(.outer .middle .a[data-v-test], .outer .middle .b[data-v-test] .c) + :is(.outer .middle .a[data-v-test], .outer .middle .b[data-v-test] .c)',
  )
  expect(chain).not.toMatch(':is(.middle .a')
  // A `&`-starting ancestor level folds the same way.
  const ampAncestor = compileScoped(
    `.outer { & > .middle { .a, .b :deep(.c) { & + & { color: red } } } }`,
  )
  expect(ampAncestor).toMatch(
    ':is(.outer > .middle .a[data-v-test], .outer > .middle .b[data-v-test] .c)',
  )
})

test('fix #15205 (round 3 #16588): one anonymous @layer stays one layer', () => {
  // F2 (4816356609): each hoisted rule was wrapped in its own clone
  // of the enclosing `@layer`, so one source layer became two — and
  // `!important` in the earlier layer beats `!important` in the later
  // one, flipping the winner from blue to red on deep `.c` siblings.
  const result = compileScoped(
    `.a, .b :deep(.c) { @layer { & + & { color: red !important } & + & { color: blue !important } } }`,
  )
  expect(result.match(/@layer \{/g)).toHaveLength(1)
  expect(result.indexOf('color: red')).toBeLessThan(
    result.indexOf('color: blue'),
  )
  expect(result).toMatch('color: red !important')
  expect(result).toMatch('color: blue !important')
  // Two SEPARATE anonymous @layer blocks in source stay separate —
  // grouping is by source node identity, not by name/params.
  const separate = compileScoped(
    `.a, .b :deep(.c) { @layer { & + & { color: red !important } } @layer { & + & { color: blue !important } } }`,
  )
  expect(separate.match(/@layer \{/g)).toHaveLength(2)
})

test('fix #15205 (round 3 #16588): a hoisted rule keeps source order against a later sibling', () => {
  // F3 (4816356594): the hoisted red rule was emitted AFTER the later
  // blue sibling inside `.wrap`, although source order puts red
  // first — at equal specificity the hoisted rule then won, flipping
  // the winner.
  const result = compileScoped(
    `.wrap { .a, :deep(.c) { & + & { color: red } } .a { & + & { color: blue } } }`,
  )
  expect(result).toMatch(
    ':is(.wrap .a[data-v-test], .wrap[data-v-test] .c) + :is(.wrap .a[data-v-test], .wrap[data-v-test] .c)',
  )
  expect(result.indexOf('color: red')).toBeLessThan(
    result.indexOf('.wrap {'),
  )
  expect(result.indexOf('color: blue')).toBeGreaterThan(
    result.indexOf('.wrap {'),
  )
  // Source order the other way round: the mixed rule follows the
  // blue sibling, so the hoisted rule stays after the enclosing rule.
  const reversed = compileScoped(
    `.wrap { .a { & + & { color: blue } } .a, :deep(.c) { & + & { color: red } } }`,
  )
  expect(reversed.indexOf('color: red')).toBeGreaterThan(
    reversed.indexOf('.wrap {'),
  )
})

test('fix #15205 (round 3 #16588): @scope is a boundary for & expansion', () => {
  // F5 (4816356612): the traversal descended into `@scope` and
  // expanded the `&`s against the enclosing style rule — but inside
  // `@scope`, `&` refers to the scope root, not the enclosing rule,
  // so spans directly inside a `.zone` under `.a` stopped matching.
  // `@media` / `@supports` do not rebind `&` and are still traversed
  // (covered by the conditional at-rules test).
  const result = compileScoped(
    `.a, .b :deep(.c) { @scope (.zone) { :is(&, &) > span { color: red } } }`,
  )
  expect(result).toMatch('@scope (.zone)')
  expect(result).toMatch(':is(&, &)')
  expect(result).not.toMatch(':is(:is(')
  // Per-clone ownership: the ordinary clone's span is scoped, the
  // deep clone's stays bare — the `&` keeps its native scope-root
  // meaning in both.
  const scopes = result.split('@scope (.zone)')
  expect(scopes).toHaveLength(3)
  expect(scopes[1]).toMatch('> span[data-v-test]')
  expect(scopes[1]).not.toMatch('> span {')
  expect(scopes[2]).toMatch('> span {')
  expect(scopes[2]).not.toMatch('> span[data-v-test]')
})

test('fix #15205 (round 3 #16588): the partition applies to the subject &, not the last &', () => {
  // F6 (4816356601): the partition was applied to the LAST `&` in
  // document order — in `& + &:not(&)` that is the `&` inside
  // `:not()` — while the subject `&` kept the full list, so both
  // copies matched elements the original (never-matching) selector
  // excludes. Now only the last TOP-LEVEL `&` takes the partition;
  // the `&` inside `:not()` keeps the full list, so each copy is
  // again never-matching, like the original.
  const result = compileScoped(
    `.a, .b :deep(.c) { & + &:not(&) { > span { color: red } } }`,
  )
  expect(result).toMatch(
    ':is(.a[data-v-test], .b[data-v-test] .c) + :is(.a[data-v-test]):not(:is(.a[data-v-test], .b[data-v-test] .c))',
  )
  expect(result).toMatch(
    ':is(.a[data-v-test], .b[data-v-test] .c) + :is(.b[data-v-test] .c):not(:is(.a[data-v-test], .b[data-v-test] .c))',
  )
  expect(result).not.toMatch(':not(:is(.a[data-v-test]))')
  expect(result).not.toMatch(':not(:is(.b[data-v-test] .c))')
})

test('fix #15205 (round 3 #16588): the nested span under the ordinary branch is scoped', () => {
  // F7 (4816356598): the nested `> span` inherited the rule-wide
  // `__deep` flag, so it stayed unscoped under BOTH branches — a
  // child-component root `<span>` directly under `.a` was styled by
  // this component's scoped CSS. The rule now splits per branch, so
  // the ordinary branch's span takes the id while the deep branch's
  // span (and its `.c` target) stays bare.
  const result = compileScoped(
    `:is(.a, .b :deep(.c)) { > span { color: blue; } }`,
  )
  const ordinaryStart = result.indexOf(':is(.a[data-v-test])')
  const deepStart = result.indexOf(':is(.b[data-v-test] .c)')
  expect(ordinaryStart).toBeGreaterThanOrEqual(0)
  expect(deepStart).toBeGreaterThanOrEqual(0)
  const ordinaryBlock = result.slice(ordinaryStart, deepStart)
  const deepBlock = result.slice(deepStart)
  expect(ordinaryBlock).toMatch('> span[data-v-test]')
  expect(ordinaryBlock).not.toMatch('> span {')
  expect(deepBlock).toMatch('> span {')
  expect(deepBlock).not.toMatch('> span[data-v-test]')
  expect(result).not.toMatch('.c[data-v-test]')
})

test('fix #15205 (round 3): a leading combinator materializes its implied &', () => {
  // R8: `> & + &` implies an initial `&` (`& > & + &`) — without it
  // the expanded selector starts with a combinator and the browser
  // drops the rule.
  const result = compileScoped(
    `.a, .b :deep(.c) { > & + & { color: red; } }`,
  )
  expect(result).toMatch(
    ':is(.a[data-v-test], .b[data-v-test] .c) > :is(.a[data-v-test], .b[data-v-test] .c) + :is(.a[data-v-test], .b[data-v-test] .c)',
  )
  expect(result).not.toMatch('\n> :is(')
  const plus = compileScoped(
    `.a, .b :deep(.c) { + & + & { color: red; } }`,
  )
  expect(plus).toMatch(
    ':is(.a[data-v-test], .b[data-v-test] .c) + :is(.a[data-v-test], .b[data-v-test] .c) + :is(.a[data-v-test], .b[data-v-test] .c)',
  )
  // Plain `& + &` is unchanged.
  const plain = compileScoped(`.a, .b :deep(.c) { & + & { color: red; } }`)
  expect(plain).toMatch(
    ':is(.a[data-v-test], .b[data-v-test] .c) + :is(.a[data-v-test], .b[data-v-test] .c)',
  )
})

test('fix #15205 (round 4): :slotted() keeps its compound, hoisted rules leave the enclosing rule', () => {
  // T2: unwrapping `:slotted()` must not add a descendant combinator —
  // the slotted target shares the compound with its parent, so an
  // adjacent `.c.d` keeps matching.
  expect(
    compileScoped(`.a, .b :deep(.c) { & + &:slotted(.d) { color: red; } }`),
  ).toMatch(
    ':is(.a[data-v-test], .b[data-v-test] .c) + :is(.a[data-v-test], .b[data-v-test] .c).d[data-v-test-s]',
  )
  // `:deep()` keeps its descendant combinator.
  expect(
    compileScoped(`.a, .b :deep(.c) { & + &:deep(.d) { color: red; } }`),
  ).toMatch(
    ':is(.a[data-v-test], .b[data-v-test] .c) + :is(.a[data-v-test], .b[data-v-test] .c) .d',
  )
  // T3: a hoisted rule carries a fully resolved selector (no `&`), so
  // it must be emitted outside the enclosing style rule — native
  // nesting would otherwise add an implicit descendant prefix and the
  // match would break. The emptied enclosing rule is dropped.
  const nested = compileScoped(
    `.outer { + .a, + .b :deep(.c) { & + & { color: red; } } }`,
  )
  expect(nested).toMatch(
    ':is(.outer + .a[data-v-test], .outer + .b[data-v-test] .c) + :is(.outer + .a[data-v-test], .outer + .b[data-v-test] .c) { color: red;',
  )
  expect(nested).not.toMatch(/\.outer \{\s*:is\(/)
  expect(nested).not.toMatch(/\.outer \{\s*\}/)
  // Source order is preserved when the hoisted rule precedes the kept
  // rules: red is emitted before the enclosing rule (blue clones).
  const ordered = compileScoped(
    `.outer { + .a, + .b :deep(.c) { :where(& + &).x { color: red; } :where(&).x { color: blue; } } }`,
  )
  expect(ordered.indexOf('color: red')).toBeLessThan(
    ordered.indexOf('color: blue'),
  )
  // Round 1 / 4816074006: `@media` is the immediate parent, but
  // `.outer` still provides the nesting context — the relative
  // branches resolve against it (`:is(+ .a)` is invalid inside
  // `:is()`), and the fully resolved hoisted rule leaves the
  // enclosing rule while staying inside the media condition. The
  // emptied `.outer` (and its emptied `@media`) are dropped.
  const media = compileScoped(
    `.outer { @media (min-width: 100px) { + .a, + .b :deep(.c) { & + & { color: red; } } } }`,
  )
  expect(media).toMatch('@media (min-width: 100px)')
  expect(media).toMatch(
    ':is(.outer + .a[data-v-test], .outer + .b[data-v-test] .c) + :is(.outer + .a[data-v-test], .outer + .b[data-v-test] .c)',
  )
  expect(media).not.toMatch(':is(+ ')
  expect(media).not.toMatch('.outer {')
})

test('fix #15205 (round 5): hoist order across operations, slotted keeps [id-s]', () => {
  // U1: two separate hoisting operations targeting the same enclosing
  // rule must keep source order — each operation appends after the
  // rules the previous operation inserted, instead of directly after
  // the enclosing rule (which would reverse them).
  const twoHoists = compileScoped(
    `.outer { + .a, + .b :deep(.c) { :where(& + &).x { color: red } } + .d, + .b :deep(.c) { :where(& + &).x { color: blue } } }`,
  )
  expect(twoHoists.indexOf('color: red')).toBeLessThan(
    twoHoists.indexOf('color: blue'),
  )
  // A single hoist is unchanged, and the within-one-operation order
  // (round 3 / R5) is preserved.
  const oneHoist = compileScoped(
    `.outer { + .a, + .b :deep(.c) { :where(& + &).x { color: red } } }`,
  )
  expect(oneHoist).toMatch('color: red')
  const withinOneOp = compileScoped(
    `.a, .b :deep(.c) { :where(& + &).x { color: red } :where(&).x { color: blue } }`,
  )
  expect(withinOneOp.indexOf('color: red')).toBeLessThan(
    withinOneOp.indexOf('color: blue'),
  )
  // U2: an expanded `:slotted()` target keeps the `[id-s]` attribute
  // the ordinary `:slotted` handler injects — without it the selector
  // would also match `.d` elements that are not slotted into this
  // component. The target stays in the same compound (no descendant
  // combinator, round 4 / T2).
  expect(
    compileScoped(`.a, .b :deep(.c) { & + &:slotted(.d) { color: red; } }`),
  ).toMatch(
    ':is(.a[data-v-test], .b[data-v-test] .c) + :is(.a[data-v-test], .b[data-v-test] .c).d[data-v-test-s]',
  )
  // `:deep()` keeps its descendant combinator and no `-s` attribute.
  expect(
    compileScoped(`.a, .b :deep(.c) { & + &:deep(.d) { color: red; } }`),
  ).toMatch(
    ':is(.a[data-v-test], .b[data-v-test] .c) + :is(.a[data-v-test], .b[data-v-test] .c) .d',
  )
  expect(
    compileScoped(`.a, .b :deep(.c) { & + &:deep(.d) { color: red; } }`),
  ).not.toMatch('.d[data-v-test-s]')
  // The ordinary `:slotted()` path is unchanged.
  expect(compileScoped(`.a :slotted(.d) { color: red; }`)).toMatch(
    '.a .d[data-v-test-s]',
  )
})

test('fix #15205 (round 6): slotted keeps [id-s] before legacy pseudo-elements and before nested :deep()', () => {
  // W1: an attribute after a legacy single-colon pseudo-element is
  // invalid CSS, so the browser drops the whole rule. The `[id-s]`
  // attribute must land before `:before` / `:after` / `:first-line` /
  // `:first-letter`, exactly like the ordinary `:slotted` handler does.
  for (const pe of [':before', ':after', ':first-line', ':first-letter']) {
    expect(
      compileScoped(
        `.a, .b :deep(.c) { & + &:slotted(.d${pe}) { color: red; } }`,
      ),
    ).toMatch(
      `:is(.a[data-v-test], .b[data-v-test] .c) + :is(.a[data-v-test], .b[data-v-test] .c).d[data-v-test-s]${pe}`,
    )
    expect(
      compileScoped(
        `.a, .b :deep(.c) { & + &:slotted(.d${pe}) { color: red; } }`,
      ),
    ).not.toMatch(`.d${pe}[data-v-test-s]`)
  }
  // The plain and `::` forms are unchanged.
  expect(
    compileScoped(`.a, .b :deep(.c) { & + &:slotted(.d) { color: red; } }`),
  ).toMatch(
    ':is(.a[data-v-test], .b[data-v-test] .c) + :is(.a[data-v-test], .b[data-v-test] .c).d[data-v-test-s]',
  )
  expect(
    compileScoped(
      `.a, .b :deep(.c) { & + &:slotted(.d::before) { color: red; } }`,
    ),
  ).toMatch(
    ':is(.a[data-v-test], .b[data-v-test] .c) + :is(.a[data-v-test], .b[data-v-test] .c).d[data-v-test-s]::before',
  )
  // W2: a nested `:deep()` inside `:slotted()` must not steal the slot
  // scope — the deep target is a child-component element and never
  // carries the slot attribute. The `[id-s]` goes on the first compound
  // of the slotted argument, like the ordinary `:slotted` handler.
  expect(
    compileScoped(
      `.a, .b :deep(.c) { & + & :slotted(.d :deep(.e)) { color: red; } }`,
    ),
  ).toMatch(
    ':is(.a[data-v-test], .b[data-v-test] .c) + :is(.a[data-v-test], .b[data-v-test] .c) .d[data-v-test-s] .e',
  )
  expect(
    compileScoped(
      `.a, .b :deep(.c) { & + & :slotted(.d :deep(.e)) { color: red; } }`,
    ),
  ).not.toMatch('.e[data-v-test-s]')
  expect(
    compileScoped(
      `.a, .b :deep(.c) { & + & :slotted(.d .e :deep(.f)) { color: red; } }`,
    ),
  ).toMatch(
    ':is(.a[data-v-test], .b[data-v-test] .c) + :is(.a[data-v-test], .b[data-v-test] .c) .d .e[data-v-test-s] .f',
  )
  // A plain descendant argument has no deep boundary, so the `[id-s]`
  // still goes on its last compound — unchanged.
  expect(
    compileScoped(
      `.a, .b :deep(.c) { & + & :slotted(.d .e) { color: red; } }`,
    ),
  ).toMatch(
    ':is(.a[data-v-test], .b[data-v-test] .c) + :is(.a[data-v-test], .b[data-v-test] .c) .d .e[data-v-test-s]',
  )
  // The ordinary `:slotted()` path is unchanged.
  expect(compileScoped(`:slotted(.d :deep(.e)) { color: red; }`)).toMatch(
    '.d[data-v-test-s] .e',
  )
  expect(compileScoped(`:slotted(.d .e) { color: red; }`)).toMatch(
    '.d .e[data-v-test-s]',
  )
})

test('fix #15205 (round 2 #16588): slotted keeps [id-s] before :deep() inside container arguments', () => {
  // 4816268446: the anchor scan in stripCompilerPseudos was flat — it
  // picked the whole `:is()` as the anchor and attached `[id-s]` after
  // it, so the id constrained the deep target `.e` (a child-component
  // element that never carries the slot attribute) instead of the
  // slotted `.d`. The id must land on the last compound before the
  // `:deep()` boundary inside each container branch, like the ordinary
  // `:slotted` handler does.
  const prefix =
    ':is(.a[data-v-test], .b[data-v-test] .c) + :is(.a[data-v-test], .b[data-v-test] .c)'
  expect(
    compileScoped(
      `.a, .b :deep(.c) { & + &:slotted(:is(.d :deep(.e))) { color: red } }`,
    ),
  ).toMatch(`${prefix}:is(.d[data-v-test-s] .e)`)
  expect(
    compileScoped(
      `.a, .b :deep(.c) { & + &:slotted(:where(.d :deep(.e))) { color: red } }`,
    ),
  ).toMatch(`${prefix}:where(.d[data-v-test-s] .e)`)
  // Multi-branch: each branch carries the id before its own boundary.
  expect(
    compileScoped(
      `.a, .b :deep(.c) { & + &:slotted(:is(.d :deep(.e), .f :deep(.g))) { color: red } }`,
    ),
  ).toMatch(
    `${prefix}:is(.d[data-v-test-s] .e, .f[data-v-test-s] .g)`,
  )
  // No `:deep()` inside the branch: the anchor stays the last compound
  // of the branch, as the ordinary handler does.
  expect(
    compileScoped(
      `.a, .b :deep(.c) { & + &:slotted(:is(.d .e)) { color: red } }`,
    ),
  ).toMatch(`${prefix}:is(.d .e[data-v-test-s])`)
  // No anchor at all (`:slotted(:deep(.e))`): previous behavior kept.
  expect(
    compileScoped(
      `.a, .b :deep(.c) { & + &:slotted(:deep(.e)) { color: red } }`,
    ),
  ).toMatch(`${prefix} .e[data-v-test-s]`)
  // Nested containers are penetrated recursively.
  expect(
    compileScoped(
      `.a, .b :deep(.c) { & + &:slotted(:is(:is(.d :deep(.e)))) { color: red } }`,
    ),
  ).toMatch(`${prefix}:is(:is(.d[data-v-test-s] .e))`)
})

test('fix #15205 (round 4 #16588): :slotted() keeps the slot attribute on the :not() / :has() subject', () => {
  // 4816396127: the round-2 recursion treated `:not()` / `:has()` like
  // the transparent `:is()` / `:where()`, so the `[id-s]` landed inside
  // the argument (`:not(.d[id-s])`) — the subject carried no slot
  // restriction at all, matching non-slotted subjects and missing
  // slotted ones. The argument is a condition on the subject, not the
  // subject itself: the id stays on the subject compound, after the
  // container pseudo, exactly as the ordinary `:slotted` handler does
  // (`.a :slotted(:not(.d))` -> `.a [data-v-test-s]:not(.d)`).
  const prefix =
    ':is(.a[data-v-test], .b[data-v-test] .c) + :is(.a[data-v-test], .b[data-v-test] .c)'
  expect(
    compileScoped(
      `.a, .b :deep(.c) { & + &:slotted(:not(.d)) { color: red } }`,
    ),
  ).toMatch(`${prefix}:not(.d)[data-v-test-s]`)
  expect(
    compileScoped(
      `.a, .b :deep(.c) { & + &:slotted(:has(.d)) { color: red } }`,
    ),
  ).toMatch(`${prefix}:has(.d)[data-v-test-s]`)
  // No slot attribute may leak inside the argument, even with a
  // `:deep()` boundary in it — the id stays on the subject.
  expect(
    compileScoped(
      `.a, .b :deep(.c) { & + &:slotted(:not(.d :deep(.e))) { color: red } }`,
    ),
  ).toMatch(`${prefix}:not(.d .e)[data-v-test-s]`)
  expect(
    compileScoped(
      `.a, .b :deep(.c) { & + &:slotted(:has(.d :deep(.e))) { color: red } }`,
    ),
  ).toMatch(`${prefix}:has(.d .e)[data-v-test-s]`)
  // `:is()` / `:where()` are transparent and still recurse per branch
  // (round-2 behavior preserved).
  expect(
    compileScoped(
      `.a, .b :deep(.c) { & + &:slotted(:is(.d :deep(.e))) { color: red } }`,
    ),
  ).toMatch(`${prefix}:is(.d[data-v-test-s] .e)`)
  expect(
    compileScoped(
      `.a, .b :deep(.c) { & + &:slotted(:where(.d :deep(.e))) { color: red } }`,
    ),
  ).toMatch(`${prefix}:where(.d[data-v-test-s] .e)`)
  // A `:not()` nested inside a transparent container still keeps the
  // id on its own subject compound.
  expect(
    compileScoped(
      `.a, .b :deep(.c) { & + &:slotted(:is(:not(.d))) { color: red } }`,
    ),
  ).toMatch(`${prefix}:is(:not(.d)[data-v-test-s])`)
})

test('fix #15205 (round 4 #16588): conditional declarations are not duplicated across kept fragments', () => {
  // 4816396130: `fragmentForKeptRule` with `keepDeclarations=false`
  // stripped only direct declaration children, so a declaration inside
  // `@media` survived in every kept fragment — a second copy landed
  // after the hoisted red rule and won at equal specificity (0,3,0)
  // although source order requires red. The declaration belongs to its
  // source-position (first kept) fragment only.
  const count = (result: string, text: string): number =>
    (result.match(new RegExp(text, 'g')) || []).length
  const result = compileScoped(
    `.a, .b :deep(.c) {
  @media (min-width: 1px) {
    color: blue;
    .never { color: black }
  }
  :is(&, &) { color: red }
  .also-never { color: green }
}`,
  )
  // One copy per branch clone, both before the hoisted red rule.
  expect(count(result, 'color: blue')).toBe(2)
  expect(result.lastIndexOf('color: blue')).toBeLessThan(
    result.indexOf('color: red'),
  )
  // The later fragment keeps no `@media` wrapper at all.
  expect(count(result, '@media \\(min-width: 1px\\)')).toBe(2)
  // The kept rules themselves are unaffected.
  expect(result).toMatch('.never[data-v-test]')
  expect(result).toMatch('.also-never[data-v-test]')
  expect(count(result, 'color: black')).toBe(2)
  expect(count(result, 'color: green')).toBe(2)
  // Same for `@supports`, and for a declaration nested in `@media` >
  // `@supports`.
  const supports = compileScoped(
    `.a, .b :deep(.c) {
  @supports (display: grid) {
    color: blue;
    .never { color: black }
  }
  :is(&, &) { color: red }
  .also-never { color: green }
}`,
  )
  expect(count(supports, 'color: blue')).toBe(2)
  expect(supports.lastIndexOf('color: blue')).toBeLessThan(
    supports.indexOf('color: red'),
  )
  const nested = compileScoped(
    `.a, .b :deep(.c) {
  @media (min-width: 1px) {
    @supports (display: grid) {
      color: blue;
      .never { color: black }
    }
  }
  :is(&, &) { color: red }
  .also-never { color: green }
}`,
  )
  expect(count(nested, 'color: blue')).toBe(2)
  expect(nested.lastIndexOf('color: blue')).toBeLessThan(
    nested.indexOf('color: red'),
  )
  // Controls: a direct declaration is emitted once per clone (F2c),
  // and the non-interleaved before/after path never duplicated.
  const direct = compileScoped(
    `.a, .b :deep(.c) { color: blue; :is(&, &) { color: red } }`,
  )
  expect(count(direct, 'color: blue')).toBe(2)
  expect(direct.lastIndexOf('color: blue')).toBeLessThan(
    direct.indexOf('color: red'),
  )
  const nonInterleaved = compileScoped(
    `.a, .b :deep(.c) {
  @media (min-width: 1px) {
    color: blue;
    .never { color: black }
  }
  .also-never { color: green }
  :is(&, &) { color: red }
}`,
  )
  expect(count(nonInterleaved, 'color: blue')).toBe(2)
})

test('fix #15205 (round 8): two hoisted rules in one operation are both emitted', () => {
  // 4815764051: PostCSS `before()`/`after()` take a single argument —
  // spreading the hoisted array inserted only the first rule and the
  // second rule silently vanished.
  const result = compileScoped(
    `.outer { + .a, + .b :deep(.c) { :where(& + &).x { color: red; } :where(& + &).y { color: green; } :where(&).z { color: blue; } } }`,
  )
  expect(result).toMatch('color: red')
  expect(result).toMatch('color: green')
  expect(result).toMatch('color: blue')
  expect(result.indexOf('color: red')).toBeLessThan(
    result.indexOf('color: green'),
  )
  expect(result.indexOf('color: green')).toBeLessThan(
    result.indexOf('color: blue'),
  )
})

test('fix #15205 (round 8): nested mixed lists under deep scope do not split again', () => {
  // 4815764040: a chain of nested `.a, .b :deep(.c)` rules doubled the
  // subtree at every level (2^N leaf copies). A rule that inherits deep
  // scope from its parent must not split — only the non-deep branch
  // keeps splitting, so the leaf count grows linearly (N+1), not
  // exponentially.
  const nest = (n: number): string => {
    if (n === 0) return `.leaf { color: red; }`
    return `.a, .b :deep(.c) {\n${nest(n - 1)}\n}`
  }
  const result = compileScoped(nest(6))
  expect((result.match(/color: red/g) || []).length).toBe(7)
  // Invariant: a nested mixed rule under a NON-deep parent still splits
  // (that is the #15205 fix itself) — the `.d` clone scopes its nested
  // span, the `.e :deep(.f)` clone leaves it bare.
  const split = compileScoped(
    `.a, .b :deep(.c) { .d, .e :deep(.f) { color: red; > span { color: blue; } } }`,
  )
  expect(split).toMatch('> span[data-v-test]')
  expect(split).toMatch('> span {')
})

test('fix #15205 (round 8): a leading combinator counts its implied &', () => {
  // 4815764063: `+ &` implies `& + &` in native nesting, so it must
  // expand like `& + &` — otherwise cross-branch pairs (a scoped `.a`
  // followed by a deep `.c`) can match neither clone after the split.
  const result = compileScoped(`.a, .b :deep(.c) { + & { color: red } }`)
  expect(result).toMatch(
    ':is(.a[data-v-test], .b[data-v-test] .c) + :is(.a[data-v-test], .b[data-v-test] .c)',
  )
  expect(result).not.toMatch('+ &[data-v-test]')
  // Plain `&` (count 1, no leading combinator) stays on the
  // single-reference path.
  const single = compileScoped(`.a, .b :deep(.c) { & { color: red; } }`)
  expect(single).toMatch('&[data-v-test]')
})

test('fix #15205 (round 8): nested rules inside @media still trigger the split', () => {
  // 4815764042: the split gate only looked at direct children, so a
  // mixed list whose only nested rule sits inside `@media` never split
  // and the nested rule was scoped for both branches — a
  // child-component span under `.c` stopped matching.
  const result = compileScoped(
    `.a, .b :deep(.c) { @media (min-width: 100px) { > span { color: red } } }`,
  )
  expect(result).toMatch('@media (min-width: 100px)')
  expect(result).toMatch('> span[data-v-test]')
  expect(result).toMatch('> span {')
  // With declarations as well, the `&` wrapper path runs for the
  // at-rule-nested rule too.
  const withDecls = compileScoped(
    `.a, .b :deep(.c) { color: red; @media (min-width: 100px) { > span { color: blue } } }`,
  )
  expect(withDecls).toMatch('&[data-v-test]')
  expect(withDecls).toMatch('> span[data-v-test]')
  expect(withDecls).toMatch('> span {')
})

test('fix #15205 (round 8): hoisted rules keep source order across before/after operations', () => {
  // 4815764049: a later split's before-inserted rules landed ahead of
  // an earlier split's after-inserted rules, reversing same-specificity
  // resolution (both hoisted rules are `.x` here, so order decides).
  const result = compileScoped(
    `.outer { + .a, + .b :deep(.c) { :where(&).x { color: blue; } :where(& + &).x { color: red; } } + .d, + .e :deep(.f) { :where(& + &).x { color: green; } :where(&).x { color: yellow; } } }`,
  )
  expect(result.indexOf('color: red')).toBeLessThan(
    result.indexOf('color: green'),
  )
  // Reversed: a before-group first, then an after-group — the
  // after-group must still land after the enclosing rule (after its own
  // kept rules), not wedged between the before-group and the rule.
  const reversed = compileScoped(
    `.outer { + .a, + .b :deep(.c) { :where(& + &).x { color: red; } :where(&).x { color: blue; } } + .d, + .e :deep(.f) { :where(&).x { color: yellow; } :where(& + &).x { color: green; } } }`,
  )
  expect(reversed.indexOf('color: red')).toBeLessThan(
    reversed.indexOf('color: green'),
  )
  expect(reversed.indexOf('color: yellow')).toBeLessThan(
    reversed.indexOf('color: green'),
  )
})

test('fix #15205 (round 8): interleaved hoisted and kept rules keep source order', () => {
  // 4815764066: the single `hoistedFirst` boolean sent the whole
  // hoisted group after the whole kept group, so with interleaved
  // indices red (hoisted) lost to blue (kept) at equal specificity.
  const result = compileScoped(
    `.a, .b :deep(.c) { :where(& + &).x { color: red; } :where(&).x { color: blue; } :where(& + &).y { color: green; } }`,
  )
  expect(result.indexOf('color: red')).toBeLessThan(
    result.indexOf('color: blue'),
  )
  expect(result.indexOf('color: blue')).toBeLessThan(
    result.indexOf('color: green'),
  )
  // Same merge against the enclosing-rule anchors.
  const nested = compileScoped(
    `.outer { + .a, + .b :deep(.c) { :where(& + &).x { color: red; } :where(&).x { color: blue; } :where(& + &).y { color: green; } } }`,
  )
  expect(nested.indexOf('color: red')).toBeLessThan(
    nested.indexOf('color: blue'),
  )
  expect(nested.indexOf('color: blue')).toBeLessThan(
    nested.indexOf('color: green'),
  )
})

test('fix #15205 (round 1): a hoisted rule between kept rules stays between them', () => {
  // 4816074046: the round-8 4066 partition sent a hoisted rule that
  // sits between two kept rules after the whole kept group, so red
  // beat green at equal specificity even though the source makes
  // green win. The kept group is split per child rule so the hoisted
  // rule is emitted in source order (blue, red, green).
  const result = compileScoped(
    `.a, .b :deep(.c) { :where(&).x { color: blue } :where(& + &).x { color: red } :where(&).x { color: green } }`,
  )
  expect(result.indexOf('color: blue')).toBeLessThan(
    result.indexOf('color: red'),
  )
  expect(result.indexOf('color: red')).toBeLessThan(
    result.indexOf('color: green'),
  )
  // Each kept rule is emitted once per selector group (non-deep +
  // deep), the hoisted rule once — the per-child-rule split must not
  // duplicate any of them.
  expect(result.match(/color: blue/g)).toHaveLength(2)
  expect(result.match(/color: red/g)).toHaveLength(1)
  expect(result.match(/color: green/g)).toHaveLength(2)
})

test('fix #15205 (round 8): an authored scope id in one :is() branch does not skip the rest', () => {
  // 4815764053: the recursive attribute scan found an authored id in
  // the first branch and skipped rewriting the whole selector, so an
  // unrelated `.b` matched unscoped.
  const result = compileScoped(`:is(.a[data-v-test], .b) { color: red }`)
  expect(result).toMatch('.b[data-v-test]')
  expect(result).toMatch('.a[data-v-test]')
  // The already-scoped branch is not double-injected.
  expect(result).not.toMatch('.a[data-v-test][data-v-test]')
  // The nested-rules variant scopes the flat rule's `.b` too.
  const nested = compileScoped(
    `:is(.a[data-v-test], .b) { color: red; > span { color: blue } }`,
  )
  expect(nested).toMatch('.b[data-v-test]')
  expect(nested).toMatch('> span[data-v-test]')
  // A flat selector that already carries the id is still left alone.
  expect(compileScoped(`.a[data-v-test] { color: red; }`)).toMatch(
    '.a[data-v-test] {',
  )
  expect(compileScoped(`.a[data-v-test] { color: red; }`)).not.toMatch(
    '.a[data-v-test][data-v-test]',
  )
})

test('fix #15205 (round 8): :global() is normalized in expanded selectors', () => {
  // 4815764061: the inserted ids route the child through
  // `stripCompilerPseudos`, which only unwrapped `:deep()` /
  // `:slotted()` — a literal `:global(.d)` survived and the browser
  // dropped the whole rule. The ordinary `:global` handler replaces
  // the whole selector with its inner selector.
  const result = compileScoped(
    `.a, .b :deep(.c) { & + &:global(.d) { color: red } }`,
  )
  expect(result).not.toMatch(':global(')
  expect(result).toMatch('.d { color: red')
  const spaced = compileScoped(
    `.a, .b :deep(.c) { & + & :global(.d) { color: red } }`,
  )
  expect(spaced).not.toMatch(':global(')
  expect(spaced).toMatch('.d { color: red')
})

test('fix #15205 (round 5 #16588): ancestor resolution is lazy, not eager', () => {
  // F1 (4816540925): `processRule` folded the enclosing-rule chain
  // eagerly, and the fold is Cartesian — 20 nested two-selector
  // lists built 2^20 selector strings (~127 MB) even when the mixed
  // rule's only nested rule (`> span`) never uses the result. The
  // fold now runs only inside the lazy multi-`&` expansion, and it
  // resolves each level against the whole accumulated list at once
  // (`:is(...)` grouping) instead of multiplying per level.
  const nest = (n: number): string => {
    if (n === 0) return `.a, .b :deep(.c) { > span { color: red } }`
    const s = String(n).padStart(2, '0')
    return `.l${s}a, .l${s}b {\n${nest(n - 1)}\n}`
  }
  const t0 = Date.now()
  const result = compileScoped(nest(20))
  expect(Date.now() - t0).toBeLessThan(500)
  expect(result).toMatch('> span[data-v-test]')
  // A multi-`&` rule still gets the full chain, grouped per level:
  // the grouped ancestor keeps the combinator bound to the subject.
  const grouped = compileScoped(
    `.outer { .middle { .lead + & > .a, .b :deep(.c) { & + & { color: red } } } }`,
  )
  expect(grouped).toMatch(
    ':is(.lead + :is(.outer .middle) > .a[data-v-test], .outer .middle .b[data-v-test] .c)',
  )
  expect(grouped).not.toMatch('.lead + .outer .middle')
})

test('fix #15205 (round 6 #16588): the ancestor fold stays linear with multi-& leaves', () => {
  // M4 (4817007690): each level embedded the whole accumulated
  // ancestor text once per branch, so the text doubled per
  // two-branch level — 20 levels above a `& + &` leaf OOM'd the heap
  // (~2 GB, ~1M copies of the outermost alternative). The shared
  // ancestor is now factored once per level, so the output grows
  // linearly with the level count.
  const nest = (n: number): string => {
    if (n === 0) return `.a, .b :deep(.c) { & + & { color: red } }`
    const s = String(n).padStart(2, '0')
    return `.l${s} a, .l${s} b {\n${nest(n - 1)}\n}`
  }
  const t0 = Date.now()
  const result = compileScoped(nest(20))
  expect(Date.now() - t0).toBeLessThan(5000)
  expect(result).toMatch('color: red')
  // 20 levels of ~2 short alternatives: linear, not ~1M copies.
  expect(result.length).toBeLessThan(20000)
  expect((result.match(/\.l01 a/g) || []).length).toBeLessThan(10)
  // The factored ancestor keeps every level's alternatives grouped
  // (outermost level first — `nest` numbers from the outside in).
  expect(result).toMatch(':is(.l20 a, .l20 b) :is(.l19 a, .l19 b)')
  // A `&`-starting ancestor level still folds the same way.
  const amp = compileScoped(
    `.outer { & > .a, & > .b :deep(.c) { & + & { color: red } } }`,
  )
  expect(amp).toMatch('color: red')
})

test('fix #15205 (round 5 #16588): mixed container branches group by scope', () => {
  // F4 (4816540934): the container split cloned per branch, so each
  // ordinary clone split again at the next level — 2^10-1 = 1,023
  // copies of one leaf declaration for 10 nested mixed containers.
  // Same-scope branches now share a clone, like the top-level list
  // path (round 1 / 4816074013): the growth is linear (10 copies).
  const nest = (n: number): string => {
    if (n === 0) return `color: red;`
    return `:is(.a, .b, .c :deep(.d)) {\n${nest(n - 1)}\n}`
  }
  const result = compileScoped(nest(10))
  expect((result.match(/color: red/g) || []).length).toBe(10)
  expect(result).toMatch(':is(.a[data-v-test],.b[data-v-test])')
  expect(result).toMatch(':is(.c[data-v-test] .d)')
  // One level: the non-deep branches share a clone, the deep branch
  // gets its own — same clone shape as the per-branch split.
  const grouped = compileScoped(
    `:is(.a, .b, .c :deep(.d)) { .leaf { color: red } }`,
  )
  expect(grouped).toMatch(':is(.a[data-v-test],.b[data-v-test])')
  expect(grouped).toMatch(':is(.c[data-v-test] .d)')
  expect((grouped.match(/color: red/g) || []).length).toBe(2)
})

test('fix #15205 (round 5 #16588): & substitutes as a grouped parent, not raw text', () => {
  // F7 (4816540940): (a) a multi-node ancestor spliced raw let a
  // combinator before `&` bind to the ancestor's first compound
  // (`.lead + .outer .middle` tests `.outer` as the sibling, but `&`
  // means the whole parent — the sibling must be `.middle`); (b) a
  // branch containing `&` was resolved one ancestor alternative at a
  // time, so cross-alternative pairs (`.left + .right`) never formed.
  // `&` is now `:is(<full ancestor list>)`, per css-nesting-1.
  const grouped = compileScoped(
    `.outer { .middle { .lead + & > .a, .b :deep(.c) { & + & { color: red } } } }`,
  )
  expect(grouped).toMatch(
    ':is(.lead + :is(.outer .middle) > .a[data-v-test], .outer .middle .b[data-v-test] .c)',
  )
  expect(grouped).not.toMatch('.lead + .outer .middle')
  const cross = compileScoped(
    `.left, .right { & + &, .b :deep(.c) { & + & { color: red } } }`,
  )
  // All four pairs form inside one :is(): the subject :is() carries
  // both alternatives, so `.left + .right` and `.right + .left`
  // match as well as the same-branch pairs. (The preceding-sibling
  // :is() stays unscoped, like the leading compound of an ordinary
  // `& + &` expansion — the subject :is() is the scoped one.)
  expect(cross).toMatch(
    ':is(.left, .right) + :is(.left[data-v-test], .right[data-v-test])',
  )
  expect(cross).not.toMatch('.left + .left[data-v-test]')
  expect(cross).not.toMatch('.right + .right[data-v-test]')
  // Single-ancestor control: one alternative needs no grouping.
  const single = compileScoped(
    `.outer { & + &, .b :deep(.c) { & + & { color: red } } }`,
  )
  expect(single).toMatch(
    ':is(.outer + .outer[data-v-test], .outer .b[data-v-test] .c)',
  )
})

test('fix #15205 (round 5 #16588): an implicit & before a leading combinator is materialized', () => {
  // F8 (4816540943): in `.outer { > &, .b :deep(.c) { & + & {...} } }`
  // the first branch means `& > &`, but the resolver replaced only
  // the explicit `&`, producing the relative branch `> .outer` inside
  // `:is()` — which the browser silently drops, so two adjacent
  // scoped `.outer` children lost the style. The implied `&` is now
  // materialized before substitution, mirroring `expandAmpSelector`.
  const result = compileScoped(
    `.outer { > &, .b :deep(.c) { & + & { color: red } } }`,
  )
  expect(result).toMatch(
    ':is(.outer > .outer[data-v-test], .outer .b[data-v-test] .c)',
  )
  expect(result).not.toMatch(':is(> ')
  // Explicit leading `&` control: unchanged.
  const explicit = compileScoped(
    `.outer { & > .a, .b :deep(.c) { & + & { color: red } } }`,
  )
  expect(explicit).toMatch(
    ':is(.outer > .a[data-v-test], .outer .b[data-v-test] .c)',
  )
})

test('fix #15205 (round 5 #16588): a multi-& rule in a mixed container expands against the full list', () => {
  // F3 (4816540933): the container split put `& + &` in each
  // single-branch clone, so neither clone could match a cross-branch
  // pair (a scoped `.a` followed by a deep `.c`). Multi-`&` rules
  // are now expanded against the full container list and hoisted
  // before the split, like the mixed-list path does.
  const result = compileScoped(
    `:is(.a, .b :deep(.c)) { & + & { color: red } }`,
  )
  expect(result).toMatch(
    ':is(.a[data-v-test], .b[data-v-test] .c) + :is(.a[data-v-test], .b[data-v-test] .c)',
  )
  expect(result).not.toMatch(':is(.a[data-v-test]) {')
  // With nested rules the hoisted rule still splits per subject
  // branch, so the span scopes per branch.
  const nested = compileScoped(
    `:is(.a, .b :deep(.c)) { & + & { > span { color: red } } }`,
  )
  expect(nested).toMatch(
    ':is(.a[data-v-test], .b[data-v-test] .c) + :is(.a[data-v-test])',
  )
  expect(nested).toMatch('> span[data-v-test]')
  expect(nested).toMatch(
    ':is(.a[data-v-test], .b[data-v-test] .c) + :is(.b[data-v-test] .c)',
  )
  expect(nested).toMatch('> span {')
})

test('fix #15205 (round 6 #16588): multi-& in :has()/:where() keeps the container wrapper', () => {
  // M1 (4817007675): bare arguments tested adjacency on `.a`
  // instead of its host — two adjacent scoped hosts each containing
  // an `.a` lost the rule. `&` now expands to the complete scoped
  // `:has(...)` selectors, as in the flat container rule.
  const has = compileScoped(
    `:has(.a, .b :deep(.c)) { & + & { color: red } }`,
  )
  // Round 7 / M1 (4817363537): the re-wrapped `:has()` alternative
  // also carries the host ID — without it two adjacent unscoped hosts
  // match when each contains the tested descendant. The deep `.c`
  // stays unscoped.
  expect(has).toMatch(
    ':is(:has(.a[data-v-test])[data-v-test], :has(.b[data-v-test] .c)[data-v-test]) + :is(:has(.a[data-v-test])[data-v-test], :has(.b[data-v-test] .c)[data-v-test])',
  )
  expect(has).not.toMatch(':is(.a[data-v-test], .b[data-v-test] .c) + ')
  // The enclosing ancestor stays outside the wrapper.
  const hasOuter = compileScoped(
    `.outer { :has(.a, .b :deep(.c)) { & + & { color: red } } }`,
  )
  expect(hasOuter).toMatch(
    ':is(.outer :has(.a[data-v-test])[data-v-test], .outer :has(.b[data-v-test] .c)[data-v-test])',
  )
  // M2 (4817007675): bare arguments wrapped in `:is()` gained
  // specificity and beat an ordinary `.override` rule that should
  // win. `:where()` is preserved through substitution, so the
  // expansion stays at zero specificity.
  const where = compileScoped(
    `:where(.a, .b :deep(.c)) { & + & { color: red } }`,
  )
  expect(where).toMatch(
    ':is(:where(.a[data-v-test]), :where(.b[data-v-test] .c)) + :is(:where(.a[data-v-test]), :where(.b[data-v-test] .c))',
  )
  expect(where).not.toMatch(':is(.a[data-v-test], .b[data-v-test] .c) + ')
  // `:is()` is transparent and keeps the bare-argument form.
  const is = compileScoped(`:is(.a, .b :deep(.c)) { & + & { color: red } }`)
  expect(is).toMatch(
    ':is(.a[data-v-test], .b[data-v-test] .c) + :is(.a[data-v-test], .b[data-v-test] .c)',
  )
})

test('fix #15205 (round 6 #16588): only the subject compound of each transparent argument is partitioned', () => {
  // M3 (4817007687): the recursive walk partitioned BOTH `&`s in
  // `& + &`, so the ordinary copy required both siblings ordinary
  // and the deep copy both deep — a deep `.c` followed by a scoped
  // `.a` with a scoped `span` (and no `.never`) matched neither.
  // The preceding sibling now keeps the full list; only the subject
  // `&` of each argument is restricted per partition.
  const result = compileScoped(
    `.a, .b :deep(.c) { :is(& + &, &.never) { > span { color: red } } }`,
  )
  expect(result).toMatch(
    ':is(:is(.a[data-v-test], .b[data-v-test] .c) + :is(.a[data-v-test]), :is(.a[data-v-test]).never)',
  )
  expect(result).toMatch(
    ':is(:is(.a[data-v-test], .b[data-v-test] .c) + :is(.b[data-v-test] .c), :is(.b[data-v-test] .c).never)',
  )
  // Both arguments of `:is(&, &)` are still partitioned (round 5 /
  // F6): each argument IS its own subject there.
  const both = compileScoped(
    `.a, .b :deep(.c) { :is(&, &) { > span { color: red } } }`,
  )
  expect(both).toMatch(
    ':is(:is(.a[data-v-test]), :is(.a[data-v-test]))',
  )
  expect(both).toMatch(
    ':is(:is(.b[data-v-test] .c), :is(.b[data-v-test] .c))',
  )
})

test('fix #15205 (round 5 #16588): a hoisted rule between earlier and later siblings splits the enclosing rule', () => {
  // F2 (4816540931): the hoisted red rule was emitted BEFORE the whole
  // `.wrap` because a later sibling (`.never`) existed, so it
  // preceded the EARLIER blue sibling too and blue won at equal
  // specificity although red follows blue in source. One before/after
  // choice cannot express both sides — the enclosing rule now splits
  // at the mixed rule's position (earlier part, hoisted group, later
  // part), keeping full source order.
  const result = compileScoped(
    `.wrap { .a { :where(& + &) { color: blue } } .a, :deep(.c) { :where(& + &) { color: red } } .never { color: green } }`,
  )
  // Round 6 / m1 (4817007673): `indexOf` returns -1 for a missing
  // declaration, so a dropped blue fragment would still pass the
  // ordering check vacuously — assert all three exist before
  // comparing their positions.
  expect(result).toMatch('color: blue')
  expect(result).toMatch('.wrap {')
  expect(result).toMatch('.never[data-v-test]')
  expect(result.indexOf('color: blue')).toBeLessThan(
    result.indexOf('color: red'),
  )
  expect(result.indexOf('color: red')).toBeLessThan(
    result.indexOf('color: green'),
  )
  // Source order the other way round (mixed rule first, no earlier
  // sibling): no split, the old before-placement stands.
  const first = compileScoped(
    `.wrap { .a, :deep(.c) { :where(& + &) { color: red } } .a { :where(& + &) { color: blue } } .never { color: green } }`,
  )
  expect(first).toMatch('color: blue')
  expect(first).toMatch('.wrap {')
  expect(first).toMatch('.never[data-v-test]')
  // Round 7 / m3 (4817363486): `indexOf` returns -1 for a missing
  // declaration, so a dropped red rule would still pass the ordering
  // check vacuously (`-1 <` the `.wrap` position) — assert red exists
  // in `first` before comparing its position.
  expect(first).toMatch('color: red')
  expect(first.indexOf('color: red')).toBeLessThan(
    first.indexOf('.wrap {'),
  )
  expect(first.indexOf('color: blue')).toBeGreaterThan(
    first.indexOf('.wrap {'),
  )
})

test('fix #15205 (round 5 #16588): ancestor resolution stops at @scope', () => {
  // F5 (4816540936): the ancestor chain crossed `@scope` and resolved
  // `&` against the enclosing `.outer` instead of the scope root, so
  // two adjacent scoped `.a` children of `.zone` lost the style (and
  // `.a` under `.outer` outside `.zone` falsely matched). The chain
  // now ends at the scope boundary and `&` resolves against the
  // scope prelude relativized to the rule above the scope
  // (`.outer .zone`); the hoisted rule's `@scope` wrapper keeps the
  // same resolved prelude (round 6 / M7 — the original `(.zone)`
  // would match any `.zone` in the document once hoisted).
  const result = compileScoped(
    `.outer { @scope (.zone) { & > .a, & > .b :deep(.c) { & + & { color: red } } } }`,
  )
  expect(result).toMatch('@scope (.outer .zone)')
  expect(result).toMatch(':is(.outer .zone) > .a[data-v-test]')
  expect(result).toMatch(':is(.outer .zone) > .b[data-v-test] .c')
  expect(result).not.toMatch(':is(.outer > .a[data-v-test]')
  // `@media` does not rebind `&` and is still crossed.
  const media = compileScoped(
    `.outer { @media (min-width: 1px) { & > .a, & > .b :deep(.c) { & + & { color: red } } } }`,
  )
  expect(media).toMatch(
    ':is(.outer > .a[data-v-test], .outer > .b[data-v-test] .c)',
  )
})

test('fix #15205 (round 6 #16588): @scope prelude with ) in a quoted string compiles', () => {
  // m2 (4817007681): `scopePreludeBranches` stopped at the first `)`
  // even inside a quoted attribute value, so `@scope ([data-zone=")"])`
  // passed `[data-zone="` to the selector parser and the whole compile
  // failed with "Unclosed quote". The scan now tracks quote state.
  const result = compileScoped(
    `.outer { @scope ([data-zone=")"]) { .a, .b :deep(.c) { & + & { color: red } } } }`,
  )
  expect(result).toMatch('[data-zone=")"]')
  expect(result).toMatch('color: red')
  // Single quotes and an escaped quote behave the same.
  const single = compileScoped(
    `.outer { @scope ([data-zone=')']) { .a { color: red } } }`,
  )
  expect(single).toMatch(`[data-zone=')']`)
  const escaped = compileScoped(
    `.outer { @scope ([data-zone="a\\"b)"]) { .a { color: red } } }`,
  )
  expect(escaped).toMatch('color: red')
})

test('fix #15205 (round 7 #16588): @scope prelude with an escaped ( resolves the scope root', () => {
  // m4 (4817363502): `scopePreludeStartEnd` only honoured `\` inside
  // quoted values, so an escaped `(` outside a quote (`.zone\()`)
  // raised the depth count and the scan returned -1 for a valid
  // prelude — the hoisted rule kept the unresolved `@scope (.zone\()`
  // wrapper and `.outer .a` selectors. Escapes are now skipped
  // anywhere while scanning, so the scope root resolves to
  // `.outer .zone\(` like the plain `.zone` control.
  const result = compileScoped(
    `.outer { @scope (.zone\\() { .a, .b :deep(.c) { & + & { color: red } } } }`,
  )
  expect(result).toMatch('@scope (.outer .zone\\()')
  expect(result).toMatch('.outer .zone\\( .a[data-v-test]')
  expect(result).toMatch('.outer .zone\\( .b[data-v-test] .c')
  expect(result).not.toMatch('@scope (.zone\\()')
})

test('fix #15205 (round 7 #16588): no implicit ancestor on an explicit :where() reference', () => {
  // M3 (4817363544): in `.outer { :where(&, .b :deep(.c)) { & + &
  // {...} } }` the `&` argument already resolves to `.outer`, but the
  // branch also prepended `.outer` outside `:where()` — the ordinary
  // alternative then required a scoped `.outer` inside another
  // `.outer`, so two adjacent scoped `.outer` elements no longer
  // matched. The explicit `&` branch now keeps the `:where()` wrapper
  // without the descendant context; the implicit `.b :deep(.c)`
  // alternative keeps its `.outer` prefix.
  const result = compileScoped(
    `.outer { :where(&, .b :deep(.c)) { & + & { color: red } } }`,
  )
  expect(result).toMatch(
    ':is(:where(.outer[data-v-test]), .outer :where(.b[data-v-test] .c))',
  )
  expect(result).not.toMatch('.outer :where(.outer[data-v-test])')
})

test('fix #15205 (round 7 #16588): the scope ID stays on the subject after factoring ancestor selectors', () => {
  // M6 (4817363530): in `.outer { .a, .b { &, :deep(.c) { & + &
  // {...} } } }` the ancestor fold produced `.outer :is(.a, .b)`,
  // and the rewrite kept the plain compound as the injection target —
  // the id landed on the ancestor (`.outer`) instead of the subjects,
  // so two scoped `.a` siblings under an unscoped `.outer` no longer
  // matched. The single ancestor is now wrapped in `:is()` too
  // (`:is(.outer) :is(.a, .b)`): the same union with the same
  // specificity, and the later `:is()` takes the id inside the last
  // group. The deep `.c` alternative keeps its subject ids as well.
  const result = compileScoped(
    `.outer { .a, .b { &, :deep(.c) { & + & { color: red } } } }`,
  )
  expect(result).toMatch(
    ':is(.outer) :is(.a[data-v-test], .b[data-v-test])',
  )
  expect(result).toMatch(
    ':is(.outer) :is(.a[data-v-test], .b[data-v-test]) .c',
  )
  expect(result).not.toMatch('.outer[data-v-test] :is(.a, .b)')
})

test('fix #15205 (round 7 #16588): a :not() reference is not partitioned when there is no subject reference', () => {
  // M4 (4817363513): in `.a, .b :deep(.c) { :where(& + .leaf):not(&)
  // { > span {...} } }` neither `&` selects the subject, and the old
  // fallback picked the one inside `:not()` — the deep copy then
  // excluded only the deep alternatives, so a scoped `.a.leaf`
  // immediately after a scoped `.a` received the span styling
  // although `:not(&)` excludes it in the source. The predicate keeps
  // the full parent list in both copies; the fallback partitions the
  // `&` in `:where(& + .leaf)` instead.
  const result = compileScoped(
    `.a, .b :deep(.c) { :where(& + .leaf):not(&) { > span { color: red } } }`,
  )
  expect(result).toMatch(
    ':where(:is(.a[data-v-test]) + .leaf):not(:is(.a[data-v-test], .b[data-v-test] .c))',
  )
  expect(result).toMatch(
    ':where(:is(.b[data-v-test] .c) + .leaf):not(:is(.a[data-v-test], .b[data-v-test] .c))',
  )
  expect(result).not.toMatch(':not(:is(.a[data-v-test]))')
  expect(result).not.toMatch(':not(:is(.b[data-v-test] .c))')
})

test('fix #15205 (round 7 #16588): an argument with no subject & still partitions its ancestor &', () => {
  // M5 (4817363518): in `.a, .b :deep(.c) { :is(& > .child, &.never)
  // { > span {...} } }` the first argument's `&` is an ancestor of
  // the subject `.child`, not the subject itself — the old collection
  // produced no target for it, so it kept the full parent list in
  // both copies and the deep copy styled an unscoped span under an
  // ordinary `.a > .child`. The last top-level `&` of such an
  // argument now takes the partition too; the second argument, which
  // has a subject `&` of its own, keeps partitioning as before.
  const result = compileScoped(
    `.a, .b :deep(.c) { :is(& > .child, &.never) { > span { color: red } } }`,
  )
  expect(result).toMatch(
    ':is(:is(.a[data-v-test]) > .child, :is(.a[data-v-test]).never)',
  )
  expect(result).toMatch(
    ':is(:is(.b[data-v-test] .c) > .child, :is(.b[data-v-test] .c).never)',
  )
  expect(result).not.toMatch(
    ':is(.a[data-v-test], .b[data-v-test] .c) > .child',
  )
})

test('fix #15205 (round 8 #16588): a sibling & reference is not forced into the scope partition', () => {
  // F1 (4817778673): in `.a, .b :deep(.c) { :is(& > .child):where(&
  // + .child) { > span {...} } }` the two `&`s are independent
  // references to (possibly) different elements: a `.child` can be
  // a child of scoped `.a` and immediately follow a deep `.c`. The
  // old fallback partitioned both, so the ordinary copy rejected
  // the deep sibling and the deep copy rejected the ordinary
  // parent, and no copy matched the mixed case. Only the
  // descendant-scoping reference (`& > .child`) is partitioned
  // now; the sibling reference (`& + .child`) keeps the full parent
  // list in both copies, so the ordinary copy matches the mixed
  // case and scopes its span.
  const result = compileScoped(
    `.a, .b :deep(.c) { :is(& > .child):where(& + .child) { > span { color: red } } }`,
  )
  expect(result).toMatch(
    ':is(:is(.a[data-v-test]) > .child):where(:is(.a[data-v-test], .b[data-v-test] .c) + .child)',
  )
  expect(result).toMatch(
    ':is(:is(.b[data-v-test] .c) > .child):where(:is(.a[data-v-test], .b[data-v-test] .c) + .child)',
  )
  expect(result).not.toMatch(
    ':where(:is(.a[data-v-test]) + .child)',
  )
  expect(result).not.toMatch(
    ':where(:is(.b[data-v-test] .c) + .child)',
  )
  // Control: the per-alternative fallback for a real disjunction
  // still partitions (`:is(& > .child, &.never)` — round 7 / M5).
  const control = compileScoped(
    `.a, .b :deep(.c) { :is(& > .child, &.never) { > span { color: red } } }`,
  )
  expect(control).toMatch(
    ':is(:is(.a[data-v-test]) > .child, :is(.a[data-v-test]).never)',
  )
  expect(control).toMatch(
    ':is(:is(.b[data-v-test] .c) > .child, :is(.b[data-v-test] .c).never)',
  )
})

test('fix #15205 (round 9 #16588): only the nearest ancestor & takes the partition', () => {
  // M2: in `.a, .b :deep(.c) { :is(& .middle & > .child) { > span
  // {...} } }` both `&`s were partitioned, so the ordinary copy
  // required an ordinary middle ancestor and the deep copy a deep
  // one, and no copy matched a cross pair (ordinary `.a` ancestor,
  // deep `.b :deep(.c)` subject). Only the nearest qualifying `&`
  // (the subject's own ancestor) takes the partition now; the
  // earlier operand keeps the full parent list in both copies.
  const result = compileScoped(
    `.a, .b :deep(.c) { :is(& .middle & > .child) { > span { color: red } } }`,
  )
  expect(result).toMatch(
    ':is(:is(.a[data-v-test], .b[data-v-test] .c) .middle :is(.a[data-v-test]) > .child)',
  )
  expect(result).toMatch(
    ':is(:is(.a[data-v-test], .b[data-v-test] .c) .middle :is(.b[data-v-test] .c) > .child)',
  )
  expect(result).not.toMatch(
    ':is(:is(.a[data-v-test]) .middle :is(.a[data-v-test]) > .child)',
  )
  expect(result).not.toMatch(
    ':is(:is(.b[data-v-test] .c) .middle :is(.b[data-v-test] .c) > .child)',
  )
  // Control: a descendant `&` followed by a sibling `&` still
  // partitions the descendant one only (round 8 / F1).
  const control = compileScoped(
    `.a, .b :deep(.c) { :is(& > .x & + .child) { > span { color: red } } }`,
  )
  expect(control).toMatch(
    ':is(:is(.a[data-v-test]) > .x :is(.a[data-v-test], .b[data-v-test] .c) + .child)',
  )
  // Round 10 / m1: the control above only asserted the ordinary
  // copy, so it passed while the deep copy partitioned the sibling
  // instead of the ancestor (round 10 / M5). Assert the deep copy
  // too: the first `&` (ancestor) restricted to the deep branch,
  // the second `&` (sibling) keeping the full list, and the nested
  // `> span` unscoped under that selector.
  expect(control).toMatch(
    ':is(:is(.b[data-v-test] .c) > .x :is(.a[data-v-test], .b[data-v-test] .c) + .child)',
  )
  expect(control).toMatch(
    /:is\(:is\(\.b\[data-v-test\] \.c\) > \.x :is\(\.a\[data-v-test\], \.b\[data-v-test\] \.c\) \+ \.child\) \{\n> span \{ color: red/,
  )
})

test('fix #15205 (round 10 #16588): a sibling operand must not replace a qualifying ancestor', () => {
  // M5: in `.a, .b :deep(.c) { :is(& > .x & + .child) { > span
  // {...} } }` the deep copy restricted the SECOND `&` (the
  // sibling) instead of the FIRST (the ancestor), so a cross pair
  // (deep `.c` parent of `.x`, scoped `.a` preceding `.child`)
  // matched in no copy. The nearest qualifying ancestor takes the
  // partition now; the sibling keeps the full parent list.
  const result = compileScoped(
    `.a, .b :deep(.c) { :is(& > .x & + .child) { > span { color: red } } }`,
  )
  // Ordinary copy: first `&` ordinary, second `&` full list.
  expect(result).toMatch(
    ':is(:is(.a[data-v-test]) > .x :is(.a[data-v-test], .b[data-v-test] .c) + .child)',
  )
  // Deep copy: first `&` deep, second `&` full list — the cross
  // pair matches here.
  expect(result).toMatch(
    ':is(:is(.b[data-v-test] .c) > .x :is(.a[data-v-test], .b[data-v-test] .c) + .child)',
  )
  // Neither copy restricts the sibling `&` to one partition.
  expect(result).not.toMatch(
    ':is(.a[data-v-test]) > .x :is(.a[data-v-test]) + .child)',
  )
  expect(result).not.toMatch(
    ':is(.a[data-v-test], .b[data-v-test] .c) > .x :is(.b[data-v-test] .c) + .child)',
  )
  // Control: in a disjunction the sibling alternative still
  // partitions to the deep branch in the deep copy (round 9 / m3)
  // — no ancestor exists there, so the sibling fallback applies —
  // while the ordinary copy keeps the full list for it.
  const siblingOnly = compileScoped(
    `.a, .b :deep(.c) { :is(& > .child, & + .child) { > span { color: red } } }`,
  )
  expect(siblingOnly).toMatch(
    ':is(:is(.b[data-v-test] .c) > .child, :is(.b[data-v-test] .c) + .child)',
  )
  expect(siblingOnly).toMatch(
    ':is(:is(.a[data-v-test]) > .child, :is(.a[data-v-test], .b[data-v-test] .c) + .child)',
  )
})

test('fix #15205 (round 10 #16588): a conditional inside a layer stays inside its source layer', () => {
  // M2: a retained rule inside `@layer` whose multi-`&` child sits
  // in `@media` was emitted as `@media { @layer { ... } }` — the
  // media outside a NEW anonymous layer — because the extraction
  // recorded the at-rule path outermost-first (`[layer, media]`)
  // while the grouping code expects innermost-first. The ordinary
  // copy must land in `@layer { @media { ... } }` like the deep
  // copy does.
  const result = compileScoped(
    `.a, .b :deep(.c) { @layer { :is(&, &) { color: red } .leaf, .anchor :deep(.widget) { @media (min-width: 1px) { & + & { color: red } } } } }`,
  )
  // Round 11 / m2 (4819132070): the two regexes this test used to
  // use were vacuous — `[\s\S]*` spans the first layer's closing
  // brace, so they also passed on the BAD output where the retained
  // `@media` was emitted inside a SECOND anonymous `@layer`. Parse
  // the output instead and verify the structure: exactly one top-level
  // anonymous `@layer`, whose direct children are the hoisted rule
  // and the retained `@media`, whose own direct child is the
  // retained rule.
  const root = postcss.parse(result)
  const layers = (root.nodes || []).filter(
    (n): n is AtRule => n.type === 'atrule' && (n as AtRule).name === 'layer',
  )
  expect(layers.length).toBe(1)
  const layerChildren = layers[0].nodes || []
  expect(
    layerChildren.some(
      n =>
        n.type === 'rule' &&
        (n as Rule).selector.startsWith(
          ':is(:is(.a[data-v-test], .b[data-v-test] .c)',
        ),
    ),
  ).toBe(true)
  const media = layerChildren.find(
    (n): n is AtRule =>
      n.type === 'atrule' &&
      (n as AtRule).name === 'media' &&
      (n as AtRule).params === '(min-width: 1px)',
  )
  expect(media).toBeDefined()
  expect(
    (media!.nodes || []).some(
      n =>
        n.type === 'rule' &&
        (n as Rule).selector.startsWith(':is(:is(.a[data-v-test])'),
    ),
  ).toBe(true)
})

test('fix #15205 (round 10 #16588): an ordinary hoisted subject keeps its scope id', () => {
  // M1: in `.a, .b :deep(.c) { @layer { :is(&, &) { color: red }
  // .leaf, .anchor :deep(.widget) { & + & > em { color: red } } } }`
  // the hoisted `& + & > em` was emitted unpartitioned, so its
  // subject `em` stayed bare in the ordinary copy — an id on the
  // substituted ancestor compounds is not a substitute for the
  // ordinary subject's own id, and an unscoped `em` under a scoped
  // `.leaf` wrongly took the red (verified in Chromium). The
  // extraction now partitions when the expanded selector's own
  // subject needs different scope treatment per branch: the
  // ordinary copy scopes `em` under the `.leaf` branch and leaves
  // it bare under the deep `.widget` branch and in the deep copy.
  const result = compileScoped(
    `.a, .b :deep(.c) { @layer { :is(&, &) { color: red } .leaf, .anchor :deep(.widget) { & + & > em { color: red } } } }`,
  )
  expect(result).toMatch(
    ':is(:is(.a[data-v-test]) .leaf[data-v-test], :is(.a[data-v-test]) .anchor[data-v-test] .widget) + :is(:is(.a[data-v-test]) .leaf[data-v-test]) > em[data-v-test] {',
  )
  expect(result).toMatch(
    ':is(:is(.a[data-v-test]) .leaf[data-v-test], :is(.a[data-v-test]) .anchor[data-v-test] .widget) + :is(:is(.a[data-v-test]) .anchor[data-v-test] .widget) > em {',
  )
  // Round 12 / M3 (4819518884): the deep copy used to require
  // `.leaf[data-v-test]` / `.anchor[data-v-test]` under deep `.c`,
  // which can never match — a leaf under a deep target lives in a
  // child component and carries no scope id, exactly like the
  // retained red rule's deep form. The extraction now inherits the
  // clone's deep state, so the deep rule requires the same bare
  // leaf/anchor as the retained rule.
  expect(result).toMatch(
    ':is(:is(.b[data-v-test] .c) .leaf, :is(.b[data-v-test] .c) .anchor .widget) + :is(:is(.b[data-v-test] .c) .leaf, :is(.b[data-v-test] .c) .anchor .widget) > em {',
  )
  // Control (round 9): a retained copy with own declarations keeps
  // its `:deep()` subject unscoped — the relaxation above applies
  // only to extracted multi-`&` hoisted rules, not to retained
  // copies, or deep widgets would stop matching.
  const control = compileScoped(
    `.a, .b :deep(.c) { @layer { :is(&, &) { color: red } .leaf, .anchor :deep(.widget) { color: blue; & + & { > span { color: red } } } } }`,
  )
  expect(control).toMatch(
    ':is(.a[data-v-test]) .anchor[data-v-test] .widget { color: blue',
  )
  expect(control).not.toMatch('.widget[data-v-test] {')
})

test('fix #15205 (round 10 #16588): direct declarations of a below-max copy stay unanchored', () => {
  // M3: in `.a, .b :deep(.c) { @layer foo { :is(&, &) { color: red }
  // #leaf, .anchor :deep(.widget) { color: red; > span {...} } } }`
  // the whole widget copy was wrapped in `:is(..., #leaf:not(*))`,
  // boosting its DIRECT `color: red` to the maximum specificity
  // (1,1,0) — so it beat a competing `#override` (1,0,0) in the
  // same layer, although the widget copy on its own is below it
  // (verified in Chromium: red before, green after). Only the nested
  // rules need the anchor: CSS nesting desugars them against the
  // parent selector at maximum specificity. The copy now splits in
  // two — declarations under the plain selector, nested rules under
  // the anchored one.
  const result = compileScoped(
    `.a, .b :deep(.c) { @layer foo { :is(&, &) { color: red } #leaf, .anchor :deep(.widget) { color: red; > span { color: blue } } } }`,
  )
  expect(result).toMatch(
    ':is(.a[data-v-test]) .anchor[data-v-test] .widget { color: red',
  )
  expect(result).toMatch(
    ':is(:is(.a[data-v-test]) .anchor[data-v-test] .widget, :is(.a[data-v-test]) #leaf[data-v-test]:not(*)) {\n> span {',
  )
  expect(result).not.toMatch(
    ':is(:is(.a[data-v-test]) .anchor[data-v-test] .widget, :is(.a[data-v-test]) #leaf[data-v-test]:not(*)) { color: red',
  )
  // The maximum copy (#leaf) is untouched: one rule, declarations
  // and nested rule together, no anchor.
  expect(result).toMatch(
    ':is(.a[data-v-test]) #leaf[data-v-test] { color: red;\n> span[data-v-test] {',
  )
})

test('fix #15205 (round 10 #16588): extracted children keep their source order', () => {
  // M4: in `.a, .b :deep(.c) { @layer { :is(&, &) { color: red }
  // .leaf, .anchor :deep(.widget) { :where(&, &) > span { color: red }
  // :where(&) > span { color: blue } } } }` the red child (a
  // multi-`&` rule) was hoisted AFTER all of the retained copies,
  // so the ordinary blue came before the ordinary red — and both
  // selectors are (0,0,1) (`:where()` zeroes the parent), so the
  // ordinary spans wrongly took the red (verified in Chromium).
  // The retained fragments and the extracted rules are now emitted
  // in source order: red before blue in each partition.
  const result = compileScoped(
    `.a, .b :deep(.c) { @layer { :is(&, &) { color: red } .leaf, .anchor :deep(.widget) { :where(&, &) > span { color: red } :where(&) > span { color: blue } } } }`,
  )
  const redOrdinary =
    ':where(:is(:is(.a[data-v-test]) .leaf[data-v-test], :is(.a[data-v-test]) .anchor[data-v-test] .widget), :is(:is(.a[data-v-test]) .leaf[data-v-test])) > span[data-v-test]'
  const blueOrdinary =
    ':is(:is(.a[data-v-test]) .leaf[data-v-test], :is(.a[data-v-test]) .anchor[data-v-test] .widget:not(*)) {'
  const redDeep =
    ':where(:is(:is(.b[data-v-test] .c) .leaf, :is(.b[data-v-test] .c) .anchor .widget), :is(:is(.b[data-v-test] .c) .leaf, :is(.b[data-v-test] .c) .anchor .widget)) > span'
  // Round 12 / M3 (4819518884): the deep red used to require
  // `.leaf[data-v-test]` / `.anchor[data-v-test]` under deep `.c`,
  // which can never match — the deep copy inherits the clone's deep
  // state now, so the leaf/anchor stay bare like the retained rule's
  // deep form. (blueDeep already required the bare `.leaf`.)
  const blueDeep =
    ':is(:is(.b[data-v-test] .c) .leaf, :is(.b[data-v-test] .c) .anchor[data-v-test] .widget:not(*)) {'
  // Require each rule first (round 9 / m2): without this, an
  // indexOf of -1 would make the order assertion vacuous.
  for (const text of [redOrdinary, blueOrdinary, redDeep, blueDeep]) {
    expect(result).toMatch(text)
  }
  expect(result.indexOf(redOrdinary)).toBeLessThan(
    result.indexOf(blueOrdinary),
  )
  expect(result.indexOf(redDeep)).toBeLessThan(result.indexOf(blueDeep))
})

test('fix #15205 (round 11 #16588): a direct declaration keeps its source position against an extracted rule', () => {
  // M3: in `.a, .b :deep(.c) { @layer { :is(&, &) { color: red }
  // .leaf.leaf, .anchor :deep(.widget) { color: red; :is(&, &) {
  // color: blue } .never { opacity: 1 } } } }` the blue rule was
  // emitted BEFORE the red declaration, although red comes first in
  // source — the declaration had no source stamp of its own, so the
  // planner borrowed the next surviving rule's position (`.never`).
  // Both rules match `.leaf.leaf` at the same specificity in the
  // same layer, so the emitted order decides the winner (verified in
  // Chromium: red before, blue after). Direct declarations are now
  // stamped with their own source position, and the deep partition's
  // multi-`&` children are extracted in the same fragment pass, so
  // red precedes blue in both copies.
  const result = compileScoped(
    `.a, .b :deep(.c) { @layer { :is(&, &) { color: red } .leaf.leaf, .anchor :deep(.widget) { color: red; :is(&, &) { color: blue } .never { opacity: 1 } } } }`,
  )
  const redOrdinary =
    ':is(.a[data-v-test]) .leaf.leaf[data-v-test] { color: red'
  const blueOrdinary =
    ':is(:is(:is(.a[data-v-test]) .leaf.leaf[data-v-test], :is(.a[data-v-test]) .anchor[data-v-test] .widget), :is(:is(.a[data-v-test]) .leaf.leaf[data-v-test], :is(.a[data-v-test]) .anchor[data-v-test] .widget)) { color: blue'
  const redDeep =
    ':is(.b[data-v-test] .c) .leaf.leaf, :is(.b[data-v-test] .c) .anchor .widget { color: red'
  // Round 12 / M3 (4819518884): the deep blue used to require
  // `.leaf.leaf[data-v-test]` / `.anchor[data-v-test]`, so it never
  // matched the unscoped leaf the retained red matches under deep
  // `.c`. The extraction now inherits the clone's deep state, and
  // the deep blue requires exactly the same leaf as the red rule.
  const blueDeep =
    ':is(:is(:is(.b[data-v-test] .c) .leaf.leaf, :is(.b[data-v-test] .c) .anchor .widget), :is(:is(.b[data-v-test] .c) .leaf.leaf, :is(.b[data-v-test] .c) .anchor .widget)) { color: blue'
  // Require each rule first (round 9 / m2): without this, an
  // indexOf of -1 would make the order assertion vacuous.
  for (const text of [redOrdinary, blueOrdinary, redDeep, blueDeep]) {
    expect(result).toMatch(text)
  }
  expect(result.indexOf(redOrdinary)).toBeLessThan(
    result.indexOf(blueOrdinary),
  )
  expect(result.indexOf(redDeep)).toBeLessThan(result.indexOf(blueDeep))
})

test('fix #15205 (round 11 #16588): an extracted child keeps its place before a later sibling', () => {
  // m3: in `.a, .b :deep(.c) { @layer { :is(&, &) { color: red }
  // .leaf, .anchor :deep(.widget) { :where(&, &) > span, :where(&.never)
  // > span { color: red } :where(&) > span { color: blue } } } }` the
  // extracted red rule was emitted AFTER the retained block (after
  // the blue sibling), although the red child comes first in source.
  // The extracted child shares its source index with the staying
  // child it was extracted from, and the interval scan rejected a
  // stamp equal to the previous child's position. Both rules match
  // the span at the same specificity (`:where()` zeroes the parent),
  // so the emitted order decides the winner (verified in Chromium:
  // red before, blue after). The scan now accepts the equal stamp.
  const result = compileScoped(
    `.a, .b :deep(.c) { @layer { :is(&, &) { color: red } .leaf, .anchor :deep(.widget) { :where(&, &) > span, :where(&.never) > span { color: red } :where(&) > span { color: blue } } } }`,
  )
  const redOrdinary =
    ':where(:is(:is(.a[data-v-test]) .leaf[data-v-test], :is(.a[data-v-test]) .anchor[data-v-test] .widget), :is(:is(.a[data-v-test]) .leaf[data-v-test])) > span[data-v-test]'
  const blueOrdinary =
    ':is(:is(.a[data-v-test]) .leaf[data-v-test], :is(.a[data-v-test]) .anchor[data-v-test] .widget:not(*)) {\n:where(&) > span[data-v-test] { color: blue'
  const redDeep =
    ':where(:is(:is(.b[data-v-test] .c) .leaf, :is(.b[data-v-test] .c) .anchor .widget), :is(:is(.b[data-v-test] .c) .leaf, :is(.b[data-v-test] .c) .anchor .widget)) > span { color: red'
  // Round 12 / M3 (4819518884): the deep red used to require
  // `.leaf[data-v-test]` / `.anchor[data-v-test]` under deep `.c`,
  // which can never match — the deep copy inherits the clone's deep
  // state now, so the leaf/anchor stay bare like the retained rule's
  // deep form. (blueDeep already required the bare `.leaf`.)
  const blueDeep =
    ':is(:is(.b[data-v-test] .c) .leaf, :is(.b[data-v-test] .c) .anchor[data-v-test] .widget:not(*)) {\n:where(&) > span { color: blue'
  // Require each rule first (round 9 / m2): without this, an
  // indexOf of -1 would make the order assertion vacuous.
  for (const text of [redOrdinary, blueOrdinary, redDeep, blueDeep]) {
    expect(result).toMatch(text)
  }
  expect(result.indexOf(redOrdinary)).toBeLessThan(
    result.indexOf(blueOrdinary),
  )
  expect(result.indexOf(redDeep)).toBeLessThan(result.indexOf(blueDeep))
})

test('fix #15205 (round 11 #16588): a substituted subject followed by a modifier is not partitioned', () => {
  // M2: in `.a, .b :deep(.c) { @layer { :is(&, &) { color: red }
  // .leaf, #anchor :deep(.widget) { & + &.hot { color: red } } } }`
  // the hoisted `& + &.hot` was partitioned per subject branch,
  // because the probe only looked at the subject's last node
  // (`.hot`) and missed the substituted `:is()` group before it.
  // Partitioning drops the ID from the specificity ((2,1,0) →
  // (1,2,0)), so a two-ID competitor in the same layer newly wins
  // against it (verified in Chromium). A modifier after a substituted
  // reference no longer triggers a partition — the rule is emitted
  // once, with the full retained list as its subject. The round-10
  // M1 guard still partitions a genuinely new subject (`em` in
  // `& + & > em`); see the test above.
  const result = compileScoped(
    `.a, .b :deep(.c) { @layer { :is(&, &) { color: red } .leaf, #anchor :deep(.widget) { & + &.hot { color: red } } } }`,
  )
  expect(result).toMatch(
    ':is(:is(.a[data-v-test]) .leaf[data-v-test], :is(.a[data-v-test]) #anchor[data-v-test] .widget) + :is(:is(.a[data-v-test]) .leaf[data-v-test], :is(.a[data-v-test]) #anchor[data-v-test] .widget).hot { color: red',
  )
  // Round 12 / M3 (4819518884): the deep copy used to require
  // `.leaf[data-v-test]` / `#anchor[data-v-test]` under deep `.c`,
  // which can never match — the deep copy inherits the clone's deep
  // state now, so the leaf/anchor stay bare like the retained rule's
  // deep form. The rule stays unpartitioned in both copies.
  expect(result).toMatch(
    ':is(:is(.b[data-v-test] .c) .leaf, :is(.b[data-v-test] .c) #anchor .widget) + :is(:is(.b[data-v-test] .c) .leaf, :is(.b[data-v-test] .c) #anchor .widget).hot { color: red',
  )
  // No partitioned copies: neither a scoped `.hot[data-v-test]`
  // subject nor a second bare-`.hot` rule.
  expect(result).not.toMatch('.hot[data-v-test]')
  expect(result.match(/\.hot \{/g)?.length ?? 0).toBe(2)
})

test('fix #15205 (round 12 #16588): an id on an ancestor inside :is() does not scope the subject', () => {
  // M1: in `.a, .b :deep(.c) { @layer { :is(&, &) { color: red }
  // .leaf, #anchor :deep(.widget) { & + & > :is(& > em).hot {
  // color: red } } } }` the guard treated `:is(& > em)` as a
  // substituted parent reference because the scope id appears
  // SOMEWHERE in the branch — but the id sits on `&`, an ancestor
  // of the subject `em`, not on `em` itself. The extraction was
  // not partitioned, so `em` was emitted bare and a child
  // component's `em.hot` took the red (verified in Chromium). A
  // branch only counts as a substituted reference when it IS a
  // parent branch (or a group over parent branches) with no
  // combinator after it — `:is(& > em)` now partitions, and the
  // ordinary copy scopes `em` per branch. The round-11 M2 guard
  // still holds: `& + &.hot` stays unpartitioned (see the test
  // above). The deep copy keeps `em` bare (round-10 M1 decision:
  // under a deep target `em` may live in a child component), and
  // so does the ordinary anchor partition, whose `em` sits under
  // the deep `.widget`.
  const result = compileScoped(
    `.a, .b :deep(.c) { @layer { :is(&, &) { color: red } .leaf, #anchor :deep(.widget) { & + & > :is(& > em).hot { color: red } } } }`,
  )
  // Round 15 / m4 (4820981818): the leaf copy's restricted inner
  // `:is()` is padded with the dropped `#anchor` branch
  // (`:not(*)` — never matches) so it keeps the full list's ID
  // specificity; the padding does not scope `em` (see m4 test).
  const ordinaryLeaf =
    ':is(:is(.a[data-v-test]) .leaf[data-v-test], :is(.a[data-v-test]) #anchor[data-v-test] .widget) + :is(:is(.a[data-v-test]) .leaf[data-v-test], :is(.a[data-v-test]) #anchor[data-v-test] .widget) > :is(:is(:is(.a[data-v-test]) .leaf[data-v-test],:is(.a[data-v-test]) #anchor[data-v-test] .widget:not(*)) > em).hot[data-v-test] { color: red'
  const ordinaryAnchor =
    ':is(:is(.a[data-v-test]) .leaf[data-v-test], :is(.a[data-v-test]) #anchor[data-v-test] .widget) + :is(:is(.a[data-v-test]) .leaf[data-v-test], :is(.a[data-v-test]) #anchor[data-v-test] .widget) > :is(:is(:is(.a[data-v-test]) #anchor[data-v-test] .widget) > em).hot { color: red'
  // Round 12 / M3 (4819518884): the deep copy used to require
  // `.leaf[data-v-test]` / `#anchor[data-v-test]` under deep `.c`,
  // which can never match — the deep copy inherits the clone's deep
  // state now, so the leaf/anchor stay bare like the retained rule's
  // deep form. The deep copy keeps `em` bare (round-10 M1 decision:
  // under a deep target `em` may live in a child component).
  const deep =
    ':is(:is(.b[data-v-test] .c) .leaf, :is(.b[data-v-test] .c) #anchor .widget) + :is(:is(.b[data-v-test] .c) .leaf, :is(.b[data-v-test] .c) #anchor .widget) > :is(:is(:is(.b[data-v-test] .c) .leaf, :is(.b[data-v-test] .c) #anchor .widget) > em).hot { color: red'
  // Require each rule first (round 9 / m2): without this, an
  // indexOf of -1 would make the order assertion vacuous.
  for (const text of [ordinaryLeaf, ordinaryAnchor, deep]) {
    expect(result).toMatch(text)
  }
  // The ordinary copy is partitioned per branch (two rules), not
  // one unpartitioned rule with a bare `em`.
  expect(result.match(/\.hot\[data-v-test\] \{/g)?.length ?? 0).toBe(1)
  expect(result.match(/> em\)\.hot \{/g)?.length ?? 0).toBe(2)
})

test('fix #15205 (round 14 #16588): a full hoist set does not inherit the partition of a previous set', () => {
  // M1: in `.a, .b :deep(.c) { @layer { :is(&, &) { color: red }
  // .leaf, #anchor :deep(.widget) { & + & > :is(& > em).new,
  // & + &.hot { color: blue } } } }` the `.new` selector partitions
  // per subject branch (ordinary leaf / ordinary anchor), and the
  // `.hot` selector is a full set — but the hoisted full rule reused
  // the partitioned rule's node, inheriting
  // `__splitExpandedPartition = 'ordinary'`, so the rewriter scoped
  // `.hot` (`[data-v-test]`) although it was never partitioned
  // (verified in Chromium: the deep `.widget.hot` went unstyled).
  // Each hoisted rule now carries its own set's partition, including
  // `undefined` for a full set, so `.hot` stays bare on the full
  // parent list. The `.new` copies keep their per-branch treatment.
  const result = compileScoped(
    `.a, .b :deep(.c) { @layer { :is(&, &) { color: red } .leaf, #anchor :deep(.widget) { & + & > :is(& > em).new, & + &.hot { color: blue } } } }`,
  )
  const parent =
    ':is(:is(.a[data-v-test]) .leaf[data-v-test], :is(.a[data-v-test]) #anchor[data-v-test] .widget)'
  // Round 15 / m4 (4820981818): the leaf copy's restricted inner
  // `:is()` is padded with the dropped `#anchor` branch
  // (`:not(*)` — never matches) so it keeps the full list's ID
  // specificity (see m4 test).
  const newLeaf = `${parent} + ${parent} > :is(:is(:is(.a[data-v-test]) .leaf[data-v-test],:is(.a[data-v-test]) #anchor[data-v-test] .widget:not(*)) > em).new[data-v-test] { color: blue`
  const newAnchor = `${parent} + ${parent} > :is(:is(:is(.a[data-v-test]) #anchor[data-v-test] .widget) > em).new { color: blue`
  const hotFull = `${parent} + ${parent}.hot { color: blue`
  const deep =
    ':is(:is(.b[data-v-test] .c) .leaf, :is(.b[data-v-test] .c) #anchor .widget) + :is(:is(.b[data-v-test] .c) .leaf, :is(.b[data-v-test] .c) #anchor .widget) > :is(:is(:is(.b[data-v-test] .c) .leaf, :is(.b[data-v-test] .c) #anchor .widget) > em).new, :is(:is(.b[data-v-test] .c) .leaf, :is(.b[data-v-test] .c) #anchor .widget) + :is(:is(.b[data-v-test] .c) .leaf, :is(.b[data-v-test] .c) #anchor .widget).hot { color: blue'
  // Require each rule first (round 9 / m2): without this, an
  // indexOf of -1 would make the order assertion vacuous.
  for (const text of [newLeaf, newAnchor, hotFull, deep]) {
    expect(result).toMatch(text)
  }
  // No scoped `.hot` anywhere: the full set is unpartitioned.
  expect(result).not.toMatch('.hot[data-v-test]')
  // The partitioned `.new` copies come first (source order), then
  // the full `.hot` rule.
  expect(result.indexOf(newLeaf)).toBeLessThan(result.indexOf(hotFull))
  expect(result.indexOf(newAnchor)).toBeLessThan(result.indexOf(hotFull))
})

test('fix #15205 (round 14 #16588): same-stamp ties keep a kept sibling before the extracted rule', () => {
  // m4 (nested form): in `.a, .b :deep(.c) { @layer { :is(&, &) {
  // color: red } .leaf.leaf, .anchor :deep(.widget) { @media
  // (min-width: 1px) { @supports (display: grid) { color: red;
  // :is(&, &), .never { color: blue } color: green } } } } }` the
  // extracted `:is(&, &)` shares its source stamp with the kept
  // `.never` sibling, and `splitWrapper` put `.never` in the run
  // after the split point, so the hoisted blue was emitted after
  // the later green declaration and won at equal specificity
  // (verified in Chromium: the leaf went blue, it must be green).
  // Tie policy: a child sharing the extracted rule's stamp stays
  // before it; a later stamp moves after it — so the fragments run
  // red, `.never`, blue, green.
  const result = compileScoped(
    `.a, .b :deep(.c) { @layer { :is(&, &) { color: red } .leaf.leaf, .anchor :deep(.widget) { @media (min-width: 1px) { @supports (display: grid) { color: red; :is(&, &), .never { color: blue } color: green } } } } }`,
  )
  const neverLeaf = '.never[data-v-test] { color: blue'
  const blueHoisted =
    '@supports (display: grid) {\n:is(:is(:is(.a[data-v-test]) .leaf.leaf[data-v-test], :is(.a[data-v-test]) .anchor[data-v-test] .widget), :is(:is(.a[data-v-test]) .leaf.leaf[data-v-test], :is(.a[data-v-test]) .anchor[data-v-test] .widget)) { color: blue'
  // Require each fragment first (round 9 / m2): without this, an
  // indexOf of -1 would make the order assertion vacuous.
  for (const text of [neverLeaf, blueHoisted, 'color: green']) {
    expect(result).toMatch(text)
  }
  expect(result.indexOf(neverLeaf)).toBeLessThan(
    result.indexOf(blueHoisted),
  )
  expect(result.indexOf(blueHoisted)).toBeLessThan(
    result.indexOf('color: green'),
  )
})

test('fix #15205 (round 14 #16588): a wrapper whose kept child is first still splits at the extracted child', () => {
  // m4 (single-wrapper form): in `.a, .b :deep(.c) { @layer {
  // :is(&, &) { color: red } .leaf.leaf, .anchor :deep(.widget) {
  // @media (min-width: 1px) { :is(&, &), .never { color: blue }
  // color: green } } } }` the extracted rule is the wrapper's
  // first child, so `h > min` never split the wrapper and the
  // hoisted blue was emitted after the later green declaration
  // (verified in Chromium: the leaf went blue, it must be green).
  // The split now includes the minimum stamp, so `.never` stays in
  // the first run and green moves after the hoisted blue. The same
  // holds when a red declaration leads (control fixture).
  const blueHoisted =
    '@media (min-width: 1px) {\n:is(:is(:is(.a[data-v-test]) .leaf.leaf[data-v-test], :is(.a[data-v-test]) .anchor[data-v-test] .widget), :is(:is(.a[data-v-test]) .leaf.leaf[data-v-test], :is(.a[data-v-test]) .anchor[data-v-test] .widget)) { color: blue'
  for (const css of [
    `.a, .b :deep(.c) { @layer { :is(&, &) { color: red } .leaf.leaf, .anchor :deep(.widget) { @media (min-width: 1px) { :is(&, &), .never { color: blue } color: green } } } }`,
    `.a, .b :deep(.c) { @layer { :is(&, &) { color: red } .leaf.leaf, .anchor :deep(.widget) { @media (min-width: 1px) { color: red; :is(&, &), .never { color: blue } color: green } } } }`,
  ]) {
    const result = compileScoped(css)
    const neverLeaf = '.never[data-v-test] { color: blue'
    for (const text of [neverLeaf, blueHoisted, 'color: green']) {
      expect(result).toMatch(text)
    }
    expect(result.indexOf(neverLeaf)).toBeLessThan(
      result.indexOf(blueHoisted),
    )
    expect(result.indexOf(blueHoisted)).toBeLessThan(
      result.indexOf('color: green'),
    )
  }
})

test('fix #15205 (round 14 #16588): new subjects scope in the unpartitioned multi-& hoist path', () => {
  // m6: in `.a, .b :deep(.c) { & + & > em { color: red } }` the
  // hoisted `em` rule has no nested style rule, so the main hoist
  // path never partitioned it and the reinjection guard returned
  // before scoping `em` — the emitted rule matched an unscoped `em`
  // under the second `.a` and under deep `.c` (verified in
  // Chromium). The retained path already treats a new subject as
  // needing scope per partition (round 10 / M1); the main hoist path
  // now makes the same per-selector decision, so the ordinary copy
  // scopes `em` and the deep copy leaves it bare. A sibling selector
  // whose subject IS the substituted reference (`& + &.hot`, round
  // 11 / M2) stays in one full rule, bare.
  const result = compileScoped(
    `.a, .b :deep(.c) { & + & > em { color: red } }`,
  )
  const ordinary =
    ':is(.a[data-v-test], .b[data-v-test] .c) + :is(.a[data-v-test]) > em[data-v-test] { color: red'
  const deep =
    ':is(.a[data-v-test], .b[data-v-test] .c) + :is(.b[data-v-test] .c) > em { color: red'
  // Require each rule first (round 9 / m2): without this, an
  // indexOf of -1 would make the order assertion vacuous.
  for (const text of [ordinary, deep]) {
    expect(result).toMatch(text)
  }
  // The old single combined rule with a bare `em` is gone.
  expect(result).not.toMatch(
    ':is(.a[data-v-test], .b[data-v-test] .c) + :is(.a[data-v-test], .b[data-v-test] .c) > em { color: red',
  )
  expect(result.indexOf(ordinary)).toBeLessThan(result.indexOf(deep))
  // Mixed rule: the partitioned `em` splits, the `.hot` selector
  // stays one full rule after it.
  const mixed = compileScoped(
    `.a, .b :deep(.c) { & + & > em, & + &.hot { color: red } }`,
  )
  const hotFull =
    ':is(.a[data-v-test], .b[data-v-test] .c) + :is(.a[data-v-test], .b[data-v-test] .c).hot { color: red'
  for (const text of [ordinary, deep, hotFull]) {
    expect(mixed).toMatch(text)
  }
  expect(mixed).not.toMatch('.hot[data-v-test]')
  expect(mixed.indexOf(deep)).toBeLessThan(mixed.indexOf(hotFull))
  // Hot-only control: no partition at all, one full rule.
  const hotOnly = compileScoped(
    `.a, .b :deep(.c) { & + &.hot { color: red } }`,
  )
  expect(hotOnly).toMatch(hotFull)
  expect(hotOnly.match(/\.hot \{/g)?.length ?? 0).toBe(1)
})

test('fix #15205 (round 14 #16588): a hoisted rule before a declaration stays before it', () => {
  // m7: in `.a, .b :deep(.c) { :is(&, &) { color: blue } color: green }`
  // the hoisted blue rule precedes the green declaration in source
  // order, but the clones (carrying green) were emitted before the
  // hoisted rule — on the deep `.c` copy both rules have specificity
  // (0,3,0), so the later green should win and the leaf must be
  // green (verified in Chromium). The emission plan records no
  // position for declarations, so a hoisted rule with no kept
  // siblings always landed after them.
  const result = compileScoped(
    `.a, .b :deep(.c) { :is(&, &) { color: blue } color: green }`,
  )
  // Require blue first (round 9 / m2): without this, an indexOf of
  // -1 would make the order assertion vacuous.
  expect(result).toMatch('color: blue')
  expect(result).toMatch('color: green')
  expect(result.indexOf('color: blue')).toBeLessThan(
    result.indexOf('color: green'),
  )
  // Blue once (one hoisted rule), green once per clone (two branches).
  expect(result.match(/color: blue/g)).toHaveLength(1)
  expect(result.match(/color: green/g)).toHaveLength(2)
  // Decl-before control: declarations preceding the hoisted rule
  // stay before it (the placement that is already correct today).
  const before = compileScoped(
    `.a, .b :deep(.c) { color: green; :is(&, &) { color: blue } }`,
  )
  expect(before.indexOf('color: green')).toBeLessThan(
    before.indexOf('color: blue'),
  )
  expect(before.match(/color: blue/g)).toHaveLength(1)
  expect(before.match(/color: green/g)).toHaveLength(2)
  // Two hoisted rules around one declaration: blue, green, red.
  const two = compileScoped(
    `.a, .b :deep(.c) { :is(&, &) { color: blue } color: green; :is(&, &) { color: red } }`,
  )
  expect(two.indexOf('color: blue')).toBeLessThan(
    two.indexOf('color: green'),
  )
  expect(two.indexOf('color: green')).toBeLessThan(
    two.indexOf('color: red'),
  )
  expect(two.match(/color: blue/g)).toHaveLength(1)
  expect(two.match(/color: green/g)).toHaveLength(2)
  expect(two.match(/color: red/g)).toHaveLength(1)
})

test('fix #15205 (round 15 #16588): a hoisted group splits at a staying declaration between its rules', () => {
  // M1 (4820981810): in `.a, .b :deep(.c) { @media (min-width: 1px)
  // { :is(&, &) { opacity: .5 } color: green; :is(&, &) { color:
  // red } } }` the two hoisted rules are grouped under one `@media`
  // wrapper whose stamp is the FIRST rule's — so both sorted
  // before the staying green and red won although green is last in
  // source (verified in Chromium: the leaf was red). The wrapper
  // now splits at the staying declaration: opacity, green, red.
  const result = compileScoped(
    `.a, .b :deep(.c) { @media (min-width: 1px) { :is(&, &) { opacity: .5 } color: green; :is(&, &) { color: red } } }`,
  )
  expect(result).toMatch('opacity: .5')
  expect(result).toMatch('color: green')
  expect(result).toMatch('color: red')
  expect(result.indexOf('opacity: .5')).toBeLessThan(
    result.indexOf('color: green'),
  )
  expect(result.indexOf('color: green')).toBeLessThan(
    result.indexOf('color: red'),
  )
  expect(result.match(/opacity: \.5/g)).toHaveLength(1)
  expect(result.match(/color: green/g)).toHaveLength(2)
  expect(result.match(/color: red/g)).toHaveLength(1)
  // Two `@media` wrappers now (one per hoisted rule), not one
  // wrapper holding both rules.
  expect(result.match(/@media \(min-width: 1px\) \{/g)).toHaveLength(4)
  // Round 16 / R16-5 (4821398654): the `@media` count and the
  // order/count assertions above are blind to a declaration
  // hoisted out of its `@media` — the wrapper count stays 4 and
  // the order is unchanged although the rule now applies when the
  // query is false. Walk upward from EVERY declaration in the
  // output and assert the authored `@media (min-width: 1px)`
  // governs it.
  const mediaOfM1 = (node: any): string | undefined => {
    let p = node.parent
    while (p) {
      if (p.type === 'atrule' && (p as AtRule).name === 'media') {
        return (p as AtRule).params
      }
      p = p.parent
    }
    return undefined
  }
  const m1Root = postcss.parse(result)
  m1Root.walkDecls(decl => {
    expect(mediaOfM1(decl)).toBe('(min-width: 1px)')
  })
  // Round 16 / R16-6 (4821398639): `indexOf('color: green')`
  // finds only the FIRST retained copy (the ordinary `.a`
  // fragment), so the deep `.b .c` fragment's position was never
  // constrained — it could move after the hoisted red rule and
  // the test still passed. Identify each fragment by selector AND
  // declaration and compare each retained copy against the
  // hoisted rule, by parsed source offset.
  const offsetOf = (node: any): number => node.source.start.offset
  let hoistedRedM1: Rule | undefined
  m1Root.walkRules(rule => {
    if (
      rule.selector.startsWith(':is(') &&
      (rule.nodes || []).some(
        n =>
          n.type === 'decl' &&
          (n as Declaration).prop === 'color' &&
          (n as Declaration).value === 'red',
      )
    ) {
      hoistedRedM1 = rule
    }
  })
  expect(hoistedRedM1).toBeDefined()
  const greenRulesM1: Rule[] = []
  m1Root.walkDecls('color', decl => {
    if (decl.value !== 'green') return
    let p: any = decl.parent
    while (p && p.type !== 'rule') p = p.parent
    if (p) greenRulesM1.push(p as Rule)
  })
  expect(greenRulesM1).toHaveLength(2)
  expect(greenRulesM1.map(r => r.selector).sort()).toEqual([
    '.a[data-v-test]',
    '.b[data-v-test] .c',
  ])
  for (const g of greenRulesM1) {
    expect(offsetOf(g)).toBeLessThan(offsetOf(hoistedRedM1))
  }
})

test('fix #15205 (round 15 #16588): hoisted rules and staying declarations share one authored @layer', () => {
  // M2 (4820981816): in `.a, .b :deep(.c) { @layer { :is(&, &)
  // { color: blue !important } color: green !important } }` the
  // hoisted blue rule and the staying green declarations were
  // emitted in separate anonymous `@layer` blocks — for
  // `!important` the earlier layer wins, so blue won although
  // green is last in source (verified in Chromium). The three
  // fragments now share the one authored layer, in source order.
  const result = compileScoped(
    `.a, .b :deep(.c) { @layer { :is(&, &) { color: blue !important } color: green !important } }`,
  )
  expect(result.indexOf('color: blue')).toBeLessThan(
    result.indexOf('color: green'),
  )
  expect(result.match(/color: blue/g)).toHaveLength(1)
  expect(result.match(/color: green/g)).toHaveLength(2)
  // Exactly one anonymous layer in the whole output.
  expect(result.match(/@layer \{/g)).toHaveLength(1)
  // Parse: the single layer holds the blue rule and both green
  // part rules as direct children, blue first.
  const root = postcss.parse(result)
  const layers: AtRule[] = []
  root.walkAtRules('layer', layer => {
    if (!layer.params) layers.push(layer)
  })
  expect(layers).toHaveLength(1)
  const children = layers[0].nodes || []
  expect(children).toHaveLength(3)
  expect(children[0].type).toBe('rule')
  expect((children[0] as Rule).nodes![0].toString()).toMatch(
    'color: blue !important',
  )
  expect((children[1] as Rule).selector).toBe('.a[data-v-test]')
  expect((children[2] as Rule).selector).toBe('.b[data-v-test] .c')
})

test('fix #15205 (round 16 #16588): one anonymous @layer nested under @media stays one layer', () => {
  // R16-1 Major (4821398711): in `.a, .b :deep(.c) { @media
  // (min-width: 1px) { @layer { color: red !important; :is(&, &)
  // { color: blue !important } color: green !important } } }` the
  // merge only recognized a DIRECT `@layer` child, so each fragment
  // kept its own anonymous layer under its own `@media` copy —
  // for `!important` the earlier layer wins, so red won although
  // green is last in source (verified in Chromium). The merge now
  // keys on the authored wrapper path (conditionals + layer), so
  // all five fragments share the one layer inside the one
  // `@media`, in source order.
  const result = compileScoped(
    `.a, .b :deep(.c) { @media (min-width: 1px) { @layer { color: red !important; :is(&, &) { color: blue !important } color: green !important } } }`,
  )
  expect(result.indexOf('color: red')).toBeLessThan(
    result.indexOf('color: blue'),
  )
  expect(result.indexOf('color: blue')).toBeLessThan(
    result.indexOf('color: green'),
  )
  expect(result.match(/color: red/g)).toHaveLength(2)
  expect(result.match(/color: blue/g)).toHaveLength(1)
  expect(result.match(/color: green/g)).toHaveLength(2)
  // Exactly one anonymous layer and one `@media` wrapper.
  expect(result.match(/@layer \{/g)).toHaveLength(1)
  expect(result.match(/@media \(min-width: 1px\) \{/g)).toHaveLength(1)
  // Parse: the single layer sits inside the single media and holds
  // all five fragments in source order.
  const root = postcss.parse(result)
  const layers: AtRule[] = []
  root.walkAtRules('layer', layer => {
    if (!layer.params) layers.push(layer)
  })
  expect(layers).toHaveLength(1)
  const media = layers[0].parent as AtRule
  expect(media.type).toBe('atrule')
  expect(media.name).toBe('media')
  expect(media.params).toBe('(min-width: 1px)')
  const children = layers[0].nodes || []
  expect(children).toHaveLength(5)
  expect((children[0] as Rule).selector).toBe('.a[data-v-test]')
  expect((children[1] as Rule).selector).toBe('.b[data-v-test] .c')
  expect((children[2] as Rule).nodes![0].toString()).toMatch(
    'color: blue !important',
  )
  expect((children[3] as Rule).selector).toBe('.a[data-v-test]')
  expect((children[4] as Rule).selector).toBe('.b[data-v-test] .c')
  // Same merge under `@supports` instead of `@media`.
  const supports = compileScoped(
    `.a, .b :deep(.c) { @supports (display: grid) { @layer { color: red !important; :is(&, &) { color: blue !important } color: green !important } } }`,
  )
  expect(supports.match(/@layer \{/g)).toHaveLength(1)
  expect(supports.match(/@supports \(display: grid\) \{/g)).toHaveLength(1)
  expect(supports.indexOf('color: red')).toBeLessThan(
    supports.indexOf('color: blue'),
  )
  expect(supports.indexOf('color: blue')).toBeLessThan(
    supports.indexOf('color: green'),
  )
  // Round 17 / F2 (4821818201): the counts and order above are
  // blind to the layer being hoisted OUT of its `@supports` — a
  // layer moved after an empty `@supports` passes them although
  // the declarations then apply when the query is false. Parse
  // and assert the single anonymous layer is enclosed by the
  // authored `@supports`.
  const supportsRoot = postcss.parse(supports)
  const supportsLayers: AtRule[] = []
  supportsRoot.walkAtRules('layer', layer => {
    if (!layer.params) supportsLayers.push(layer)
  })
  expect(supportsLayers).toHaveLength(1)
  let supportsAncestor: AtRule | undefined
  let p: any = supportsLayers[0].parent
  while (p) {
    if (p.type === 'atrule' && (p as AtRule).name === 'supports') {
      supportsAncestor = p as AtRule
    }
    p = p.parent
  }
  expect(supportsAncestor).toBeDefined()
  expect(supportsAncestor!.params).toBe('(display: grid)')
})

test('fix #15205 (round 16 #16588): a staying fragment opens its own @layer when another is open', () => {
  // R16-3 (4821398732): in `.a.a, .b :deep(.c) { @layer { :is(&,
  // &) { opacity: .5 } } @layer { color: red !important; :is(&,
  // &) { color: blue !important } } }` the staying fragment
  // carrying the second authored layer's red arrived while the
  // first layer was open and fell through both merge branches, so
  // it kept its own private layer while the deep red clone shared
  // blue's layer — for `!important` the earlier layer wins, so
  // red won on `.a.a` although blue is more specific (verified in
  // Chromium). A staying fragment now flushes the open layer and
  // opens its own, so its same-layer siblings merge into it.
  const result = compileScoped(
    `.a.a, .b :deep(.c) { @layer { :is(&, &) { opacity: .5 } } @layer { color: red !important; :is(&, &) { color: blue !important } } }`,
  )
  expect(result.indexOf('opacity: .5')).toBeLessThan(
    result.indexOf('color: red'),
  )
  expect(result.indexOf('color: red')).toBeLessThan(
    result.indexOf('color: blue'),
  )
  // Exactly two anonymous layers: opacity alone in the first,
  // red + red + blue in the second, in source order.
  expect(result.match(/@layer \{/g)).toHaveLength(2)
  const root = postcss.parse(result)
  const layers: AtRule[] = []
  root.walkAtRules('layer', layer => {
    if (!layer.params) layers.push(layer)
  })
  expect(layers).toHaveLength(2)
  expect((layers[0].nodes || [])).toHaveLength(1)
  expect((layers[0].nodes![0] as Rule).nodes![0].toString()).toMatch(
    'opacity: .5',
  )
  const second = layers[1].nodes || []
  expect(second).toHaveLength(3)
  expect((second[0] as Rule).selector).toBe('.a.a[data-v-test]')
  expect((second[1] as Rule).selector).toBe('.b[data-v-test] .c')
  expect((second[2] as Rule).nodes![0].toString()).toMatch(
    'color: blue !important',
  )
  // Guard: two DISTINCT authored layers under one `@media` stay
  // separate — the second layer's fragments reunite with each
  // other, not with the first layer.
  const distinct = compileScoped(
    `.a, .b :deep(.c) { @media (min-width: 1px) { @layer { color: red !important; :is(&, &) { color: blue !important } } @layer { color: green !important } } }`,
  )
  expect(distinct.match(/@layer \{/g)).toHaveLength(2)
  expect(distinct.match(/@media \(min-width: 1px\) \{/g)).toHaveLength(2)
  const distinctRoot = postcss.parse(distinct)
  const distinctLayers: AtRule[] = []
  distinctRoot.walkAtRules('layer', layer => {
    if (!layer.params) distinctLayers.push(layer)
  })
  expect(distinctLayers).toHaveLength(2)
  expect((distinctLayers[0].nodes || [])).toHaveLength(3)
  expect((distinctLayers[1].nodes || [])).toHaveLength(2)
  expect((distinctLayers[1].nodes![0] as Rule).selector).toBe(
    '.a[data-v-test]',
  )
  expect((distinctLayers[1].nodes![1] as Rule).selector).toBe(
    '.b[data-v-test] .c',
  )
  // Round 17 / F3 (4821818212): the counts above are blind to the
  // second `@layer` being hoisted OUT of its `@media` — a layer
  // moved to the root with an empty `@media` left behind passes
  // them although the green then applies when the query is false.
  // Assert BOTH layers are enclosed by the authored `@media`.
  for (const layer of distinctLayers) {
    let media: AtRule | undefined
    let q: any = layer.parent
    while (q) {
      if (q.type === 'atrule' && (q as AtRule).name === 'media') {
        media = q as AtRule
      }
      q = q.parent
    }
    expect(media).toBeDefined()
    expect(media!.params).toBe('(min-width: 1px)')
  }
})

test('fix #15205 (round 16 #16588): an empty conditional child keeps source order of staying declarations', () => {
  // R16-9 (4821398751): in `.a, .b :deep(.c) { :is(&, &) { color:
  // blue } @media (min-width: 1px) { @supports (display: grid) {}
  // color: green } }` the childless `@supports` has no position,
  // so `splitStaying` aborted the whole staying plan and the
  // caller fell back to an order-blind emission — the green clones
  // landed BEFORE the hoisted blue and blue won although green is
  // later in source at equal specificity (verified in Chromium).
  // A childless conditional is now kept as a neutral piece instead
  // of aborting the plan: blue, then green, with the empty
  // `@supports` preserved in each clone.
  const result = compileScoped(
    `.a, .b :deep(.c) { :is(&, &) { color: blue } @media (min-width: 1px) { @supports (display: grid) {} color: green } }`,
  )
  expect(result.indexOf('color: blue')).toBeLessThan(
    result.indexOf('color: green'),
  )
  expect(result.match(/color: blue/g)).toHaveLength(1)
  expect(result.match(/color: green/g)).toHaveLength(2)
  expect(result.match(/@supports \(display: grid\) \{\}/g)).toHaveLength(2)
  // Direct-sibling variant: the empty `@supports` is a top-level
  // staying child, not nested inside the `@media`.
  const sibling = compileScoped(
    `.a, .b :deep(.c) { :is(&, &) { color: blue } @supports (display: grid) {} @media (min-width: 1px) { color: green } }`,
  )
  expect(sibling.indexOf('color: blue')).toBeLessThan(
    sibling.indexOf('color: green'),
  )
  expect(sibling.match(/color: blue/g)).toHaveLength(1)
  expect(sibling.match(/color: green/g)).toHaveLength(2)
  expect(sibling.match(/@supports \(display: grid\) \{\}/g)).toHaveLength(2)
  // No-empty control: same order without the empty conditional.
  const control = compileScoped(
    `.a, .b :deep(.c) { :is(&, &) { color: blue } @media (min-width: 1px) { color: green } }`,
  )
  expect(control.indexOf('color: blue')).toBeLessThan(
    control.indexOf('color: green'),
  )
  // Round 17 / F4 (4821818218): the order/count assertions above
  // never check the DEEP green copy's `@media` wrapper — moving
  // the deep fragment rule out of `@media` passes them although
  // the green then applies when the query is false. Parse and
  // assert the deep green declaration's ancestor chain includes
  // the authored `@media`, in all three shapes.
  const assertDeepGreenInMedia = (css: string): void => {
    const parsed = postcss.parse(css)
    const deepGreens: Declaration[] = []
    parsed.walkRules(rule => {
      if (rule.selector !== '.b[data-v-test] .c') return
      rule.walkDecls('color', decl => {
        if (decl.value === 'green') deepGreens.push(decl)
      })
    })
    expect(deepGreens).toHaveLength(1)
    let media: AtRule | undefined
    let p: any = deepGreens[0].parent
    while (p) {
      if (p.type === 'atrule' && (p as AtRule).name === 'media') {
        media = p as AtRule
      }
      p = p.parent
    }
    expect(media).toBeDefined()
    expect(media!.params).toBe('(min-width: 1px)')
  }
  assertDeepGreenInMedia(result)
  assertDeepGreenInMedia(sibling)
  assertDeepGreenInMedia(control)
})

test('fix #15205 (round 17 #16588): a @layer inside @scope stays inside the scope', () => {
  // F9 (4821818253): in `.a, .b :deep(.c) { :is(&, &) { opacity:
  // .5 } @scope (& > .zone) { @layer { .leaf { color: red } } } }`
  // `layerPathOf` treated `@scope` as a transparent wrapper, so
  // the shared-layer merge lifted the layer (and its red rule) out
  // of the scope — the scope no longer applied to the rule's
  // subject and the scoped leaf lost its red (verified in
  // Chromium: HEAD leaf-a/leaf-bc BLACK, BASE RED). A layer inside
  // a scope now keeps its scope: the scope stays nested in the
  // fragment rule, so the prelude keeps resolving against the
  // fragment's subject.
  // Round 18 / m3 (4822488573): the scope no longer stops the
  // layer-path descent — the ordinary and deep fragments now merge
  // into the one authored anonymous layer, each keeping its own
  // `@scope` nested in the fragment. The F9 invariant is the
  // SCOPE's position (nested in the fragment rule, never lifted to
  // the top level), not the layer's: the layer now wraps the
  // fragments instead of sitting inside each scope.
  const result = compileScoped(
    `.a, .b :deep(.c) { :is(&, &) { opacity: .5 } @scope (& > .zone) { @layer { .leaf { color: red } } } }`,
  )
  // Both fragments keep the red rule (ordinary `.a`, deep `.b .c`).
  expect(result.match(/\.leaf.*\{ color: red/g)).toHaveLength(2)
  // Every red declaration sits inside an anonymous `@layer`
  // inside an `@scope (& > .zone)` inside a fragment rule — none
  // is lifted to a top-level layer outside the scope, and the
  // scope itself is NOT lifted to the top level outside the
  // fragment rule (the old code kept red inside a scope, but the
  // scope sat at the root, outside `.a`/`.b .c`, so it no longer
  // applied to the rule's subject).
  const root = postcss.parse(result)
  const reds: Declaration[] = []
  root.walkDecls('color', decl => {
    if (decl.value === 'red') reds.push(decl)
  })
  expect(reds).toHaveLength(2)
  // Round 19 / m4 (4823065813): the shared anonymous layer at the
  // top level — the one layer both fragments must sit in.
  const topLayers: AtRule[] = []
  root.walkAtRules('layer', layer => {
    if (!layer.params && layer.parent === root) topLayers.push(layer)
  })
  expect(topLayers).toHaveLength(1)
  const redLayers: Array<AtRule | undefined> = []
  const redFragments: string[] = []
  for (const red of reds) {
    // NEAREST `@scope` / `@layer` ancestors (stop at the first of
    // each) — the walk used to record the OUTERMOST layer, so a new
    // anonymous sublayer around one fragment passed: both reds
    // still shared the same outer layer.
    let scope: AtRule | undefined
    let layer: AtRule | undefined
    let p: any = red.parent
    while (p && (!scope || !layer)) {
      if (
        !scope &&
        p.type === 'atrule' &&
        (p as AtRule).name === 'scope'
      ) {
        scope = p as AtRule
      }
      if (
        !layer &&
        p.type === 'atrule' &&
        (p as AtRule).name === 'layer' &&
        !(p as AtRule).params
      ) {
        layer = p as AtRule
      }
      p = p.parent
    }
    expect(scope).toBeDefined()
    expect(scope!.params).toBe('(& > .zone)')
    // Round 19 / m4 (4823065813): a nested `@scope` with the same
    // prelude also passed via the outer traversal — the authored
    // scope must be nested DIRECTLY in the fragment rule.
    // Round 20 / R20-2 (4823488655): checking only that the
    // parent is SOME rule is not enough — a `.foreign` rule
    // inserted between the fragment and its scope still passed.
    // The scope's immediate parent must BE the fragment rule.
    // (Fragment is computed first, below, so identity can be
    // asserted against it.)
    // Round 19 / m4 (4823065813): membership BEFORE position —
    // the nearest layer must be the shared top-level layer node
    // itself, not a sublayer nested inside it.
    expect(layer).toBe(topLayers[0])
    redLayers.push(layer)
    // The scope is INSIDE a fragment rule (`.a[data-v-test]` or
    // `.b[data-v-test] .c`), not a top-level sibling of it.
    let fragment: Rule | undefined
    let r: any = scope!.parent
    while (r) {
      if (r.type === 'rule') fragment = r as Rule
      r = r.parent
    }
    expect(fragment).toBeDefined()
    expect(['.a', '.b[data-v-test] .c']).toContain(fragment!.selector)
    expect(scope!.parent).toBe(fragment)
    redFragments.push(fragment!.selector)
    // Round 18 / m3: the shared layer wraps the fragment rule —
    // the fragment (with its scope nested inside it) sits inside
    // the one authored anonymous layer.
    let fragmentInLayer = false
    let q: any = fragment!.parent
    while (q) {
      if (q === layer) fragmentInLayer = true
      q = q.parent
    }
    expect(fragmentInLayer).toBe(true)
  }
  // Round 20 / R20-3 (4823488636): the per-red checks above are
  // per-declaration — two reds may come from the SAME branch while
  // the other branch lost its red entirely (duplicating the
  // ordinary red and dropping the deep one kept the total at 2).
  // Require exactly one red per scope branch: one ordinary (`.a`)
  // owner and one deep (`.b[data-v-test] .c`) owner.
  expect(redFragments.sort()).toEqual(['.a', '.b[data-v-test] .c'])
  // Round 18 / m3: both reds share the SAME anonymous layer node
  // (object identity) — the ordinary and deep scope fragments
  // merged instead of landing in two separate layers.
  expect(redLayers[0]).toBeDefined()
  expect(redLayers[0]).toBe(redLayers[1])
  // No top-level `@scope`: every scope in the output is nested
  // inside a fragment rule.
  root.walkAtRules('scope', scope => {
    expect(scope.parent!.type).toBe('rule')
  })
})

test('fix #15205 (round 17 #16588): an empty named @layer still declares before a hoisted theme layer', () => {
  // F10 (4821818258): in `.a, .b :deep(.c) { @layer base {}
  // @layer theme { :is(&, &) { color: blue } } }` the empty
  // `@layer base {}` was treated as neutral (infinite stamp) and
  // emitted AFTER the hoisted `@layer theme` — the base layer was
  // registered after theme, flipping layer order so red won where
  // blue should win (verified in Chromium: HEAD c-elem RED, BASE
  // BLUE). An empty NAMED layer now takes the stamp of the next
  // hoisted rule that follows it in source order, so base is
  // declared before theme.
  const namedLayersInOrder = (css: string): string[] => {
    const names: string[] = []
    postcss.parse(css).walkAtRules('layer', layer => {
      if (layer.params) names.push(layer.params)
    })
    return names
  }
  const result = compileScoped(
    `.a, .b :deep(.c) {\n  @layer base {}\n  @layer theme { :is(&, &) { color: blue } }\n}\n@layer base { :global(.c) { color: red } }`,
  )
  // Base is declared before theme in the output.
  const order = namedLayersInOrder(result)
  expect(order.indexOf('base')).toBeGreaterThan(-1)
  expect(order.indexOf('theme')).toBeGreaterThan(-1)
  expect(order.indexOf('base')).toBeLessThan(order.indexOf('theme'))
  // The blue rule is inside `@layer theme`, the global red inside
  // a top-level `@layer base`.
  const root = postcss.parse(result)
  let blueLayer: string | undefined
  let redLayer: string | undefined
  root.walkDecls('color', decl => {
    let p: any = decl.parent
    while (p) {
      if (p.type === 'atrule' && (p as AtRule).name === 'layer') {
        if (decl.value === 'blue') blueLayer = (p as AtRule).params
        if (decl.value === 'red') redLayer = (p as AtRule).params
        break
      }
      p = p.parent
    }
  })
  expect(blueLayer).toBe('theme')
  expect(redLayer).toBe('base')
  // Declaration-between variant: a green declaration between the
  // empty base layer and the theme hoist rides with the base.
  const between = compileScoped(
    `.a, .b :deep(.c) {\n  @layer base {}\n  color: green;\n  @layer theme { :is(&, &) { color: blue } }\n}`,
  )
  const betweenOrder = namedLayersInOrder(between)
  // Round 18 / m1 (4822488542): require BOTH named layers before
  // comparing their order — without this, deleting `@layer base
  // {}` still passes (`indexOf('base')` is -1, which sorts before
  // everything). Same for the two variants below.
  expect(betweenOrder.indexOf('base')).toBeGreaterThan(-1)
  expect(betweenOrder.indexOf('theme')).toBeGreaterThan(-1)
  expect(betweenOrder.indexOf('base')).toBeLessThan(
    betweenOrder.indexOf('theme'),
  )
  expect(between.indexOf('color: green')).toBeLessThan(
    between.indexOf('color: blue'),
  )
  // Layer-in-`@media` variant: the `@media` wrapper holding the
  // empty base layer is emitted before the theme hoist.
  const inMedia = compileScoped(
    `.a, .b :deep(.c) {\n  @media (min-width: 1px) { @layer base {} }\n  @layer theme { :is(&, &) { color: blue } }\n}`,
  )
  const inMediaOrder = namedLayersInOrder(inMedia)
  expect(inMediaOrder.indexOf('base')).toBeGreaterThan(-1)
  expect(inMediaOrder.indexOf('theme')).toBeGreaterThan(-1)
  expect(inMediaOrder.indexOf('base')).toBeLessThan(
    inMediaOrder.indexOf('theme'),
  )
  // Guard: a base layer authored AFTER the theme hoist stays after
  // it — the fix orders by source position, it does not hoist
  // every empty layer declaration ahead of every theme.
  const after = compileScoped(
    `.a, .b :deep(.c) {\n  @layer theme { :is(&, &) { color: blue } }\n  @layer base {}\n}\n@layer base { :global(.c) { color: red } }`,
  )
  const afterOrder = namedLayersInOrder(after)
  expect(afterOrder.indexOf('theme')).toBeGreaterThan(-1)
  expect(afterOrder.indexOf('base')).toBeGreaterThan(-1)
  expect(afterOrder.indexOf('theme')).toBeLessThan(
    afterOrder.indexOf('base'),
  )
})

test('fix #15205 (round 17 #16588): an empty @supports keeps the staying green before the hoisted blue', () => {
  // F11 (4821818263): in `.a, .b :deep(.c) { @supports (display:
  // grid) {} color: green; :is(&, &) { color: blue } }` the empty
  // `@supports {}` got the infinite stamp, so the blue hoist was
  // emitted before the staying green although green is last in
  // source — the deep copy came out green where native gives blue
  // (verified in Chromium: HEAD f11-c GREEN, BASE BLUE). An empty
  // conditional now inherits the next staying piece's stamp, so
  // the green keeps its source place before blue.
  const offsetOf = (node: any): number => node.source.start.offset
  const result = compileScoped(
    `.a, .b :deep(.c) {\n  @supports (display: grid) {}\n  color: green;\n  :is(&, &) { color: blue }\n}`,
  )
  expect(result.match(/color: green/g)).toHaveLength(2)
  expect(result.match(/color: blue/g)).toHaveLength(1)
  const root = postcss.parse(result)
  let blue: Rule | undefined
  const greens: Rule[] = []
  root.walkRules(rule => {
    if (
      rule.selector.startsWith(':is(') &&
      (rule.nodes || []).some(
        n =>
          n.type === 'decl' &&
          (n as Declaration).prop === 'color' &&
          (n as Declaration).value === 'blue',
      )
    ) {
      blue = rule
    }
  })
  root.walkDecls('color', decl => {
    if (decl.value !== 'green') return
    let p: any = decl.parent
    while (p && p.type !== 'rule') p = p.parent
    if (p) greens.push(p as Rule)
  })
  expect(blue).toBeDefined()
  expect(greens).toHaveLength(2)
  expect(greens.map(r => r.selector).sort()).toEqual([
    '.a[data-v-test]',
    '.b[data-v-test] .c',
  ])
  for (const g of greens) {
    expect(offsetOf(g)).toBeLessThan(offsetOf(blue))
  }
  // Run-split variant (v5): empty `@supports` + green + blue +
  // trailing declaration inside one `@media` — the green run must
  // stay before blue and the trailing run after it.
  const split = compileScoped(
    `.a, .b :deep(.c) {\n  @media (min-width: 1px) {\n    @supports (display: grid) {}\n    color: green;\n    :is(&, &) { color: blue }\n    color: red;\n  }\n}`,
  )
  const splitRoot = postcss.parse(split)
  const orderOf = (value: string): number[] => {
    const offsets: number[] = []
    splitRoot.walkDecls('color', decl => {
      if (decl.value === value) offsets.push(offsetOf(decl))
    })
    return offsets.sort((a, b) => a - b)
  }
  const greenOffsets = orderOf('green')
  const blueOffsets = orderOf('blue')
  const redOffsets = orderOf('red')
  expect(greenOffsets).toHaveLength(2)
  expect(blueOffsets).toHaveLength(1)
  expect(redOffsets).toHaveLength(2)
  expect(Math.max(...greenOffsets)).toBeLessThan(
    Math.min(...blueOffsets),
  )
  expect(Math.max(...blueOffsets)).toBeLessThan(
    Math.min(...redOffsets),
  )
})

test('fix #15205 (round 18 #16588): an empty @supports does not split the next anonymous layer', () => {
  // M1 (4822488585): in `.a, .b :deep(.c) { @supports (display:
  // grid) {} @layer { color: red !important; :is(&, &) { color:
  // blue !important } } }` the empty `@supports {}` inherits the
  // stamp of the staying content that follows it (round 17 / F11)
  // and lands in the staying fragments next to the `@layer`, so
  // each fragment had two children, `layerPathOf` refused it, and
  // red and blue landed in separate anonymous layers — red won
  // although blue is last in the one authored layer (verified in
  // Chromium: HEAD `.a`/`.c` RED, BASE BLUE). An empty conditional
  // that declares no layer is now transparent to the layer path,
  // so both fragments and the hoisted blue rule merge into the one
  // authored anonymous layer.
  const result = compileScoped(
    `.a, .b :deep(.c) { @supports (display: grid) {} @layer { color: red !important; :is(&, &) { color: blue !important } } }`,
  )
  // Exactly one anonymous layer at the top level, holding red
  // (ordinary + deep) and blue — in source order, blue last.
  const root = postcss.parse(result)
  const topLayers: AtRule[] = []
  root.walkAtRules('layer', layer => {
    if (!layer.params && layer.parent === root) topLayers.push(layer)
  })
  expect(topLayers).toHaveLength(1)
  // Round 20 / R20-4 (4823488667): the order assertions below only
  // read `layerText` — a red moved OUT of the shared layer is
  // invisible to them (its count still shows up in the global
  // `result` match). Require the NEAREST anonymous `@layer`
  // ancestor of EVERY red/blue declaration to be the shared
  // top-level layer node itself, before comparing positions —
  // the same membership check round 19/m3 added to the M3 test.
  const m1Decls: Declaration[] = []
  root.walkDecls('color', decl => {
    if (decl.value === 'red' || decl.value === 'blue') {
      m1Decls.push(decl)
    }
  })
  expect(m1Decls).toHaveLength(3)
  for (const decl of m1Decls) {
    let layer: AtRule | undefined
    let q: any = decl.parent
    while (q && !layer) {
      if (
        q.type === 'atrule' &&
        (q as AtRule).name === 'layer' &&
        !(q as AtRule).params
      ) {
        layer = q as AtRule
      }
      q = q.parent
    }
    expect(layer).toBe(topLayers[0])
  }
  const layerText = topLayers[0].toString()
  expect(layerText.indexOf('color: red')).toBeGreaterThan(-1)
  expect(layerText.indexOf('color: blue')).toBeGreaterThan(-1)
  // Round 19 / m5 (4823065822): `indexOf` only constrains the
  // FIRST red — a later red moved after the hoisted blue still
  // passed. Compare the LAST red with the LAST blue, so every red
  // must precede blue (as the round-18 test already does).
  expect(layerText.lastIndexOf('color: red')).toBeLessThan(
    layerText.lastIndexOf('color: blue'),
  )
  expect(result.match(/color: red !important/g)).toHaveLength(2)
  expect(result.match(/color: blue !important/g)).toHaveLength(1)
  // The empty `@supports` survives, nested in each fragment rule
  // — it is skipped for the layer path, not dropped or relocated.
  const supports: AtRule[] = []
  root.walkAtRules('supports', at => {
    if (at.params === '(display: grid)') supports.push(at)
  })
  expect(supports).toHaveLength(2)
  for (const at of supports) {
    expect(at.parent!.type).toBe('rule')
    expect((at.parent as Rule).selector).toMatch(/^\.a|^\.b/)
  }
  // Guard (round 17 / F10): an empty NAMED layer is NOT neutral —
  // it still declares layer order and must not be skipped for the
  // path. It stays in the output ahead of the anonymous layer's
  // content.
  const named = compileScoped(
    `.a, .b :deep(.c) { @layer base {} @layer { color: red !important; :is(&, &) { color: blue !important } } }`,
  )
  expect(named).toMatch('@layer base {}')
  // Round 19 / m2 (4823065854): the presence check above is blind
  // to POSITION — moving every `@layer base {}` after the anonymous
  // layer still passed, although a later-declared layer wins the
  // cascade for equal `!important` declarations. Every empty named
  // `base` layer must be declared BEFORE the top-level anonymous
  // layer in document order.
  const namedRoot = postcss.parse(named)
  const namedLayers: AtRule[] = []
  namedRoot.walkAtRules('layer', layer => {
    namedLayers.push(layer)
  })
  const anonTop = namedLayers.find(
    layer => !layer.params && layer.parent === namedRoot,
  )
  expect(anonTop).toBeDefined()
  const anonIdx = namedLayers.indexOf(anonTop!)
  const baseIdxs = namedLayers
    .map((layer, i) => (layer.params === 'base' ? i : -1))
    .filter(i => i > -1)
  expect(baseIdxs).toHaveLength(2)
  for (const i of baseIdxs) {
    expect(i).toBeLessThan(anonIdx)
  }
})

test('fix #15205 (round 18 #16588): one anonymous layer across the ordinary and deep scope fragments', () => {
  // m3 (4822488573): in `.a, .b :deep(.c) { :is(&, &) { opacity:
  // .5 } @scope (& > .zone) { @layer { :global(.leaf) { color: red
  // !important } .leaf { color: blue !important } } } }`
  // `mergeSharedLayers` never reunited the two fragments —
  // `layerPathOf` stopped at `@scope` (round 17 / F9) — so the
  // ordinary and deep copies landed in separate anonymous layers
  // and the earlier red layer won over the later blue one, although
  // both live in the one authored layer and blue is last in source
  // (verified in Chromium: HEAD `.leaf` RED, BASE BLUE). The layer
  // path now descends through `@scope`, but the scope stays nested
  // in each fragment rule — one shared layer wraps both fragments,
  // each keeping its own scope.
  const result = compileScoped(
    `.a, .b :deep(.c) { :is(&, &) { opacity: .5 } @scope (& > .zone) { @layer { :global(.leaf) { color: red !important } .leaf { color: blue !important } } } }`,
  )
  const root = postcss.parse(result)
  // Exactly one anonymous layer at the top level, holding both
  // fragments — red before blue inside each, blue last.
  const topLayers: AtRule[] = []
  root.walkAtRules('layer', layer => {
    if (!layer.params && layer.parent === root) topLayers.push(layer)
  })
  expect(topLayers).toHaveLength(1)
  expect(result.match(/color: red !important/g)).toHaveLength(2)
  expect(result.match(/color: blue !important/g)).toHaveLength(2)
  const layerText = topLayers[0].toString()
  expect(layerText.indexOf('color: red')).toBeLessThan(
    layerText.indexOf('color: blue'),
  )
  expect(layerText.lastIndexOf('color: red')).toBeLessThan(
    layerText.lastIndexOf('color: blue'),
  )
  // Every red and blue declaration sits inside an `@scope
  // (& > .zone)` that is itself inside a fragment rule — the
  // scopes were not lifted out with the layer.
  const decls: Declaration[] = []
  root.walkDecls('color', decl => {
    if (decl.value === 'red' || decl.value === 'blue') decls.push(decl)
  })
  expect(decls).toHaveLength(4)
  for (const decl of decls) {
    let scope: AtRule | undefined
    let fragment: Rule | undefined
    let p: any = decl.parent
    while (p) {
      if (p.type === 'atrule' && (p as AtRule).name === 'scope') {
        scope = p as AtRule
      }
      if (p.type === 'rule') fragment = p as Rule
      p = p.parent
    }
    expect(scope).toBeDefined()
    expect(scope!.params).toBe('(& > .zone)')
    expect(fragment).toBeDefined()
    expect(['.a', '.b[data-v-test] .c']).toContain(fragment!.selector)
    // Round 20 / R20-2 (4823488655, related site): same gap as
    // the scope-pos test — a `.foreign` rule inserted between the
    // fragment and its scope still passed, because the walk above
    // takes the OUTERMOST rule. The scope's immediate parent must
    // BE the fragment rule.
    expect(scope!.parent).toBe(fragment)
    // Round 19 / m3 (4823065841): the string-level order checks
    // above only prove SOME red/blue sits inside the layer — a deep
    // fragment moved out of the shared layer kept its scope and
    // fragment wrappers and still passed. Require the NEAREST
    // anonymous `@layer` ancestor of EVERY red/blue declaration to
    // be the shared top-level layer node itself.
    let layer: AtRule | undefined
    let q: any = decl.parent
    while (q && !layer) {
      if (
        q.type === 'atrule' &&
        (q as AtRule).name === 'layer' &&
        !(q as AtRule).params
      ) {
        layer = q as AtRule
      }
      q = q.parent
    }
    expect(layer).toBe(topLayers[0])
  }
  // No top-level `@scope`: every scope is nested inside a fragment
  // rule.
  root.walkAtRules('scope', scope => {
    expect(scope.parent!.type).toBe('rule')
  })
  // Combined fixture (M1 + m3 in one authored layer): an empty
  // conditional before the scope must not break the merge either.
  const combined = compileScoped(
    `.a, .b :deep(.c) { :is(&, &) { opacity: .5 } @supports (display: grid) {} @scope (& > .zone) { @layer { :global(.leaf) { color: red !important } .leaf { color: blue !important } } } }`,
  )
  const combinedRoot = postcss.parse(combined)
  const combinedLayers: AtRule[] = []
  combinedRoot.walkAtRules('layer', layer => {
    if (!layer.params && layer.parent === combinedRoot) {
      combinedLayers.push(layer)
    }
  })
  expect(combinedLayers).toHaveLength(1)
  expect(combined.match(/color: red !important/g)).toHaveLength(2)
  expect(combined.match(/color: blue !important/g)).toHaveLength(2)
  const combinedLayerText = combinedLayers[0].toString()
  expect(combinedLayerText.indexOf('color: red')).toBeLessThan(
    combinedLayerText.indexOf('color: blue'),
  )
  // Round 20 / R20-5 (4823488683): the `indexOf` check above only
  // constrains the FIRST red in the whole layer — swapping red and
  // blue inside the deep fragment alone still passed (the first
  // red lives in the untouched ordinary fragment). Require red
  // before blue inside EVERY fragment rule of the combined layer,
  // so each fragment's order is checked independently of emission
  // order.
  const combinedFragments: Rule[] = []
  for (const node of combinedLayers[0].nodes ?? []) {
    if (node.type === 'rule') combinedFragments.push(node as Rule)
  }
  const orderedFragments = combinedFragments.filter(fragment => {
    const text = fragment.toString()
    return text.includes('color: red') && text.includes('color: blue')
  })
  expect(orderedFragments).toHaveLength(2)
  for (const fragment of orderedFragments) {
    const text = fragment.toString()
    expect(text.indexOf('color: red')).toBeLessThan(
      text.indexOf('color: blue'),
    )
  }
  // Round 21 / R21-3 (4823970942): the checks above count fragments
  // and declarations but never read a selector — emitting two
  // ordinary fragments and dropping the deep one passed (verified in
  // Chromium: the deep leaf loses all its declarations). Require the
  // two fragments to have DIFFERENT selectors, one matching the deep
  // `.b` branch.
  const selectors = orderedFragments.map(fragment => fragment.selector)
  expect(new Set(selectors).size).toBe(2)
  expect(selectors).toContain('.b[data-v-test] .c')
  // Round 19 / m3 (4823065841): as in the main fixture — every red
  // and blue declaration in the combined output must sit in the
  // shared layer node itself, not merely somewhere inside it.
  const combinedDecls: Declaration[] = []
  combinedRoot.walkDecls('color', decl => {
    if (decl.value === 'red' || decl.value === 'blue') {
      combinedDecls.push(decl)
    }
  })
  expect(combinedDecls).toHaveLength(4)
  for (const decl of combinedDecls) {
    let layer: AtRule | undefined
    let p: any = decl.parent
    while (p && !layer) {
      if (
        p.type === 'atrule' &&
        (p as AtRule).name === 'layer' &&
        !(p as AtRule).params
      ) {
        layer = p as AtRule
      }
      p = p.parent
    }
    expect(layer).toBe(combinedLayers[0])
  }
  // Round 21 / R21-n1 (nitpick, body-only): the checks above never
  // verify which RULE owns a blue declaration — moving the deep blue
  // into a nested `& > .foreign` rule at the same position kept the
  // text order, the layer and the counts and passed (verified in
  // Chromium: the deep leaf flips blue to red). The reviewer's
  // "nearest style-rule ancestor is the fragment" is not
  // discriminating as an OUTERMOST rule — the nested rule still sits
  // inside the deep fragment — so check the IMMEDIATE owner rule of
  // each blue declaration, mapped to its branch by the fragment
  // rule: deep blue is owned by `.leaf`, ordinary blue by
  // `.leaf[data-v-test]`.
  const nearestRule = (decl: Declaration): Rule | undefined => {
    let owner: any = decl.parent
    while (owner && owner.type !== 'rule') owner = owner.parent
    return owner as Rule | undefined
  }
  const outermostRule = (decl: Declaration): Rule | undefined => {
    let fragment: Rule | undefined
    let p: any = decl.parent
    while (p) {
      if (p.type === 'rule') fragment = p as Rule
      p = p.parent
    }
    return fragment
  }
  const combinedBlues = combinedDecls.filter(
    decl => decl.value === 'blue',
  )
  expect(combinedBlues).toHaveLength(2)
  for (const decl of combinedBlues) {
    const fragment = outermostRule(decl)
    expect(fragment).toBeDefined()
    const owner = nearestRule(decl)
    expect(owner).toBeDefined()
    if (fragment!.selector === '.b[data-v-test] .c') {
      expect(owner!.selector).toBe('.leaf')
    } else if (fragment!.selector === '.a') {
      expect(owner!.selector).toBe('.leaf[data-v-test]')
    } else {
      throw new Error(`unexpected combined fragment ${fragment!.selector}`)
    }
  }
  // Round 22 / R22-1 (4824601122): the checks above never verify
  // that a blue declaration sits INSIDE its authored `@scope
  // (& > .zone)` — moving the deep blue out of the scope but
  // leaving it in the same fragment after red still passed (the
  // nearest rule is still `.leaf`, the outermost still
  // `.b[data-v-test] .c`; verified in Chromium: the blue then
  // applies outside `.zone`). For each blue declaration, require
  // an `@scope (& > .zone)` ancestor that is a direct child of
  // the declaration's fragment, like the per-declaration loop in
  // the main fixture above.
  for (const decl of combinedBlues) {
    let scope: AtRule | undefined
    let p: any = decl.parent
    while (p) {
      if (
        p.type === 'atrule' &&
        (p as AtRule).name === 'scope' &&
        (p as AtRule).params === '(& > .zone)'
      ) {
        scope = p as AtRule
        break
      }
      p = p.parent
    }
    expect(scope).toBeDefined()
    expect(scope!.parent).toBe(outermostRule(decl))
  }
  // The empty `@supports` survives inside each fragment, next to
  // its scope.
  const combinedSupports: AtRule[] = []
  combinedRoot.walkAtRules('supports', at => {
    if (at.params === '(display: grid)') combinedSupports.push(at)
  })
  expect(combinedSupports).toHaveLength(2)
  for (const at of combinedSupports) {
    expect(at.parent!.type).toBe('rule')
  }
})

test('fix #15205 (round 18 #16588): an uppercase @SCOPE is a scope boundary', () => {
  // m2 (4822488562): CSS at-rule names are case-insensitive, but
  // the scope-boundary checks compared `name === 'scope'`
  // verbatim, so `@SCOPE` slipped past every one of them.
  // CORRECTION (verification): the reviewer's literal repro
  // (fixture F9 with `@scope` → `@SCOPE`) does NOT reproduce —
  // `collectExpandableRules` descends into the scope, so the merge
  // never runs on that shape and the output was already correct.
  // The defect is real through two adjacent shapes, and the fix
  // normalizes the name before EVERY scope-boundary check
  // (`isScopeAtRule`), not just the `layerPathOf` site — form (b)
  // otherwise still leaks through the hoist path (`scopeNode`
  // detection). `@media`/`@supports` stay eligible for merging.
  const noTopLevelScope = (root: postcss.Root): void => {
    root.walkAtRules(at => {
      if (at.name.toLowerCase() === 'scope') {
        expect(at.parent!.type).toBe('rule')
      }
    })
  }
  // Round 19 / m1 (4823065866): `noTopLevelScope` + the red count
  // only prove no scope sits at the top level and 2 reds exist —
  // dropping the `(& > .zone)` prelude (or the scopes entirely)
  // still passed. For EVERY red declaration, require a `@scope`
  // ancestor (name compared case-insensitively) with the authored
  // prelude, nested inside a fragment rule — like the per-red loop
  // in the scope-position test.
  const assertRedsInAuthoredScope = (root: postcss.Root): void => {
    const reds: Declaration[] = []
    root.walkDecls('color', decl => {
      if (decl.value === 'red') reds.push(decl)
    })
    expect(reds).toHaveLength(2)
    // Round 20 / R20-3 (4823488636): per-red checks are
    // per-declaration — collect the fragment owner of each red
    // and require exactly one per scope branch below.
    const redFragments: string[] = []
    for (const red of reds) {
      let scope: AtRule | undefined
      let p: any = red.parent
      while (p && !scope) {
        if (
          p.type === 'atrule' &&
          (p as AtRule).name.toLowerCase() === 'scope'
        ) {
          scope = p as AtRule
        }
        p = p.parent
      }
      expect(scope).toBeDefined()
      // Round 20 / R20-1 (4823488694): compare the authored prelude
      // DIRECTLY — no `toLowerCase()`. The at-rule NAME is
      // case-insensitive (`@SCOPE` ≡ `@scope`, checked above), but
      // the selector inside the prelude is case-sensitive:
      // `(& > .ZONE)` is a different scope from `(& > .zone)`,
      // and folding the params let a case-changed prelude pass.
      expect(scope!.params).toBe('(& > .zone)')
      let fragment: Rule | undefined
      let r: any = scope!.parent
      while (r) {
        if (r.type === 'rule') fragment = r as Rule
        r = r.parent
      }
      expect(fragment).toBeDefined()
      expect(['.a', '.a[data-v-test]', '.b[data-v-test] .c']).toContain(
        fragment!.selector,
      )
      // Round 20 / R20-2 (4823488655): same gap as the scope-pos
      // test — a `.foreign` rule inserted between the fragment and
      // its scope still passed, because the walk above takes the
      // OUTERMOST rule. The scope's immediate parent must BE the
      // fragment rule.
      expect(scope!.parent).toBe(fragment)
      redFragments.push(fragment!.selector)
    }
    // Round 20 / R20-3 (4823488636): same gap as the scope-pos
    // test — duplicating the ordinary red and dropping the deep
    // one kept the total at 2. Require exactly one red per scope
    // branch: one ordinary (`.a` / `.a[data-v-test]`) owner and
    // one deep (`.b[data-v-test] .c`) owner.
    expect(
      redFragments.filter(fragment => fragment.startsWith('.a')),
    ).toHaveLength(1)
    expect(
      redFragments.filter(fragment => fragment.startsWith('.b')),
    ).toHaveLength(1)
  }
  // Form (a): direct declarations in a layer inside `@SCOPE` —
  // the scope was lifted to the top level with `&` unresolved.
  const lift = compileScoped(
    `.a, .b :deep(.c) { :is(&, &) { opacity: .5 } @SCOPE (& > .zone) { @layer { color: red } } }`,
  )
  const liftLower = compileScoped(
    `.a, .b :deep(.c) { :is(&, &) { opacity: .5 } @scope (& > .zone) { @layer { color: red } } }`,
  )
  expect(lift.toLowerCase()).toBe(liftLower.toLowerCase())
  const liftRoot = postcss.parse(lift)
  noTopLevelScope(liftRoot)
  assertRedsInAuthoredScope(liftRoot)
  // Form (b): a rule hoisted inside `@SCOPE` — it was hoisted and
  // wrapped in a top-level `@SCOPE (& > .zone)` with `&`
  // unresolved, so the style was lost (verified in Chromium: HEAD
  // inner `.c` BLACK, BASE RED).
  const hoist = compileScoped(
    `.a, .b :deep(.c) { @SCOPE (& > .zone) { :is(&, &) { color: red } } }`,
  )
  const hoistLower = compileScoped(
    `.a, .b :deep(.c) { @scope (& > .zone) { :is(&, &) { color: red } } }`,
  )
  expect(hoist.toLowerCase()).toBe(hoistLower.toLowerCase())
  const hoistRoot = postcss.parse(hoist)
  noTopLevelScope(hoistRoot)
  assertRedsInAuthoredScope(hoistRoot)
  // The reviewer's literal repro (F9 fixture with `@SCOPE`):
  // already correct before the fix — kept as a guard that it
  // stays correct, not as a regression detector.
  const repro = compileScoped(
    `.a, .b :deep(.c) { :is(&, &) { opacity: .5 } @SCOPE (& > .zone) { @layer { .leaf { color: red } } } }`,
  )
  const reproLower = compileScoped(
    `.a, .b :deep(.c) { :is(&, &) { opacity: .5 } @scope (& > .zone) { @layer { .leaf { color: red } } } }`,
  )
  expect(repro.toLowerCase()).toBe(reproLower.toLowerCase())
  noTopLevelScope(postcss.parse(repro))
  assertRedsInAuthoredScope(postcss.parse(repro))
})

test('fix #15205 (round 15 #16588): a staying conditional splits at the hoisted rule inside it', () => {
  // M3 (4820981813): in `.a, .b :deep(.c) { @media (min-width:
  // 1px) { color: red; :is(&, &) { color: blue } color: green } }`
  // the staying `@media` was atomic — it sorted by its minimum
  // stamp, so the whole wrapper (red AND green) was emitted before
  // the hoisted blue and blue won although green is last in source
  // (verified in Chromium). The wrapper now splits at the hoisted
  // rule: red, blue, green, each under its own copy of the
  // condition. Pre-existing, not a regression.
  const result = compileScoped(
    `.a, .b :deep(.c) { @media (min-width: 1px) { color: red; :is(&, &) { color: blue } color: green } }`,
  )
  expect(result).toMatch('color: red')
  expect(result).toMatch('color: blue')
  expect(result).toMatch('color: green')
  expect(result.indexOf('color: red')).toBeLessThan(
    result.indexOf('color: blue'),
  )
  expect(result.indexOf('color: blue')).toBeLessThan(
    result.indexOf('color: green'),
  )
  expect(result.match(/color: red/g)).toHaveLength(2)
  expect(result.match(/color: blue/g)).toHaveLength(1)
  expect(result.match(/color: green/g)).toHaveLength(2)
  // Round 16 / R16-5 (4821398654): as in the M1 test above — the
  // order/count assertions are blind to a declaration hoisted out
  // of its `@media`. Walk upward from EVERY declaration and assert
  // the authored `@media (min-width: 1px)` governs it.
  const mediaOfM3 = (node: any): string | undefined => {
    let p = node.parent
    while (p) {
      if (p.type === 'atrule' && (p as AtRule).name === 'media') {
        return (p as AtRule).params
      }
      p = p.parent
    }
    return undefined
  }
  const m3Root = postcss.parse(result)
  m3Root.walkDecls(decl => {
    expect(mediaOfM3(decl)).toBe('(min-width: 1px)')
  })
  // Round 16 / R16-6 (4821398639): as in the M1 test above —
  // `indexOf` order only constrains the first retained copy, so
  // the deep red fragment could move after the hoisted blue rule
  // and the test still passed. Compare EVERY retained copy
  // against the hoisted rule, by parsed source offset: both red
  // copies before blue, both green copies after it.
  const offsetOfM3 = (node: any): number => node.source.start.offset
  let hoistedBlueM3: Rule | undefined
  m3Root.walkRules(rule => {
    if (
      rule.selector.startsWith(':is(') &&
      (rule.nodes || []).some(
        n =>
          n.type === 'decl' &&
          (n as Declaration).prop === 'color' &&
          (n as Declaration).value === 'blue',
      )
    ) {
      hoistedBlueM3 = rule
    }
  })
  expect(hoistedBlueM3).toBeDefined()
  const copiesOf = (value: string): Rule[] => {
    const rules: Rule[] = []
    m3Root.walkDecls('color', decl => {
      if (decl.value !== value) return
      let p: any = decl.parent
      while (p && p.type !== 'rule') p = p.parent
      if (p) rules.push(p as Rule)
    })
    return rules
  }
  const redRulesM3 = copiesOf('red')
  expect(redRulesM3).toHaveLength(2)
  expect(redRulesM3.map(r => r.selector).sort()).toEqual([
    '.a[data-v-test]',
    '.b[data-v-test] .c',
  ])
  for (const r of redRulesM3) {
    expect(offsetOfM3(r)).toBeLessThan(offsetOfM3(hoistedBlueM3))
  }
  const greenRulesM3 = copiesOf('green')
  expect(greenRulesM3).toHaveLength(2)
  expect(greenRulesM3.map(r => r.selector).sort()).toEqual([
    '.a[data-v-test]',
    '.b[data-v-test] .c',
  ])
  for (const g of greenRulesM3) {
    expect(offsetOfM3(g)).toBeGreaterThan(offsetOfM3(hoistedBlueM3))
  }
})

test('fix #15205 (round 15 #16588): a local anchor before :deep() keeps its scope id', () => {
  // m3 (4820981821): in `.a, .b :deep(.c) { @layer { :is(&, &)
  // { color: red } .leaf, #anchor :deep(.widget) { & + & > .local
  // :deep(.inner) { color: red } } } }` the round-14 m6 early
  // return in `expandedSubjectNeedsScope` skipped partitioning
  // whenever the subject contained `:deep()` — so `.local`, a new
  // local element before the `:deep()`, lost its scope anchor in
  // the ordinary copy (verified in Chromium: `.inner` under a
  // scoped `.local` stayed black). The early return now only fires
  // when no local anchor (tag / class / id / attribute) precedes
  // the `:deep()` / `:slotted()`: the leaf copy scopes `.local`,
  // the anchor and deep copies leave it bare.
  // Round 16 / R16-8 (4821398667): the counts below cannot tell
  // an anchor/leaf swap apart — swapping `[data-v-test]` on
  // `.local` between the leaf copy and the anchor copy leaves
  // every count identical while scoping `.local` under the wrong
  // subject. Assert the subject operand AND the `.local` scope
  // treatment together, per rule: the branch is the second
  // `:is(...)` group, after the top-level `+` combinator.
  const localBranches = (css: string): Record<string, string[]> => {
    const branches: Record<string, string[]> = {
      leaf: [],
      anchor: [],
      deep: [],
    }
    postcss.parse(css).walkRules(rule => {
      if (!rule.selector.includes('.local')) return
      let depth = 0
      let cut = -1
      for (let i = 0; i < rule.selector.length; i++) {
        const ch = rule.selector[i]
        if (ch === '(') depth++
        else if (ch === ')') depth--
        else if (ch === '+' && depth === 0) {
          cut = i
          break
        }
      }
      expect(cut).toBeGreaterThan(0)
      const branch = rule.selector.slice(cut + 1)
      const kind = branch.includes('.leaf[data-v-test]')
        ? 'leaf'
        : branch.includes('#anchor[data-v-test]')
          ? 'anchor'
          : branch.includes('.b[data-v-test] .c')
            ? 'deep'
            : 'unknown'
      expect(kind).not.toBe('unknown')
      branches[kind].push(rule.selector)
    })
    return branches
  }
  const assertLocalScope = (
    css: string,
    expected: Record<string, number>,
  ) => {
    const branches = localBranches(css)
    for (const [kind, count] of Object.entries(expected)) {
      expect(branches[kind]).toHaveLength(count)
    }
    for (const sel of branches.leaf) {
      expect(sel).toContain('.local[data-v-test]')
    }
    for (const sel of [...branches.anchor, ...branches.deep]) {
      expect(sel).not.toContain('.local[data-v-test]')
      expect(sel).toMatch(/\.local(?!\[data-v-test\])/)
    }
  }
  const result = compileScoped(
    `.a, .b :deep(.c) { @layer { :is(&, &) { color: red } .leaf, #anchor :deep(.widget) { & + & > .local :deep(.inner) { color: red } } } }`,
  )
  expect(result.match(/\.local\[data-v-test\] \.inner/g)).toHaveLength(1)
  expect(result.match(/\.local \.inner/g)).toHaveLength(2)
  assertLocalScope(result, { leaf: 1, anchor: 1, deep: 1 })
  // Round 17 / F5 (4821818223): the branch checks above cannot
  // tell a mixed branch apart — a leaf branch whose anchor copy
  // lost its `:not(*)` padding (so `.leaf` and `#anchor` match
  // together) passes every count, because the GOOD leaf branch
  // already contains both markers with the anchor copy padded. A
  // naive "reject any branch with both markers" check would FAIL
  // on good output, so the check must exclude `:not(*)`-padded
  // copies: in a branch containing `.leaf[data-v-test]`, every
  // `#anchor[data-v-test]` must sit in a padded alternative.
  // (The branch is the part after the top-level `+`, as in
  // `localBranches` above — the parent list before `+` carries an
  // unpadded anchor by design.)
  const assertLeafAnchorsPadded = (css: string): void => {
    postcss.parse(css).walkRules(rule => {
      if (!rule.selector.includes('.local')) return
      let depth = 0
      let cut = -1
      for (let i = 0; i < rule.selector.length; i++) {
        const ch = rule.selector[i]
        if (ch === '(') depth++
        else if (ch === ')') depth--
        else if (ch === '+' && depth === 0) {
          cut = i
          break
        }
      }
      expect(cut).toBeGreaterThan(0)
      const branch = rule.selector.slice(cut + 1)
      if (!branch.includes('.leaf[data-v-test]')) return
      let idx = 0
      for (;;) {
        const at = branch.indexOf('#anchor[data-v-test]', idx)
        if (at < 0) return
        // Paren depth at the anchor, from the branch start.
        let d = 0
        for (let i = 0; i < at; i++) {
          if (branch[i] === '(') d++
          else if (branch[i] === ')') d--
        }
        const anchorDepth = d
        // End of the anchor's top-level alternative: the next
        // comma at the anchor's depth, or the close paren
        // dropping below it.
        let end = branch.length
        for (let i = at; i < branch.length; i++) {
          const ch = branch[i]
          if (ch === '(') d++
          else if (ch === ')') {
            d--
            if (d < anchorDepth) {
              end = i
              break
            }
          } else if (ch === ',' && d === anchorDepth) {
            end = i
            break
          }
        }
        expect(branch.slice(at, end)).toMatch(':not(*)')
        idx = end
      }
    })
  }
  assertLeafAnchorsPadded(result)
  // No-anchor control: `& + & :deep(.inner)` (no new local
  // element) stays unpartitioned — one rule per copy, `.inner`
  // unscoped in both, no `.local` anywhere.
  const control = compileScoped(
    `.a, .b :deep(.c) { @layer { :is(&, &) { color: red } .leaf, #anchor :deep(.widget) { & + & :deep(.inner) { color: red } } } }`,
  )
  expect(control).not.toMatch(/\.local/)
  expect(control.match(/\.inner \{/g)).toHaveLength(2)
  // Simple form (no outer @layer / :is): same split.
  const simple = compileScoped(
    `.leaf, #anchor :deep(.widget) { & + & > .local :deep(.inner) { color: red } }`,
  )
  expect(simple.match(/\.local\[data-v-test\] \.inner/g)).toHaveLength(1)
  expect(simple.match(/\.local \.inner/g)).toHaveLength(1)
  assertLocalScope(simple, { leaf: 1, anchor: 1 })
  assertLeafAnchorsPadded(simple)
})

test('fix #15205 (round 15 #16588): a restricted subject operand keeps the full list specificity', () => {
  // m4 (4820981818): in `#a, .b :deep(.c) { & + & > em { color:
  // red } }` the subject partition restricted the deep copy's
  // second operand to `:is(.b[data-v-test] .c)`, dropping the
  // `#a` branch's ID specificity — (2,2,1) → (1,4,1), so a (2,0,1)
  // competitor newly won (verified in Chromium). The restricted
  // operand is now padded with the dropped branches, each suffixed
  // `:not(*)` so it never matches: the deep copy keeps (2,2,1).
  // The ordinary copy needs no padding (`#a` already outranks
  // `.b .c`), so it stays unpadded.
  const result = compileScoped(
    `#a, .b :deep(.c) { & + & > em { color: red } }`,
  )
  expect(result).toMatch(
    ':is(.b[data-v-test] .c,#a[data-v-test]:not(*)) > em',
  )
  expect(result).toMatch(':is(#a[data-v-test]) > em[data-v-test]')
  expect(result).not.toMatch('#a[data-v-test]:not(*) > em[data-v-test]')
  // Ordinary variant (`.a, #b :deep(.c)`): the same loss shape
  // (2,5,1) → (1,5,1) — here the ORDINARY copy is the one that
  // drops, so it is padded and the deep copy stays unpadded.
  const ordinary = compileScoped(
    `.a, #b :deep(.c) { & + & > em { color: red } }`,
  )
  expect(ordinary).toMatch(
    ':is(.a[data-v-test],#b[data-v-test] .c:not(*)) > em[data-v-test]',
  )
  expect(ordinary).toMatch(':is(#b[data-v-test] .c) > em')
})

test('fix #15205 (round 16 #16588): an ID inside :nth-child(... of ...) counts for the padding gate', () => {
  // R16-2 (4821398700): in `:nth-child(1 of #a), .b :deep(.c) {
  // & + & > em { color: red } }` the padding gate counted
  // `:nth-child(1 of #a)` as a bare pseudo-class (0,1,0) and never
  // walked the `of` list, so the dropped ID never fired the gate
  // and the deep copy lost one ID point — (2,2,1) → (1,3,1) — and
  // a (2,0,1) competitor newly won (verified in Chromium). Per
  // css-selectors-4 the `of` list contributes its maximum
  // specificity on top of the pseudo-class point, so the dropped
  // branch is now padded like the bare-`#a` shape of round 15 / m4.
  const result = compileScoped(
    `:nth-child(1 of #a), .b :deep(.c) { & + & > em { color: red } }\n:global(#host #target > em) { color: blue }`,
  )
  expect(result).toMatch(
    ':is(.b[data-v-test] .c,[data-v-test]:nth-child(1 of #a):not(*)) > em',
  )
  expect(result).toMatch(
    ':is([data-v-test]:nth-child(1 of #a)) > em[data-v-test]',
  )
  expect(result).toMatch('#host #target > em')
  // `:nth-last-child(... of ...)` counts the same way.
  const last = compileScoped(
    `:nth-last-child(1 of #a), .b :deep(.c) { & + & > em { color: red } }`,
  )
  expect(last).toMatch(
    ':is(.b[data-v-test] .c,[data-v-test]:nth-last-child(1 of #a):not(*)) > em',
  )
  // A multi-selector `of` list takes its maximum (`#a` here).
  const multi = compileScoped(
    `:nth-child(1 of .z, #a), .b :deep(.c) { & + & > em { color: red } }`,
  )
  expect(multi).toMatch(
    ':is(.b[data-v-test] .c,[data-v-test]:nth-child(1 of .z, #a):not(*)) > em',
  )
  // Guards: no `of` list, or a class-only `of` list, stays
  // unpadded — the gate is ID-only by design (round 15 / m4).
  // Round 17 / F6 (4821818235): these controls only asserted
  // `not.toMatch(':not(*)')` — the empty string passes that, so a
  // no-ID path that dropped every expanded rule still passed.
  // Require the ordinary and deep rules to exist with `color:
  // red` first, then assert neither is `:not(*)`-padded.
  const bare = compileScoped(
    `:nth-child(1), .b :deep(.c) { & + & > em { color: red } }`,
  )
  expect(bare).toMatch(
    ':is([data-v-test]:nth-child(1), .b[data-v-test] .c) + :is([data-v-test]:nth-child(1)) > em[data-v-test] { color: red',
  )
  expect(bare).toMatch(
    ':is([data-v-test]:nth-child(1), .b[data-v-test] .c) + :is(.b[data-v-test] .c) > em { color: red',
  )
  expect(bare).not.toMatch(':not(*)')
  const classOnly = compileScoped(
    `:nth-child(1 of .z), .b :deep(.c) { & + & > em { color: red } }`,
  )
  expect(classOnly).toMatch(
    ':is([data-v-test]:nth-child(1 of .z), .b[data-v-test] .c) + :is([data-v-test]:nth-child(1 of .z)) > em[data-v-test] { color: red',
  )
  expect(classOnly).toMatch(
    ':is([data-v-test]:nth-child(1 of .z), .b[data-v-test] .c) + :is(.b[data-v-test] .c) > em { color: red',
  )
  expect(classOnly).not.toMatch(':not(*)')
})

test('fix #15205 (round 14 #16588): a @layer inside @media stays one layer across the anchor split', () => {
  // m3: the fixture as pasted in the finding (no outer `@layer`, no
  // `:is(&, &)`) does NOT reproduce — with no multi-`&` child the
  // rule never enters the retained split, so every clone keeps one
  // layer holding blue and red in source order and red wins. The
  // retained form below does reproduce: the ordinary below-max copy
  // is split per run for the anchor, and each run's `@media` clone
  // carried its own copy of the inner `@layer` — two anonymous
  // layers, so the earlier blue newly won `!important` over the
  // later red (verified in Chromium). The split copies must share
  // the one authored layer.
  const root0 = postcss.parse(
    compileScoped(
      `.a, .b :deep(.c) { #leaf, .anchor :deep(.widget) { @media (min-width: 1px) { @layer { :where(&).widget.widget.widget.widget.widget { color: blue !important } color: red !important } } } }`,
    ),
  )
  const nearestLayer = (node: any): AtRule | undefined => {
    let p = node.parent
    while (p) {
      if (
        p.type === 'atrule' &&
        (p as AtRule).name === 'layer' &&
        !(p as AtRule).params
      )
        return p as AtRule
      p = p.parent
    }
    return undefined
  }
  // Plain control: every blue shares its layer with a red.
  root0.walkDecls('color', decl => {
    if (!decl.important || decl.value !== 'blue') return
    const layer = nearestLayer(decl)
    expect(layer).toBeDefined()
    let hasRed = false
    layer!.walkDecls('color', d => {
      if (d.important && d.value === 'red') hasRed = true
    })
    expect(hasRed).toBe(true)
  })
  const result = compileScoped(
    `.a, .b :deep(.c) { @layer { :is(&, &) { color: red } #leaf, .anchor :deep(.widget) { @media (min-width: 1px) { @layer { :where(&).widget.widget.widget.widget.widget { color: blue !important } color: red !important } } } } }`,
  )
  // The split ordinary copy has two `@media` clones; before the fix
  // each held its own `@layer` (6 anonymous layers total), now both
  // share one hoisted layer (5 total: outer + max + shared ordinary
  // + two deep).
  expect(result.match(/@layer \{/g)).toHaveLength(5)
  // Parse and assert the ordinary blue and red share one layer: the
  // blue rule lives in the anchored part, the red declaration in the
  // plain part — their nearest enclosing anonymous `@layer` must be
  // the same node.
  const root = postcss.parse(result)
  const partRuleOf = (node: any): Rule | undefined => {
    // The outermost rule ancestor: the split part rule, not the
    // nested blue rule itself.
    let found: Rule | undefined
    let p = node.parent
    while (p) {
      if (p.type === 'rule') found = p as Rule
      p = p.parent
    }
    return found
  }
  let blueLayer: AtRule | undefined
  let redLayer: AtRule | undefined
  root.walkDecls('color', decl => {
    if (!decl.important) return
    const part = partRuleOf(decl)
    if (!part) return
    if (
      decl.value === 'blue' &&
      part.selector ===
        ':is(:is(.a[data-v-test]) .anchor[data-v-test] .widget, :is(.a[data-v-test]) #leaf[data-v-test]:not(*))'
    ) {
      blueLayer = nearestLayer(decl)
    }
    if (
      decl.value === 'red' &&
      part.selector ===
        ':is(.a[data-v-test]) .anchor[data-v-test] .widget'
    ) {
      redLayer = nearestLayer(decl)
    }
  })
  expect(blueLayer).toBeDefined()
  expect(redLayer).toBeDefined()
  expect(redLayer).toBe(blueLayer)
  // Round 15 / m2 (4820981821): the shared layer must also stay
  // INSIDE the authored `@media` — the anchor copy's layer
  // currently escapes it (it is hoisted to the top level when the
  // split copies are merged), so the red applies even under a
  // FALSE media query (verified in Chromium: the anchor widget is
  // red with the query false, the `#leaf` widget black). Assert
  // the shared layer is enclosed by an `@media` node with the
  // authored query, for the anchor copy AND the `#leaf` copy
  // (whose layer already stays inside).
  const enclosingMedia = (node: any): string | undefined => {
    let p = node.parent
    while (p) {
      if (p.type === 'atrule' && (p as AtRule).name === 'media') {
        return (p as AtRule).params
      }
      p = p.parent
    }
    return undefined
  }
  expect(enclosingMedia(blueLayer)).toBe('(min-width: 1px)')
  // The `#leaf` copy's layer: find its blue declaration by part
  // rule and check the same enclosure.
  let leafLayer: AtRule | undefined
  root.walkDecls('color', decl => {
    if (!decl.important || decl.value !== 'blue') return
    const part = partRuleOf(decl)
    if (
      part &&
      part.selector === ':is(.a[data-v-test]) #leaf[data-v-test]'
    ) {
      leafLayer = nearestLayer(decl)
    }
  })
  expect(leafLayer).toBeDefined()
  expect(enclosingMedia(leafLayer)).toBe('(min-width: 1px)')
  // Round 16 / R16-4 (4821398678): the `#leaf` copy's RED
  // declaration was never located — only its blue's layer
  // enclosure was asserted — so a red hoisted out of its `@media`
  // (and out of its `@layer`) passed the whole test although it
  // would apply when the query is false. Locate BOTH important
  // declarations of the `#leaf` copy, assert they share one layer
  // and each is enclosed by the authored `@media` (walked from
  // the declaration, not from the layer).
  let leafRed: Declaration | undefined
  let leafBlue: Declaration | undefined
  root.walkDecls('color', decl => {
    if (!decl.important) return
    const part = partRuleOf(decl)
    if (
      part &&
      part.selector === ':is(.a[data-v-test]) #leaf[data-v-test]'
    ) {
      if (decl.value === 'red') leafRed = decl
      if (decl.value === 'blue') leafBlue = decl
    }
  })
  expect(leafRed).toBeDefined()
  expect(leafBlue).toBeDefined()
  expect(nearestLayer(leafRed)).toBeDefined()
  expect(nearestLayer(leafRed)).toBe(nearestLayer(leafBlue))
  expect(enclosingMedia(leafRed)).toBe('(min-width: 1px)')
  expect(enclosingMedia(leafBlue)).toBe('(min-width: 1px)')
})

test('fix #15205 (round 11 #16588): a mixed @layer stays one layer across a plain/anchor split', () => {
  // M1: in `.a, .b :deep(.c) { @layer { :is(&, &) { color: red }
  // #leaf, .anchor :deep(.widget) { @layer { color: red !important;
  // &.widget { color: blue !important } } } } }` the below-max
  // ordinary copy was split into a plain rule (declarations) and an
  // anchored rule (nested rules), and the `@layer` was cloned per
  // side — two separate anonymous layers. For `!important` the
  // earlier layer wins, so red won although blue (more specific
  // `&.widget`) must win inside one shared layer (verified in
  // Chromium: red before, blue after). The layer now wraps both
  // split copies in one layer: the red declaration opens the layer,
  // the blue nested rule follows inside it with no second `@layer`
  // between them, and the deep copies keep their single layer.
  const result = compileScoped(
    `.a, .b :deep(.c) { @layer { :is(&, &) { color: red } #leaf, .anchor :deep(.widget) { @layer { color: red !important; &.widget { color: blue !important } } } } }`,
  )
  const redOrdinary =
    ':is(.a[data-v-test]) .anchor[data-v-test] .widget { color: red !important'
  const blueOrdinary =
    ':is(:is(.a[data-v-test]) .anchor[data-v-test] .widget, :is(.a[data-v-test]) #leaf[data-v-test]:not(*)) {\n&.widget { color: blue !important'
  const redDeep =
    ':is(:is(.b[data-v-test] .c) #leaf, :is(.b[data-v-test] .c) #leaf[data-v-test]:not(*)) {\n@layer { color: red !important;\n&.widget { color: blue !important'
  // Require each rule first (round 9 / m2): without this, an
  // indexOf of -1 would make the order assertion vacuous.
  for (const text of [redOrdinary, blueOrdinary, redDeep]) {
    expect(result).toMatch(text)
  }
  // The red declaration opens the shared layer, and the blue nested
  // rule follows inside the SAME layer — no second `@layer {`
  // between them.
  expect(result).toMatch(
    '@layer {\n:is(.a[data-v-test]) .anchor[data-v-test] .widget { color: red !important',
  )
  expect(result.indexOf(redOrdinary)).toBeLessThan(
    result.indexOf(blueOrdinary),
  )
  expect(
    result.slice(
      result.indexOf(redOrdinary),
      result.indexOf(blueOrdinary),
    ),
  ).not.toMatch('@layer {')
  // Round 12 / m1 (4819518867): the slice assertion above is
  // vacuous — it also passes when the inner layer closes after red
  // and blue is emitted directly in the enclosing layer, where the
  // two no longer share a cascade layer (for `!important` the
  // earlier layer wins regardless of order). Parse the output and
  // assert red and blue are direct children of the SAME inner
  // anonymous layer, in the expected order.
  const root = postcss.parse(result)
  const layers: AtRule[] = []
  root.walkAtRules('layer', layer => {
    if (!layer.params) layers.push(layer)
  })
  // The shared ordinary layer holds the plain red rule and the
  // anchored blue rule as direct children, red first.
  const shared = layers.find(layer =>
    (layer.nodes || []).some(
      n =>
        n.type === 'rule' &&
        (n as Rule).selector ===
          ':is(.a[data-v-test]) .anchor[data-v-test] .widget',
    ),
  )
  expect(shared).toBeDefined()
  const sharedChildren = shared!.nodes || []
  const redIndex = sharedChildren.findIndex(
    n =>
      n.type === 'rule' &&
      (n as Rule).selector ===
        ':is(.a[data-v-test]) .anchor[data-v-test] .widget',
  )
  const blueIndex = sharedChildren.findIndex(
    n =>
      n.type === 'rule' &&
      (n as Rule).selector ===
        ':is(:is(.a[data-v-test]) .anchor[data-v-test] .widget, :is(.a[data-v-test]) #leaf[data-v-test]:not(*))',
  )
  expect(redIndex).toBeGreaterThanOrEqual(0)
  expect(blueIndex).toBeGreaterThan(redIndex)
  // The deep copies keep red and blue in one inner layer too: the
  // red declaration and the blue nested rule are direct children of
  // the same `@layer` inside each deep rule, red first.
  const deepRules: Rule[] = []
  root.walkRules(rule => {
    if (rule.selector.startsWith(':is(:is(.b[data-v-test] .c)')) {
      deepRules.push(rule)
    }
  })
  expect(deepRules.length).toBe(2)
  for (const deepRule of deepRules) {
    const inner = (deepRule.nodes || []).find(
      (n): n is AtRule =>
        n.type === 'atrule' &&
        (n as AtRule).name === 'layer' &&
        !(n as AtRule).params,
    )
    expect(inner).toBeDefined()
    const innerChildren = inner!.nodes || []
    const redDeclIndex = innerChildren.findIndex(
      n =>
        n.type === 'decl' &&
        (n as Declaration).prop === 'color' &&
        (n as Declaration).value === 'red' &&
        (n as Declaration).important,
    )
    const blueRuleIndex = innerChildren.findIndex(
      n => n.type === 'rule' && (n as Rule).selector === '&.widget',
    )
    expect(redDeclIndex).toBeGreaterThanOrEqual(0)
    expect(blueRuleIndex).toBeGreaterThan(redDeclIndex)
  }
})

test('fix #15205 (round 12 #16588): a nested rule keeps its source place against a later declaration in one shared layer', () => {
  // M2: in `.a, .b :deep(.c) { @layer { :is(&, &) { color: red }
  // #leaf, .anchor :deep(.widget) { @layer { :where(&).widget
  // .widget.widget.widget.widget { color: blue !important } color:
  // red !important } } } }` the nested blue rule precedes the red
  // declaration in source, but the plain/anchor split always
  // emitted declarations first — red before blue. Both selectors
  // are (0,5,0) in one shared layer, so the emitted order decides
  // the winner and the widget came out blue instead of red
  // (verified in Chromium). The split now emits one rule per
  // ordered run — declaration runs under the plain selector,
  // nested-rule runs under the anchored one — so blue keeps its
  // source place before red. The max copy and both deep copies
  // already kept source order; only the below-max ordinary copy
  // was flipped.
  const result = compileScoped(
    `.a, .b :deep(.c) { @layer { :is(&, &) { color: red } #leaf, .anchor :deep(.widget) { @layer { :where(&).widget.widget.widget.widget.widget { color: blue !important } color: red !important } } } }`,
  )
  const blueOrdinary =
    ':is(:is(.a[data-v-test]) .anchor[data-v-test] .widget, :is(.a[data-v-test]) #leaf[data-v-test]:not(*)) {\n:where(&).widget.widget.widget.widget.widget { color: blue !important'
  const redOrdinary =
    ':is(.a[data-v-test]) .anchor[data-v-test] .widget { color: red !important'
  // Require each rule first (round 9 / m2): without this, an
  // indexOf of -1 would make the order assertion vacuous.
  for (const text of [blueOrdinary, redOrdinary]) {
    expect(result).toMatch(text)
  }
  expect(result.indexOf(blueOrdinary)).toBeLessThan(
    result.indexOf(redOrdinary),
  )
  // Round 13 / m1 (4819850312): the two assertions below are
  // vacuous — they also pass when the inner `@layer` closes after
  // blue and red is emitted directly in the outer layer, where the
  // two no longer share a cascade layer (for `!important` the
  // earlier layer wins regardless of order, so blue would win
  // although red is later in source — verified in Chromium).
  // Parse the output and assert blue and red are direct children
  // of the SAME anonymous layer, in that order — the AST check
  // from the preceding test.
  // Round 14 / m5 (4820427213): the `layers.find` lookup below
  // accepts a flattened layer — if the inner `@layer` is flattened
  // into the outer layer, the outer layer itself matches (it holds
  // the red rule as a direct child) and the blue-before-red check
  // still passes, although the two no longer share a nested layer.
  // Require the layer holding both parts to be a NESTED anonymous
  // `@layer` (its parent is itself an anonymous `@layer`) holding
  // exactly the blue + red part rules as direct children, blue
  // first — the shape the good output has.
  const root = postcss.parse(result)
  const blueSelector =
    ':is(:is(.a[data-v-test]) .anchor[data-v-test] .widget, :is(.a[data-v-test]) #leaf[data-v-test]:not(*))'
  const redSelector =
    ':is(.a[data-v-test]) .anchor[data-v-test] .widget'
  let shared: AtRule | undefined
  root.walkAtRules('layer', layer => {
    if (layer.params) return
    const parent: any = layer.parent
    if (
      !parent ||
      parent.type !== 'atrule' ||
      (parent as AtRule).name !== 'layer' ||
      (parent as AtRule).params
    ) {
      return
    }
    const kids = layer.nodes || []
    const blueIndex = kids.findIndex(
      n => n.type === 'rule' && (n as Rule).selector === blueSelector,
    )
    const redIndex = kids.findIndex(
      n => n.type === 'rule' && (n as Rule).selector === redSelector,
    )
    if (blueIndex === 0 && redIndex === 1 && kids.length === 2) {
      shared = layer
    }
  })
  expect(shared).toBeDefined()
})

test('fix #15205 (round 13 #16588): a mixed @media in a retained copy keeps source order per run', () => {
  // m2 (4819850316): the round-12 M2 fixture with the inner
  // `@layer` replaced by a non-hoisted `@media`. The nested blue
  // rule precedes the red declaration in source, but the
  // non-hoisted branch always emitted the declaration wrapper
  // first — red before blue. Both selectors are (0,5,0) in one
  // shared layer, so the emitted order decides the winner and the
  // widget came out blue instead of red (verified in Chromium).
  // The branch now emits one wrapper per ordered run, mirroring
  // the hoisted path, so blue keeps its source place before red.
  // The max copy and both deep copies already kept source order;
  // only the below-max ordinary copy was flipped.
  const result = compileScoped(
    `.a, .b :deep(.c) { @layer { :is(&, &) { color: red } #leaf, .anchor :deep(.widget) { @media (min-width: 1px) { :where(&).widget.widget.widget.widget.widget { color: blue !important } color: red !important } } } }`,
  )
  const blueOrdinary =
    ':is(:is(.a[data-v-test]) .anchor[data-v-test] .widget, :is(.a[data-v-test]) #leaf[data-v-test]:not(*)) {\n@media (min-width: 1px) {\n:where(&).widget.widget.widget.widget.widget { color: blue !important'
  const redOrdinary =
    ':is(.a[data-v-test]) .anchor[data-v-test] .widget {\n@media (min-width: 1px) { color: red !important'
  // Require each rule first (round 9 / m2): without this, an
  // indexOf of -1 would make the order assertion vacuous.
  for (const text of [blueOrdinary, redOrdinary]) {
    expect(result).toMatch(text)
  }
  expect(result.indexOf(blueOrdinary)).toBeLessThan(
    result.indexOf(redOrdinary),
  )
  // Round 14 / m2 (4820427232): the snippet + order assertions above
  // are blind to layer membership — a red part moved into a new
  // anonymous `@layer` (sublayer inside the shared layer, or a
  // sibling layer) still matches both snippets in the same order,
  // yet flips the `!important` winner (sibling layers) or changes
  // the layer structure the test is meant to pin. Parse and assert
  // both ordinary parts share one nearest enclosing anonymous
  // `@layer` and the same enclosing `@media` before trusting the
  // document order.
  const root = postcss.parse(result)
  const nearestLayer = (node: any): AtRule | undefined => {
    let p = node.parent
    while (p) {
      if (
        p.type === 'atrule' &&
        (p as AtRule).name === 'layer' &&
        !(p as AtRule).params
      )
        return p as AtRule
      p = p.parent
    }
    return undefined
  }
  const findPart = (selector: string): Rule | undefined => {
    let found: Rule | undefined
    root.walkRules(rule => {
      if (rule.selector === selector) found = rule
    })
    return found
  }
  const enclosingMedia = (part: Rule): string | undefined => {
    let params: string | undefined
    part.walkAtRules('media', at => {
      if (params === undefined) params = at.params
    })
    return params
  }
  const bluePart = findPart(
    ':is(:is(.a[data-v-test]) .anchor[data-v-test] .widget, :is(.a[data-v-test]) #leaf[data-v-test]:not(*))',
  )
  const redPart = findPart(
    ':is(.a[data-v-test]) .anchor[data-v-test] .widget',
  )
  expect(bluePart).toBeDefined()
  expect(redPart).toBeDefined()
  expect(nearestLayer(bluePart)).toBeDefined()
  expect(nearestLayer(redPart)).toBe(nearestLayer(bluePart))
  expect(enclosingMedia(redPart!)).toBe(enclosingMedia(bluePart!))
})

test('fix #15205 (round 13 #16588): a terminal :is() group with a new subject still partitions', () => {
  // m2 (4819850321): in `.a, .b :deep(.c) { @layer { :is(&, &)
  // { color: red } .leaf, #anchor :deep(.widget) { & + & >
  // :is(& > em) { color: blue } } } }` the terminal `:is()` group
  // returned early from the scope check, so the rule was not
  // partitioned and `em` was emitted bare — a child component's
  // `em` under the second of two scoped `.leaf` siblings took the
  // blue (verified in Chromium). The group carries a NEW subject
  // (`em`), whose id sits on `&`, an ancestor of the subject, not
  // on the subject itself. The check now runs for terminal groups
  // too, and the ordinary copy partitions per branch and scopes
  // `em`. The round-11 M2 guard still holds: a group over parent
  // branches only (`:is(<list>).hot`) stays unpartitioned.
  const result = compileScoped(
    `.a, .b :deep(.c) { @layer { :is(&, &) { color: red } .leaf, #anchor :deep(.widget) { & + & > :is(& > em) { color: blue } } } }`,
  )
  // The ordinary copy is partitioned per branch (two rules), and the
  // leaf copy scopes `em`.
  expect(result).toMatch('> em[data-v-test]) { color: blue')
  expect(result.match(/\{ color: blue/g)?.length ?? 0).toBe(3)
  // The anchor copy keeps `em` bare (round-10 M1 decision: under a
  // deep target `em` may live in a child component), as does the
  // deep copy.
  expect(result.match(/> em\) \{ color: blue/g)?.length ?? 0).toBe(2)
  // Round 14 / m1 (4820427240): the three assertions above are blind
  // to the scope treatment being SWAPPED between copies — a leaf copy
  // with bare `em` and an anchor copy with scoped `em` passes all of
  // them (the suffix only checks that a scoped copy exists somewhere,
  // the counts only count). Pin the full selector of each copy, so
  // the subject branch and its scope treatment are asserted together.
  // Round 15 / m4 (4820981818): the leaf copy's restricted inner
  // `:is()` is padded with the dropped `#anchor` branch (`:not(*)`
  // — never matches) so it keeps the full list's ID specificity
  // (see m4 test).
  expect(result).toMatch(
    '> :is(:is(:is(.a[data-v-test]) .leaf[data-v-test],:is(.a[data-v-test]) #anchor[data-v-test] .widget:not(*)) > em[data-v-test]) { color: blue',
  )
  expect(result).toMatch(
    '> :is(:is(:is(.a[data-v-test]) #anchor[data-v-test] .widget) > em) { color: blue',
  )
  expect(result).toMatch(
    '> :is(:is(:is(.b[data-v-test] .c) .leaf, :is(.b[data-v-test] .c) #anchor .widget) > em) { color: blue',
  )
})

test('fix #15205 (round 13 #16588): partitioning is decided per selector, not per rule', () => {
  // m3 (4819850324): in `.a, .b :deep(.c) { @layer { :is(&, &)
  // { color: red } .leaf, #anchor :deep(.widget) { & + &.hot, & +
  // & > :is(& > em).new { color: blue } } } }` the `.new`
  // selector needs a partition (its terminal `:is()` carries a new
  // subject, round 13 / m2), so the rule-wide decision partitioned
  // `.hot` too — its ordinary copy dropped `#anchor` from the
  // right operand's specificity, (2,9,0) → (1,10,0), and a
  // competing (2,2,0) rule newly won against it (verified in
  // Chromium). Partitioning is now decided per selector: `.hot`
  // stays one unpartitioned rule over the full parent list, while
  // `.new` still partitions per branch.
  const result = compileScoped(
    `.a, .b :deep(.c) { @layer { :is(&, &) { color: red } .leaf, #anchor :deep(.widget) { & + &.hot, & + & > :is(& > em).new { color: blue } } } }`,
  )
  const hotOrdinary =
    ':is(:is(.a[data-v-test]) .leaf[data-v-test], :is(.a[data-v-test]) #anchor[data-v-test] .widget) + :is(:is(.a[data-v-test]) .leaf[data-v-test], :is(.a[data-v-test]) #anchor[data-v-test] .widget).hot { color: blue'
  // `.hot` is one rule over the full list — not a per-branch copy
  // with a leaf-only or anchor-only right operand.
  expect(result).toMatch(hotOrdinary)
  expect(result).not.toMatch('.hot[data-v-test]')
  // `.new` still partitions per branch and scopes `em` on the leaf
  // copy.
  expect(result).toMatch('> em).new[data-v-test] { color: blue')
  expect(result).toMatch('> em).new { color: blue')
  // Four blue rules: `.hot`, `.new` leaf, `.new` anchor, deep.
  expect(result.match(/\{ color: blue/g)?.length ?? 0).toBe(4)
})

test('fix #15205 (round 12 #16588): a conditional wrapper splits at the extracted child', () => {
  // M4: in `.a, .b :deep(.c) { @layer { :is(&, &) { color: red }
  // .leaf.leaf, .anchor :deep(.widget) { @media (min-width: 1px) {
  // color: red; :is(&, &) { color: blue } color: green } } } }`
  // the whole `@media` was one stay fragment at its minimum stamp,
  // so green was emitted before the extracted blue — and green and
  // blue are (0,5,0) in the same layer, so the leaf came out blue
  // although green is last in source (verified in Chromium). The
  // wrapper now splits at the extracted child's position: early
  // content, the extracted rule, then late content, each under its
  // own copy of the condition — in both copies. A wrapper no
  // extraction splits stays whole (see the round-10 M2 test).
  const result = compileScoped(
    `.a, .b :deep(.c) { @layer { :is(&, &) { color: red } .leaf.leaf, .anchor :deep(.widget) { @media (min-width: 1px) { color: red; :is(&, &) { color: blue } color: green } } } }`,
  )
  const redOrdinary =
    ':is(.a[data-v-test]) .leaf.leaf[data-v-test] {\n@media (min-width: 1px) { color: red'
  const blueOrdinary =
    '@media (min-width: 1px) {\n:is(:is(:is(.a[data-v-test]) .leaf.leaf[data-v-test], :is(.a[data-v-test]) .anchor[data-v-test] .widget), :is(:is(.a[data-v-test]) .leaf.leaf[data-v-test], :is(.a[data-v-test]) .anchor[data-v-test] .widget)) { color: blue'
  const greenOrdinary =
    ':is(.a[data-v-test]) .leaf.leaf[data-v-test] {\n@media (min-width: 1px) { color: green'
  const redDeep =
    ':is(.b[data-v-test] .c) .leaf.leaf, :is(.b[data-v-test] .c) .anchor .widget {\n@media (min-width: 1px) { color: red'
  const blueDeep =
    '@media (min-width: 1px) {\n:is(:is(:is(.b[data-v-test] .c) .leaf.leaf, :is(.b[data-v-test] .c) .anchor .widget), :is(:is(.b[data-v-test] .c) .leaf.leaf, :is(.b[data-v-test] .c) .anchor .widget)) { color: blue'
  const greenDeep =
    ':is(.b[data-v-test] .c) .leaf.leaf, :is(.b[data-v-test] .c) .anchor .widget {\n@media (min-width: 1px) { color: green'
  // Require each rule first (round 9 / m2): without this, an
  // indexOf of -1 would make the order assertion vacuous.
  for (const text of [
    redOrdinary,
    blueOrdinary,
    greenOrdinary,
    redDeep,
    blueDeep,
    greenDeep,
  ]) {
    expect(result).toMatch(text)
  }
  expect(result.indexOf(redOrdinary)).toBeLessThan(
    result.indexOf(blueOrdinary),
  )
  expect(result.indexOf(blueOrdinary)).toBeLessThan(
    result.indexOf(greenOrdinary),
  )
  expect(result.indexOf(redDeep)).toBeLessThan(result.indexOf(blueDeep))
  expect(result.indexOf(blueDeep)).toBeLessThan(
    result.indexOf(greenDeep),
  )
  // Round 16 / R16-7 (4821398691): the snippet + order assertions
  // above are blind to layer membership — and the parse assertions
  // below used to be blind to the DECLARATION's own path:
  // `findRuleWithDecl` returned the containing RULE and
  // `enclosingMedia` read the rule's wrapper chain, so a red
  // DUPLICATED inside AND outside its `@media` passed the entire
  // test although the stray copy applies when the query is false
  // (a pure move is caught by the snippet assertions above, but
  // the duplication is not). Look the declarations up directly
  // and assert the FULL ancestor path (layer + media) of EVERY
  // matching declaration, for red, green and blue alike.
  const root = postcss.parse(result)
  // Full ancestor path of a declaration, innermost first:
  // e.g. 'media (min-width: 1px) < layer'.
  const ancestorPath = (node: any): string => {
    const parts: string[] = []
    let p = node.parent
    while (p) {
      if (p.type === 'atrule') {
        const name = (p as AtRule).name.toLowerCase()
        if (name === 'layer' && !(p as AtRule).params) {
          parts.push('layer')
        } else if (name === 'media' || name === 'supports') {
          parts.push(`${name} ${(p as AtRule).params}`)
        }
      }
      p = p.parent
    }
    return parts.join(' < ')
  }
  const colorDecls: Declaration[] = []
  root.walkDecls('color', decl => {
    colorDecls.push(decl)
  })
  for (const [partSelector, blueSelector] of [
    [
      ':is(.a[data-v-test]) .leaf.leaf[data-v-test]',
      ':is(:is(:is(.a[data-v-test]) .leaf.leaf[data-v-test], :is(.a[data-v-test]) .anchor[data-v-test] .widget), :is(:is(.a[data-v-test]) .leaf.leaf[data-v-test], :is(.a[data-v-test]) .anchor[data-v-test] .widget))',
    ],
    [
      ':is(.b[data-v-test] .c) .leaf.leaf, :is(.b[data-v-test] .c) .anchor .widget',
      ':is(:is(:is(.b[data-v-test] .c) .leaf.leaf, :is(.b[data-v-test] .c) .anchor .widget), :is(:is(.b[data-v-test] .c) .leaf.leaf, :is(.b[data-v-test] .c) .anchor .widget))',
    ],
  ] as const) {
    // The hoisted blue rule holds exactly one blue declaration.
    const blueDecls = declsFor(colorDecls, blueSelector, 'blue')
    expect(blueDecls).toHaveLength(1)
    expect(ancestorPath(blueDecls[0])).toBe('media (min-width: 1px) < layer')
    // Round 15 / m1: check BOTH fragments against blue — the red
    // one as well as the green one.
    const byColor: Partial<Record<'red' | 'green', Declaration[]>> = {}
    for (const color of ['red', 'green'] as const) {
      const parts = declsFor(colorDecls, partSelector, color)
      expect(parts).toHaveLength(1)
      expect(ancestorPath(parts[0])).toBe('media (min-width: 1px) < layer')
      byColor[color] = parts
    }
  // Round 19 / n1: the same nodes the loop checked above are
  // re-asserted here through the one lookup — the selector,
  // condition and layer checks cannot select different declarations.
  expect(declsFor(colorDecls, partSelector, 'red')).toHaveLength(1)
  expect(declsFor(colorDecls, partSelector, 'green')).toHaveLength(1)
  expect(declsFor(colorDecls, blueSelector, 'blue')).toHaveLength(1)
    // Round 17 / F8 (4821818249): the ancestor-path STRING above
    // cannot tell two different anonymous layer nodes apart — a
    // green fragment moved into a NEW sibling `@layer` at the same
    // position keeps the same path string. Assert the red, blue
    // and green declarations share the SAME layer node (object
    // identity), keeping the declaration-level condition checks.
    const nearestLayer = (node: any): AtRule | undefined => {
      let p = node.parent
      while (p) {
        if (
          p.type === 'atrule' &&
          (p as AtRule).name === 'layer' &&
          !(p as AtRule).params
        )
          return p as AtRule
        p = p.parent
      }
      return undefined
    }
    expect(nearestLayer(byColor.red![0])).toBeDefined()
    expect(nearestLayer(byColor.red![0])).toBe(
      nearestLayer(blueDecls[0]),
    )
    expect(nearestLayer(byColor.green![0])).toBe(
      nearestLayer(blueDecls[0]),
    )
  // Round 18 / m4 (4822488554): the remaining expected
  // declarations — the anchor-ordinary rules and the hoisted red
  // rule are not covered by the loop above — also through the same
  // lookup, plus the total color count per value (a stray
  // duplicated declaration changes the count).
  // Round 20 / R20-n2: the anchor-ordinary lookups were
  // count-only — hoisting the anchor red/green out of `@media`
  // kept selector + count and passed. Like the other lookups in
  // this fixture, require the same ancestor path and the same
  // layer node as the fragment's blue.
  const anchorRed = declsFor(colorDecls, ':is(.a[data-v-test]) .anchor[data-v-test] .widget', 'red')
  expect(anchorRed).toHaveLength(1)
  expect(ancestorPath(anchorRed[0])).toBe('media (min-width: 1px) < layer')
  expect(nearestLayer(anchorRed[0])).toBe(nearestLayer(blueDecls[0]))
  const anchorGreen = declsFor(colorDecls, ':is(.a[data-v-test]) .anchor[data-v-test] .widget', 'green')
  expect(anchorGreen).toHaveLength(1)
  expect(ancestorPath(anchorGreen[0])).toBe('media (min-width: 1px) < layer')
  expect(nearestLayer(anchorGreen[0])).toBe(nearestLayer(blueDecls[0]))
  // Round 21 / R21-2 (4823970953): the anchor checks above pin the
  // anchor declarations' layer and condition but not their ORDER
  // against the ordinary blue — moving the anchor-green fragment
  // before the ordinary blue kept the same specificity, layer and
  // condition and passed. Require anchorRed < ordinaryBlue <
  // anchorGreen in source order (same specificity, same layer, same
  // condition, so source order decides the winner on the widget —
  // verified in Chromium). Only the ordinary pair's blue is the
  // ordinary blue; the deep pair's blue sits after the anchor green.
  if (partSelector === ':is(.a[data-v-test]) .leaf.leaf[data-v-test]') {
    expect(colorDecls.indexOf(anchorRed[0])).toBeLessThan(
      colorDecls.indexOf(blueDecls[0]),
    )
    expect(colorDecls.indexOf(blueDecls[0])).toBeLessThan(
      colorDecls.indexOf(anchorGreen[0]),
    )
  }
  // Round 21 / R21-1 (4823970957): the hoisted red rule was
  // count-only — wrapping it in `@media` or moving it out of the
  // shared layer kept selector + count and passed. Like the anchor
  // lookups above, pin its layer-only placement: directly inside
  // the shared layer, with no condition wrapper.
  const hoistedRed = declsFor(colorDecls, ':is(:is(.a[data-v-test], .b[data-v-test] .c), :is(.a[data-v-test], .b[data-v-test] .c))', 'red')
  expect(hoistedRed).toHaveLength(1)
  expect(ancestorPath(hoistedRed[0])).toBe('layer')
  expect(nearestLayer(hoistedRed[0])).toBe(nearestLayer(blueDecls[0]))
  const colorCounts: Record<string, number> = {}
  root.walkDecls('color', decl => {
    colorCounts[decl.value] = (colorCounts[decl.value] ?? 0) + 1
  })
  expect(colorCounts).toEqual({ red: 4, blue: 2, green: 3 })
  }
})

test('fix #15205 (round 13 #16588): a nested conditional wrapper splits at the extracted child', () => {
  // M2 (4819850329): in `.a, .b :deep(.c) { @layer { :is(&, &)
  // { color: red } .leaf.leaf, .anchor :deep(.widget) { @media
  // (min-width: 1px) { @supports (display: grid) { color: red;
  // :is(&, &) { color: blue } color: green } } } } }` the
  // round-12 split only looked at a wrapper's DIRECT children, so
  // the `@supports` nested inside `@media` was one child with one
  // stamp and never split — red and green were emitted before the
  // extracted blue, and the leaf came out blue although green is
  // last in source (verified in Chromium). The split now recurses:
  // the inner wrapper splits first, then the outer condition is
  // cloned per run too, so every fragment keeps every enclosing
  // condition. The inverse nesting (`@supports` outside `@media`)
  // has the same cause and the same fix.
  for (const [outer, inner] of [
    ['@media (min-width: 1px)', '@supports (display: grid)'],
    ['@supports (display: grid)', '@media (min-width: 1px)'],
  ] as const) {
    const result = compileScoped(
      `.a, .b :deep(.c) { @layer { :is(&, &) { color: red } .leaf.leaf, .anchor :deep(.widget) { ${outer} { ${inner} { color: red; :is(&, &) { color: blue } color: green } } } } }`,
    )
    const redOrdinary =
      `:is(.a[data-v-test]) .leaf.leaf[data-v-test] {\n${outer} {\n${inner} { color: red`
    const blueOrdinary =
      `${outer} {\n${inner} {\n:is(:is(:is(.a[data-v-test]) .leaf.leaf[data-v-test], :is(.a[data-v-test]) .anchor[data-v-test] .widget), :is(:is(.a[data-v-test]) .leaf.leaf[data-v-test], :is(.a[data-v-test]) .anchor[data-v-test] .widget)) { color: blue`
    const greenOrdinary =
      `:is(.a[data-v-test]) .leaf.leaf[data-v-test] {\n${outer} {\n${inner} { color: green`
    const redDeep =
      `:is(.b[data-v-test] .c) .leaf.leaf, :is(.b[data-v-test] .c) .anchor .widget {\n${outer} {\n${inner} { color: red`
    const blueDeep =
      `${outer} {\n${inner} {\n:is(:is(:is(.b[data-v-test] .c) .leaf.leaf, :is(.b[data-v-test] .c) .anchor .widget), :is(:is(.b[data-v-test] .c) .leaf.leaf, :is(.b[data-v-test] .c) .anchor .widget)) { color: blue`
    const greenDeep =
      `:is(.b[data-v-test] .c) .leaf.leaf, :is(.b[data-v-test] .c) .anchor .widget {\n${outer} {\n${inner} { color: green`
    // Require each rule first (round 9 / m2): without this, an
    // indexOf of -1 would make the order assertion vacuous.
    for (const text of [
      redOrdinary,
      blueOrdinary,
      greenOrdinary,
      redDeep,
      blueDeep,
      greenDeep,
    ]) {
      expect(result).toMatch(text)
    }
    expect(result.indexOf(redOrdinary)).toBeLessThan(
      result.indexOf(blueOrdinary),
    )
    expect(result.indexOf(blueOrdinary)).toBeLessThan(
      result.indexOf(greenOrdinary),
    )
    expect(result.indexOf(redDeep)).toBeLessThan(result.indexOf(blueDeep))
    expect(result.indexOf(blueDeep)).toBeLessThan(
      result.indexOf(greenDeep),
    )
    // Round 16 / R16-7 (4821398691): as in the round-12 M4 test —
    // the parse assertions used to read the layer and conditions
    // off the containing RULE, never the declaration's own ancestor
    // path, so a duplicated red passed although the stray copy
    // applies when its condition is false. Look the declarations
    // up directly and assert the FULL ancestor path of EVERY
    // matching declaration, for red, green and blue alike, for
    // both nestings.
    const root = postcss.parse(result)
    // Full ancestor path of a declaration, innermost first:
    // e.g. 'supports (display: grid) < media (min-width: 1px)
    // < layer'.
    const ancestorPath = (node: any): string => {
      const parts: string[] = []
      let p = node.parent
      while (p) {
        if (p.type === 'atrule') {
          const name = (p as AtRule).name.toLowerCase()
          if (name === 'layer' && !(p as AtRule).params) {
            parts.push('layer')
          } else if (name === 'media' || name === 'supports') {
            parts.push(`${name} ${(p as AtRule).params}`)
          }
        }
        p = p.parent
      }
      return parts.join(' < ')
    }
    const colorDecls: Declaration[] = []
    root.walkDecls('color', decl => {
      colorDecls.push(decl)
    })
    // The full path every declaration in this nesting must have:
    // inner condition, then outer condition, then the layer.
    const expectedPath = `${inner.slice(1)} < ${outer.slice(1)} < layer`
    // Round 20 / R20-n2: hoisted to the wrapper loop — the
    // anchor assertions below the fragment loop need it, and the
    // fragment loop's own copy is deleted.
    const nearestLayer = (node: any): AtRule | undefined => {
      let p = node.parent
      while (p) {
        if (
          p.type === 'atrule' &&
          (p as AtRule).name === 'layer' &&
          !(p as AtRule).params
        )
          return p as AtRule
        p = p.parent
      }
      return undefined
    }
    // Round 20 / R20-n2: the layer shared by both fragment pairs,
    // captured from the first pair's blue — the anchor assertions
    // below the fragment loop check against it.
    let sharedLayer: AtRule | undefined
    // Round 21 / R21-2 (4823970953): the ordinary pair's blue,
    // captured the same way — the anchor assertions below the
    // fragment loop check the anchor order against it.
    let ordinaryBlue: Declaration | undefined
    for (const [partSelector, blueSelector] of [
      [
        ':is(.a[data-v-test]) .leaf.leaf[data-v-test]',
        ':is(:is(:is(.a[data-v-test]) .leaf.leaf[data-v-test], :is(.a[data-v-test]) .anchor[data-v-test] .widget), :is(:is(.a[data-v-test]) .leaf.leaf[data-v-test], :is(.a[data-v-test]) .anchor[data-v-test] .widget))',
      ],
      [
        ':is(.b[data-v-test] .c) .leaf.leaf, :is(.b[data-v-test] .c) .anchor .widget',
        ':is(:is(:is(.b[data-v-test] .c) .leaf.leaf, :is(.b[data-v-test] .c) .anchor .widget), :is(:is(.b[data-v-test] .c) .leaf.leaf, :is(.b[data-v-test] .c) .anchor .widget))',
      ],
    ] as const) {
      // The hoisted blue rule holds exactly one blue declaration.
      const blueDecls = declsFor(colorDecls, blueSelector, 'blue')
      expect(blueDecls).toHaveLength(1)
      expect(ancestorPath(blueDecls[0])).toBe(expectedPath)
      // Round 15 / m1: check BOTH fragments against blue — the red
      // one as well as the green one.
      const byColor: Partial<Record<'red' | 'green', Declaration[]>> =
        {}
      for (const color of ['red', 'green'] as const) {
        const parts = declsFor(colorDecls, partSelector, color)
        expect(parts).toHaveLength(1)
        expect(ancestorPath(parts[0])).toBe(expectedPath)
        byColor[color] = parts
      }
    // Round 19 / n1: the same nodes the loop checked above are
    // re-asserted here through the one lookup — the selector,
    // condition and layer checks cannot select different declarations.
    expect(declsFor(colorDecls, partSelector, 'red')).toHaveLength(1)
    expect(declsFor(colorDecls, partSelector, 'green')).toHaveLength(1)
    expect(declsFor(colorDecls, blueSelector, 'blue')).toHaveLength(1)
      // Round 17 / F8 (4821818249): the ancestor-path STRING above
      // cannot tell two different anonymous layer nodes apart — a
      // green fragment moved into a NEW sibling `@layer` at the
      // same position keeps the same path string. Assert the red,
      // blue and green declarations share the SAME layer node
      // (object identity).
      expect(nearestLayer(byColor.red![0])).toBeDefined()
      expect(nearestLayer(byColor.red![0])).toBe(
        nearestLayer(blueDecls[0]),
      )
      expect(nearestLayer(byColor.green![0])).toBe(
        nearestLayer(blueDecls[0]),
      )
      // Round 20 / R20-n2: both fragment pairs must sit in the
      // same layer node — remember the first pair's layer so the
      // anchor assertions below the loop can check against it.
      const layer = nearestLayer(blueDecls[0])
      if (sharedLayer === undefined) sharedLayer = layer
      else expect(layer).toBe(sharedLayer)
      // Round 21 / R21-2 (4823970953): remember the ordinary pair's
      // blue the same way — the anchor assertions below the loop
      // check the anchor order against it.
      if (
        partSelector === ':is(.a[data-v-test]) .leaf.leaf[data-v-test]'
      ) {
        ordinaryBlue = blueDecls[0]
      }
    }
    // Round 18 / m4 (4822488554): the remaining expected
    // declarations — the anchor-ordinary rules and the hoisted red
    // rule are not covered by the loop above — also through the same
    // lookup, plus the total color count per value (a stray
    // duplicated declaration changes the count).
    // Round 20 / R20-n2: the anchor-ordinary lookups were
    // count-only — hoisting the anchor red/green out of the
    // wrapper kept selector + count and passed. Require the same
    // ancestor path and the same shared layer node as the other
    // lookups in this fixture.
    expect(sharedLayer).toBeDefined()
    const anchorRed = declsFor(colorDecls, ':is(.a[data-v-test]) .anchor[data-v-test] .widget', 'red')
    expect(anchorRed).toHaveLength(1)
    expect(ancestorPath(anchorRed[0])).toBe(expectedPath)
    expect(nearestLayer(anchorRed[0])).toBe(sharedLayer)
    const anchorGreen = declsFor(colorDecls, ':is(.a[data-v-test]) .anchor[data-v-test] .widget', 'green')
    expect(anchorGreen).toHaveLength(1)
    expect(ancestorPath(anchorGreen[0])).toBe(expectedPath)
    expect(nearestLayer(anchorGreen[0])).toBe(sharedLayer)
    // Round 21 / R21-2 (4823970953): the anchor checks above pin the
    // anchor declarations' layer and condition but not their ORDER
    // against the ordinary blue — moving the anchor-green fragment
    // before the ordinary blue kept the same specificity, layer and
    // condition and passed. Require anchorRed < ordinaryBlue <
    // anchorGreen in source order (same specificity, same layer, same
    // condition, so source order decides the winner on the widget —
    // verified in Chromium).
    expect(ordinaryBlue).toBeDefined()
    expect(colorDecls.indexOf(anchorRed[0])).toBeLessThan(
      colorDecls.indexOf(ordinaryBlue!),
    )
    expect(colorDecls.indexOf(ordinaryBlue!)).toBeLessThan(
      colorDecls.indexOf(anchorGreen[0]),
    )
    // Round 21 / R21-1 (4823970957): the hoisted red rule was
    // count-only — wrapping it in `@media` or moving it out of the
    // shared layer kept selector + count and passed. Like the anchor
    // lookups above, pin its layer-only placement: directly inside
    // the shared layer, with no condition wrapper.
    const hoistedRed = declsFor(colorDecls, ':is(:is(.a[data-v-test], .b[data-v-test] .c), :is(.a[data-v-test], .b[data-v-test] .c))', 'red')
    expect(hoistedRed).toHaveLength(1)
    expect(ancestorPath(hoistedRed[0])).toBe('layer')
    expect(nearestLayer(hoistedRed[0])).toBe(sharedLayer)
    const colorCounts: Record<string, number> = {}
    root.walkDecls('color', decl => {
      colorCounts[decl.value] = (colorCounts[decl.value] ?? 0) + 1
    })
    expect(colorCounts).toEqual({ red: 4, blue: 2, green: 3 })
  }
})

test('fix #15205 (round 13 #16588): an uppercase @MEDIA wrapper still splits at the extracted child', () => {
  // m4 (4819850334): the same fixture as the round-12 M4 test,
  // but with `@MEDIA` in capitals. CSS at-rule names are
  // case-insensitive, so `@MEDIA` applies like `@media` — but the
  // split loop compared the authored name verbatim against the
  // lowercase allowlist, so the wrapper was never split and green
  // was emitted before the extracted blue (verified in Chromium).
  // The name is lowercased before the allowlist check now, and the
  // authored case is preserved in the output.
  const result = compileScoped(
    `.a, .b :deep(.c) { @layer { :is(&, &) { color: red } .leaf.leaf, .anchor :deep(.widget) { @MEDIA (min-width: 1px) { color: red; :is(&, &) { color: blue } color: green } } } }`,
  )
  const redOrdinary =
    ':is(.a[data-v-test]) .leaf.leaf[data-v-test] {\n@MEDIA (min-width: 1px) { color: red'
  const blueOrdinary =
    '@MEDIA (min-width: 1px) {\n:is(:is(:is(.a[data-v-test]) .leaf.leaf[data-v-test], :is(.a[data-v-test]) .anchor[data-v-test] .widget), :is(:is(.a[data-v-test]) .leaf.leaf[data-v-test], :is(.a[data-v-test]) .anchor[data-v-test] .widget)) { color: blue'
  const greenOrdinary =
    ':is(.a[data-v-test]) .leaf.leaf[data-v-test] {\n@MEDIA (min-width: 1px) { color: green'
  const redDeep =
    ':is(.b[data-v-test] .c) .leaf.leaf, :is(.b[data-v-test] .c) .anchor .widget {\n@MEDIA (min-width: 1px) { color: red'
  const blueDeep =
    '@MEDIA (min-width: 1px) {\n:is(:is(:is(.b[data-v-test] .c) .leaf.leaf, :is(.b[data-v-test] .c) .anchor .widget), :is(:is(.b[data-v-test] .c) .leaf.leaf, :is(.b[data-v-test] .c) .anchor .widget)) { color: blue'
  const greenDeep =
    ':is(.b[data-v-test] .c) .leaf.leaf, :is(.b[data-v-test] .c) .anchor .widget {\n@MEDIA (min-width: 1px) { color: green'
  // Require each rule first (round 9 / m2): without this, an
  // indexOf of -1 would make the order assertion vacuous.
  for (const text of [
    redOrdinary,
    blueOrdinary,
    greenOrdinary,
    redDeep,
    blueDeep,
    greenDeep,
  ]) {
    expect(result).toMatch(text)
  }
  expect(result.indexOf(redOrdinary)).toBeLessThan(
    result.indexOf(blueOrdinary),
  )
  expect(result.indexOf(blueOrdinary)).toBeLessThan(
    result.indexOf(greenOrdinary),
  )
  expect(result.indexOf(redDeep)).toBeLessThan(result.indexOf(blueDeep))
  expect(result.indexOf(blueDeep)).toBeLessThan(
    result.indexOf(greenDeep),
  )
  // Round 16 / R16-7 (4821398691): this test had no parse
  // assertions at all — only snippets and order — so a red
  // duplicated inside AND outside its `@MEDIA` would pass it
  // although the stray copy applies when the query is false.
  // Look the declarations up directly and assert the FULL
  // ancestor path (layer + media, names lowercased) of EVERY
  // matching declaration, for red, green and blue alike.
  const root = postcss.parse(result)
  const ancestorPath = (node: any): string => {
    const parts: string[] = []
    let p = node.parent
    while (p) {
      if (p.type === 'atrule') {
        const name = (p as AtRule).name.toLowerCase()
        if (name === 'layer' && !(p as AtRule).params) {
          parts.push('layer')
        } else if (name === 'media' || name === 'supports') {
          parts.push(`${name} ${(p as AtRule).params}`)
        }
      }
      p = p.parent
    }
    return parts.join(' < ')
  }
  const colorDecls: Declaration[] = []
  root.walkDecls('color', decl => {
    colorDecls.push(decl)
  })
  for (const [partSelector, blueSelector] of [
    [
      ':is(.a[data-v-test]) .leaf.leaf[data-v-test]',
      ':is(:is(:is(.a[data-v-test]) .leaf.leaf[data-v-test], :is(.a[data-v-test]) .anchor[data-v-test] .widget), :is(:is(.a[data-v-test]) .leaf.leaf[data-v-test], :is(.a[data-v-test]) .anchor[data-v-test] .widget))',
    ],
    [
      ':is(.b[data-v-test] .c) .leaf.leaf, :is(.b[data-v-test] .c) .anchor .widget',
      ':is(:is(:is(.b[data-v-test] .c) .leaf.leaf, :is(.b[data-v-test] .c) .anchor .widget), :is(:is(.b[data-v-test] .c) .leaf.leaf, :is(.b[data-v-test] .c) .anchor .widget))',
    ],
  ] as const) {
    const blueDecls = declsFor(colorDecls, blueSelector, 'blue')
    expect(blueDecls).toHaveLength(1)
    expect(ancestorPath(blueDecls[0])).toBe('media (min-width: 1px) < layer')
    const byColor: Partial<Record<'red' | 'green', Declaration[]>> = {}
    for (const color of ['red', 'green'] as const) {
      const parts = declsFor(colorDecls, partSelector, color)
      expect(parts).toHaveLength(1)
      expect(ancestorPath(parts[0])).toBe('media (min-width: 1px) < layer')
      byColor[color] = parts
    }
  // Round 19 / n1: the same nodes the loop checked above are
  // re-asserted here through the one lookup — the selector,
  // condition and layer checks cannot select different declarations.
  expect(declsFor(colorDecls, partSelector, 'red')).toHaveLength(1)
  expect(declsFor(colorDecls, partSelector, 'green')).toHaveLength(1)
  expect(declsFor(colorDecls, blueSelector, 'blue')).toHaveLength(1)
    // Round 17 / F8 (4821818249): the ancestor-path STRING above
    // cannot tell two different anonymous layer nodes apart — a
    // green fragment moved into a NEW sibling `@layer` at the same
    // position keeps the same path string. Assert the red, blue
    // and green declarations share the SAME layer node (object
    // identity).
    const nearestLayer = (node: any): AtRule | undefined => {
      let p = node.parent
      while (p) {
        if (
          p.type === 'atrule' &&
          (p as AtRule).name === 'layer' &&
          !(p as AtRule).params
        )
          return p as AtRule
        p = p.parent
      }
      return undefined
    }
    expect(nearestLayer(byColor.red![0])).toBeDefined()
    expect(nearestLayer(byColor.red![0])).toBe(
      nearestLayer(blueDecls[0]),
    )
    expect(nearestLayer(byColor.green![0])).toBe(
      nearestLayer(blueDecls[0]),
    )
  // Round 18 / m4 (4822488554): the remaining expected
  // declarations — the anchor-ordinary rules and the hoisted red
  // rule are not covered by the loop above — also through the same
  // lookup, plus the total color count per value (a stray
  // duplicated declaration changes the count).
  // Round 20 / R20-n2: the anchor-ordinary lookups were
  // count-only — hoisting the anchor red/green out of `@media`
  // kept selector + count and passed. Like the other lookups in
  // this fixture, require the same ancestor path and the same
  // layer node as the fragment's blue.
  const anchorRed = declsFor(colorDecls, ':is(.a[data-v-test]) .anchor[data-v-test] .widget', 'red')
  expect(anchorRed).toHaveLength(1)
  expect(ancestorPath(anchorRed[0])).toBe('media (min-width: 1px) < layer')
  expect(nearestLayer(anchorRed[0])).toBe(nearestLayer(blueDecls[0]))
  const anchorGreen = declsFor(colorDecls, ':is(.a[data-v-test]) .anchor[data-v-test] .widget', 'green')
  expect(anchorGreen).toHaveLength(1)
  expect(ancestorPath(anchorGreen[0])).toBe('media (min-width: 1px) < layer')
  expect(nearestLayer(anchorGreen[0])).toBe(nearestLayer(blueDecls[0]))
  // Round 21 / R21-2 (4823970953): the anchor checks above pin the
  // anchor declarations' layer and condition but not their ORDER
  // against the ordinary blue — moving the anchor-green fragment
  // before the ordinary blue kept the same specificity, layer and
  // condition and passed. Require anchorRed < ordinaryBlue <
  // anchorGreen in source order (same specificity, same layer, same
  // condition, so source order decides the winner on the widget —
  // verified in Chromium). Only the ordinary pair's blue is the
  // ordinary blue; the deep pair's blue sits after the anchor green.
  if (partSelector === ':is(.a[data-v-test]) .leaf.leaf[data-v-test]') {
    expect(colorDecls.indexOf(anchorRed[0])).toBeLessThan(
      colorDecls.indexOf(blueDecls[0]),
    )
    expect(colorDecls.indexOf(blueDecls[0])).toBeLessThan(
      colorDecls.indexOf(anchorGreen[0]),
    )
  }
  // Round 21 / R21-1 (4823970957): the hoisted red rule was
  // count-only — wrapping it in `@media` or moving it out of the
  // shared layer kept selector + count and passed. Like the anchor
  // lookups above, pin its layer-only placement: directly inside
  // the shared layer, with no condition wrapper.
  const hoistedRed = declsFor(colorDecls, ':is(:is(.a[data-v-test], .b[data-v-test] .c), :is(.a[data-v-test], .b[data-v-test] .c))', 'red')
  expect(hoistedRed).toHaveLength(1)
  expect(ancestorPath(hoistedRed[0])).toBe('layer')
  expect(nearestLayer(hoistedRed[0])).toBe(nearestLayer(blueDecls[0]))
  const colorCounts: Record<string, number> = {}
  root.walkDecls('color', decl => {
    colorCounts[decl.value] = (colorCounts[decl.value] ?? 0) + 1
  })
  expect(colorCounts).toEqual({ red: 4, blue: 2, green: 3 })
  }
})

test('fix #15205 (round 11 #16588): a mixed @layer with siblings outside it still splits per side', () => {
  // M1 fallback (documented residual, NOT a fix): the layer hoist
  // only applies when the mixed `@layer` is the rule's only
  // non-comment child. Here a direct declaration (`color: green`)
  // sits outside the layer, so wrapping both split copies in the
  // layer would wrongly pull it inside — the partition falls back to
  // cloning the layer per side, and the below-max copy still emits
  // two anonymous layers. This test pins that fallback so a future
  // change to the guard is a deliberate decision, not an accident.
  const result = compileScoped(
    `.a, .b :deep(.c) { @layer { :is(&, &) { color: red } #leaf, .anchor :deep(.widget) { color: green; @layer { color: red !important; &.widget { color: blue !important } } } } }`,
  )
  // The direct declaration stays OUTSIDE the inner layer in both
  // copies, and the below-max copy still has the layer cloned per
  // side (red layer, then a second layer for the blue nested rule).
  expect(result).toMatch(
    ':is(.a[data-v-test]) .anchor[data-v-test] .widget { color: green;\n@layer { color: red !important',
  )
  expect(result).toMatch(
    ':is(:is(.a[data-v-test]) .anchor[data-v-test] .widget, :is(.a[data-v-test]) #leaf[data-v-test]:not(*)) {\n@layer {\n&.widget { color: blue !important',
  )
})

test('fix #15205 (round 10 #16588): pseudo-element alternatives stay out of the anchor :is()', () => {
  // m2: in `.a, .b :deep(.c) { @layer { :is(&, &) { color: red }
  // .leaf::before, #anchor :deep(.widget) { content: "x"; > span {
  // color: blue } } } }` the retained copies were anchored with
  // `:is(<list>, <max>:not(*))`, moving `::before` INSIDE `:is()`
  // — a pseudo-element is not valid there, so the forgiving
  // selector list dropped that branch and `.leaf::before` never got
  // its `content` (verified in Chromium: `none` instead of `"x"`).
  // Pseudo-element alternatives are now emitted as separate
  // top-level alternatives, outside the anchor `:is()`.
  const result = compileScoped(
    `.a, .b :deep(.c) { @layer { :is(&, &) { color: red } .leaf::before, #anchor :deep(.widget) { content: "x"; > span { color: blue } } } }`,
  )
  // Ordinary copy: declarations stay plain (round 10 / M3) and the
  // nested copy's `::before` is bare, not wrapped in `:is()`.
  expect(result).toMatch(
    ':is(.a[data-v-test]) .leaf[data-v-test]::before { content: "x"',
  )
  expect(result).toMatch(
    ':is(.a[data-v-test]) .leaf[data-v-test]::before {\n> span[data-v-test] { color: blue',
  )
  // Deep copy: the `::before` alternative is its own rule, outside
  // any `:is()`; the `#anchor` alternative keeps the anchor.
  expect(result).toMatch(
    ':is(.b[data-v-test] .c) .leaf::before { content: "x";',
  )
  // Round 11 / m1 (4819132075): the deep copy's direct declaration
  // used to be pinned under the anchored selector here — but the
  // round-10 M3 principle is that declarations stay plain and only
  // nested rules take the anchor, so this test no longer pins the
  // declaration's selector (the deep copy still rides it under the
  // anchor today; moving it to plain is a compiler change, not done
  // here — see the fix report). What IS pinned is the nested rule,
  // which legitimately needs the anchor, plus the declaration count:
  // `content: "x"` must appear once per copy (ordinary ::before,
  // ordinary #anchor, deep ::before, deep #anchor).
  expect(result).toMatch(
    /:is\(:is\(\.b\[data-v-test\] \.c\) #anchor \.widget,:is\(\.b\[data-v-test\] \.c\) #anchor\[data-v-test\] \.widget:not\(\*\)\) \{[^}]*> span \{ color: blue/,
  )
  expect(result.match(/content: "x"/g)?.length).toBe(4)
  // Neither copy wraps `::before` in the anchor `:is()` any more.
  expect(result).not.toMatch(
    ':is(:is(.a[data-v-test]) .leaf[data-v-test]::before, :is(.a[data-v-test]) #anchor',
  )
  expect(result).not.toMatch(
    ':is(:is(.b[data-v-test] .c) .leaf::before, :is(.b[data-v-test] .c) #anchor',
  )
})

test('fix #15205 (round 8 #16588): only single-compound tails group in the ancestor fold', () => {
  // F2 (4817778682): in `.seed { & > .x .a, & > .y .b { ... } }` the
  // fold factored the branches into `& > :is(.x .a, .y .b)`, so `>`
  // tested `.a` / `.b` instead of `.x` / `.y` — a false negative
  // for scoped `.a` siblings inside an `.x` child of `.seed`, and a
  // false positive for `.seed.x` with direct `.a` children. A tail
  // with a top-level combinator is multi-compound and no longer
  // groups: each branch keeps its own `>` to its own first
  // compound, and the scope id lands on the subject `.a` / `.b`.
  // Single-compound tails (`& > .a, & > .b`) still group — see the
  // round-7 M7 test.
  const result = compileScoped(
    `.seed { & > .x .a, & > .y .b { &, :deep(.c) { & + & { color: red } } } }`,
  )
  expect(result).toMatch(
    ':is(.seed > .x .a[data-v-test], .seed > .y .b[data-v-test])',
  )
  expect(result).not.toMatch('.seed > :is(.x .a, .y .b)')
})

test('fix #15205 (round 8 #16588): a grouped subject keeps the scope ID inside the group', () => {
  // F3 (4817778689): in `.seed { & > .a, & > .b { &, :deep(.c)
  // { & + & {...} } } }` the fold passes `.seed > :is(.a, .b)` to
  // the standalone rewrite, and the target selection kept the
  // earlier plain `.seed` node — the id moved from `.a` / `.b` to
  // `.seed`, so adjacent scoped children of an unscoped `.seed`
  // lost the style. This is the round-7 M6 shape returning through
  // the fold: when the subject group follows a combinator it is
  // now the injection target, so the id lands inside the group.
  const result = compileScoped(
    `.seed { & > .a, & > .b { &, :deep(.c) { & + & { color: red } } } }`,
  )
  expect(result).toMatch(
    '.seed > :is(.a[data-v-test], .b[data-v-test])',
  )
  expect(result).toMatch(
    '.seed > :is(.a[data-v-test], .b[data-v-test]) .c',
  )
  expect(result).not.toMatch('.seed[data-v-test] > :is(.a, .b)')
  // Control: a pseudo in the SAME compound (`.a:is(.b, .c)`, no
  // combinator between) still keeps the id on the plain node.
  const control = compileScoped(`.a:is(.b, .c) { color: red }`)
  expect(control).toMatch('.a[data-v-test]:is(.b, .c)')
})

test('fix #15205 (round 8 #16588): the expansion limit only applies when a rule needs hoisting', () => {
  // F4 (4817778692): an `@scope (.zone)` block whose child has no
  // `&` and stays nested was rejected wholesale because
  // `enclosingRuleChain` folded the 12 ungroupable ancestor levels
  // above `@scope` eagerly to resolve the scope base — the fold
  // tripped the 500000-character backstop even though no rule needed
  // the expanded selector. The scope base now resolves lazily, so
  // the block compiles and the ancestors stay nested verbatim.
  const nest = (n: number): string => {
    if (n === 0)
      return `@scope (.zone) { .a, .b :deep(.c) { > span { color: red } } }`
    const s = String(n).padStart(2, '0')
    return `& + .l${s}a, & + & { ${nest(n - 1)} }`
  }
  const result = compileScoped(`.seed { ${nest(12)} }`)
  expect(result).toMatch('@scope (.zone)')
  expect(result).toMatch('> span[data-v-test]')
  expect(result).toMatch('> span { color: red')
  expect(result).not.toMatch('expansion exceeded')
  // Control: the original multi-`&` limit case still fails loudly —
  // there the leaf rule DOES need the expanded selector.
  const nestLimit = (n: number): string => {
    if (n === 0) return `&, :deep(.c) { & + & { color: red } }`
    const s = String(n).padStart(2, '0')
    return `& + .l${s}a, & + & { ${nestLimit(n - 1)} }`
  }
  const res = compileStyle({
    source: `.seed { ${nestLimit(12)} }`,
    filename: 'test.css',
    id: 'data-v-test',
    scoped: true,
  })
  expect(res.code).toBe('')
  expect(res.errors).toHaveLength(1)
  expect(res.errors[0].message).toMatch(
    /scoped CSS nesting expansion exceeded 500000 characters/,
  )
})

test('fix #15205 (round 7 #16588): a retained rule keeps its deep boundary across the @layer conversion', () => {
  // M2 (4817363546): in `.a, .b :deep(.c) { @layer { :is(&, &)
  // { color: red } .leaf :deep(.widget) { > span {...} } } }` the
  // retained `.leaf :deep(.widget)` rule is converted with its
  // selector resolved against the clone's branches, and the
  // standalone rewrite stripped `:deep()` — `processRule` then saw
  // no boundary and scoped `> span`, although the span lives inside
  // the deep `.widget` (a child component). The boundary is now
  // recorded on the rule and honoured when computing `__deep`, so
  // the span stays unscoped while `.leaf` keeps its id.
  const result = compileScoped(
    `.a, .b :deep(.c) { @layer { :is(&, &) { color: red } .leaf :deep(.widget) { > span { color: blue } } } }`,
  )
  expect(result).toMatch(
    ':is(.a[data-v-test]) .leaf[data-v-test] .widget',
  )
  expect(result).toMatch(':is(.b[data-v-test] .c) .leaf .widget')
  expect(result).not.toMatch('span[data-v-test]')
  // Control: a retained rule with NO deep boundary still scopes its
  // nested span in the ordinary copy.
  const control = compileScoped(
    `.a, .b :deep(.c) { @layer { :is(&, &) { color: red } .leaf { > span { color: blue } } } }`,
  )
  expect(control).toMatch(':is(.a[data-v-test]) .leaf[data-v-test]')
  expect(control).toMatch('> span[data-v-test]')
})

test('fix #15205 (round 8 #16588): a retained rule splits per deep boundary', () => {
  // F5 (4817778702): in `.a, .b :deep(.c) { @layer { :is(&, &)
  // { color: red } .leaf, .anchor :deep(.widget) { > span {...} } } }`
  // the retained list mixes an ordinary alternative (`.leaf`) with a
  // deep one (`.anchor :deep(.widget)`). The whole list was marked
  // `__retainedDeep`, so the nested `> span` stayed unscoped under
  // `.leaf` as well — a span from a child component under an
  // in-component `.leaf` took the blue. The list now splits per deep
  // boundary before `:deep()` is stripped: the `.leaf` copy scopes
  // its span, the `.widget` copy leaves it unscoped, both in the
  // same source layer. The deep clone (`.b :deep(.c)`) is unchanged:
  // its span stays unscoped under both alternatives.
  const result = compileScoped(
    `.a, .b :deep(.c) { @layer { :is(&, &) { color: red } .leaf, .anchor :deep(.widget) { > span { color: blue } } } }`,
  )
  expect(result).toMatch(
    ':is(:is(.a[data-v-test]) .leaf[data-v-test], :is(.a[data-v-test]) .anchor[data-v-test] .widget:not(*)) {',
  )
  expect(result).toMatch(
    ':is(:is(.a[data-v-test]) .leaf[data-v-test], :is(.a[data-v-test]) .anchor[data-v-test] .widget:not(*)) {\n> span[data-v-test]',
  )
  expect(result).toMatch(
    ':is(.a[data-v-test]) .anchor[data-v-test] .widget {\n> span {',
  )
  expect(result).toMatch(
    ':is(:is(.b[data-v-test] .c) .leaf, :is(.b[data-v-test] .c) .anchor[data-v-test] .widget:not(*)) {\n> span {',
  )
  // Deep `.b` copy: anchored in one rule (round 9 / m1) — the
  // `:not(*)` branch never matches, the nested span stays unscoped.
  expect(result).toMatch(
    ':is(.b[data-v-test] .c) .anchor[data-v-test] .widget:not(*)',
  )
  expect(result).toMatch('.widget:not(*)) {\n> span {')
  expect(result).not.toMatch(
    ':is(:is(.b[data-v-test] .c) .anchor .widget) {',
  )
  expect((result.match(/@layer\s*\{/g) || [])).toHaveLength(1)
  // Control: deep alternative first — source order is preserved.
  const reversed = compileScoped(
    `.a, .b :deep(.c) { @layer { :is(&, &) { color: red } .anchor :deep(.widget), .leaf { > span { color: blue } } } }`,
  )
  // Round 9 / m2 (#16588): the order assertion below is vacuous
  // without this — a compiler dropping the deep rule entirely
  // leaves `indexOf(...)` at -1, and `-1 < <anything>` is true,
  // so the test would still pass. Require the deep rule (with its
  // unscoped `> span`) first, then compare positions.
  expect(reversed).toMatch(
    ':is(.a[data-v-test]) .anchor[data-v-test] .widget {\n> span {',
  )
  expect(
    reversed.indexOf('.anchor[data-v-test] .widget'),
  ).toBeLessThan(reversed.indexOf('.leaf[data-v-test],'))
  expect(reversed).toMatch(
    ':is(:is(.a[data-v-test]) .leaf[data-v-test], :is(.a[data-v-test]) .anchor[data-v-test] .widget:not(*)) {\n> span[data-v-test]',
  )
})

test('fix #15205 (round 9 #16588): multi-& children expand before the retained split', () => {
  // M1: in `.a, .b :deep(.c) { @layer { :is(&, &) { color: red }
  // .leaf, .anchor :deep(.widget) { & + & { > span {...} } } } }`
  // the retained rule split per deep boundary BEFORE its nested
  // `& + &` expanded, so each copy's `& + &` only resolved against
  // that copy — the cross pair (`.leaf` + `.anchor .widget`) matched
  // in no copy. The child now expands against the FULL retained list
  // first and is hoisted alongside the copies, partitioned per
  // subject branch so the ordinary copy's span stays scoped and the
  // deep copy's stays unscoped.
  const result = compileScoped(
    `.a, .b :deep(.c) { @layer { :is(&, &) { color: red } .leaf, .anchor :deep(.widget) { & + & { > span { color: red } } } } }`,
  )
  expect(result).toMatch(
    ':is(:is(.a[data-v-test]) .leaf[data-v-test], :is(.a[data-v-test]) .anchor[data-v-test] .widget) + :is(:is(.a[data-v-test]) .leaf[data-v-test]) {\n> span[data-v-test]',
  )
  expect(result).toMatch(
    ':is(:is(.a[data-v-test]) .leaf[data-v-test], :is(.a[data-v-test]) .anchor[data-v-test] .widget) + :is(:is(.a[data-v-test]) .anchor[data-v-test] .widget) {\n> span {',
  )
  expect(result).not.toMatch(
    ':is(.a[data-v-test]) .leaf[data-v-test] {\n& + &',
  )
  expect(result).not.toMatch(
    ':is(.a[data-v-test]) .anchor[data-v-test] .widget {\n& + &',
  )
  expect((result.match(/@layer\s*\{/g) || [])).toHaveLength(1)
  // Control: a retained rule with declarations keeps its copies —
  // only a copy left completely empty by the hoist is dropped.
  const control = compileScoped(
    `.a, .b :deep(.c) { @layer { :is(&, &) { color: red } .leaf, .anchor :deep(.widget) { color: blue; & + & { > span { color: red } } } } }`,
  )
  // Round 10 / M3 (4818761390): after the hoist the copy holds only
  // declarations, so it keeps no anchor — the round-9 expectation
  // below used to carry `:not(*)`; the copies are now plain
  // per-branch rules at their own specificity, which is exactly
  // what the control asserts (copies kept, `color: blue` present).
  expect(control).toMatch(
    ':is(.a[data-v-test]) .leaf[data-v-test] { color: blue',
  )
  expect(control).toMatch(
    ':is(.a[data-v-test]) .anchor[data-v-test] .widget { color: blue',
  )
  expect(control).toMatch('color: blue')
})

test('fix #15205 (round 9 #16588): split retained copies keep the maximum nesting specificity', () => {
  // m1: in `.a, .b :deep(.c) { @layer foo { :is(&, &)
  // { color: red } .leaf, #anchor :deep(.widget) { > span {...} } } }`
  // CSS nesting desugars `&` as `:is()` over the parent list, so the
  // nested `> span` takes the MAXIMUM specificity over the whole
  // list — the `#anchor` branch (1,4,1) beats a competing `#override`
  // rule (1,1,1) in the same named layer. Splitting the list per
  // deep boundary dropped the `.leaf` copy to its own (0,5,1), and
  // the green newly won (verified in Chromium). Each below-max copy
  // is now anchored to the maximum alternative with a
  // never-matching `:not(*)` branch, so matching is unchanged but
  // `:is()` restores the maximum specificity. The deep copy's anchor
  // keeps its `:deep()` so the container split cannot fan the
  // wrapped `:is()` out into an unanchored rule plus an anchor-only
  // rule.
  const result = compileScoped(
    `.a, .b :deep(.c) { @layer foo { :is(&, &) { color: red } .leaf, #anchor :deep(.widget) { > span { color: blue } } } }`,
  )
  expect(result).toMatch(
    ':is(:is(.a[data-v-test]) .leaf[data-v-test], :is(.a[data-v-test]) #anchor[data-v-test] .widget:not(*)) {',
  )
  expect(result).toMatch(
    ':is(:is(.b[data-v-test] .c) .leaf, :is(.b[data-v-test] .c) #anchor[data-v-test] .widget:not(*)) {',
  )
  // Deep `.b` copy: anchored in ONE rule — never fanned out into an
  // unanchored `:is(:is(.b .c) #anchor .widget)` rule plus an
  // anchor-only rule.
  expect(result).toMatch(
    ':is(.b[data-v-test] .c) #anchor[data-v-test] .widget:not(*)',
  )
  expect(result).not.toMatch(
    ':is(:is(.b[data-v-test] .c) #anchor .widget) {',
  )
  // Deep `.a` copy already is the maximum (its `#anchor` keeps the
  // scope id) and needs no anchor.
  expect(result).toMatch(
    ':is(.a[data-v-test]) #anchor[data-v-test] .widget {',
  )
})

test('fix #15205 (round 9 #16588): a sibling-only & alternative keeps the deep copy deep-only', () => {
  // m3: in `.a, .b :deep(.c) { :is(& > .child, & + .child)
  // { > span {...} } }` the sibling alternative (`& + .child`)
  // kept the FULL parent list in the deep copy (round 8 / F1), so
  // a `.child` following an ordinary `.a` matched there — and the
  // deep copy leaves `> span` unscoped, so an unscoped span under
  // that `.child` took the red (verified in Chromium). The
  // alternatives are independent match paths, so the ordinary copy
  // already matches the ordinary-sibling case with a scoped span;
  // the deep copy's sibling reference is now restricted to the deep
  // branches, like the descendant one. The restriction applies only
  // in the deep partition and only to a disjunctive `:is()` /
  // `:where()` (the sole transparent container of the subject
  // compound) — in a conjunction (`:is(& > .child):where(& +
  // .child)`, round 8 / F1) the two references must hold on the same
  // element, so a cross pair there would match in no copy.
  const result = compileScoped(
    `.a, .b :deep(.c) { :is(& > .child, & + .child) { > span { color: red } } }`,
  )
  expect(result).toMatch(
    ':is(:is(.a[data-v-test]) > .child, :is(.a[data-v-test], .b[data-v-test] .c) + .child)',
  )
  expect(result).toMatch(
    ':is(:is(.b[data-v-test] .c) > .child, :is(.b[data-v-test] .c) + .child)',
  )
  expect(result).not.toMatch(
    ':is(.a[data-v-test], .b[data-v-test] .c) + .child) {\n> span {',
  )
  // Control: the general sibling (`~`) takes the same path.
  const tilde = compileScoped(
    `.a, .b :deep(.c) { :is(& > .child, & ~ .child) { > span { color: red } } }`,
  )
  expect(tilde).toMatch(
    ':is(:is(.b[data-v-test] .c) > .child, :is(.b[data-v-test] .c) ~ .child)',
  )
})

test('fix #15205 (round 7 #16588): same-head & branches group in the ancestor fold', () => {
  // M7 (4817363524): each level embedded the whole accumulated
  // ancestor text once per `&` branch, so the text doubled per
  // two-branch level — explicit `&` 20 levels deep extrapolated to
  // ~109M chars / ~15 min / ~4.2M copies of `.seed`. Branches
  // sharing a head (`& >`) now share one substitution as
  // `& > :is(.l20a, .l20b)`, so the output grows linearly with the
  // level count, like the plain-branch fold (round 6 / M4).
  const nest = (n: number): string => {
    if (n === 0) return `&, :deep(.c) { & + & { color: red } }`
    const s = String(n).padStart(2, '0')
    return `& > .l${s}a, & > .l${s}b { ${nest(n - 1)} }`
  }
  const t0 = Date.now()
  const result = compileScoped(`.seed { ${nest(20)} }`)
  expect(Date.now() - t0).toBeLessThan(5000)
  expect(result).toMatch('color: red')
  // 20 levels of grouped two-branch heads: linear, not ~109M chars.
  expect(result.length).toBeLessThan(20000)
  expect((result.match(/\.seed/g) || []).length).toBeLessThan(10)
  // Each level contributes one grouped head to the folded chain.
  expect(result).toMatch(
    ':is(.seed > :is(.l20a, .l20b)) > :is(.l19a, .l19b)',
  )
  expect(result).toMatch(':is(.l01a[data-v-test], .l01b[data-v-test])')
})

test('fix #15205 (round 7 #16588): ungroupable & growth fails loudly instead of OOMing', () => {
  // M7 (4817363524): a tail `&` (e.g. `& + &`) cannot group, so a
  // shape built from it still multiplies the ancestor text per
  // level. The fold now throws a clear error past 500000 characters
  // instead of hanging or exhausting the heap.
  const nest = (n: number): string => {
    if (n === 0) return `&, :deep(.c) { & + & { color: red } }`
    const s = String(n).padStart(2, '0')
    return `& + .l${s}a, & + & { ${nest(n - 1)} }`
  }
  const res = compileStyle({
    source: `.seed { ${nest(12)} }`,
    filename: 'test.css',
    id: 'data-v-test',
    scoped: true,
  })
  expect(res.code).toBe('')
  expect(res.errors).toHaveLength(1)
  expect(res.errors[0].message).toMatch(
    /scoped CSS nesting expansion exceeded 500000 characters/,
  )
})

test('fix #15205 (round 5 #16588): the partition applies to every subject &', () => {
  // F6 (4816540938): in `:is(&, &)` neither `&` is top-level, so the
  // old fallback partitioned only the LAST `&` — the first argument
  // still accepted `.a[data-v-test]` in the deep copy, whose nested
  // span stays unscoped, styling an unscoped span under an ordinary
  // `.a`. With no top-level `&`, every `&` in a transparent-container
  // argument of the subject is now partitioned.
  const result = compileScoped(
    `.a, .b :deep(.c) { :is(&, &) { > span { color: red } } }`,
  )
  expect(result).toMatch(
    ':is(:is(.a[data-v-test]), :is(.a[data-v-test]))',
  )
  expect(result).toMatch(
    ':is(:is(.b[data-v-test] .c), :is(.b[data-v-test] .c))',
  )
  expect(result).not.toMatch(
    ':is(.a[data-v-test], .b[data-v-test] .c)',
  )
  // Condition-only references keep the full list: the `:not(&)` stays
  // a literal nested `&` in both copies.
  const not = compileScoped(
    `.a, .b :deep(.c) { :is(&, &) { :not(&) { color: red } } }`,
  )
  expect(not).toMatch(':not(&)')
  expect(not).not.toMatch(':not(:is(.a[data-v-test]))')
})

test('fix #15205 (round 5 #16588): hoisted rules sharing a @layer keep one layer across different inner wrappers', () => {
  // F10 (4816540951): two hoisted rules in the same source `@layer`
  // but under different inner wrappers (`@media` vs `@supports`)
  // used to be emitted as TWO separate `@layer` blocks, so
  // `!important` in the earlier layer beat the later one. They now
  // group on the shared layer node, with each rule's own inner
  // wrapper inside it.
  const result = compileScoped(
    `.a, .b :deep(.c) { @layer { @media (min-width: 1px) { :is(&, &) { color: red !important } } @supports (display: grid) { :is(&, &) { color: blue !important } } } }`,
  )
  const layers = result.match(/@layer\s*\{/g) || []
  expect(layers).toHaveLength(1)
  expect(result).toMatch('@media (min-width: 1px)')
  expect(result).toMatch('@supports (display: grid)')
  expect(result).toMatch('color: red !important')
  expect(result).toMatch('color: blue !important')
})

test('fix #15205 (round 5 #16588): hoisted and retained rules keep one shared @layer', () => {
  // F9 (4816540947): a hoisted rule (`:is(&, &)`, red) and a retained
  // rule (`&`, blue) in the same source anonymous `@layer` used to be
  // emitted as THREE separate `@layer` blocks (one hoisted, one per
  // split clone), so `!important` in the earlier hoisted layer beat
  // the retained blue although source order requires blue. The
  // retained rule now joins the hoisted group, so one layer holds
  // red then blue, in source order.
  const count = (result: string, text: string): number =>
    (result.match(new RegExp(text, 'g')) || []).length
  const result = compileScoped(
    `.a, .b :deep(.c) { @layer { :is(&, &) { color: red !important } & { color: blue !important } } }`,
  )
  const layers = result.match(/@layer\s*\{/g) || []
  expect(layers).toHaveLength(1)
  expect(result.indexOf('color: red !important')).toBeLessThan(
    result.indexOf('color: blue !important'),
  )
  // One blue copy per split clone (ordinary `.a`, deep `.c`).
  expect(count(result, 'color: blue !important')).toBe(2)
  expect(result).toMatch('.a[data-v-test]')
  expect(result).toMatch('.b[data-v-test] .c')
  // Control: two separate source `@layer` blocks must stay separate.
  const separate = compileScoped(
    `.a, .b :deep(.c) { @layer { :is(&, &) { color: red !important } } @layer { :is(&, &) { color: blue !important } } }`,
  )
  expect((separate.match(/@layer\s*\{/g) || []).length).toBe(2)
})

test('fix #15205 (round 6 #16588): a retained rule keeps its own subject scoped', () => {
  // M5 (4817007694): the retained `.leaf` was converted to
  // `:is(.a[data-v-test]) .leaf` and marked expanded BEFORE its own
  // subject was scoped — the reinjection guard then saw the
  // ancestor's id and skipped rewriting `.leaf` entirely, so an
  // unscoped `.leaf` from a child component could take the ordinary
  // branch's style. Ordinary subjects now get their own id at
  // conversion time; deep descendants stay bare.
  const result = compileScoped(
    `.a, .b :deep(.c) { @layer { :is(&, &) { color: red } .leaf { color: blue } } }`,
  )
  expect(result).toMatch(':is(.a[data-v-test]) .leaf[data-v-test]')
  expect(result).toMatch(':is(.b[data-v-test] .c) .leaf {')
  expect(result).not.toMatch(':is(.a[data-v-test]) .leaf {')
  // A bare `&` already denotes the scoped parent and gains no
  // duplicate id.
  const amp = compileScoped(
    `.a, .b :deep(.c) { @layer { :is(&, &) { color: red } & { color: blue } } }`,
  )
  expect(amp).toMatch(':is(.a[data-v-test]) { color: blue')
  expect(amp).not.toMatch(':is(.a[data-v-test])[data-v-test]')
})

test('fix #15205 (round 6 #16588): hoisted rules under a nested @scope keep the resolved prelude', () => {
  // M7 (4817007680): the hoisted selectors resolved `&` against
  // `.outer`, but the emitted `@scope` wrapper kept the original
  // `(& > .zone)` prelude — at the top level `&` means `:scope`,
  // so the rule bound to the wrong scope root and `.a` children
  // under `.outer > .zone` lost the style. The wrapper now keeps
  // the same resolved prelude the hoisted selectors use.
  const result = compileScoped(
    `.outer { @scope (& > .zone) { .a, .b :deep(.c) { & + & { color: red } } } }`,
  )
  expect(result).toMatch('@scope (.outer > .zone)')
  expect(result).not.toMatch('@scope (& > .zone)')
  expect(result).toMatch(
    ':is(.outer > .zone .a[data-v-test], .outer > .zone .b[data-v-test] .c) + :is(.outer > .zone .a[data-v-test], .outer > .zone .b[data-v-test] .c)',
  )
  // A prelude without `&` resolves the same way (the scope root is
  // still relative to the enclosing rule).
  const plain = compileScoped(
    `.outer { @scope (.zone) { .a, .b :deep(.c) { & + & { color: red } } } }`,
  )
  expect(plain).toMatch('@scope (.outer .zone)')
  expect(plain).not.toMatch('@scope (.zone) {')
})

test('fix #15205 (round 6 #16588): two tail reductions keep wrapper order', () => {
  // m3 (4817007701): three consecutive hoisted rules with
  // innermost-first paths [media, inner, outer], [inner, outer],
  // [outer] reduced the shared tail twice; prepending the dropped
  // wrapper to the subgroup head reversed the second reduction, so
  // red came out as `@media { @layer inner { red } }` instead of
  // `@layer inner { @media { red } }`.
  const result = compileScoped(
    `.a, .b :deep(.c) { @layer outer { @layer inner { @media (min-width: 1px) { :is(&, &) { color: red } } :is(&, &) { color: green } } :is(&, &) { color: blue } } }`,
  )
  expect(result).toMatch(/@layer inner \{\s*@media \(min-width: 1px\) \{/)
  expect(result).not.toMatch(/@media \(min-width: 1px\) \{\s*@layer inner \{/)
  // Round 7 / m1 (4817363493): `indexOf` returns -1 for a missing
  // declaration, so a dropped rule would still pass the ordering
  // checks vacuously — assert all three exist before comparing
  // their positions.
  expect(result).toMatch('color: red')
  expect(result).toMatch('color: green')
  expect(result).toMatch('color: blue')
  expect(result.indexOf('color: red')).toBeLessThan(
    result.indexOf('color: green'),
  )
  expect(result.indexOf('color: green')).toBeLessThan(
    result.indexOf('color: blue'),
  )
  // A single reduction is unaffected.
  const single = compileScoped(
    `.a, .b :deep(.c) { @layer outer { @layer inner { @media (min-width: 1px) { :is(&, &) { color: red } } } :is(&, &) { color: blue } } }`,
  )
  expect(single).toMatch(/@layer inner \{\s*@media \(min-width: 1px\) \{/)
  expect(single).toMatch('color: red')
})

test('fix #15205 (round 6 #16588): conditional subgroups keep one shared inner layer', () => {
  // M6 (4817007698): red `!important` under `@media` and blue
  // `!important` under `@supports` live in ONE inner anonymous
  // `@layer` in source. When the trailing green rule widened the
  // group, the flush wrapped each conditional subgroup in its own
  // copy of the inner layer — red then won, because for `!important`
  // the EARLIER layer wins. The flush now emits the shared wrapper
  // path through one stack, so both conditions stay in a single
  // inner layer and blue wins (same layer, later in source order).
  const result = compileScoped(
    `.a, .b :deep(.c) { @layer { @layer { @media (min-width: 1px) { :is(&, &) { color: red !important } } @supports (display: grid) { :is(&, &) { color: blue !important } } } :is(&, &) { color: green } } }`,
  )
  // Exactly two anonymous layers: the outer one and ONE inner one.
  expect((result.match(/@layer \{/g) || []).length).toBe(2)
  expect(result).toMatch(
    /@layer \{\s*@media \(min-width: 1px\) \{[\s\S]*color: red !important[\s\S]*@supports \(display: grid\) \{[\s\S]*color: blue !important/,
  )
  // Round 7 / m2 (4817363496): the regex above still passes when
  // `@supports` is moved out of the inner layer, because `[\s\S]*`
  // crosses the inner layer's closing brace — assert both conditions
  // sit inside ONE inner `@layer { ... }` block (brace-matched).
  const innerStart = result.indexOf('@layer {', result.indexOf('@layer {') + 1)
  let innerEnd = -1
  let depth = 0
  for (let i = innerStart; i < result.length; i++) {
    if (result[i] === '{') depth++
    else if (result[i] === '}') {
      depth--
      if (depth === 0) {
        innerEnd = i
        break
      }
    }
  }
  expect(innerStart).toBeGreaterThan(-1)
  expect(innerEnd).toBeGreaterThan(innerStart)
  expect(result.indexOf('color: red !important')).toBeGreaterThan(innerStart)
  expect(result.indexOf('color: red !important')).toBeLessThan(innerEnd)
  expect(result.indexOf('color: blue !important')).toBeGreaterThan(innerStart)
  expect(result.indexOf('color: blue !important')).toBeLessThan(innerEnd)
  expect(result.indexOf('color: red !important')).toBeLessThan(
    result.indexOf('color: blue !important'),
  )
  expect(result.indexOf('color: blue !important')).toBeLessThan(
    result.indexOf('color: green'),
  )
  // Distinct source layers still stay separate (round 5 / F9).
  const separate = compileScoped(
    `.a, .b :deep(.c) { @layer { :is(&, &) { color: red !important } } @layer { :is(&, &) { color: blue !important } } }`,
  )
  expect((separate.match(/@layer\s*\{/g) || []).length).toBe(2)
})

test('fix #15205 (round 5 #16588): conditional declarations stay at their source position', () => {
  // F11 (4816540955): a declaration inside `@media` placed AFTER the
  // hoisted rule used to be kept in the FIRST kept fragment (the old
  // blanket rule assigned every conditional declaration to it), so
  // blue was emitted before red and won at equal specificity
  // although source order requires red first, blue later. Each
  // conditional declaration now belongs to the fragment of the first
  // kept rule following it in source order.
  const count = (result: string, text: string): number =>
    (result.match(new RegExp(text, 'g')) || []).length
  const result = compileScoped(
    `.a, .b :deep(.c) { .kept { color: black } :is(&, &) { color: red } @media (min-width: 1px) { color: blue; .also-never { color: green } } }`,
  )
  // One blue copy per branch clone, both after the hoisted red rule.
  expect(count(result, 'color: blue')).toBe(2)
  expect(result.indexOf('color: red')).toBeLessThan(
    result.indexOf('color: blue'),
  )
  // The first fragment keeps no `@media` wrapper at all.
  expect(count(result, '@media \\(min-width: 1px\\)')).toBe(2)
  expect(result).toMatch('.kept[data-v-test]')
  expect(result).toMatch('.also-never[data-v-test]')
  // Control: the declaration BEFORE the hoisted rule still belongs
  // to the first fragment (round 4 / 4816396130).
  const before = compileScoped(
    `.a, .b :deep(.c) { @media (min-width: 1px) { color: blue; .also-never { color: green } } :is(&, &) { color: red } }`,
  )
  expect(count(before, 'color: blue')).toBe(2)
  expect(before.lastIndexOf('color: blue')).toBeLessThan(
    before.indexOf('color: red'),
  )
})

test('fix #15205 (round 8): :has() subject keeps its scope id with nested rules', () => {
  // 4815764058: the deep prepass let the plain `&` wrapper inherit deep
  // context and suppressed the outer id, so an unscoped ancestor of
  // `.b[data-v-test] .c` received red. The base keeps the id outside
  // `:has()` for this nested rule.
  const result = compileScoped(
    `:has(.b :deep(.c)) { color: red; > span { color: blue; } }`,
  )
  expect(result).toMatch(':has(.b[data-v-test] .c)[data-v-test]')
  expect(result).toMatch('> span {')
  // The flat variant is unscoped on the base too — out of scope.
  const flat = compileScoped(`:has(.b :deep(.c)) { color: red; }`)
  expect(flat).not.toMatch(':has(.b[data-v-test] .c)[data-v-test]')
})
})

describe('SFC CSS modules', () => {
  test('should include resulting classes object in result', async () => {
    const result = await compileStyleAsync({
      source: `.red { color: red }\n.green { color: green }\n:global(.blue) { color: blue }`,
      filename: `test.css`,
      id: 'test',
      modules: true,
    })
    expect(result.modules).toBeDefined()
    expect(result.modules!.red).toMatch('_red_')
    expect(result.modules!.green).toMatch('_green_')
    expect(result.modules!.blue).toBeUndefined()
  })

  test('postcss-modules options', async () => {
    const result = await compileStyleAsync({
      source: `:local(.foo-bar) { color: red }\n.baz-qux { color: green }`,
      filename: `test.css`,
      id: 'test',
      modules: true,
      modulesOptions: {
        scopeBehaviour: 'global',
        generateScopedName: `[name]__[local]__[hash:base64:5]`,
        localsConvention: 'camelCaseOnly',
      },
    })
    expect(result.modules).toBeDefined()
    expect(result.modules!.fooBar).toMatch('__foo-bar__')
    expect(result.modules!.bazQux).toBeUndefined()
  })
})

describe('SFC style preprocessors', () => {
  test('scss @import', () => {
    const res = compileStyle({
      source: `
        @import "./import.scss";
      `,
      filename: path.resolve(__dirname, './fixture/test.scss'),
      id: '',
      preprocessLang: 'scss',
    })

    expect([...res.dependencies]).toStrictEqual([
      path.join(__dirname, './fixture/import.scss'),
    ])
  })

  test('scss respect user-defined string options.additionalData', () => {
    const res = compileStyle({
      preprocessOptions: {
        additionalData: `
          @mixin square($size) {
            width: $size;
            height: $size;
          }`,
      },
      source: `
        .square {
          @include square(100px);
        }
      `,
      filename: path.resolve(__dirname, './fixture/test.scss'),
      id: '',
      preprocessLang: 'scss',
    })

    expect(res.errors.length).toBe(0)
  })

  test('scss respect user-defined function options.additionalData', () => {
    const source = `
        .square {
          @include square(100px);
        }
      `
    const filename = path.resolve(__dirname, './fixture/test.scss')
    const res = compileStyle({
      preprocessOptions: {
        additionalData: (s: string, f: string) => {
          expect(s).toBe(source)
          expect(f).toBe(filename)
          return `
          @mixin square($size) {
            width: $size;
            height: $size;
          }`
        },
      },
      source,
      filename,
      id: '',
      preprocessLang: 'scss',
    })

    expect(res.errors.length).toBe(0)
  })

  test('should mount scope on correct selector when have universal selector', () => {
    expect(compileScoped(`* { color: red; }`)).toMatchInlineSnapshot(`
      "[data-v-test] { color: red;
      }"
    `)
    expect(compileScoped('* .foo { color: red; }')).toMatchInlineSnapshot(`
      ".foo[data-v-test] { color: red;
      }"
    `)
    expect(compileScoped(`*.foo { color: red; }`)).toMatchInlineSnapshot(`
      ".foo[data-v-test] { color: red;
      }"
    `)
    expect(compileScoped(`.foo * { color: red; }`)).toMatchInlineSnapshot(`
      ".foo[data-v-test] * { color: red;
      }"
    `)
  })
})