import {
  type SFCStyleCompileOptions,
  compileStyle,
  compileStyleAsync,
} from '../src/compileStyle'
import path from 'node:path'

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
    // Round 34 / R34-1 (4825283320): the subject id belongs on the
    // subject compound (`.bar`), not after `:not()` — the old form
    // left `.bar` unscoped (any `.bar` under an element that is not
    // a scoped `.foo` matched), and the first R34-1 form put the id
    // on the `:not`-matched ancestor instead.
    expect(compileScoped(`:not(:deep(.foo)) .bar { color: red; }`))
      .toMatchInlineSnapshot(`
      ":not([data-v-test] .foo) .bar[data-v-test] { color: red;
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

test('fix #15205 (round 9): declarations at 2-level conditional depth are wrapped', () => {
  // 4816064789: extraction visited only `.a` and its immediate `@media`
  // child, so `color: red` two levels down (inside `@supports`) stayed
  // unwrapped and leaked to unrelated `.a` elements. The fix recurses
  // the extraction, so the declaration lands in a scoped `&` wrapper
  // (the same shape the one-level variant already produced — the outer
  // selector itself carries no id once nested rules exist, by design).
  const result = compileScoped(
    `.a { @media (min-width: 1px) { @supports (display: grid) { color: red; > span { color: blue } } } }`,
  )
  expect(result).toMatch(/&\[data-v-test\] \{\s*color: red/)
  expect(result).toMatch('> span[data-v-test]')
  // No bare declaration left directly under `@supports`.
  expect(result).not.toMatch(/@supports \(display: grid\) \{\s*color: red/)
  // Control: the one-level variant already worked before this fix.
  const oneLevel = compileScoped(
    `.a { @media (min-width: 1px) { color: red; > span { color: blue } } }`,
  )
  expect(oneLevel).toMatch(/&\[data-v-test\] \{\s*color: red/)
  expect(oneLevel).toMatch('> span[data-v-test]')
  // Control: the deep exemption is untouched — the outer selector keeps
  // its own scope id (so the unwrapped declaration cannot leak), no `&`
  // wrapper is created, and the nested span stays unscoped.
  const deep = compileScoped(
    `.a :deep(.b) { @media (min-width: 1px) { @supports (display: grid) { color: red; > span { color: blue } } } }`,
  )
  expect(deep).toMatch('.a[data-v-test] .b')
  expect(deep).not.toMatch('&[data-v-test]')
  expect(deep).toMatch('> span {')
})

test('fix #15205 (round 10): :slotted declarations keep the slotted scope in wrappers', () => {
  // 4816176360: the round-9 recursion moved `color: red` into a fresh
  // `&` wrapper that the walker rewrote with `slotted=false`, so it
  // became `&[data-v-test]` — slot content carrying only
  // `[data-v-test-s]` lost red while the component's own scoped element
  // wrongly gained it. The wrapper now inherits the enclosing
  // selector's slot-scope policy.
  const result = compileScoped(
    `:slotted(.a) { @media (min-width: 1px) { @supports (display: grid) { color: red; > span { color: blue } } } }`,
  )
  expect(result).toMatch(/&\[data-v-test-s\] \{\s*color: red/)
  expect(result).toMatch('> span[data-v-test]')
  expect(result).not.toMatch(/&\[data-v-test\] \{\s*color: red/)
  // Control: the one-level variant showed the same defect.
  const oneLevel = compileScoped(
    `:slotted(.a) { @media (min-width: 1px) { color: red; > span { color: blue } } }`,
  )
  expect(oneLevel).toMatch(/&\[data-v-test-s\] \{\s*color: red/)
  expect(oneLevel).toMatch('> span[data-v-test]')
  // Control: ordinary selectors keep the ordinary scope attribute.
  const ordinary = compileScoped(
    `.a { @media (min-width: 1px) { @supports (display: grid) { color: red; > span { color: blue } } } }`,
  )
  expect(ordinary).toMatch(/&\[data-v-test\] \{\s*color: red/)
  expect(ordinary).not.toMatch('data-v-test-s')
})

test('fix #15205 (round 10): declaration order is preserved across conditional groups', () => {
  // F2 (body-only): extractAndWrapNodes collected all declarations
  // into one prepended wrapper, hoisting `color: red` before the inner
  // `@media` holding `color: blue`; once the recursion wrapped blue at
  // the same `&[data-v-test]` specificity, blue won. The raw nested CSS
  // (and both earlier revisions) make red win — it comes later in
  // source order. Each declaration run is now wrapped where it sat.
  const result = compileScoped(
    `.a { @media (min-width: 1px) { @supports (display: grid) { @media (min-width: 1px) { color: blue; } color: red; > span { color: black; } } } }`,
  )
  expect(result).toMatch(/&\[data-v-test\] \{\s*color: red/)
  expect(result).toMatch('> span[data-v-test]')
  expect(result.indexOf('color: blue')).toBeGreaterThan(-1)
  expect(result.indexOf('color: red')).toBeGreaterThan(
    result.indexOf('color: blue'),
  )
  // Control: the one-level variant showed the same defect.
  const oneLevel = compileScoped(
    `.a { @media (min-width: 1px) { @media (min-width: 1px) { color: blue; } color: red; > span { color: black; } } }`,
  )
  expect(oneLevel.indexOf('color: red')).toBeGreaterThan(
    oneLevel.indexOf('color: blue'),
  )
})

test('fix #15205 (round 11): mixed slotted + ordinary list splits per selector', () => {
  // 4816292195: `:slotted(.a), .b { color: red; > span {} }` extracted
  // the shared declarations into ONE `&` wrapper whose scope policy
  // came from the first selector processed — `&[data-v-test-s]` — so
  // the component's own `.b` lost red (and the reverse order lost it
  // for slotted `.a` instead). The rule now stays whole (round 12:
  // splitting deep-cloned the nested subtree, 2^N leaf copies) and each
  // declaration run is wrapped once per branch, qualified with that
  // branch's own selectors (round 13: a bare `&` leaked across
  // branches). Each part keeps its own scope policy.
  const fwd = compileScoped(
    `:slotted(.a), .b { color: red; > span { color: blue; } }`,
  )
  expect(fwd).toMatch(/&\[data-v-test-s\]:where\(\.a\) \{\s*color: red/)
  expect(fwd).toMatch(/&\[data-v-test\]:where\(\.b\) \{\s*color: red/)
  const rev = compileScoped(
    `.b, :slotted(.a) { color: red; > span { color: blue; } }`,
  )
  expect(rev).toMatch(/&\[data-v-test-s\]:where\(\.a\) \{\s*color: red/)
  expect(rev).toMatch(/&\[data-v-test\]:where\(\.b\) \{\s*color: red/)
  // Controls: single-selector output is unchanged — one wrapper each,
  // with the right scope policy.
  const slottedOnly = compileScoped(
    `:slotted(.a) { color: red; > span { color: blue; } }`,
  )
  expect(slottedOnly).toMatch(/&\[data-v-test-s\] \{\s*color: red/)
  expect(slottedOnly).not.toMatch(/&\[data-v-test\] \{\s*color: red/)
  const ordinaryOnly = compileScoped(
    `.b { color: red; > span { color: blue; } }`,
  )
  expect(ordinaryOnly).toMatch(/&\[data-v-test\] \{\s*color: red/)
  expect(ordinaryOnly).not.toMatch('data-v-test-s')
  // Control: decl-only mixed lists never extracted, so no split —
  // both selectors keep their declarations in one rule.
  const declOnly = compileScoped(`:slotted(.a), .b { color: red; }`)
  expect(declOnly).toMatch('.a[data-v-test-s], .b[data-v-test]')
})

test('fix #15205 (round 12): nested mixed slotted lists grow linearly, not exponentially', () => {
  // 4816780105: a chain of nested `:slotted(.a), .b` lists doubled the
  // subtree at every level (2^N leaf copies, 4,096 at depth 12) because
  // each level split the rule per selector, deep-cloning the whole
  // nested subtree. The rule now stays whole and each declaration run
  // is wrapped once per branch, so the leaf count is 1 at every depth
  // and each level contributes exactly 2 copies of its own declarations.
  const nest = (n: number): string => {
    if (n === 0) return `.leaf { color: red; }`
    return `:slotted(.a), .b {\n${nest(n - 1)}\n}`
  }
  const result = compileScoped(nest(6))
  expect((result.match(/color: red/g) || []).length).toBe(1)
  const nestDecl = (n: number): string => {
    if (n === 0) return `.leaf { color: red; }`
    return `:slotted(.a), .b { color: blue;\n${nestDecl(n - 1)}\n}`
  }
  const withDecls = compileScoped(nestDecl(6))
  expect((withDecls.match(/color: red/g) || []).length).toBe(1)
  expect((withDecls.match(/color: blue/g) || []).length).toBe(12)
  // Control: depth 1 keeps both per-branch wrappers (round 11) in
  // either selector order, and the nested rule is NOT cloned (one
  // `color: blue` for the single nested span). Round 13: each wrapper
  // is qualified with its own branch (`:where()`), so it cannot leak
  // across branches.
  const fwd = compileScoped(
    `:slotted(.a), .b { color: red; > span { color: blue; } }`,
  )
  expect(fwd).toMatch(/&\[data-v-test-s\]:where\(\.a\) \{\s*color: red/)
  expect(fwd).toMatch(/&\[data-v-test\]:where\(\.b\) \{\s*color: red/)
  expect((fwd.match(/color: blue/g) || []).length).toBe(1)
  const rev = compileScoped(
    `.b, :slotted(.a) { color: red; > span { color: blue; } }`,
  )
  expect(rev).toMatch(/&\[data-v-test-s\]:where\(\.a\) \{\s*color: red/)
  expect(rev).toMatch(/&\[data-v-test\]:where\(\.b\) \{\s*color: red/)
  expect((rev.match(/color: blue/g) || []).length).toBe(1)
})

test('fix #15205 (round 13): declaration wrappers stay tied to their selector branch', () => {
  // 4816887559: the round-12 per-branch wrappers were BARE `&`, so
  // under the bare parent list `.a, .b` each expanded to the whole
  // list — slot-only `.b[data-v-test-s]` received red from the slotted
  // wrapper, own-template `.a[data-v-test]` from the plain wrapper
  // (verified in Chromium 131, both selector orders). Each wrapper is
  // now qualified with its own branch selectors (`&:where(...)`);
  // `:where()` adds no specificity, so the wrapper keeps the bare
  // form's specificity and the decl-only path's per-branch matching.
  // A string assertion cannot express "does not match", so the test
  // asserts the emitted selector text per wrapper: no bare `&` wrapper
  // under a mixed list, and no wrapper qualified with the OTHER
  // branch. The four-element matching matrix itself is verified in
  // Chromium in the round-13 fix report (harness sfc-repro).
  const fwd = compileScoped(
    `:slotted(.a), .b { color: red; > span { color: blue; } }`,
  )
  expect(fwd).toMatch(/&\[data-v-test-s\]:where\(\.a\) \{\s*color: red/)
  expect(fwd).toMatch(/&\[data-v-test\]:where\(\.b\) \{\s*color: red/)
  // No bare `&` wrapper: every wrapper under a mixed list is qualified.
  expect(fwd).not.toMatch(/&\[data-v-test-s\] \{\s*color: red/)
  expect(fwd).not.toMatch(/&\[data-v-test\] \{\s*color: red/)
  // No cross-branch qualification: the slotted wrapper never names
  // `.b`, the plain wrapper never names `.a`.
  expect(fwd).not.toMatch('&[data-v-test-s]:where(.b)')
  expect(fwd).not.toMatch('&[data-v-test]:where(.a)')
  expect((fwd.match(/color: blue/g) || []).length).toBe(1)
  const rev = compileScoped(
    `.b, :slotted(.a) { color: red; > span { color: blue; } }`,
  )
  expect(rev).toMatch(/&\[data-v-test-s\]:where\(\.a\) \{\s*color: red/)
  expect(rev).toMatch(/&\[data-v-test\]:where\(\.b\) \{\s*color: red/)
  expect(rev).not.toMatch(/&\[data-v-test-s\] \{\s*color: red/)
  expect(rev).not.toMatch(/&\[data-v-test\] \{\s*color: red/)
  expect(rev).not.toMatch('&[data-v-test-s]:where(.b)')
  expect(rev).not.toMatch('&[data-v-test]:where(.a)')
  expect((rev.match(/color: blue/g) || []).length).toBe(1)
  // Control: several branches sharing one policy group into a single
  // `:where()` list, in selector-list order, either way round.
  const multi = compileScoped(
    `:slotted(.a), :slotted(.c), .b { color: red; > span { color: blue; } }`,
  )
  expect(multi).toMatch(/&\[data-v-test-s\]:where\(\.a, \.c\) \{\s*color: red/)
  expect(multi).toMatch(/&\[data-v-test\]:where\(\.b\) \{\s*color: red/)
  const multiRev = compileScoped(
    `.b, :slotted(.c), :slotted(.a) { color: red; > span { color: blue; } }`,
  )
  expect(multiRev).toMatch(
    /&\[data-v-test-s\]:where\(\.c, \.a\) \{\s*color: red/,
  )
  expect(multiRev).toMatch(/&\[data-v-test\]:where\(\.b\) \{\s*color: red/)
  // Control: a compound slotted branch qualifies with its full selector.
  const compound = compileScoped(
    `:slotted(.a .c), .b { color: red; > span { color: blue; } }`,
  )
  expect(compound).toMatch(
    /&\[data-v-test-s\]:where\(\.a \.c\) \{\s*color: red/,
  )
  expect(compound).toMatch(/&\[data-v-test\]:where\(\.b\) \{\s*color: red/)
})

test('fix #15205 (round 14): branch qualifiers keep their original nesting context', () => {
  // 4817099909: extractAndWrapNodesBranched copied each branch's
  // authored selector verbatim into its `&:where(...)` qualifier, so
  // the `&` in `& > .b` rebound to the mixed parent list instead of
  // the rule's original parent (`.outer`) — the qualifier demanded an
  // element be a `.b` child of a `.b` child of `.outer`, which is
  // impossible, so BOTH intended branches lost red (verified in
  // Chromium 131). Each branch's `&` is now resolved against the
  // rule's nesting context before the qualifier is built, so the
  // wrapper names exactly its own branch member.
  const fwd = compileScoped(
    `.outer { & > :slotted(.a), & > .b { color: red; > span { color: blue; } } }`,
  )
  // Round 15 / M1: each `&` resolves to ONE grouped `:is(<context>)`,
  // so the qualifier names the whole context per occurrence instead of
  // one member per combination (`.outer` alone here, `.x, .y` below).
  expect(fwd).toMatch(/&\[data-v-test-s\]:where\(:is\(\.outer\) > \.a\) \{\s*color: red/)
  expect(fwd).toMatch(/&\[data-v-test\]:where\(:is\(\.outer\) > \.b\) \{\s*color: red/)
  // No verbatim `&` left inside a qualifier, and no cross-branch
  // qualification: the slotted wrapper never names `.b`, the plain
  // wrapper never names `.a`.
  expect(fwd).not.toMatch(':where(&')
  expect(fwd).not.toMatch('&[data-v-test-s]:where(:is(.outer) > .b)')
  expect(fwd).not.toMatch('&[data-v-test]:where(:is(.outer) > .a)')
  expect((fwd.match(/color: blue/g) || []).length).toBe(1)
  // Leading-combinator branches (implicit `&`) resolve the same way —
  // a bare `:where(> .b)` would be emptied to `:where()` by Chromium's
  // forgiving parsing and never match.
  const lead = compileScoped(
    `.outer { > :slotted(.a), > .b { color: red; > span { color: blue; } } }`,
  )
  expect(lead).toMatch(/&\[data-v-test-s\]:where\(\.outer > \.a\) \{\s*color: red/)
  expect(lead).toMatch(/&\[data-v-test\]:where\(\.outer > \.b\) \{\s*color: red/)
  expect(lead).not.toMatch(':where(>')
  expect((lead.match(/color: blue/g) || []).length).toBe(1)
  // Control: a branch without `&` keeps its round-13 qualifier
  // verbatim (no context prepended — only `&` rebinds), and the
  // top-level mixed list is unchanged.
  const plain = compileScoped(
    `:slotted(.a), .b { color: red; > span { color: blue; } }`,
  )
  expect(plain).toMatch(/&\[data-v-test-s\]:where\(\.a\) \{\s*color: red/)
  expect(plain).toMatch(/&\[data-v-test\]:where\(\.b\) \{\s*color: red/)
  // Control: deeper nesting resolves through the whole ancestor chain,
  // and a multi-member ancestor substitutes cartesian-wise.
  const deep = compileScoped(
    `.a { .b { & > :slotted(.x), & > .y { color: red; > span { color: blue; } } } }`,
  )
  expect(deep).toMatch(/&\[data-v-test-s\]:where\(:is\(\.a \.b\) > \.x\) \{\s*color: red/)
  expect(deep).toMatch(/&\[data-v-test\]:where\(:is\(\.a \.b\) > \.y\) \{\s*color: red/)
  const multiAncestor = compileScoped(
    `.x, .y { & > :slotted(.a), & > .b { color: red; > span { color: blue; } } }`,
  )
  expect(multiAncestor).toMatch(
    /&\[data-v-test-s\]:where\(:is\(\.x, \.y\) > \.a\) \{\s*color: red/,
  )
  expect(multiAncestor).toMatch(
    /&\[data-v-test\]:where\(:is\(\.x, \.y\) > \.b\) \{\s*color: red/,
  )
  // Control: the decl-only path is untouched by the qualifier fix.
  const declOnly = compileScoped(
    `.outer { & > :slotted(.a), & > .b { color: red; } }`,
  )
  expect(declOnly).toMatch('& > .a[data-v-test-s], & > .b[data-v-test]')
})

test('fix #15205 (round 14): :global() replaces the whole branch in the qualifier', () => {
  // 4817099915: stripScopePseudos spliced `:global()`'s inner nodes
  // in place for every scope pseudo, so `.prefix :global(.b)` became
  // the qualifier `.prefix .b` — while the main rewrite replaces the
  // whole selector with the inner selector (".prefix :global(.b)"
  // -> ".b", spec L~237 "global ignores anything before it"). A scoped
  // `.b` outside `.prefix` therefore lost red (verified in Chromium
  // 131). A top-level `:global()` now replaces the whole branch
  // selector with its inner selector, mirroring the main rewrite;
  // `:slotted()` / `:deep()` keep in-place unwrapping.
  // Round 15 / m1 (4817303701): the global branch's wrapper carries NO
  // scope id — the round-14 assertions below used to demand
  // `&[data-v-test]:where(.b)`, which a `.b` outside the component
  // could never satisfy.
  const fwd = compileScoped(
    `.prefix :global(.b), :slotted(.c) { color: red; > span { color: blue; } }`,
  )
  expect(fwd).toMatch(/&:where\(\.b\) \{\s*color: red/)
  expect(fwd).toMatch(/&\[data-v-test-s\]:where\(\.c\) \{\s*color: red/)
  expect(fwd).not.toMatch('&[data-v-test]:where(.b)')
  expect(fwd).not.toMatch(':where(.prefix .b)')
  expect((fwd.match(/color: blue/g) || []).length).toBe(1)
  const rev = compileScoped(
    `:slotted(.c), .prefix :global(.b) { color: red; > span { color: blue; } }`,
  )
  expect(rev).toMatch(/&:where\(\.b\) \{\s*color: red/)
  expect(rev).toMatch(/&\[data-v-test-s\]:where\(\.c\) \{\s*color: red/)
  expect(rev).not.toMatch('&[data-v-test]:where(.b)')
  expect(rev).not.toMatch(':where(.prefix .b)')
  // A `:global()` branch with `&` resolves the `&` first and then
  // drops the context, exactly like the decl-only path (`.b`).
  const amp = compileScoped(
    `.outer { & > :slotted(.a), & :global(.b) { color: red; > span { color: blue; } } }`,
  )
  expect(amp).toMatch(/&\[data-v-test-s\]:where\(:is\(\.outer\) > \.a\) \{\s*color: red/)
  expect(amp).toMatch(/&:where\(\.b\) \{\s*color: red/)
  expect(amp).not.toMatch('&[data-v-test]:where(.b)')
  expect(amp).not.toMatch(':where(.outer .b)')
  // Control: `:global()` nested inside `:is()` is unwrapped in place,
  // mirroring the main rewrite (`:is(.a, :global(.b))` -> `:is(.a, .b)`).
  // Round 15 / m3: the `:is()` is now expanded into its alternatives
  // first, so the `:global(.b)` alternative becomes its own global
  // branch (no scope id) instead of sharing the plain wrapper — which
  // is exactly what the decl-only path does (`:is(.a[data-v-test],.b)`).
  const inIs = compileScoped(
    `:slotted(.x), :is(.a, :global(.b)) { color: red; > span { color: blue; } }`,
  )
  expect(inIs).toMatch(/&\[data-v-test-s\]:where\(\.x\) \{\s*color: red/)
  expect(inIs).toMatch(/&\[data-v-test\]:where\(\.a\) \{\s*color: red/)
  expect(inIs).toMatch(/&:where\(\.b\) \{\s*color: red/)
  expect(inIs).not.toMatch('&[data-v-test]:where(.b)')
  // Control: the decl-only path is untouched by the qualifier fix.
  const declOnly = compileScoped(
    `.prefix :global(.b), :slotted(.c) { color: red; }`,
  )
  expect(declOnly).toMatch('.b,.c[data-v-test-s]')
})

test('fix #15205 (round 15): :global() branches get a wrapper with no scope id', () => {
  // 4817303701: the round-14 test verified that `:global(.b)` drops
  // `.prefix`, but it also locked in a wrapper demanding `[data-v-test]`
  // on `.b` — a `.b` outside the component could never receive red
  // (verified in Chromium 131). A branch whose qualifier comes from a
  // top-level `:global()` now gets a wrapper with no scope attribute at
  // all, matching the decl-only path (`.b,.c[data-v-test-s]`).
  // A single global branch (no slotted sibling) had the same defect
  // via the bare `&` wrapper, which the walker used to scope.
  const single = compileScoped(
    `.prefix :global(.b) { color: red; > span { color: blue; } }`,
  )
  expect(single).toMatch('& {')
  expect(single).not.toMatch('&[data-v-test]')
  expect((single.match(/color: blue/g) || []).length).toBe(1)
  // A `:slotted()` prefix is discarded with the rest of the branch by
  // the whole-selector replacement, so the branch is global, not slot.
  // (The parent selector keeps `:global()` verbatim here because the
  // `:slotted` handler stops the selector walk first — pre-existing
  // upstream behavior, also in the decl-only path, out of scope for
  // this round; the assertions below are only about the wrapper policy.)
  const slottedPrefix = compileScoped(
    `:slotted(.a) :global(.b), .c { color: red; > span { color: blue; } }`,
  )
  expect(slottedPrefix).toMatch(/&:where\(\.b\) \{\s*color: red/)
  expect(slottedPrefix).not.toMatch('&[data-v-test-s]:where(.b)')
  expect(slottedPrefix).toMatch(/&\[data-v-test\]:where\(\.c\) \{\s*color: red/)
  expect((slottedPrefix.match(/color: blue/g) || []).length).toBe(1)
})

test('fix #15205 (round 15): declaration-only rules never pay the branch-qualifier prepass', () => {
  // 4817303710: processRule built a qualifier for EVERY selector of
  // EVERY rule before checking whether any wrapper was needed, so a
  // plain declaration-only rule with 2 parents × 17 `&` enumerated
  // 131,072 combinations and died with RangeError (empty CSS, verified
  // in the round-15 report: branched 403 ms, decl-only 1,053 ms, both
  // RangeError). Branch qualifiers are now computed lazily — only for
  // rules that emit branched wrappers — so declaration-only rules never
  // enumerate. compileScoped fails the test when compileStyle reports
  // errors, so reaching the assertions below is itself the regression
  // check.
  const manyAmpersands = '& '.repeat(17).trim()
  const declOnly = compileScoped(
    `.a, .b { ${manyAmpersands}, :slotted(.c) { color: red; } }`,
  )
  expect(declOnly).toMatch('color: red')
  // Control: the same shape with a small `&` count still compiles the
  // same way it did before (no behavior change for ordinary input).
  const small = compileScoped(
    `.a, .b { & &, :slotted(.c) { color: red; } }`,
  )
  expect(small).toMatch('color: red')
})

test('fix #15205 (round 15): each & substitutes one grouped :is() selector', () => {
  // 4817303713: the old cartesian substitution replaced each `&` with
  // ONE context member independently, so `.active&` against
  // `.outer .mid` became `.active.outer .mid` — `.active` tested on
  // `.outer` instead of `.mid`, the subject — and a scoped `.b` under
  // `.outer > .mid.active` lost red (verified in Chromium 131). Each
  // `&` now becomes ONE `:is(<full context list>)`, which keeps
  // `.active` on the subject and keeps every `&` occurrence correlated
  // to the same parent.
  const subject = compileScoped(
    `.outer .mid { .active& > :slotted(.a), .active& > .b { color: red; > span { color: blue; } } }`,
  )
  expect(subject).toMatch(
    '&[data-v-test-s]:where(.active:is(.outer .mid) > .a)',
  )
  expect(subject).toMatch(
    '&[data-v-test]:where(.active:is(.outer .mid) > .b)',
  )
  expect(subject).not.toMatch(':where(.active.outer .mid')
  expect((subject.match(/color: blue/g) || []).length).toBe(1)
  // Negation: the whole parent list stays inside `:not()`, so
  // `&:not(&.blocked)` against `.x, .y` can no longer admit an
  // `.x.blocked` via the `.x:not(.y.blocked)` disjunct.
  const negation = compileScoped(
    `.x, .y { &:not(&.blocked), :slotted(.c) { color: red; > span { color: blue; } } }`,
  )
  expect(negation).toMatch(
    '&[data-v-test]:where(:is(.x, .y):not(:is(.x, .y).blocked))',
  )
  expect(negation).toMatch('&[data-v-test-s]:where(.c)')
  expect(negation).not.toMatch(':where(.x:not(.y.blocked)')
  expect(negation).not.toMatch(':where(.y:not(.x.blocked)')
  expect((negation.match(/color: blue/g) || []).length).toBe(1)
  // Control: the decl-only path is untouched — it never expanded.
  const declOnly = compileScoped(
    `.x, .y { &:not(&.blocked), :slotted(.c) { color: red; } }`,
  )
  expect(declOnly).toMatch('&[data-v-test]:not(&.blocked),.c[data-v-test-s]')
})

test('fix #15205 (round 15): :is() / :where() alternatives keep their own slot policy', () => {
  // 4817303704: the recursive check assigned the whole `:where()` to
  // the slot group, so the only wrapper naming `.a` demanded
  // `[data-v-test-s]` and an `.a` with only `[data-v-test]` lost red
  // (verified in Chromium 131). Each top-level `:is()` / `:where()`
  // alternative now classifies on its own: `.a` stays plain, `.b`
  // stays slot, `.c` stays plain.
  const fixed = compileScoped(
    `:where(.a, :slotted(.b)), .c { color: red; > span { color: blue; } }`,
  )
  expect(fixed).toMatch(/&\[data-v-test\]:where\(\.a, \.c\) \{\s*color: red/)
  expect(fixed).toMatch(/&\[data-v-test-s\]:where\(\.b\) \{\s*color: red/)
  expect(fixed).not.toMatch('&[data-v-test-s]:where(:where(.a,.b))')
  expect(fixed).not.toMatch('&[data-v-test]:where(.b)')
  expect((fixed.match(/color: blue/g) || []).length).toBe(1)
  // `:is()` behaves the same way.
  const isForm = compileScoped(
    `:is(.a, :slotted(.b)), .c { color: red; > span { color: blue; } }`,
  )
  expect(isForm).toMatch(/&\[data-v-test\]:where\(\.a, \.c\) \{\s*color: red/)
  expect(isForm).toMatch(/&\[data-v-test-s\]:where\(\.b\) \{\s*color: red/)
  expect((isForm.match(/color: blue/g) || []).length).toBe(1)
  // Control: `:has()` / `:not()` are conditions, not alternatives —
  // their contents are NOT split — and a `:slotted()` inside a
  // condition does not make the subject slotted (round 16 / F4,
  // 4817466847): the whole list is one plain branch, so a single bare
  // `&[data-v-test]` wrapper covers both the `:has()` subject and
  // `.c`, exactly like the merge base.
  const hasForm = compileScoped(
    `:has(:is(.a, :slotted(.b))), .c { color: red; > span { color: blue; } }`,
  )
  expect(hasForm).toMatch(/&\[data-v-test\] \{\s*color: red/)
  expect(hasForm).not.toMatch('data-v-test-s')
  expect((hasForm.match(/color: blue/g) || []).length).toBe(1)
  // Control: the decl-only path is untouched.
  const declOnly = compileScoped(
    `:where(.a, :slotted(.b)), .c { color: red; }`,
  )
  expect(declOnly).toMatch(
    ':where(.a[data-v-test],.b[data-v-test-s]), .c[data-v-test]',
  )
})

test('fix #15205 (round 16): :hover outside a global :is() alternative survives', () => {
  // 4817466860: expansion spliced the `:global(.b)` alternative raw,
  // so stripScopePseudos whole-replaced the expanded branch
  // `:global(.b):hover` with `.b` and dropped `:hover` — an unscoped,
  // unhovered `.b` then matched `&:where(.b)` through the ordinary
  // `.b` branch (verified in Chromium 131). The `:global()` is now
  // unwrapped inside its own alternative, so the branch keeps the
  // outer condition (`.b:hover`) while staying global (no scope id).
  const fixed = compileScoped(
    `:is(.a, :global(.b)):hover, .b { color: red; > span { color: blue; } }`,
  )
  expect(fixed).toMatch(/&\[data-v-test\]:where\(\.a:hover, \.b\) \{\s*color: red/)
  expect(fixed).toMatch(/&:where\(\.b:hover\) \{\s*color: red/)
  expect(fixed).not.toMatch('&:where(.b) {')
  expect((fixed.match(/color: blue/g) || []).length).toBe(1)
  // Control: the decl-only path is untouched.
  const declOnly = compileScoped(
    `:is(.a, :global(.b)):hover, .b { color: red; }`,
  )
  expect(declOnly).toMatch(':is(.a[data-v-test],.b):hover, .b[data-v-test]')
})

test('fix #15205 (round 16): complex :is() alternatives stay grouped in qualifiers', () => {
  // 4817466863: splicing the complex alternative `.outer > .b` raw
  // re-attached the `.active` prefix to `.outer`
  // (`.active.outer > .b`), so a scoped `.b.active` directly under a
  // plain `.outer` lost red (verified in Chromium 131). A complex
  // alternative behind a same-compound prefix is now wrapped back into
  // its functional pseudo, so `.active` stays on the subject.
  const fixed = compileScoped(
    `.active:is(.outer > .b), :slotted(.x) { color: red; > span { color: blue; } }`,
  )
  expect(fixed).toMatch(
    /&\[data-v-test\]:where\(\.active:is\(\.outer > \.b\)\) \{\s*color: red/,
  )
  expect(fixed).toMatch(/&\[data-v-test-s\]:where\(\.x\) \{\s*color: red/)
  expect(fixed).not.toMatch(':where(.active.outer > .b)')
  expect((fixed.match(/color: blue/g) || []).length).toBe(1)
  // Control: no prefix — a single-alternative `:is()` is now left
  // factored by the round-16 / F6 fast path (uniform policy, no
  // expansion) instead of spliced raw; `:is(X)` is exactly `X`, so
  // the qualifier is unchanged in meaning.
  const noPrefix = compileScoped(
    `:is(.outer > .b), :slotted(.x) { color: red; > span { color: blue; } }`,
  )
  expect(noPrefix).toMatch(
    /&\[data-v-test\]:where\(:is\(\.outer > \.b\)\) \{\s*color: red/,
  )
  // Control: the decl-only path is untouched.
  const declOnly = compileScoped(
    `.active:is(.outer > .b), :slotted(.x) { color: red; }`,
  )
  expect(declOnly).toMatch(
    '.active[data-v-test]:is(.outer > .b),.x[data-v-test-s]',
  )
})

test('fix #15205 (round 16): nested global qualifier stays tied to its own branch', () => {
  // 4817466849: the global wrapper `&:where(.b)` re-expanded `&`
  // against the whole parent list, so the `+ .b` sibling branch
  // admitted an unscoped sibling `.b` to red (verified in Chromium
  // 131). A global branch's qualifier is now resolved against its own
  // nesting context (`.outer .b`), so the sibling fails the qualifier
  // while the descendant still matches.
  const fixed = compileScoped(
    `.outer { + .b, :global(.b) { color: red; > span { color: blue } } }`,
  )
  expect(fixed).toMatch(/&\[data-v-test\]:where\(\.outer \+ \.b\) \{\s*color: red/)
  expect(fixed).toMatch(/&:where\(\.outer \.b\) \{\s*color: red/)
  expect(fixed).not.toMatch('&:where(.b) {')
  expect((fixed.match(/color: blue/g) || []).length).toBe(1)
  // Control: a global branch holding `&` keeps qualifier `.b` — its
  // `&` already substituted the context before the global replacement
  // discarded it, and the wrapper's own `&` re-supplies it.
  const amp = compileScoped(
    `.outer { & > :slotted(.a), & :global(.b) { color: red; > span { color: blue; } } }`,
  )
  expect(amp).toMatch(/&:where\(\.b\) \{\s*color: red/)
  expect(amp).not.toMatch(':where(.outer .b)')
  // Control: the decl-only path is untouched.
  const declOnly = compileScoped(
    `.outer { + .b, :global(.b) { color: red; } }`,
  )
  expect(declOnly).toMatch('+ .b[data-v-test],.b')
})

test('fix #15205 (round 16): :has() subject keeps the scope id, not the slot id', () => {
  // 4817466847: `isSlottedSelector` counted `:slotted()` inside the
  // `:has()` condition, so the whole selector was classified slotted
  // and the only `:has()` wrapper demanded `[data-v-test-s]` on the
  // subject — a scoped subject with a plain `.a` descendant lost red
  // (verified in Chromium 131). Slot pseudos inside conditions no
  // longer set the subject policy; the subject stays plain, like the
  // merge base.
  const fixed = compileScoped(
    `:has(:is(.a, :slotted(.b))), .c { color: red; > span { color: blue; } }`,
  )
  expect(fixed).toMatch(/&\[data-v-test\] \{\s*color: red/)
  expect(fixed).not.toMatch('data-v-test-s')
  expect((fixed.match(/color: blue/g) || []).length).toBe(1)
  // Control: a top-level `:slotted()` alternative still splits into
  // its own slotted branch — only CONDITIONS are exempt.
  const topLevel = compileScoped(
    `:has(.a), :slotted(.b) { color: red; > span { color: blue; } }`,
  )
  expect(topLevel).toMatch(/&\[data-v-test\]:where\(:has\(\.a\)\) \{\s*color: red/)
  expect(topLevel).toMatch(/&\[data-v-test-s\]:where\(\.b\) \{\s*color: red/)
  // Control: the decl-only path is untouched.
  const declOnly = compileScoped(
    `:has(:is(.a, :slotted(.b))), .c { color: red; }`,
  )
  expect(declOnly).toMatch(
    '[data-v-test]:has(:is(.a, :slotted(.b))), .c[data-v-test]',
  )
})

test('fix #15205 (round 16): pseudo-element declarations survive @media nesting detection', () => {
  // 4817466856: nested-rule detection through `@media` moved `content`
  // into an `&[data-v-test]` wrapper, but `&` re-expands to the parent
  // list and the id lands after `::before`
  // (`.b::before[data-v-test]`), which is invalid — `content`
  // disappeared for `::before` (verified in Chromium 131:
  // `getComputedStyle(b, '::before').content` was `none`). When the
  // selector list holds a pseudo-element, declarations now stay on the
  // parent rule, whose own rewrite already places the id before the
  // pseudo-element.
  const fixed = compileScoped(
    `.a, .b::before { content: "x"; @media (min-width: 1px) { > span { color: blue } } }`,
  )
  expect(fixed).toMatch(
    `.a[data-v-test], .b[data-v-test]::before { content: "x";`,
  )
  expect(fixed).not.toMatch('&[data-v-test]')
  expect(fixed).not.toMatch('::before[data-v-test]')
  expect(fixed).toMatch('> span[data-v-test]')
  // Control: without a pseudo-element the `&` wrapper path is
  // unchanged.
  const noPseudo = compileScoped(
    `.a, .b { content: "x"; @media (min-width: 1px) { > span { color: blue } } }`,
  )
  expect(noPseudo).toMatch(/&\[data-v-test\] \{\s*content: "x"/)
  // Control: the decl-only path is untouched.
  const declOnly = compileScoped(`.a, .b::before { content: "x"; }`)
  expect(declOnly).toMatch('.a[data-v-test], .b[data-v-test]::before')
})

test('fix #15205 (round 16): :is() / :where() groups expand only when policies mix', () => {
  // Body-only perf, round 16 / F6 (review 6211577417): expanding N
  // top-level `:is()` / `:where()` groups enumerated the cartesian
  // product of their alternatives — 2^18 combinations for 18
  // `:is(.a, .b)` groups — even when every alternative shared one
  // scope policy, so the 18-group case OOMed the heap at ~2 GB and
  // the 12-group mixed case wrote a 174 KB qualifier, all for
  // branches that collapse into a single group. A selector whose
  // alternatives all share one policy now skips expansion entirely
  // (the unexpanded selector in a `:where()` qualifier matches
  // exactly the union of its expanded combinations), and a mixed
  // selector expands only its mixed pseudos, leaving the uniform
  // groups factored in the qualifier.
  const grp18 = Array(18).fill(':is(.a, .b)').join(' ')
  const single = compileScoped(
    `${grp18} { color: red; > span { color: blue; } }`,
  )
  // Reaching the assertions is itself the regression check: before
  // the fix this OOMed (~64 s, heap 2 GB). The single plain branch
  // takes the bare `&` wrapper, byte-identical to the merge base.
  expect(single).toMatch('&[data-v-test] { color: red;')
  expect(single).not.toMatch(':where(')
  expect(single).toMatch('> span[data-v-test]')
  expect(single.length).toBeLessThan(500)
  // Mixed list, slotted selector separate: the 12-group chain stays
  // factored in the plain qualifier instead of 4,096 combinations.
  const grp12 = Array(12).fill(':is(.a, .b)').join(' ')
  const mixed = compileScoped(
    `${grp12}, :slotted(.x) { color: red; > span { color: blue; } }`,
  )
  expect(mixed).toMatch(`&[data-v-test]:where(${grp12}) { color: red;`)
  expect(mixed).toMatch('&[data-v-test-s]:where(.x) { color: red;')
  expect(mixed.length).toBeLessThan(1000)
  // One mixed pseudo + uniform rest: one entry per mixed alternative,
  // uniform groups intact in each qualifier.
  const uniform11 = Array(11).fill(':is(.c, .d)').join(' ')
  const factored = compileScoped(
    `:is(.a, :slotted(.b)) ${uniform11} { color: red; > span { color: blue; } }`,
  )
  expect(factored).toMatch(`&[data-v-test]:where(.a ${uniform11})`)
  expect(factored).toMatch(`&[data-v-test-s]:where(.b ${uniform11})`)
  expect(factored.length).toBeLessThan(1000)
  // Small genuinely-mixed selector still splits into plain + slotted
  // branches, with the uniform group factored.
  const small = compileScoped(
    `:is(.a, :slotted(.b)) :is(.c, .d) { color: red; > span { color: blue; } }`,
  )
  expect(small).toMatch('&[data-v-test]:where(.a :is(.c, .d))')
  expect(small).toMatch('&[data-v-test-s]:where(.b :is(.c, .d))')
  // All-mixed 2-group selector: the slotted choice absorbs the rest,
  // so the qualifier stays factored and both policies stay exact.
  const allMixed = compileScoped(
    `:is(.a, :slotted(.b)) :is(.c, :slotted(.d)) { color: red; > span { color: blue; } }`,
  )
  expect(allMixed).toMatch('&[data-v-test]:where(.a .c)')
  expect(allMixed).toMatch('&[data-v-test-s]:where(.b .c,')
  expect(allMixed).toMatch(':is(.a,.b)')
})

test('fix #15205 (round 17): mixed global choice resolves before slot enumeration', () => {
  // 4817906325: `:is(.a, :global(.g))` + 18 `:is(.x, :slotted(.y))`
  // groups enumerated all 2^18 slot combinations before the global
  // choice was ever reached — n18 died with `RangeError: Maximum call
  // stack size exceeded` after 76,9 dtk (clean, single-process) with
  // no output at all. The mixed group holding a global alternative is
  // now expanded first (its global branch collapses the rest via the
  // fast path), and a chosen slotted alternative anchors its branch:
  // with no global left to select, the remaining groups stay factored
  // in one entry per anchor position. Total entries for n18: 2 plain
  // + 36 slotted (was 2^19). Round 21 / m2 (4819179604): the `.g`
  // choice no longer gets its own unscoped global branch — every
  // combination's subject here is plain (`.x`) or slotted (`.y`), so
  // the `.g` variants live in the plain / slotted branches, scoped
  // like the `.a` ones (an unscoped `.g` branch let unscoped subjects
  // under `.g` take red, verified in Chromium 131).
  const slots2 = Array(2).fill(':is(.x, :slotted(.y))').join(' ')
  const fixed = compileScoped(
    `:is(.a, :global(.g)) ${slots2} { color: red; > span { color: blue; } }`,
  )
  // Plain branch: all-plain, one entry per first-group choice.
  expect(fixed).toMatch(
    /&\[data-v-test\]:where\(\.a \.x \.x, \.g \.x \.x\) \{\s*color: red/,
  )
  // Slotted branch: the 2 anchor entries per first-group choice —
  // anchor at group 1 (`.y .x`) and anchor at group 2 (group 1 still
  // factored) — whose union is the combinations with >= 1 slotted
  // choice.
  expect(fixed).toMatch(
    /&\[data-v-test-s\]:where\(\.a\s+\.y \.x, \.a :is\(\.x,\s*\.y\)\s+\.y, \.g\s+\.y \.x, \.g :is\(\.x,\s*\.y\)\s+\.y\) \{\s*color: red/,
  )
  // No global branch: no combination's subject is global.
  expect(fixed).not.toMatch('&:where(')
  expect((fixed.match(/color: blue/g) || []).length).toBe(1)
  // n18: reaching the assertions is itself the regression check.
  const slots18 = Array(18).fill(':is(.x, :slotted(.y))').join(' ')
  const big = compileScoped(
    `:is(.a, :global(.g)) ${slots18} { color: red; > span { color: blue; } }`,
  )
  expect(big.length).toBeLessThan(10000)
  // 18 slotted anchors + 1 plain `.a` = 19 occurrences of `.a `.
  expect((big.match(/\.a /g) || []).length).toBe(19)
  expect(big).toMatch('&[data-v-test]:where(.a .x')
  expect(big).toMatch(', .g .x')
  expect((big.match(/color: blue/g) || []).length).toBe(1)
  // Control: the decl-only path is untouched.
  const declOnly = compileScoped(
    `:is(.a, :global(.g)) ${slots2} { color: red; }`,
  )
  expect(declOnly).toMatch(
    ':is(.a[data-v-test],.g) :is(.x, :slotted(.y)) :is(.x, :slotted(.y))',
  )
})

test('fix #15205 (round 17): qualifiers stay factored when several groups can select global', () => {
  // 4817906332: 18× `:is(.a, :slotted(.b), :global(.g))` enumerated
  // 2^19 − 1 = 524,287 entries before grouping into 3 policies — n18
  // died with `RangeError: Maximum call stack size exceeded` after
  // 68,8 dtk (clean, single-process) with no output at all. The
  // combination space is now split BY POLICY: one global entry per
  // (group, global alternative) with every other group factored, and
  // the no-global space recurses with the global alternatives
  // stripped, so the round-17 / M1 slotted anchor fires there. Total
  // entries for n18: 2 plain + 36 slotted anchors + 1 global (was
  // 524,287). The factored qualifiers keep the same match union as
  // the enumerated form (verified at n2: slotted `.b .a,
  // :is(.a,.b) .b` = the 3 slotted combinations; global `.g
  // :is(.a,.b,.g), :is(.a,.b,.g) .g` = the 5 global ones). Round 21 /
  // m2 (4819179604): a global choice in a NON-subject group no longer
  // globalises the combination — (`.g`, `.a`) is plain and (`.g`,
  // `.b`) is slotted now, so the global branch holds only the 3
  // combinations whose SUBJECT is `.g`; the anchor recursion re-derives
  // the slotted set per global prefix, so n18 grows to ~39 KB (still
  // linear, no crash — the old <10000 bound was set on the
  // over-matching output).
  const groups2 = Array(2)
    .fill(':is(.a, :slotted(.b), :global(.g))')
    .join(' ')
  const fixed = compileScoped(
    `${groups2} { color: red; > span { color: blue; } }`,
  )
  // Plain branch: all-plain, one entry per first-group choice.
  expect(fixed).toMatch(/&\[data-v-test\]:where\(\.a \.a, \.g \.a\) \{\s*color: red/)
  // Slotted branch: the 2 anchors — anchor at group 1 (group 2 plain)
  // and anchor at group 2 (group 1 still factored) — whose union is
  // the 3 combinations with >= 1 slotted choice and no global one,
  // plus the `.g`-first-group variants.
  expect(fixed).toMatch(
    /&\[data-v-test-s\]:where\(\.b \.a, :is\(\.a,\s*\.b\)\s+\.b, \.g\s+\.b\) \{\s*color: red/,
  )
  // Global branch: one factored entry — the subject is `.g`, other
  // groups factored.
  expect(fixed).toMatch(
    /&:where\(:is\(\.a,\s*\.b,\s*\.g\) \.g\) \{\s*color: red/,
  )
  // The old enumerated slotted qualifier must be gone.
  expect(fixed).not.toMatch(':where(.a  .b, .b .a, .b  .b)')
  expect((fixed.match(/color: blue/g) || []).length).toBe(1)
  // n18: reaching the assertions is itself the regression check.
  const groups18 = Array(18)
    .fill(':is(.a, :slotted(.b), :global(.g))')
    .join(' ')
  const big = compileScoped(
    `${groups18} { color: red; > span { color: blue; } }`,
  )
  expect(big.length).toBeLessThan(50000)
  expect(big).toMatch('&[data-v-test]:where(.a .a')
  expect(big).toMatch('&[data-v-test-s]:where(.b .a')
  expect(big).toMatch('&:where(:is(.a,.b,.g)')
  expect((big.match(/color: blue/g) || []).length).toBe(1)
  // Control: the decl-only path is untouched.
  const declOnly = compileScoped(`${groups2} { color: red; }`)
  expect(declOnly).toMatch(
    ':is(.a[data-v-test],.b[data-v-test-s],.g) :is(.a, :slotted(.b), :global(.g))',
  )
})

test('fix #15205 (round 17): implicit ancestor lists stay grouped instead of enumerating', () => {
  // 4817906341: 18 nested `.a, .b` rules with a declaration-only
  // `.leaf` computed 2^18 = 262,144 ancestor strings — n18 took 62,8
  // dtk (clean, single-process) for a 232-byte output identical to the
  // merge base. The nesting context is now computed lazily, only when
  // a qualifier can touch it at all (never for this decl-only leaf),
  // and each implicit-descendant step contributes one grouped `:is()`
  // reference instead of one string per context member.
  const nest = (depth: number, inner: string): string => {
    let s = inner
    for (let i = 0; i < depth; i++) s = `.a, .b { ${s} }`
    return s
  }
  const fixed = compileScoped(nest(18, `.leaf { color: red; }`))
  expect(fixed).toMatch('.leaf[data-v-test] { color: red;')
  expect(fixed.length).toBe(232)
  // Control: the leaf WITH a nested rule also stays linear — its
  // qualifier never touches the context either.
  const nested = compileScoped(
    nest(18, `.leaf { color: red; > span { color: blue; } }`),
  )
  expect(nested.length).toBe(275)
  expect((nested.match(/color: blue/g) || []).length).toBe(1)
  // Control: a qualifier that DOES need the context still resolves —
  // `&` under two levels of `.a, .b` keeps naming both members,
  // grouped (same match union as the old enumerated spelling).
  // Round 20 / M2 (4818821324): the context is now a factored chain —
  // one `:is(...)` factor per level — instead of one full string per
  // member embedding the whole previous context, which doubled the
  // text per level (N=18: 3,1 MB / 59 dtk). The factored qualifier
  // matches the same union (verified in Chromium 131 at N=2).
  const amp = compileScoped(
    `.a, .b { .c, .d { & .e, :slotted(.f) { color: red; > span { color: blue; } } } }`,
  )
  expect(amp).toMatch(
    '&[data-v-test]:where(:is(:is(.a, .b) :is(.c, .d)) .e)',
  )
  expect(amp).toMatch('&[data-v-test-s]:where(.f)')
  // Control: the decl-only path is untouched.
  const declOnly = compileScoped(nest(2, `.leaf { color: red; }`))
  expect(declOnly).toMatch('.leaf[data-v-test]')
})

test('fix #15205 (round 18): complex alternative stays grouped after a combinator', () => {
  // 4818389788: `.outer > :is(.p > .a, :global(.g)) + :is(.y, :global(.y))`
  // with a nested rule expanded the left group first and spliced the
  // complex alternative `.p > .a` raw after the `>` combinator, emitting
  // `.outer > .p > .a + .y` — a separate `.p` child of `.outer` — so a
  // `.y` directly under `.p.outer` after `.a` lost red (verified in
  // Chromium 131; regression of the round-17 M1 fix). A complex
  // alternative behind ANY preceding node now stays wrapped in its
  // functional pseudo, so the qualifier keeps `:is(.p > .a)`.
  const fixed = compileScoped(
    `.outer > :is(.p > .a, :global(.g)) + :is(.y, :global(.y)) { color: red; > span { color: blue; } }`,
  )
  // Round 21 / m2 (4819179604): the (`.g`, `.y`) combination — global
  // choice in the ancestor group, plain subject — is plain now, not
  // global; the global branch holds only the subject-`.y`-global
  // combinations.
  expect(fixed).toMatch(
    /&\[data-v-test\]:where\(\.outer > :is\(\.p > \.a\) \+ \.y, \.outer > \.g \+ \.y\) \{\s*color: red/,
  )
  expect(fixed).toMatch(
    /&:where\(\.outer > :is\(\.p > \.a,\.g\) \+ \.y\) \{\s*color: red/,
  )
  expect(fixed).not.toMatch(':where(.outer > .p > .a + .y)')
  expect((fixed.match(/color: blue/g) || []).length).toBe(1)
  // Control: descendant combinator before the group — same defect.
  const desc = compileScoped(
    `.outer :is(.p > .a, :global(.g)) + :is(.y, :global(.y)) { color: red; > span { color: blue; } }`,
  )
  expect(desc).toMatch(
    /&\[data-v-test\]:where\(\.outer :is\(\.p > \.a\) \+ \.y, \.outer \.g \+ \.y\) \{\s*color: red/,
  )
  expect(desc).not.toMatch(':where(.outer .p > .a + .y)')
  expect((desc.match(/color: blue/g) || []).length).toBe(1)
  // Control: the decl-only path is untouched.
  const declOnly = compileScoped(
    `.outer > :is(.p > .a, :global(.g)) + :is(.y, :global(.y)) { color: red; }`,
  )
  expect(declOnly).toMatch(
    '.outer[data-v-test] > :is(.p > .a, :global(.g)) + :is(.y, :global(.y))',
  )
})

test('fix #15205 (round 18): nested slot-only groups stay factored instead of enumerating', () => {
  // 4818389785: `:is(.a, :global(.g))` + n `:is(:is(.x, :slotted(.y)),
  // :slotted(.z))` groups enumerated 3^n combinations — n10 took 63,3
  // dtk / 1,75 MB at 2754b774 and n18 never finished in 240 dtk. The
  // inner alternative `:is(.x, :slotted(.y))` has a null policy (mixed
  // plain/slotted), which canSelectGlobal treated as global-capable, so
  // the round-17 / M1 slotted anchor never fired — even though no
  // `:global()` exists anywhere inside the nested groups. A null policy
  // is now resolved by recursion (a real nested global still counts),
  // so the anchor fires and the remaining groups stay factored: total
  // entries for n18 are 2 plain + 72 slotted anchors (was 3^18).
  // Round 21 / m2 (4819179604): the `.g` choice no longer gets its own
  // unscoped global branch — every combination's subject here is plain
  // (`.x`) or slotted (`.y` / `.z`), so the `.g` variants live in the
  // plain / slotted branches, scoped like the `.a` ones; n18 grows to
  // ~15 KB (still linear, no crash — the old <10000 bound was set on
  // the over-matching output). The factored qualifiers keep the same
  // match union as the enumerated form (verified at n4: slotted sets
  // equal, 80/80 — now 160/160 with both prefixes).
  const groups4 = Array(4)
    .fill(':is(:is(.x, :slotted(.y)), :slotted(.z))')
    .join(' ')
  const fixed = compileScoped(
    `:is(.a, :global(.g)) ${groups4} { color: red; > span { color: blue; } }`,
  )
  // Plain branch: all-plain, one entry per first-group choice.
  expect(fixed).toMatch(
    /&\[data-v-test\]:where\(\.a \.x \.x \.x \.x, \.g \.x \.x \.x \.x\) \{\s*color: red/,
  )
  // Slotted branch: 16 factored anchors (2 per position per prefix)
  // whose union is the 2 × (3^4 − 1) = 160 combinations with >= 1
  // slotted choice.
  expect(fixed).toMatch(
    /&\[data-v-test-s\]:where\(\.a\s+\.y \.x \.x \.x, \.a\s+\.z \.x \.x \.x, \.a :is\(:is\(\.x,\s*\.y\),\.z\)\s+\.y \.x \.x/,
  )
  expect(fixed).toMatch(
    /\.g :is\(:is\(\.x,\s*\.y\),\.z\) :is\(:is\(\.x,\s*\.y\),\.z\) :is\(:is\(\.x,\s*\.y\),\.z\)\s+\.z\) \{\s*color: red/,
  )
  // The old partially-enumerated spelling must be gone.
  expect(fixed).not.toMatch(':is(.x,.y)  .y')
  // No global branch: no combination's subject is global.
  expect(fixed).not.toMatch('&:where(')
  expect((fixed.match(/color: blue/g) || []).length).toBe(1)
  // n18: reaching the assertions is itself the regression check.
  const groups18 = Array(18)
    .fill(':is(:is(.x, :slotted(.y)), :slotted(.z))')
    .join(' ')
  const big = compileScoped(
    `:is(.a, :global(.g)) ${groups18} { color: red; > span { color: blue; } }`,
  )
  expect(big.length).toBeLessThan(20000)
  // 36 slotted anchors + 1 plain `.a` = 37 occurrences of `.a `.
  expect((big.match(/\.a /g) || []).length).toBe(37)
  expect(big).toMatch('&[data-v-test]:where(.a .x')
  expect(big).toMatch(', .g .x')
  expect((big.match(/color: blue/g) || []).length).toBe(1)
  // Guard: a nested group that REALLY holds a global alternative is
  // still treated as global-capable — but the `.h` choices now land in
  // the branch their SUBJECT belongs to (round 21 / m2, 4819179604):
  // `.h` is an ancestor-global choice, the subjects are plain `.x` /
  // slotted `.y` / `.z`, so there is no unscoped global branch anymore
  // — the `.h` variants sit in the plain / slotted branches instead
  // (7 occurrences of `.h`: 2 plain + 4 slotted + 1 in the parent-rule
  // header that echoes the source selector). Coverage is unchanged:
  // 4 plain + 14 slotted = all 18 combinations.
  const nestedGlobal = compileScoped(
    `:is(.a, :global(.g)) :is(:is(.x, :global(.h)), :slotted(.z)) :is(:is(.x, :slotted(.y)), :slotted(.z)) { color: red; > span { color: blue; } }`,
  )
  expect(nestedGlobal).toMatch(
    /&\[data-v-test\]:where\(\.a \.x \.x, \.a \.h \.x, \.g \.x \.x, \.g \.h \.x\) \{\s*color: red/,
  )
  expect(nestedGlobal).toMatch(
    /&\[data-v-test-s\]:where\(\.a\s+\.z \.x, \.a \.x\s+\.y, \.a \.h\s+\.y, \.a\s+\.z\s+\.y, \.a \.x\s+\.z, \.a \.h\s+\.z, \.a\s+\.z\s+\.z, \.g\s+\.z \.x, \.g \.x\s+\.y, \.g \.h\s+\.y, \.g\s+\.z\s+\.y, \.g \.x\s+\.z, \.g \.h\s+\.z, \.g\s+\.z\s+\.z\) \{\s*color: red/,
  )
  expect(nestedGlobal).not.toMatch('&:where(')
  expect((nestedGlobal.match(/\.h/g) || []).length).toBe(7)
  expect((nestedGlobal.match(/color: blue/g) || []).length).toBe(1)
  // Control: the decl-only path is untouched.
  const declOnly = compileScoped(
    `:is(.a, :global(.g)) ${groups4} { color: red; }`,
  )
  expect(declOnly).toMatch(
    ':is(.a[data-v-test],.g) :is(:is(.x, :slotted(.y)), :slotted(.z)) :is(:is(.x, :slotted(.y)), :slotted(.z)) :is(:is(.x, :slotted(.y)), :slotted(.z)) :is(:is(.x, :slotted(.y)), :slotted(.z))',
  )
})

test('fix #15205 (round 20): uniformly-global ancestor group must not globalise a plain subject', () => {
  // 4818821313 (M1a): `:is(:global(.g), :is(:global(.h)))` is an
  // all-global ANCESTOR group and the subject group is mixed, but
  // uniformBranchPolicy short-circuited to 'global' because ONE group
  // was all-global, so expansion returned a single global entry and
  // the declarations leaked: `.a` matched without `[data-v-test]`
  // (verified in Chromium 131) and the `.x` branch was lost. 'global'
  // is now returned only when the SUBJECT compound itself is uniformly
  // global, and the global flag is threaded through expansion only for
  // a global alternative chosen in the subject — an ancestor-global
  // choice no longer globalises the branch (the stripped recursion
  // then still classified the `.a` / `.b` branches global, so the
  // threading fix is part of this change, not an afterthought).
  const fixed = compileScoped(
    `:is(:global(.g), :is(:global(.h))) :is(:is(.a, :slotted(.b)), :global(.x)) { color: red; > span { color: blue; } }`,
  )
  // Plain branch: `.a` under `.g` / `.h`, scoped. Round 21 / M1
  // (4819179600): the all-global ancestor group stays factored in the
  // qualifier (`:is(.g, :is(.h)) .a`) instead of being enumerated
  // into `.g .a, .h .a` — same match union, one entry.
  expect(fixed).toMatch(
    '&[data-v-test]:where(:is(.g, :is(.h)) .a) { color: red;',
  )
  // Slotted branch: `.b` under `.g` / `.h`, slot-scoped (same
  // factoring; the doubled space is splice spacing, cosmetic).
  expect(fixed).toMatch(
    /&\[data-v-test-s\]:where\(:is\(\.g, :is\(\.h\)\)\s+\.b\) \{\s*color: red/,
  )
  // Global branch: one factored entry for the `.x` choice.
  expect(fixed).toMatch('&:where(:is(.g, :is(.h)) .x) { color: red;')
  // The single-global-entry collapse must be gone.
  expect(fixed).not.toMatch(/&\s*\{\s*color: red/)
  expect((fixed.match(/color: blue/g) || []).length).toBe(1)
  // Control: the decl-only path is untouched (pre-existing upstream
  // behaviour for `:global()` in a later `:is()` group).
  const declOnly = compileScoped(
    `:is(:global(.g), :is(:global(.h))) :is(:is(.a, :slotted(.b)), :global(.x)) { color: red; }`,
  )
  expect(declOnly).toMatch(
    ':is(.g, :is(.h)) :is(:is(.a, :slotted(.b)), :global(.x)) { color: red;',
  )
  // Control: an all-global SUBJECT is still one global entry.
  const allGlobalSubject = compileScoped(
    `.outer :is(:global(.g)) { color: red; > span { color: blue; } }`,
  )
  expect(allGlobalSubject).toMatch('& { color: red;')
  // Control: a global ancestor with a plain subject scopes the
  // subject (the merge base scopes exactly this).
  const globalAncestor = compileScoped(
    `:is(:global(.g)) .a { color: red; > span { color: blue; } }`,
  )
  expect(globalAncestor).toMatch('&[data-v-test] { color: red;')
  // Control: a global alternative chosen IN the subject still threads
  // global, so the leaf stays global.
  const subjectGlobal = compileScoped(
    `:is(.a, :global(.b)):hover { color: red; > span { color: blue; } }`,
  )
  expect(subjectGlobal).toMatch(
    '&[data-v-test]:where(.a:hover) { color: red;',
  )
  expect(subjectGlobal).toMatch('&:where(.b:hover) { color: red;')
})

test('fix #15205 (round 20): stripping must not touch groups without a global alternative', () => {
  // 4818821313 (M1b): the factored strip loop ran over ALL groups, so
  // `:is(div)` — which holds no global alternative — was stripped and
  // its lone alternative spliced raw into the compound (`.host:is(div)`
  // -> `.hostdiv`), so a `div.host.a` lost `color: red` (verified in
  // Chromium 131). Only the groups that emit global anchors
  // (`globalGroups`) are stripped now; the plain entry keeps
  // `.host:is(div).a`.
  const fixed = compileScoped(
    `.host:is(div):is(.a, :global(.g)) { color: red; > span { color: blue; } }`,
  )
  expect(fixed).toMatch(
    '&[data-v-test]:where(.host:is(div).a) { color: red;',
  )
  expect(fixed).toMatch('&:where(.host:is(div).g) { color: red;')
  expect(fixed).not.toMatch('.hostdiv')
  expect((fixed.match(/color: blue/g) || []).length).toBe(1)
  // Control: the decl-only path is untouched.
  const declOnly = compileScoped(
    `.host:is(div):is(.a, :global(.g)) { color: red; }`,
  )
  expect(declOnly).toMatch(
    '.host[data-v-test]:is(div):is(.a, :global(.g)) { color: red;',
  )
})

test('fix #15205 (round 20): nesting context stays factored instead of doubling per level', () => {
  // 4818821324 (M2): the `amp` leaf (`& .e, :slotted(.f)` + nested
  // rule) under N `.a, .b` ancestors built one full context string
  // per member, each embedding the whole previous context — the text
  // doubled per level (N=18: 3.146.046 B / 58,9 dtk; the full variant
  // with its own `.c, .d` level OOMed the heap). The context is now a
  // factored chain — one `:is(.a, .b)` factor per implicit-descendant
  // level — so N=18 compiles in milliseconds at 551 B. The chain is
  // the same match union as the enumerated form (a descendant
  // combinator distributes over a union; verified in Chromium 131 at
  // N=2, old vs new qualifier match the same 5 elements).
  const nest = (depth: number, inner: string): string => {
    let s = inner
    for (let i = 0; i < depth; i++) s = `.a, .b { ${s} }`
    return s
  }
  const ampLeaf = `& .e, :slotted(.f) { color: red; > span { color: blue; } }`
  // N=2: the qualifier is the two-factor chain, `&`-substituted.
  const amp2 = compileScoped(nest(2, ampLeaf))
  expect(amp2).toMatch(
    '&[data-v-test]:where(:is(:is(.a, .b) :is(.a, .b)) .e)',
  )
  expect(amp2).toMatch('&[data-v-test-s]:where(.f)')
  expect((amp2.match(/color: blue/g) || []).length).toBe(1)
  // N=18: reaching the assertions is itself the regression check.
  const amp18 = compileScoped(nest(18, ampLeaf))
  expect(amp18.length).toBeLessThan(1000)
  expect((amp18.match(/:is\(\.a, \.b\)/g) || []).length).toBe(18)
  expect(amp18).toMatch('&[data-v-test-s]:where(.f)')
  expect((amp18.match(/color: blue/g) || []).length).toBe(1)
  // The full variant (its own `.c, .d` level + 18 outer levels) no
  // longer OOMs.
  const full = compileScoped(
    nest(18, `.c, .d { & .e, :slotted(.f) { color: red; > span { color: blue; } } }`),
  )
  expect(full.length).toBeLessThan(1000)
  expect((full.match(/color: blue/g) || []).length).toBe(1)
  // Control: a level holding an explicit `&` is NOT factored — it
  // keeps the old materialised spelling exactly.
  const ampMember = compileScoped(
    `.a, .b { & .c, .d { & .e, :slotted(.f) { color: red; > span { color: blue; } } } }`,
  )
  expect(ampMember).toMatch(
    '&[data-v-test]:where(:is(:is(.a, .b) .c, :is(.a, .b) .d) .e)',
  )
  expect((ampMember.match(/color: blue/g) || []).length).toBe(1)
  // Control: the decl-only path is untouched.
  const declOnly = compileScoped(nest(2, `.leaf { color: red; }`))
  expect(declOnly).toMatch('.leaf[data-v-test]')
})

test('fix #15205 (round 21): uniform groups that cannot change the subject policy stay factored', () => {
  // 4819179600 (M1): one required uniformly-global group plus 18
  // uniform plain groups — the old `every` check rejected the uniform
  // global policy, and `anyGlobalAlt` (set by the uniform group)
  // forced the fallback to expand every plain group in turn: 2^18
  // entries, then RangeError and empty CSS. A uniform group holds no
  // choice, so only a MIXED group holding a global alternative forces
  // expansion now. The verified input separates the groups into
  // descendant compounds (`:is(:global(.g)) :is(.a, .b) ...`), so the
  // subject is the last plain group and the wrapper stays scoped —
  // exactly the upstream output (295 B); the review's literal
  // single-compound reading (`:is(:global(.g)):is(.a, .b)...`) is one
  // global entry instead, because the matched element IS `.g` there.
  const groups18 = Array(18).fill(':is(.a, .b)').join(' ')
  const fixed = compileScoped(
    `:is(:global(.g)) ${groups18} { color: red; > span { color: blue; } }`,
  )
  expect(fixed.length).toBe(295)
  expect(fixed).toMatch('&[data-v-test] { color: red;')
  expect((fixed.match(/color: blue/g) || []).length).toBe(1)
  // Single-compound reading: the matched element IS `.g`, so one
  // global entry.
  const single18 = ':is(:global(.g))' + ':is(.a, .b)'.repeat(18)
  const single = compileScoped(
    `${single18} { color: red; > span { color: blue; } }`,
  )
  expect(single).toMatch('& { color: red;')
  expect((single.match(/color: blue/g) || []).length).toBe(1)
  // Control: the decl-only path is untouched.
  const declOnly = compileScoped(
    `:is(:global(.g)) ${groups18} { color: red; }`,
  )
  expect(declOnly).toMatch(':is(.g) :is(.a, .b)')
})

test('fix #15205 (round 21): uniformly-global ancestor groups stay factored', () => {
  // 4819179610 (M2): 18 uniform all-global ancestor groups — each was
  // skipped by factoredPolicySplit, yet the fallback expanded both
  // alternatives of every group (2^18 entries, then RangeError and
  // empty CSS). A uniform group cannot change the subject policy, so
  // the groups stay factored in one ordinary (scoped) entry — the
  // upstream output (614 B). With an actual global subject the split
  // still happens: two factored entries (plain + global), not one.
  const groups18 = Array(18)
    .fill(':is(:global(.g), :global(.h))')
    .join(' ')
  const fixed = compileScoped(
    `${groups18} .a { color: red; > span { color: blue; } }`,
  )
  // Round 22 / m3 (4819589981): the old exact 614 B locked in a dead
  // output — the outer selector kept `:global()` in all 18 groups, so
  // forgiving `:is()` dropped both alternatives of every group and the
  // rule never painted (verified black in Chromium 131 at 1-level
  // depth; the fixture needs 18 nested ancestors). The nested path
  // now unwraps `:global()` in every group (round 22 / M1, layer 2),
  // so an 18-deep `.a` paints red in Chromium 131 (`.g`, `.h`, and
  // mixed chains) while a 1-level `.a` stays black, and the output
  // shrinks to 272 B. Assert an upper bound — not an exact byte count
  // — plus a valid outer selector, so a future dead output cannot
  // pass on size alone.
  expect(fixed.length).toBeLessThan(300)
  expect(fixed).not.toMatch(':global')
  expect(fixed).toMatch(':is(.g,.h) :is(.g,.h)')
  expect(fixed).toMatch('&[data-v-test] { color: red;')
  expect((fixed.match(/color: blue/g) || []).length).toBe(1)
  // With an actual global subject: two factored entries.
  const split = compileScoped(
    `${groups18} :is(.p, :global(.q)) { color: red; > span { color: blue; } }`,
  )
  expect(split).toMatch('&[data-v-test]:where(')
  expect(split).toMatch('&:where(')
  expect(split).toMatch('.p)')
  expect(split).toMatch('.q)')
  expect((split.match(/color: blue/g) || []).length).toBe(1)
  // Control: the decl-only path is untouched.
  const declOnly = compileScoped(`${groups18} .a { color: red; }`)
  expect(declOnly).toMatch('.a[data-v-test] { color: red;')
})

test('fix #15205 (round 21): direct :global() stays unscoped', () => {
  // 4819179597 (m1): in `:global(.g) .tail` the main rewrite replaces
  // the WHOLE selector with `.g`, but the subject-only policy check
  // classified the branch plain (`.tail` is plain), so the wrapper
  // became `&[data-v-test]` and an unscoped `.g` lost red — a
  // regression against the previous revision, and inconsistent with
  // the decl-only path (`.g { color: red; }`, unscoped). A top-level
  // `:global()` anywhere in the selector now globalises the branch.
  const fixed = compileScoped(
    `:global(.g) .tail { color: red; > span { color: blue; } }`,
  )
  expect(fixed).toMatch('.g {')
  expect(fixed).toMatch('& { color: red;')
  expect(fixed).toMatch('> span[data-v-test] { color: blue;')
  expect((fixed.match(/color: blue/g) || []).length).toBe(1)
  // Control: a global subject is still one global entry.
  const subject = compileScoped(
    `:global(.g) { color: red; > span { color: blue; } }`,
  )
  expect(subject).toMatch('& { color: red;')
  // Control: a `:global()` nested inside `:is()` in an ancestor keeps
  // the subject scoped (round 20 / M1).
  const nested = compileScoped(
    `:is(:global(.g)) .a { color: red; > span { color: blue; } }`,
  )
  expect(nested).toMatch('&[data-v-test] { color: red;')
  // Control: the decl-only path is untouched.
  const declOnly = compileScoped(`:global(.g) .tail { color: red; }`)
  expect(declOnly).toMatch('.g { color: red;')
})

test('fix #15205 (round 21): factored global anchors keep the subject scoped', () => {
  // 4819179604 (m2): in `:is(.p, :global(.g)) :hover` the factored
  // split emitted the `.g` branch as global (`&:where(.g :hover)`),
  // so a hovered element WITHOUT the scope id under a global `.g`
  // took red (verified in Chromium 131; upstream scopes it). A global
  // alternative chosen in an ANCESTOR compound leaves the subject
  // scoped — the anchor is global only when the global alternative
  // was chosen in the subject compound. With both branches plain the
  // output collapses to the single scoped wrapper, exactly upstream.
  const fixed = compileScoped(
    `:is(.p, :global(.g)) :hover { color: red; > span { color: blue; } }`,
  )
  expect(fixed).toMatch(':is(.p,.g) :hover {')
  expect(fixed).toMatch('&[data-v-test] { color: red;')
  expect(fixed).not.toMatch('&:where(')
  expect((fixed.match(/color: blue/g) || []).length).toBe(1)
  // Control: a global alternative chosen IN the subject still splits
  // plain + global.
  const subject = compileScoped(
    `:is(.a, :global(.b)):hover { color: red; > span { color: blue; } }`,
  )
  expect(subject).toMatch('&[data-v-test]:where(.a:hover) { color: red;')
  expect(subject).toMatch('&:where(.b:hover) { color: red;')
  // Control: a slotted subject under an ancestor-global keeps the
  // slot scope, not the plain one and not the global one.
  const slotted = compileScoped(
    `:is(.a, :global(.g)) :slotted(.s) { color: red; > span { color: blue; } }`,
  )
  expect(slotted).toMatch('&[data-v-test-s] { color: red;')
  // Control: two mixed-global groups split by subject policy —
  // plain (`.a .p`, `.g .p`) + global (`:is(.a,.g) .q`, covering
  // both `.a .q` and `.g .q`).
  const two = compileScoped(
    `:is(.a, :global(.g)) :is(.p, :global(.q)) { color: red; > span { color: blue; } }`,
  )
  expect(two).toMatch('&[data-v-test]:where(.a .p, .g .p) { color: red;')
  expect(two).toMatch('&:where(:is(.a,.g) .q) { color: red;')
  // Control: the decl-only path is untouched.
  const declOnly = compileScoped(
    `:is(.p, :global(.g)) :hover { color: red; }`,
  )
  expect(declOnly).toMatch(':is(.p[data-v-test],.g) :hover')
})

test('fix #15205 (round 21): factoring a level keeps the prefix below combinators', () => {
  // 4819179617 (m3): `.outer { .a .b, .c { + .e, :global(.e) {...} } }`
  // factored the level into `.outer :is(.a .b, .c)`, which lets `.b`
  // match through an `.a` ABOVE `.outer` — an unscoped `.e` that only
  // matches `+ .e` took the global red (verified in Chromium 131).
  // A member holding a top-level combinator is now resolved against
  // the prefix per-member first (`.outer .a .b`, `.outer .c`), exactly
  // the previous revision's qualifiers.
  const fixed = compileScoped(
    `.outer { .a .b, .c { + .e, :global(.e) { color: red; > span {} } } }`,
  )
  expect(fixed).toMatch(
    '&[data-v-test]:where(.outer .a .b + .e, .outer .c + .e) { color: red',
  )
  expect(fixed).toMatch(
    '&:where(:is(.outer .a .b, .outer .c) .e) { color: red',
  )
  expect(fixed).not.toMatch('.outer :is(.a .b, .c)')
  expect((fixed.match(/color: red/g) || []).length).toBe(2)
  // Control: single-compound members keep the compact factoring.
  const simple = compileScoped(
    `.outer { .a, .b { + .e, :global(.e) { color: red; > span {} } } }`,
  )
  expect(simple).toMatch(
    '&[data-v-test]:where(.outer :is(.a, .b) + .e) { color: red',
  )
  expect(simple).toMatch('&:where(.outer :is(.a, .b) .e) { color: red')
  // Control: the decl-only path is untouched.
  const declOnly = compileScoped(
    `.outer { .a .b, .c { + .e, :global(.e) { color: red; } } }`,
  )
  expect(declOnly).toMatch('+ .e[data-v-test],.e { color: red;')
})

test('fix #15205 (round 22): uniform groups normalize their global alternatives', () => {
  // 4819589990 (m1): in `:is(.prefix > :global(.g),:global(.h)) :hover`
  // the parent rewrite drops `.prefix >` from the global alternative
  // (whole-alternative replacement), but the nested-rule path kept
  // the uniform group intact and `stripScopePseudos` only unwrapped
  // `:global()` in place — the qualifier spelled
  // `:is(.prefix > .g,.h) :hover`, so a hovered scoped element under
  // `.g` OUTSIDE `.prefix` lost red (verified in Chromium 131). The
  // retained group is now normalized the same way: `.prefix >` is
  // gone from both global alternatives, and the scope id stays on the
  // hovered subject.
  const fixed = compileScoped(
    `:is(.prefix > :global(.g),:global(.h)) :hover, :slotted(.s) { color: red; > span { color: blue; } }`,
  )
  expect(fixed).toMatch(':is(.g,.h) :hover,.s {')
  expect(fixed).toMatch(
    '&[data-v-test]:where(:is(.g,.h) :hover) { color: red;',
  )
  expect(fixed).toMatch('&[data-v-test-s]:where(.s) { color: red;')
  expect(fixed).not.toMatch('.prefix')
  expect((fixed.match(/color: blue/g) || []).length).toBe(1)
  // Control: the decl-only path is untouched.
  const declOnly = compileScoped(
    `:is(.prefix > :global(.g),:global(.h)) :hover, :slotted(.s) { color: red; }`,
  )
  expect(declOnly).toMatch(':is(.g,.h) :hover,.s[data-v-test-s]')
})

test('fix #15205 (round 22): combinations with more than one global ancestor survive', () => {
  // 4819589994 (M1): in
  // `:is(.a, :global(.g)) :is(.b, :global(.h)) :is(.x, :global(.q))`
  // the qualifier listed only `.a .b .x, .g .b .x, .a .h .x` — the
  // `.g` anchor stripped `.h` and vice versa, so `.g .h .x` was lost
  // — and the outer selector kept `:global()` in the 2nd/3rd groups,
  // so forgiving `:is()` dropped those alternatives and even `.a .h
  // .x` and the `.q` branch could never match (all verified black in
  // Chromium 131). Anchors now keep the other ancestor groups factored
  // (subject globals stripped — those combinations live in the subject
  // groups' own anchor entries), and the outer selector unwraps
  // `:global()` in every group. All five combinations paint red in
  // Chromium 131.
  const fixed = compileScoped(
    `:is(.a, :global(.g)) :is(.b, :global(.h)) :is(.x, :global(.q)) { color: red; > span { color: blue; } }`,
  )
  expect(fixed).toMatch(':is(.a,.g) :is(.b,.h) :is(.x,.q) {')
  expect(fixed).toMatch(
    '&[data-v-test]:where(.a .b .x, .g :is(.b,.h) .x, :is(.a,.g) .h .x) { color: red;',
  )
  expect(fixed).toMatch('&:where(:is(.a,.g) :is(.b,.h) .q) { color: red;')
  expect(fixed).not.toMatch(':global')
  expect((fixed.match(/color: blue/g) || []).length).toBe(1)
  // Control: a single global ancestor keeps the old shape.
  const single = compileScoped(
    `:is(.a, :global(.g)) :is(.x, :global(.q)) { color: red; > span { color: blue; } }`,
  )
  expect(single).toMatch(':is(.a,.g) :is(.x,.q) {')
  expect(single).toMatch('&[data-v-test]:where(.a .x, .g .x) { color: red;')
  expect(single).toMatch('&:where(:is(.a,.g) .q) { color: red;')
  // Control: the decl-only path is untouched.
  const declOnly = compileScoped(
    `:is(.a, :global(.g)) :is(.b, :global(.h)) :is(.x, :global(.q)) { color: red; }`,
  )
  expect(declOnly).toMatch(
    ':is(.a[data-v-test],.g) :is(.b, :global(.h)) :is(.x, :global(.q))',
  )
})

test('fix #15205 (round 22): nested combinator members stay bounded instead of doubling', () => {
  // 4819590004 (m5): N levels of `.a .b, .c .d` above
  // `+ .e, :global(.e)` doubled the qualifier per level — the
  // combinator guard returned null and every member embedded the whole
  // previous context (N=18: 9.437.573 B / 127.187 ms). The guard now
  // returns null only while the exact expansion fits a 2 KB budget, so
  // shallow nesting keeps the round-21 / m3 per-member prefix exactly
  // (`.a` below `.outer`); past the budget the level factors instead,
  // so the context grows by one factor per level and the qualifier
  // stays bounded (N=18: 3.125 B, ~80 ms). Past the cap the factored
  // chain is a superset for combinator members (same over-match class
  // the round-21 guard removed) — accepted only there, where exactness
  // is exponentially expensive; on the tested DOMs (true 18-level
  // chain red; fully-interleaved chain, correct-outer + interleaved-
  // inner chain, and shallow chain all black in Chromium 131) no
  // over-match was observed.
  const nest = (depth: number, inner: string): string => {
    let s = inner
    for (let i = 0; i < depth; i++) s = `.a .b, .c .d { ${s} }`
    return s
  }
  const leaf = `+ .e, :global(.e) { color: red; > span { color: blue; } }`
  // N=1: the single level factors (no prefix to keep).
  const fixed1 = compileScoped(nest(1, leaf))
  expect(fixed1).toMatch(
    '&[data-v-test]:where(:is(.a .b, .c .d) + .e) { color: red;',
  )
  expect(fixed1).toMatch('&:where(:is(.a .b, .c .d) .e) { color: red;')
  // N=2: exact per-member prefixes, as before.
  const fixed2 = compileScoped(nest(2, leaf))
  expect(fixed2).toMatch(
    '&[data-v-test]:where(:is(.a .b, .c .d) .a .b + .e, :is(.a .b, .c .d) .c .d + .e) { color: red;',
  )
  expect(fixed2).toMatch(
    '&:where(:is(:is(.a .b, .c .d) .a .b, :is(.a .b, .c .d) .c .d) .e) { color: red;',
  )
  // N=18: reaching the assertions is itself the regression check (the
  // old code took 127 dtk for this input).
  const fixed18 = compileScoped(nest(18, leaf))
  expect(fixed18.length).toBeLessThan(10000)
  expect(fixed18).toMatch('&[data-v-test]:where(')
  expect(fixed18).toMatch('&:where(')
  expect((fixed18.match(/color: blue/g) || []).length).toBe(1)
  // Control: the round-21 / m3 prefix case is untouched (shallow, so
  // still exact).
  const prefix = compileScoped(
    `.outer { .a .b, .c { + .e, :global(.e) { color: red; > span {} } } }`,
  )
  expect(prefix).toMatch(
    '&[data-v-test]:where(.outer .a .b + .e, .outer .c + .e) { color: red',
  )
  expect(prefix).not.toMatch('.outer :is(.a .b, .c)')
})

test('fix #15205 (round 22): nested mixed alternatives are classified once per level', () => {
  // 4819589986 (m2): `uniformBranchPolicy` evaluated every alternative
  // of a mixed group twice per level (once via `groupingPseudoPolicy`,
  // once in the mixed-group loop) — each alternative can itself be a
  // grouping pseudo, so deep wrappers cost ~2^depth (depth-14 took
  // ~18–44 dtk). Each alternative is now evaluated once, deriving the
  // group policy and the global/slotted flags from the single pass.
  // The output is unchanged (one plain wrapper listing the alternatives
  // once, one slotted wrapper) — only the time collapses.
  const nestedMixed = (depth: number): string => {
    let s = ':is(.x, :slotted(.y))'
    for (let i = 0; i < depth; i++) s = `:is(${s}, .z)`
    return `${s} { color: red; > span { color: blue; } }`
  }
  const fixed2 = compileScoped(nestedMixed(2))
  expect(fixed2).toMatch('&[data-v-test]:where(.x, .z, .z) { color: red;')
  expect(fixed2).toMatch('&[data-v-test-s]:where(.y) { color: red;')
  expect((fixed2.match(/color: blue/g) || []).length).toBe(1)
  // Depth-14: reaching the assertions is itself the regression check
  // (the old code took ~18–44 dtk for this input).
  const fixed14 = compileScoped(nestedMixed(14))
  expect(fixed14.length).toBeLessThan(1000)
  expect(fixed14).toMatch(
    '&[data-v-test]:where(.x, .z, .z, .z, .z, .z, .z, .z, .z, .z, .z, .z, .z, .z, .z) { color: red;',
  )
  expect(fixed14).toMatch('&[data-v-test-s]:where(.y) { color: red;')
  expect((fixed14.match(/color: blue/g) || []).length).toBe(1)
  // Control: the decl-only path is untouched.
  const declOnly = compileScoped(nestedMixed(2).replace(' > span { color: blue; }', ''))
  expect(declOnly).toMatch(':is(:is(:is(.x[data-v-test],.y[data-v-test-s]), .z[data-v-test]), .z[data-v-test])')
})

test('fix #15205 (round 22): a lone type alternative stays wrapped when spliced', () => {
  // 4819589998 (m4): `splicePseudoWith` joined a lone type alternative
  // raw onto the previous node (`.host:is(div)` -> `.hostdiv`, a class
  // named `hostdiv`), so a plain `div.host` lost red while a
  // `.hostdiv` element wrongly took it (verified in Chromium 131). A
  // single type alternative after a non-combinator node now stays
  // wrapped in its functional pseudo, exactly like a complex
  // alternative — the qualifier spells `.host:is(div)`.
  const fixed = compileScoped(
    `.host:is(div, :slotted(.b)) { color: red; > span { color: blue; } }`,
  )
  expect(fixed).toMatch('&[data-v-test]:where(.host:is(div)) { color: red;')
  expect(fixed).toMatch('&[data-v-test-s]:where(.host .b) { color: red;')
  expect(fixed).not.toMatch('.hostdiv')
  expect((fixed.match(/color: blue/g) || []).length).toBe(1)
  // Control: the decl-only path is untouched.
  const declOnly = compileScoped(
    `.host:is(div, :slotted(.b)) { color: red; }`,
  )
  expect(declOnly).toMatch('.host[data-v-test]:is(div, :slotted(.b))')
})

test('fix #15205 (round 22): a lone type alternative stays grouped after :hover', () => {
  // 4819589994 (m6, second finding in the M1 comment): stripping the
  // `.h` alternative spliced `div` raw after `:hover` (`:hoverdiv`,
  // an unknown pseudo-class), so forgiving `:where()` dropped the
  // alternative and a hovered `div` under `.g` / `.a` lost red (only
  // the `.h` branch painted — verified in Chromium 131). A single
  // type alternative left after stripping now stays wrapped
  // (`:hover:is(div)`), and the outer selector unwraps `:global()` in
  // every group (round 22 / M1, layer 2), so the `.h` branch keeps
  // working too.
  const fixed = compileScoped(
    `:is(.a,:global(.g)) :hover:is(div,:global(.h)) { color: red; > span { color: blue; } }`,
  )
  expect(fixed).toMatch(':is(.a,.g) :hover:is(div,.h) {')
  expect(fixed).toMatch(
    '&[data-v-test]:where(.a :hover:is(div), .g :hover:is(div)) { color: red;',
  )
  expect(fixed).toMatch('&:where(:is(.a,.g) :hover.h) { color: red;')
  expect(fixed).not.toMatch(':hoverdiv')
  expect(fixed).not.toMatch(':global')
  expect((fixed.match(/color: blue/g) || []).length).toBe(1)
  // Control: the decl-only path is untouched.
  const declOnly = compileScoped(
    `:is(.a,:global(.g)) :hover:is(div,:global(.h)) { color: red; }`,
  )
  expect(declOnly).toMatch(':is(.a[data-v-test],.g) :hover:is(div,:global(.h))')
})

test('fix #15205 (round 23): a multi-node type-led alternative stays wrapped when spliced', () => {
  // 4819995413 (m1): `splicePseudoWith` only wrapped a SINGLETON type
  // alternative (round 22 / m4, m6), so a two-node type-led
  // alternative spliced raw after a class (`.host:is(div.active)` ->
  // `.hostdiv.active`, a class named `hostdiv`), and a plain
  // `div.host.active` lost red (verified in Chromium 131). Any
  // tag-led alternative after a non-combinator node now stays wrapped
  // in its functional pseudo — the qualifier spells
  // `.host:is(div.active)`.
  const fixed = compileScoped(
    `.host:is(div.active,:global(.g)) { color: red; > span { color: blue; } }`,
  )
  expect(fixed).toMatch(
    '&[data-v-test]:where(.host:is(div.active)) { color: red;',
  )
  expect(fixed).toMatch('&:where(.host.g) { color: red;')
  expect(fixed).not.toMatch('.hostdiv')
  expect((fixed.match(/color: blue/g) || []).length).toBe(1)
  // Three-node variant: `.host:is(div.a.b)` stays wrapped too.
  const three = compileScoped(
    `.host:is(div.a.b,:global(.g)) { color: red; > span { color: blue; } }`,
  )
  expect(three).toMatch(
    '&[data-v-test]:where(.host:is(div.a.b)) { color: red;',
  )
  expect(three).not.toMatch('.hostdiv')
  // Control: a class-led alternative still splices raw (no fusion
  // possible), and the decl-only path is untouched.
  const classLed = compileScoped(
    `.host:is(.a.b,:global(.g)) { color: red; > span { color: blue; } }`,
  )
  expect(classLed).toMatch(
    '&[data-v-test]:where(.host.a.b) { color: red;',
  )
  const declOnly = compileScoped(
    `.host:is(div.active,:global(.g)) { color: red; }`,
  )
  expect(declOnly).toMatch('.host[data-v-test]:is(div.active,:global(.g))')
})

test('fix #15205 (round 24): a universal-led alternative stays wrapped when spliced', () => {
  // 4820300594 (m2): `splicePseudoWith` wrapped tag-led alternatives
  // (round 22 / m4, round 23 / m1) but not universal-led ones, so
  // `.host:is(*.active,:global(.g))` spliced `*.active` raw after
  // `.host` -> `.host*.active` (invalid: a universal must come first
  // in its compound) and a scoped `.host.active` lost red (verified
  // in Chromium 131 — the `:where()` forgiving parse drops the
  // invalid argument, so the qualifier never matches). A universal-led
  // alternative now stays wrapped in its functional pseudo, exactly
  // like a tag-led one.
  const fixed = compileScoped(
    `.host:is(*.active,:global(.g)) { color: red; > span {} }`,
  )
  expect(fixed).toMatch(
    '&[data-v-test]:where(.host:is(*.active)) { color: red',
  )
  expect(fixed).toMatch('&:where(.host.g) { color: red')
  expect(fixed).not.toMatch('.host*.active')
  expect((fixed.match(/color: red/g) || []).length).toBe(2)
  // Control: the tag-led case (round 23 / m1) still wraps, and a
  // class-led alternative still splices raw.
  const tagLed = compileScoped(
    `.host:is(div.active,:global(.g)) { color: red; > span { color: blue; } }`,
  )
  expect(tagLed).toMatch(
    '&[data-v-test]:where(.host:is(div.active)) { color: red;',
  )
  const classLed = compileScoped(
    `.host:is(.a.b,:global(.g)) { color: red; > span { color: blue; } }`,
  )
  expect(classLed).toMatch(
    '&[data-v-test]:where(.host.a.b) { color: red;',
  )
  const declOnly = compileScoped(
    `.host:is(*.active,:global(.g)) { color:red; }`,
  )
  expect(declOnly).toMatch('.host[data-v-test]:is(*.active,:global(.g))')
})

test('fix #15205 (round 24): a leading-combinator global branch is anchored once', () => {
  // 4820300620 (m1): in
  // `.outer { + :is(.a,:global(.g)) :is(:global(.x)):is(.x,:global(.q)), .z { ... } }`
  // the first resolve already anchored the `+` branch against the
  // context (`.outer + .g`), but the global qualifier path prepended
  // the context a SECOND time (`.outer .outer + .g`), so a scoped
  // `.x` inside `.g` right after `.outer` lost red (verified in
  // Chromium 131 — including the nested-`.outer` control, which
  // proved the doubled anchor was the cause). A branch that already
  // starts with a combinator now skips the second prepend. The
  // double anchor was a regression of the round-23 m2 fix
  // (186074045), which moved the `.g` entry to the global wrapper;
  // the `.a` / `.q` branches carried the same defect from before.
  const fixed = compileScoped(
    `.outer { + :is(.a,:global(.g)) :is(:global(.x)):is(.x,:global(.q)), .z { color: red; > span { color: blue } } }`,
  )
  expect(fixed).toMatch(
    '&:where(.outer + .a :is(.x).x, .outer + .g :is(.x).x, .outer + :is(.a,.g) :is(.x).q) { color: red',
  )
  expect(fixed).not.toMatch('.outer .outer')
  expect(fixed).toMatch('&[data-v-test]:where(.z) { color: red')
  expect(fixed).toMatch('> span[data-v-test] { color: blue')
  // Control: a bare global branch in a mixed list STILL gets its
  // descendant prefix — only already-anchored branches skip it.
  const mixed = compileScoped(
    `.outer { .a, :global(.x) { color: red; > span { color: blue } } }`,
  )
  expect(mixed).toMatch('&:where(.outer .x) { color: red')
  expect(mixed).toMatch('&[data-v-test]:where(.a) { color: red')
  // Control: the round-23 m2 case still collapses to a bare `&`.
  const r23m2 = compileScoped(
    `:is(.a,:global(.g)) :is(:global(.x)):is(.x,:global(.q)) { color: red; > span { color: blue; } }`,
  )
  expect(r23m2).toMatch('& { color: red;')
  expect(r23m2).not.toMatch('&[data-v-test]')
})

test('fix #15205 (round 24): a long context entry stays exact at shallow depth', () => {
  // body-only (m5): the `tryFactorLevel` byte budget counted selector
  // TEXT, not nesting depth — a single 1.025-character context entry
  // (`.LONG`) at depth 2 read `2 × 1.025 = 2.050 > 2048`, so the level
  // factored to `.LONG :is(.a .b, .c)` and an unscoped `.e` that only
  // matches `+ .e` took the global red (verified in Chromium 131) —
  // the same over-match class the round-21 guard removed, now
  // triggered by text length instead of depth. The doubling the
  // budget exists to stop only compounds over depth, so a shallow
  // level stays exact however long one context entry is. NOTE: the
  // review's literal input (leaf with declarations only) never emits
  // a qualifier at all — the regression test MUST use the nested-rule
  // leaf form below, as in the round-21 / m3 case.
  const LONG = '.' + 'L'.repeat(1024) // 1.025-character selector
  const fixed = compileScoped(
    `${LONG} { .a .b, .c { + .e, :global(.e) { color: red; > span { color: blue; } } } }`,
  )
  expect(fixed).toMatch(
    `&[data-v-test]:where(${LONG} .a .b + .e, ${LONG} .c + .e) { color: red`,
  )
  expect(fixed).toMatch(
    `&:where(:is(${LONG} .a .b, ${LONG} .c) .e) { color: red`,
  )
  expect(fixed).not.toMatch(`${LONG} :is(.a .b, .c)`)
  expect((fixed.match(/color: red/g) || []).length).toBe(2)
  // Control: the same shape with an even longer (3.000-character)
  // entry is exact too — shallow depth, not text length, decides.
  const LONG3K = '.' + 'L'.repeat(2999)
  const fixed3k = compileScoped(
    `${LONG3K} { .a .b, .c { + .e, :global(.e) { color: red; > span { color: blue; } } } }`,
  )
  expect(fixed3k).toMatch(
    `&[data-v-test]:where(${LONG3K} .a .b + .e, ${LONG3K} .c + .e) { color: red`,
  )
  expect(fixed3k).not.toMatch(`${LONG3K} :is(.a .b, .c)`)
  // Control: the decl-only path (no nested rule, no qualifier) is
  // untouched.
  const declOnly = compileScoped(
    `${LONG} { .a .b, .c { + .e, :global(.e) { color: red; } } }`,
  )
  expect(declOnly).toMatch('+ .e[data-v-test],.e { color: red;')
})

test('fix #15205 (round 24): a repeated & matches cross-branch pairs after a split', () => {
  // 4820300582 §1 (m3): in `.a, .b :deep(.c) { & + & { color: red } }`
  // each `&` refers to the WHOLE parent list, but the split leaves
  // each clone with only its own member — so a scoped `.a` immediately
  // followed by a `.c` inside a scoped `.b` (`.b > (.a + .c)`) matched
  // in neither clone and lost red (verified in Chromium 131, with a
  // corrected DOM — the first probe DOM was wrong; see the round-24
  // verification report). A nested rule under a non-deep split clone
  // now expands each `&` against the full parent list as one grouped
  // `:is(&, <other members>)`, so the cross-branch pair is covered
  // while each branch keeps its own scope policy (`.a` scoped, the
  // `:deep()` branch unscoped). The `&` MUST stay inside the `:is()`:
  // the rule is still nested under its clone, and native nesting
  // desugars a selector with no `&` by prepending the parent as a
  // descendant (`.a :is(...)`) — the first version of this fix did
  // exactly that (`:is(.a, .b .c)` with no `&`) and Chromium showed
  // the cross pair AND the same-`.a` pair going BLACK. With `&` kept,
  // the browser substitutes the parent clone's selector and the
  // expansion reads as the flat `:is(.a, .b .c) + :is(.a, .b .c)`.
  // The deep clone keeps the same-branch-only form.
  // Round 25 / m3 (4821025966): the residual below is now FIXED — the
  // scope anchor (`:is(&)[data-v-test]`) sits in an earlier compound
  // than the second operand, so it no longer suppresses that operand's
  // own scope: each `:is(&, .b .c)` now reads
  // `:is(&[data-v-test], .b[data-v-test] .c)`, so a scoped `.a`
  // followed by a `.c` inside an UNSCOPED `.b` stays plain, while the
  // cross-branch pair under a scoped `.b` still takes red (Chromium
  // gate). The first operand keeps its id, and the reverse direction
  // stays stricter than the merge-base (an unscoped `.a` followed by
  // a scoped `.a` stays plain — the correct scoping).
  const fixed = compileScoped(
    `.a, .b :deep(.c) { & + & { color: red; } }`,
  )
  expect(fixed).toMatch(
    ':is(&)[data-v-test] + :is(&[data-v-test], .b[data-v-test] .c), :is(.b[data-v-test] .c) + :is(&[data-v-test], .b[data-v-test] .c) { color: red',
  )
  expect(fixed).not.toMatch(':is(&, .b .c)')
  expect(fixed).not.toMatch('.a + .a[data-v-test]')
  expect(fixed).not.toMatch(':is(.a, .b .c)')
  expect(fixed).toMatch('& + & { color: red')
  expect((fixed.match(/color: red/g) || []).length).toBe(2)
  // Control: without `:deep()` there is no split, so one rule keeps
  // the full parent list and `& + &` is untouched.
  const noDeep = compileScoped(`.a, .b { & + & { color: red; } }`)
  expect(noDeep).toMatch('& + &[data-v-test] { color: red')
  expect(noDeep).not.toMatch(':is(.a, .b)')
  // Control: a single `&` needs no expansion — the clones together
  // already cover every branch, and the deep branch stays unscoped.
  // (The doubled scope id is the round-24 m4 padding: the ordinary
  // clone keeps the parent list's max specificity.)
  const single = compileScoped(
    `.a, .b :deep(.c) { & .x { color: red; } }`,
  )
  expect(single).toMatch('& .x[data-v-test][data-v-test] { color: red')
  expect(single).toMatch('& .x { color: red')
  expect(single).not.toMatch(':is(.a, .b .c)')
})

test('fix #15205 (round 24): a split clone keeps the parent list max specificity', () => {
  // 4820300582 §2 (m4): in
  // `.a.x > span { color: blue } .a, .b :deep(.c) { > span { color: red } }`
  // native nesting reads the parent as `:is(.a, .b[data-v-test] .c)`
  // — max specificity (0,3,0) — so red is (0,3,1), ties blue (0,3,1)
  // and wins by source order (verified in Chromium 131, including a
  // hand-written native-nesting control). The split left the ordinary
  // clone with only `.a` (0,1,0), so its nested rule landed at
  // (0,2,1) and blue won instead. The deficit (max parent − own
  // parent − the scope id already on the subject) is now padded back
  // by duplicating the scope attribute on the subject, which adds
  // exactly one class level without changing what matches. The deep
  // clone's rule is untouched (its span stays unscoped).
  const fixed = compileScoped(
    `.a.x > span { color: blue; } .a, .b :deep(.c) { > span { color: red; } }`,
  )
  expect(fixed).toMatch('.a.x > span[data-v-test] { color: blue')
  expect(fixed).toMatch('> span[data-v-test][data-v-test] { color: red')
  expect(fixed).toMatch('> span { color: red')
  expect(fixed).toMatch('.b[data-v-test] .c {')
  // Control: without `:deep()` there is no split, so no padding.
  const noDeep = compileScoped(
    `.a.x > span { color: blue; } .a, .b { > span { color: red; } }`,
  )
  expect(noDeep).toMatch('> span[data-v-test] { color: red')
  expect(noDeep).not.toMatch('[data-v-test][data-v-test]')
  // Control: a single-member parent has no deficit to pad.
  const single = compileScoped(
    `.a.x > span { color: blue; } .a { > span { color: red; } }`,
  )
  expect(single).toMatch('> span[data-v-test] { color: red')
  expect(single).not.toMatch('[data-v-test][data-v-test]')
  // Control: a deeper max branch pads by two — `.b.x :deep(.c)` is
  // (0,4,0), so the subject carries the id three times.
  const deeper = compileScoped(
    `.a, .b.x :deep(.c) { > span { color: red; } }`,
  )
  expect(deeper).toMatch(
    '> span[data-v-test][data-v-test][data-v-test] { color: red',
  )
  // Control: the parent's own declaration wrapper is padded the same
  // way (it is a leaf rule under the clone, and its specificity is
  // the clone's plus its own id).
  const withDecl = compileScoped(
    `.a, .b :deep(.c) { color: green; > span { color: red; } }`,
  )
  expect(withDecl).toMatch('&[data-v-test][data-v-test] { color: green')
})

test('fix #15205 (round 24): nested mixed deep lists grow linearly, not exponentially', () => {
  // 4820300557 (M1): a chain of nested `.a, .b, .c :deep(.d)` lists
  // split one clone per member, deep-cloning the whole nested subtree
  // per ordinary alternative — 2^N − 1 leaf rules for one declaration
  // (4,095 at depth 12, vs 1 at the merge-base). Ordinary alternatives
  // share one scope policy, so they now stay in ONE clone (`.a, .b`)
  // and only the deep branch is separated; the deep clone never splits
  // again, so the leaf count is linear in depth — exactly N + 1 at
  // depth N (one per level from the deep clone, plus the innermost
  // ordinary clone's leaf). NOTE: the verification report's sketch said
  // "leaf count = 1", but that is unattainable under the grouping fix
  // the sketch itself describes — the deep branch's subtree must still
  // be emitted once per level. Linear (N + 1) is the fix's honest
  // bound: O(N) output for N levels instead of O(2^N).
  const nest = (n: number): string => {
    if (n === 0) return `.leaf { color: red; }`
    return `.a, .b, .c :deep(.d) {\n${nest(n - 1)}\n}`
  }
  expect((compileScoped(nest(6)).match(/color: red/g) || []).length).toBe(
    7,
  )
  const deep = compileScoped(nest(12))
  expect((deep.match(/color: red/g) || []).length).toBe(13)
  expect(deep.length).toBeLessThan(20_000)
  // Control: at depth 1 the ordinary alternatives stay grouped in one
  // clone and the deep branch is the only other clone — two top-level
  // rules, not three.
  const one = compileScoped(`.a, .b, .c :deep(.d) { > span { color: red; } }`)
  expect(one).toMatch('.a, .b {')
  expect(one).toMatch('.c[data-v-test] .d {')
  expect((one.match(/color: red/g) || []).length).toBe(2)
  // Control: a list with a single ordinary alternative is unchanged —
  // one ordinary clone, one deep clone.
  const single = compileScoped(`.a, .c :deep(.d) { > span { color: red; } }`)
  expect(single).toMatch('.a {')
  expect((single.match(/color: red/g) || []).length).toBe(2)
})

test('fix #15205 (round 24): nested relative levels stay bounded instead of doubling', () => {
  // 4820300631 (M2): N nested `> .a, > .b` levels above
  // `+ .e, :global(.e)` doubled the context per level — tryFactorLevel
  // rejected every relative level before the size check, so the
  // qualifier enumerated 2^N combinations (N=16: 11.731.311 B / 111 dtk;
  // N=18: OOM at ~432 dtk in a 2 GB heap). Levels sharing one leading
  // combinator now factor into a single string (`.root > :is(.a, .b)`
  // per level), so the context grows by one factor per level and the
  // qualifier stays bounded (N=18: 915 B, milliseconds). The factoring
  // is exact — `>` distributes over the `:is()` union — but only for
  // single-compound remainders; a combinator inside the remainder
  // keeps the materialised path (round-21 over-match class).
  const nest = (depth: number, inner: string): string => {
    let s = inner
    for (let i = 0; i < depth; i++) s = `> .a, > .b { ${s} }`
    return `.root { ${s} }`
  }
  const leaf = `+ .e, :global(.e) { color: red; > span { color: blue; } }`
  // N=1: one factored level — the child chain reads as a single
  // `:is()` per level, with no enumerated combinations.
  const fixed1 = compileScoped(nest(1, leaf))
  expect(fixed1).toMatch(
    '&[data-v-test]:where(.root > :is(.a, .b) + .e) { color: red;',
  )
  expect(fixed1).toMatch('&:where(.root > :is(.a, .b) .e) { color: red;')
  expect(fixed1).not.toMatch('.root > .a + .e')
  // N=2: the factor repeats once per level, still one string.
  const fixed2 = compileScoped(nest(2, leaf))
  expect(fixed2).toMatch(
    '&[data-v-test]:where(.root > :is(.a, .b) > :is(.a, .b) + .e) { color: red;',
  )
  // N=18: reaching the assertions is itself the regression check (the
  // old code OOMed on this input).
  const fixed18 = compileScoped(nest(18, leaf))
  expect(fixed18.length).toBeLessThan(10000)
  expect((fixed18.match(/color: red/g) || []).length).toBe(2)
  expect((fixed18.match(/color: blue/g) || []).length).toBe(1)
  expect(fixed18).toMatch('&[data-v-test]:where(')
  expect(fixed18).toMatch('&:where(')
  // Control: a `+` level factors with its own combinator kept.
  const plus = compileScoped(
    `.root { + .a, + .b { + .e, :global(.e) { color: red; > span { color: blue; } } } }`,
  )
  expect(plus).toMatch(
    '&[data-v-test]:where(.root + :is(.a, .b) + .e) { color: red;',
  )
  // Control: a level mixing two different leading combinators does
  // NOT factor — it keeps the materialised path (one string per
  // context member per alternative).
  const mixed = compileScoped(
    `.root { > .a, + .b { + .e, :global(.e) { color: red; > span { color: blue; } } } }`,
  )
  expect(mixed).toMatch(
    '&[data-v-test]:where(.root > .a + .e, .root + .b + .e) { color: red;',
  )
  // Control: a combinator inside the remainder keeps the materialised
  // path (the round-21 guard: `.a` must stay below the context).
  const remainder = compileScoped(
    `.root { > .a .x, > .b { + .e, :global(.e) { color: red; > span { color: blue; } } } }`,
  )
  expect(remainder).toMatch(
    '&[data-v-test]:where(.root > .a .x + .e, .root > .b + .e) { color: red;',
  )
})

test('fix #15205 (round 25): :is() arguments sum before the max', () => {
  // 4821025978 (m1): in `.a, .b:is(.x.y) :deep(.c) { > span { color: red } }`
  // the rewritten deep branch `.b[data-v-test]:is(.x.y) .c` is (0,5,0)
  // — `:is(.x.y)` contributes TWO class levels — but the old code took
  // the max over individual nodes and read (0,4,0), so the ordinary
  // clone's nested span was padded one level short at (0,4,1) and a
  // LATER `.a.x.y > span` blue (0,4,1) won the tie (verified in
  // Chromium 131). The blue rule MUST come after the red rule here:
  // blue-before-red would mask the bug by source order.
  const fixed = compileScoped(
    `.a, .b:is(.x.y) :deep(.c) { > span { color: red } } .a.x.y > span { color: blue }`,
  )
  expect(fixed).toMatch(
    '> span[data-v-test][data-v-test][data-v-test][data-v-test] { color: red',
  )
  expect(fixed).toMatch('.b[data-v-test]:is(.x.y) .c {')
  // Control: single-class `:is(.x)` — max is (0,4,0), three ids, and
  // red (0,4,1) still beats blue `.a.x` (0,3,1).
  const single = compileScoped(
    `.a, .b:is(.x) :deep(.c) { > span { color: red } } .a.x > span { color: blue }`,
  )
  expect(single).toMatch(
    '> span[data-v-test][data-v-test][data-v-test] { color: red',
  )
  // Control: `:not(.x.y)` sums the same way — the max is over
  // arguments, each a complex selector.
  const not = compileScoped(
    `.a, .b:not(.x.y) :deep(.c) { > span { color: red } } .a.x.y > span { color: blue }`,
  )
  expect(not).toMatch(
    '> span[data-v-test][data-v-test][data-v-test][data-v-test] { color: red',
  )
})

test('fix #15205 (round 25): :deep() arguments count toward the split max', () => {
  // 4821025984 (m4): in `.a, .b :deep(.c.d) { > span { color: red } }`
  // the rewritten deep branch `.b[data-v-test] .c.d` is (0,4,0), but
  // the old code counted `:deep()` as one class level (the scope id it
  // injects) and never counted its ARGUMENT (`.c.d` = two levels), so
  // it read (0,3,0) and padded the ordinary clone's nested span one
  // level short — blue `.a.x.y` (0,4,1) won, where the merge-base
  // (no split) gave red (verified in Chromium 131: head REGRESSED vs
  // base here). The ordinary branch now reaches (0,4,1), ties blue,
  // and wins by source order.
  const fixed = compileScoped(
    `.a.x.y > span { color: blue } .a, .b :deep(.c.d) { > span { color: red } }`,
  )
  expect(fixed).toMatch(
    '> span[data-v-test][data-v-test][data-v-test] { color: red',
  )
  expect(fixed).toMatch('.b[data-v-test] .c.d {')
  // Control: single-class `:deep(.c)` is unaffected — still two ids,
  // and blue (0,4,1) still legitimately wins there (native max (0,3,0)).
  const single = compileScoped(
    `.a.x.y > span { color: blue } .a, .b :deep(.c) { > span { color: red } }`,
  )
  expect(single).toMatch(
    '> span[data-v-test][data-v-test] { color: red',
  )
  expect(single).not.toMatch(
    '> span[data-v-test][data-v-test][data-v-test] { color: red',
  )
  // Control: the deeper `.b.x :deep(.c)` case from round 24 keeps its
  // three ids (max (0,4,0), unchanged by this fix).
  const deeper = compileScoped(
    `.a, .b.x :deep(.c) { > span { color: red; } }`,
  )
  expect(deeper).toMatch(
    '> span[data-v-test][data-v-test][data-v-test] { color: red',
  )
  // Round 26 / F1 (4821320946): the legacy `::v-deep` spelling must pad
  // EXACTLY like `:deep` — the rewrite replaces it 1-for-1 with the
  // scope attribute, so it counts (0,1,0), not (0,0,1) as a
  // pseudo-element. Before the fix the estimate read (0,3,1) instead
  // of (0,4,0), the ordinary clone stopped one class level short at
  // (0,3,2), and blue (0,4,1) won (verified in Chromium 131).
  const legacy = compileScoped(
    `.a.x.y > span { color: blue } .a, .b ::v-deep(.c.d) { > span { color: red } }`,
  )
  expect(legacy).toMatch(
    '> span[data-v-test][data-v-test][data-v-test] { color: red',
  )
  expect(legacy).toMatch('.b[data-v-test] .c.d {')
  // The same undercount also padded the DEEP clone with a bogus type
  // level (`> span:is(span)`); the fixed estimate leaves it plain.
  expect(legacy).not.toMatch('> span:is(span)')
  // Single-class legacy argument: same padding as `:deep(.c)` (two ids).
  const legacySingle = compileScoped(
    `.a.x.y > span { color: blue } .a, .b ::v-deep(.c) { > span { color: red } }`,
  )
  expect(legacySingle).toMatch(
    '> span[data-v-test][data-v-test] { color: red',
  )
  expect(legacySingle).not.toMatch(
    '> span[data-v-test][data-v-test][data-v-test] { color: red',
  )
  expect(legacySingle).not.toMatch('> span:is(span)')
})

test('fix #15205 (round 26): :where() arguments stay out of specificity padding', () => {
  // 4821320939 (F3): `:where()` contributes zero specificity whatever
  // its arguments, but rewrittenSpecificityOfMember only skipped a
  // `:deep()` nested inside `:not()` — inside `:where()` it added the
  // deep argument's four class levels to the parent max, so the
  // ordinary clone was padded ~three levels too far and beat a later
  // blue rule it should have lost to (verified in Chromium 131).
  const fixed = compileScoped(
    `.a.x > span { color: blue } .a, :where(.b :deep(.c.d.e.f)) { > span { color: red } }`,
  )
  expect(fixed).toMatch('> span[data-v-test] { color: red')
  expect(fixed).not.toMatch(
    '> span[data-v-test][data-v-test] { color: red',
  )
  // Second shape: `.b:where(.x :deep(.c.d.e))` — the review's own blue
  // (.a.x) does NOT flip here (native ties and red wins by source
  // order), so the flip needs the stronger blue `.a.x.y`.
  const second = compileScoped(
    `.a.x.y > span { color: blue } .a, .b:where(.x :deep(.c.d.e)) { > span { color: red } }`,
  )
  expect(second).toMatch('> span[data-v-test] { color: red')
  expect(second).not.toMatch(
    '> span[data-v-test][data-v-test] { color: red',
  )
  // Control: a direct `:deep(.c.d)` still contributes its argument
  // (round-25 m4) — the ordinary clone keeps three ids here.
  const direct = compileScoped(
    `.a.x.y > span { color: blue } .a, .b :deep(.c.d) { > span { color: red } }`,
  )
  expect(direct).toMatch(
    '> span[data-v-test][data-v-test][data-v-test] { color: red',
  )
  // Control: `:where(:deep(.c.d))` stays zero — single id, blue wins.
  const whereDirect = compileScoped(
    `.a.x > span { color: blue } .a, :where(:deep(.c.d)) { > span { color: red } }`,
  )
  expect(whereDirect).toMatch('> span[data-v-test] { color: red')
  expect(whereDirect).not.toMatch(
    '> span[data-v-test][data-v-test] { color: red',
  )
  // Control: `:is()` / `:has()` are NOT skipped — their specificity is
  // the max of their arguments, so a nested `:deep()` genuinely counts
  // and the ordinary clone keeps its four ids.
  const isCase = compileScoped(
    `.a.x.y > span { color: blue } .a, .b:is(.x :deep(.c.d)) { > span { color: red } }`,
  )
  expect(isCase).toMatch(
    '> span[data-v-test][data-v-test][data-v-test][data-v-test] { color: red',
  )
  const hasCase = compileScoped(
    `.a.x.y > span { color: blue } .a, .b:has(.x :deep(.c.d)) { > span { color: red } }`,
  )
  expect(hasCase).toMatch(
    '> span[data-v-test][data-v-test][data-v-test][data-v-test] { color: red',
  )
})

test('fix #15205 (round 25): split padding uses the current scope id', () => {
  // 4821025988 (M1): the L2214 fixture with a NON-default id — the old
  // code only recognised the hardcoded test ids `data-v-test` /
  // `data-v-test-s` in padSelectorSubject, so with `data-v-abc123` it
  // found nothing to duplicate and the ordinary clone's nested span
  // stayed at (0,2,1) while blue `.a.x` (0,3,1) won (verified in
  // Chromium 131: BLUE with the custom id, RED with the test id).
  const fixed = compileScoped(
    `.a.x > span { color: blue; } .a, .b :deep(.c) { > span { color: red; } }`,
    { id: 'data-v-abc123' },
  )
  expect(fixed).toMatch(
    '> span[data-v-abc123][data-v-abc123] { color: red',
  )
  expect(fixed).toMatch('.a.x > span[data-v-abc123] { color: blue')
  expect(fixed).toMatch('.b[data-v-abc123] .c {')
  // Control: the test id still pads the same way.
  const testId = compileScoped(
    `.a.x > span { color: blue; } .a, .b :deep(.c) { > span { color: red; } }`,
  )
  expect(testId).toMatch(
    '> span[data-v-test][data-v-test] { color: red',
  )
  // Control: a second, different custom id pads with ITS OWN id too —
  // the fix passes the id through, it does not hardcode a second one.
  // (The `${id}-s` slotted form is recognised by the same branch; no
  // separate probe exists — the split path never emits a `-s` subject
  // for this fixture, see the round-25 verification report.)
  const other = compileScoped(
    `.a.x > span { color: blue; } .a, .b :deep(.c) { > span { color: red; } }`,
    { id: 'data-v-xyz999' },
  )
  expect(other).toMatch(
    '> span[data-v-xyz999][data-v-xyz999] { color: red',
  )
  expect(other).not.toMatch('data-v-abc123')
})

test('fix #15205 (round 25): a global sibling branch keeps its combinator anchor', () => {
  // 4821025961 (m2): in `.outer { + .g, + :global(.g) { color: red; > span {} } }`
  // the global wrapper read `&:where(.g)` — stripScopePseudos' whole-
  // selector replacement for `:global()` discarded the resolved
  // `.outer +` anchor before the round-24 m1 early return could see
  // it — so its `&` (which also carries the descendant `.outer .g`
  // alternative) let a DESCENDANT `.g` take red (verified in Chromium
  // 131). Note the finding's headline example is imprecise: an
  // UNSCOPED `.g` directly after `.outer` SHOULD be red (`+ :global(.g)`
  // means exactly that) — the bug is the descendant case only, so the
  // acceptance is the anchored qualifier below, and the sibling case
  // stays red (Chromium gate). A fix that merely re-imposed the scope
  // id would regress the global branch to the base's over-scoping.
  const fixed = compileScoped(
    `.outer { + .g, + :global(.g) { color: red; > span {} } }`,
  )
  expect(fixed).toMatch('&:where(.outer + .g) { color: red')
  expect(fixed).not.toMatch('&:where(.g) { color: red')
  expect(fixed).toMatch('&[data-v-test]:where(.outer + .g) { color: red')
  expect((fixed.match(/color: red/g) || []).length).toBe(2)
  // Control: the decl-only path (no nested rule, no qualifier) is
  // untouched.
  const declOnly = compileScoped(
    `.outer { + .g, + :global(.g) { color: red; } }`,
  )
  // Round 26 / F2 (4821320936): the decl-only path ALSO lost the `+`
  // (the main rewrite's whole-selector replacement) — it now keeps it.
  expect(declOnly).toMatch('+ .g[data-v-test],+ .g { color: red;')
  // Control: a bare global branch still gets its descendant anchor
  // (round-16 F3) — only leading-combinator branches skip the prefix.
  const bare = compileScoped(
    `.outer { .a, :global(.x) { color: red; > span { color: blue; } } }`,
  )
  expect(bare).toMatch('&:where(.outer .x) { color: red')
  // Round 26 / F2 (4821320936): the review's exact case — `+ .other`
  // as the ordinary branch, so it CANNOT mask the global branch the
  // way `+ .g` did above. The main rewrite's `:global()` branch used
  // to replace the whole selector with the inner selector, discarding
  // the leading `+` — the parent list read `+ .other,.g`, which only
  // matches a DESCENDANT `.g`, while the global wrapper requires
  // `.outer + .g`, so a sibling `.g` got no red at all (verified in
  // Chromium 131). A leading combinator is a relation to the parent,
  // not a prefix to discard, so it now survives: `+ .other, + .g`.
  const review = compileScoped(
    `.outer { + .other, + :global(.g) { color: red; > span {} } }`,
  )
  expect(review).toMatch('+ .other,+ .g {')
  expect(review).toMatch('&:where(.outer + .g) { color: red')
  expect(review).not.toMatch('+ .other,.g {')
  // Decl-only form of the same case.
  const reviewDecl = compileScoped(
    `.outer { + .other, + :global(.g) { color: red; } }`,
  )
  expect(reviewDecl).toMatch('+ .other[data-v-test],+ .g { color: red;')
})

test('fix #15205 (round 27): trailing scope pseudos after a leading-combinator :global() are rewritten', () => {
  // G1 (4821629578): in `.outer { + :global(.g) :deep(.x) { color:red } }`
  // the round-26 F2 in-place unwrap of `:global()` ended the selector
  // walk with `return false`, so the trailing `:deep(.x)` was never
  // visited and stayed verbatim in the emitted selector — Chromium
  // drops the whole nested rule at parse time and `.x` stays plain
  // (verified in Chromium 131). The walk now continues past the
  // unwrap, so the trailing pseudo is rewritten like a plain `:deep`:
  // `+ .g .x`, unscoped.
  const fixed = compileScoped(
    `.outer { + :global(.g) :deep(.x) { color:red } }`,
  )
  expect(fixed).toMatch('+ .g .x { color:red')
  expect(fixed).not.toMatch(':deep(')
  expect(fixed).not.toMatch(':global(')
  // Same case WITH a nested rule: the deep-rule forcing in the wrap
  // block must not resurrect `[data-v-test]` in front of the leading
  // `+` — `[data-v-test]+ .g` under `.outer` is
  // `.outer [data-v-test] + .g`, not `.outer + .g` (verified in
  // Chromium 131: the nested-rule variant stayed plain until this
  // gate). The nested form emits exactly the decl-only form.
  const nested = compileScoped(
    `.outer { + :global(.g) :deep(.x) { color:red; > span {} } }`,
  )
  // Round 28 / R28-3 (4821948889): the previous two assertions
  // (`'+ .g .x { color:red'` / `'[data-v-test]+'`) did not prove
  // that `+` starts the nested selector. The positive one is
  // vacuous — it passes on the regressed output either way — and
  // the negative one is spacing-fragile: it catches the no-space
  // form the emitter actually produces (`[data-v-test]+ .g .x`,
  // verified in vitest by disabling the round-27 gate) but passes
  // on the spaced form `[data-v-test] + .g .x`, which selects the
  // wrong element (verified in Chromium 131: the target stays
  // plain, the wrong element takes red). Anchor the positive
  // assertion right after the enclosing rule's opening brace, and
  // reject `[data-v-test]` before `+` with any whitespace — the new
  // pair fails on BOTH spacing variants of the regression and passes
  // on the fixed output (verified in Node on both literal strings).
  expect(nested).toMatch('{\n+ .g .x { color:red')
  expect(nested).not.toMatch(/\[data-v-test\]\s*\+/)
  expect(nested).not.toMatch(':deep(')
  // Variant: a trailing `:slotted()` leaks the same way — the stopped
  // walk never reached it either, so `.s` stayed plain in Chromium.
  const slotted = compileScoped(
    `.outer { + :global(.g) :slotted(.s) { color:red } }`,
  )
  expect(slotted).toMatch('+ .g .s[data-v-test-s] { color:red')
  expect(slotted).not.toMatch(':slotted(')
  expect(slotted).not.toMatch(':global(')
  // Mirror: `:deep()` BEFORE `:global()` — the `:deep` branch also
  // stopped the walk, so `:global(.g)` stayed verbatim (pre-existing,
  // same `return false` root cause). The deep part still needs its
  // scope anchor: `[data-v-test] .x + .g`.
  const mirror = compileScoped(
    `.outer { :deep(.x) + :global(.g) { color:red } }`,
  )
  expect(mirror).toMatch('[data-v-test] .x + .g { color:red')
  expect(mirror).not.toMatch(':global(')
  // Control: a `:global()` with NO leading combinator still drops its
  // suffix (round-21) — the whole-selector replacement is untouched.
  const noCombinator = compileScoped(
    `.outer { :global(.g) :deep(.x) { color:red } }`,
  )
  expect(noCombinator).toMatch('.g { color:red')
  expect(noCombinator).not.toMatch(':deep(')
  // Control: a real prefix compound before `:global()` still keeps the
  // round-14 whole-selector replacement (the global discards it).
  const prefixCompound = compileScoped(
    `.outer { .foo :deep(.x) + :global(.g) { color:red } }`,
  )
  expect(prefixCompound).toMatch('.g { color:red')
  expect(prefixCompound).not.toMatch(':global(')
  // Guard: a multi-node `:deep()` argument must not move the scope
  // anchor onto its last node — the anchor stays on `.foo`.
  const multiDeep = compileScoped(`.foo :deep(.a .b) { color:red }`)
  expect(multiDeep).toMatch('.foo[data-v-test] .a .b { color:red')
  expect(multiDeep).not.toMatch('.b[data-v-test]')
  // Guard: a multi-node `:global()` inner selector keeps its nodes
  // and still lets the trailing `:deep()` rewrite.
  const multiGlobal = compileScoped(
    `.outer { + :global(.g .h) :deep(.x) { color:red } }`,
  )
  expect(multiGlobal).toMatch('+ .g .h .x { color:red')
  expect(multiGlobal).not.toMatch(':deep(')
  // Control: the plain `+ :global(.g)` case (round-26 F2) is unchanged.
  const plain = compileScoped(
    `.outer { + .other, + :global(.g) { color: red; } }`,
  )
  expect(plain).toMatch('+ .other[data-v-test],+ .g { color: red;')
})

test('fix #15205 (round 27): leading-global anchors survive in descendant qualifier contexts', () => {
  // G2 (4821629568): in
  // `.outer { + :global(.g) { + .e, :global(.e) { color: red; > span {} } } }`
  // the in-place rewrite kept `+ .g` in the parent list, but
  // computeNestingContext() still reduced that ancestor to `.g`, so
  // the global wrapper read `&:where(.g .e)` — and an unscoped
  // sibling `.e` of that `.g` (inside an outer `.g`) took red
  // (verified in Chromium 131: exactly one wrong cell). The context
  // now keeps the resolved anchor, so both qualifiers require
  // `.outer + .g`.
  const fixed = compileScoped(
    `.outer { + :global(.g) { + .e, :global(.e) { color: red; > span {} } } }`,
  )
  expect(fixed).toMatch('&:where(.outer + .g .e) { color: red')
  expect(fixed).toMatch('&[data-v-test]:where(.outer + .g + .e) { color: red')
  expect(fixed).not.toMatch('&:where(.g .e) { color: red')
  expect((fixed.match(/color: red/g) || []).length).toBe(2)
  // Variant: `>` leading combinator leaks the same way.
  const child = compileScoped(
    `.outer { > :global(.g) { + .e, :global(.e) { color: red; > span {} } } }`,
  )
  expect(child).toMatch('&:where(.outer > .g .e) { color: red')
  expect(child).toMatch('&[data-v-test]:where(.outer > .g + .e) { color: red')
  expect(child).not.toMatch('&:where(.g .e) { color: red')
  // Control: a `:global()` with NO leading combinator still drops
  // its prefix (round-14) — the context reduces to `.g` there.
  const noCombinator = compileScoped(
    `.outer { :global(.g) { + .e, :global(.e) { color: red; > span {} } } }`,
  )
  expect(noCombinator).toMatch('&:where(.g .e) { color: red')
  expect(noCombinator).not.toMatch('&:where(.outer .g .e)')
  // Control: a real prefix compound before `:global()` also keeps
  // the round-14 whole-selector replacement in the context.
  const prefixCompound = compileScoped(
    `.outer { .foo :global(.g) { + .e, :global(.e) { color: red; > span {} } } }`,
  )
  expect(prefixCompound).toMatch('&:where(.g .e) { color: red')
  expect(prefixCompound).not.toMatch('&:where(.outer .foo .g .e)')
  // Control: the plain middle (no `:global`) is untouched.
  const plainMiddle = compileScoped(
    `.outer { + .g { + .e, :global(.e) { color: red; > span {} } } }`,
  )
  expect(plainMiddle).toMatch('&:where(.outer + .g .e) { color: red')
  expect(plainMiddle).toMatch('&[data-v-test]:where(.outer + .g + .e) { color: red')
})

test('fix #15205 (round 28): deep anchor survives a later :slotted()', () => {
  // R28-5 (body-only, ac4f21db): in `.host :deep(.x) :slotted(.s)`
  // the `:slotted()` branch cleared `shouldInject` unconditionally,
  // dropping `[data-v-test]` on `.host` — unlike the `:global()`
  // branch, which has kept the pending deep anchor since round 27.
  // Slot content under a FOREIGN `.host` then took red (verified in
  // Chromium 131). The `:slotted()` branch now has the same
  // `hasDeepUnwrap` guard, so the anchor survives while `.s` keeps
  // its `-s` id. Independent of R28-4 (recursion depth vs injection
  // clearing) — fixed and committed separately.
  const fixed = compileScoped(`.host :deep(.x) :slotted(.s) { color:red }`)
  expect(fixed).toMatch('.host[data-v-test] .x .s[data-v-test-s] { color:red')
  // Control: a selector using only `:slotted()` still gets no
  // ordinary scope id — unchanged.
  const slottedOnly = compileScoped(`.host :slotted(.s) { color:red }`)
  expect(slottedOnly).toMatch('.host .s[data-v-test-s] { color:red')
  expect(slottedOnly).not.toMatch('[data-v-test]')
  // Control: `:slotted()` BEFORE `:deep()` — the deep anchor does not
  // exist yet when the slotted branch runs, so no id — unchanged.
  const slottedFirst = compileScoped(
    `.host :slotted(.s) :deep(.x) { color:red }`,
  )
  expect(slottedFirst).toMatch('.host .s[data-v-test-s] .x { color:red')
  expect(slottedFirst).not.toMatch('[data-v-test]')
  // Control: with a nested rule the id was already kept (wrap block)
  // — decl-only and nested-rule now agree.
  const nested = compileScoped(
    `.host :deep(.x) :slotted(.s) { color:red; > span {} }`,
  )
  expect(nested).toMatch('.host[data-v-test] .x .s[data-v-test-s] { color:red')
  // Guard: no anchor before `:deep()` — the id is prepended, exactly
  // like the plain `:deep(.x) .y` case and the round-27 `:global()`
  // mirror.
  const noAnchor = compileScoped(`:deep(.x) :slotted(.s) { color:red }`)
  expect(noAnchor).toMatch('[data-v-test] .x .s[data-v-test-s] { color:red')
})

test('fix #15205 (round 28): grouping alternatives stay unscoped after :deep()', () => {
  // R28-4 (4821948897): in `.host :deep(.x) :is(.y, .z :deep(.w))`
  // the deep-container recursion passed `deep || anchorInSameCompound`
  // — but the `:deep()` unwrap inserts its own space combinator, so
  // the anchor `.host` was judged to sit in another compound and the
  // alternatives recursed with `deep=false`, gaining `[data-v-test]`
  // even though they sit under the deep `.x` (child-component content
  // that carries no id), so the declaration never matched (verified in
  // Chromium 131). The recursion now also counts a `:deep()` unwrapped
  // earlier in the same selector, so both alternatives stay unscoped
  // while `.host` keeps its id and the later `:deep(.w)` still
  // normalises to `.z .w`.
  const fixed = compileScoped(
    `.host :deep(.x) :is(.y, .z :deep(.w)) { color:red }`,
  )
  expect(fixed).toMatch('.host[data-v-test] .x :is(.y, .z .w) { color:red')
  expect(fixed).not.toMatch('.y[data-v-test]')
  expect(fixed).not.toMatch('.z[data-v-test]')
  // Control: without the preceding `:deep()`, the alternatives are
  // in-component — but the `:is()` is left intact (walked, not
  // rewritten), so no id lands on them either way.
  const noDeep = compileScoped(`.host :is(.y, .z) { color:red }`)
  expect(noDeep).toMatch('.host[data-v-test] :is(.y, .z) { color:red')
  // Control: `:deep()` then a plain descendant stays unscoped.
  const deepPlain = compileScoped(`.host :deep(.x) .y { color:red }`)
  expect(deepPlain).toMatch('.host[data-v-test] .x .y { color:red')
  // Control: `:deep()` then `:is()` with no deep alternative inside
  // leaves the `:is()` intact — unchanged.
  const deepIsNoDeep = compileScoped(`.host :deep(.x) :is(.y, .z) { color:red }`)
  expect(deepIsNoDeep).toMatch('.host[data-v-test] .x :is(.y, .z) { color:red')
  // Variant: `:where()` behaves the same.
  const where = compileScoped(
    `.host :deep(.x) :where(.y, .z :deep(.w)) { color:red }`,
  )
  expect(where).toMatch('.host[data-v-test] .x :where(.y, .z .w) { color:red')
  // Guard: a `:deep()` that only appears INSIDE an alternative does
  // not un-scope the other alternative — `.y` and `.z` stay scoped.
  const innerDeep = compileScoped(`.host :is(.y, .z :deep(.w)) { color:red }`)
  expect(innerDeep).toMatch(
    '.host[data-v-test] :is(.y[data-v-test], .z[data-v-test] .w) { color:red',
  )
  // Guard: a `:deep()` AFTER the grouping does not leak backwards
  // into its alternatives either.
  const deepAfter = compileScoped(
    `.host :is(.y, .z :deep(.w)) :deep(.x) { color:red }`,
  )
  expect(deepAfter).toMatch(
    '.host[data-v-test] :is(.y[data-v-test], .z[data-v-test] .w) .x { color:red',
  )
})

test('fix #15205 (round 29): explicit :slotted() keeps its slot id inside a deep grouping', () => {
  // R29-1 (4822399820): in
  // `.host :deep(.x) :is(:slotted(.s), .z :deep(.w))` the R28-4
  // grouping recursion passed `deep=true` into the `:slotted(.s)`
  // alternative, and the `:slotted()` handler forwarded that `deep`
  // to its argument — so `shouldInject = !deep && !global` went false
  // and `.s` was emitted bare, letting an ordinary `.s` inside `.x`
  // take red (verified in Chromium 131). The handler now resets
  // `deep` for the slot argument: an explicit `:slotted()` always
  // keeps its own `-s` id, while the deep suppression still applies
  // to the ordinary alternatives (`.y`, `.z`) — the R28-4 behaviour.
  const fixed = compileScoped(
    `.host :deep(.x) :is(:slotted(.s), .z :deep(.w)) { color:red }`,
  )
  expect(fixed).toMatch(
    '.host[data-v-test] .x :is(.s[data-v-test-s], .z .w) { color:red',
  )
  expect(fixed).not.toMatch(':is(.s, .z .w)')
  // Control: the R28-4 shape (plain alternatives after `:deep()`)
  // stays unscoped — the reset is slot-only.
  const r284 = compileScoped(
    `.host :deep(.x) :is(.y, .z :deep(.w)) { color:red }`,
  )
  expect(r284).toMatch('.host[data-v-test] .x :is(.y, .z .w) { color:red')
  // Control: the direct deep-then-slot form (R28-5) is unchanged.
  const direct = compileScoped(`.host :deep(.x) :slotted(.s) { color:red }`)
  expect(direct).toMatch('.host[data-v-test] .x .s[data-v-test-s] { color:red')
  // Variant: `:where()` behaves the same.
  const where = compileScoped(
    `.host :deep(.x) :where(:slotted(.s), .z :deep(.w)) { color:red }`,
  )
  expect(where).toMatch(
    '.host[data-v-test] .x :where(.s[data-v-test-s], .z .w) { color:red',
  )
  // Variant: the `:slotted()` alternative first — order is irrelevant.
  const slotFirst = compileScoped(
    `.host :deep(.x) :is(.z :deep(.w), :slotted(.s)) { color:red }`,
  )
  expect(slotFirst).toMatch('.s[data-v-test-s]')
  expect(slotFirst).not.toMatch(':is(.z .w,.s)')
  // Variant: a compound slot argument keeps its id on the compound.
  const compound = compileScoped(
    `.host :deep(.x) :is(:slotted(.s.t), .z :deep(.w)) { color:red }`,
  )
  expect(compound).toMatch(
    '.host[data-v-test] .x :is(.s.t[data-v-test-s], .z .w) { color:red',
  )
  // Guard: `:slotted()` inside `:not()` / `:has()` is still left
  // verbatim — the walk never recurses there, so the reset cannot
  // reach it.
  const inNot = compileScoped(
    `.host :deep(.x) :not(:slotted(.s)) { color:red }`,
  )
  expect(inNot).toMatch('.host[data-v-test] .x :not(:slotted(.s)) { color:red')
  const inHas = compileScoped(
    `.host :deep(.x) :has(:slotted(.s)) { color:red }`,
  )
  expect(inHas).toMatch('.host[data-v-test] .x :has(:slotted(.s)) { color:red')
})

test('fix #15205 (round 29): slot arguments are normalised in preserved nesting contexts', () => {
  // R29-2 (4822399833): in
  // `.outer { :slotted(* .s) + :global(.g) { + .e, :global(.e)
  // { color:red; > span {} } } }` the main rewrite dropped the
  // leading `* ` of the slot argument (`.s[data-v-test-s] + .g`),
  // but the preserved nesting context kept the raw `* ` — so the
  // declaration wrappers demanded `.outer * .s + .g .e`, which cannot
  // match a direct-child `.s` (verified in Chromium 131: the good
  // `.e` stayed plain). `stripScopePseudos` now drops the leading
  // `*` (+ space combinator) at the start of a `:slotted()`
  // argument, mirroring the main rewrite's `universal` branch.
  const fixed = compileScoped(
    `.outer { :slotted(* .s) + :global(.g) { + .e, :global(.e) { color:red; > span {} } } }`,
  )
  expect(fixed).toMatch('.s[data-v-test-s] + .g {')
  // Round 30 / R30-2 (4822892879): the qualifier now also carries the
  // slot id on `.s` — the ID-free form matched through an outer `.g`
  // and an untagged `.s`, giving `.e` red it should not have.
  expect(fixed).toMatch(
    '&:where(.outer .s[data-v-test-s] + .g .e) { color:red',
  )
  expect(fixed).toMatch(
    '&[data-v-test]:where(.outer .s[data-v-test-s] + .g + .e) { color:red',
  )
  expect(fixed).not.toMatch('.outer * .s')
  // Control: the simple-slot shape (R28-2, no `* `) is unchanged —
  // the fixed output is now identical to it.
  const simple = compileScoped(
    `.outer { :slotted(.s) + :global(.g) { + .e, :global(.e) { color:red; > span {} } } }`,
  )
  expect(simple).toMatch('&:where(.outer .s + .g .e) { color:red')
  expect(simple).toMatch('&[data-v-test]:where(.outer .s + .g + .e) { color:red')
  // Control: a descendant inside the slot argument keeps its space
  // (only a LEADING `* ` is dropped).
  const desc = compileScoped(
    `.outer { :slotted(.s .t) + :global(.g) { + .e, :global(.e) { color:red; > span {} } } }`,
  )
  expect(desc).toMatch('&:where(.outer .s .t + .g .e) { color:red')
  // Guard: a `*` that is NOT first in the argument is untouched.
  const trailing = compileScoped(
    `.outer { :slotted(.s *) + :global(.g) { + .e, :global(.e) { color:red; > span {} } } }`,
  )
  expect(trailing).toMatch('&:where(.outer .s * + .g .e) { color:red')
  expect(trailing).toMatch('.s[data-v-test-s] * + .g {')
  // Variant: a leading `*` in a compound (`*.s`, no space) is
  // dropped too, exactly like the main rewrite — and, since round 30 /
  // R30-2, its qualifier carries the slot id as well.
  const compound = compileScoped(
    `.outer { :slotted(*.s) + :global(.g) { + .e, :global(.e) { color:red; > span {} } } }`,
  )
  expect(compound).toMatch(
    '&:where(.outer .s[data-v-test-s] + .g .e) { color:red',
  )
  expect(compound).not.toMatch('.outer *.s')
})

test('fix #15205 (round 30): slot check survives in the reconstructed nesting anchor', () => {
  // R30-2 (4822892879): in
  // `.outer { :slotted(* .s) + :global(.g) { + .e, :global(.e)
  // { color:red; > span {} } } }` the qualifier
  // `.outer .s + .g .e` was ID-free, so it matched through the OUTER
  // `.g` and its untagged `.s` — an `.e` that is not a descendant of
  // the `.g` the slot branch selected still took red (verified in
  // Chromium 131). The leading universal is still removed, but the
  // slot id is now carried onto the argument's injection anchor in
  // the reconstructed qualifier, for both qualifiers.
  const fixed = compileScoped(
    `.outer { :slotted(* .s) + :global(.g) { + .e, :global(.e) { color:red; > span {} } } }`,
  )
  expect(fixed).toMatch('.s[data-v-test-s] + .g {')
  expect(fixed).toMatch(
    '&:where(.outer .s[data-v-test-s] + .g .e) { color:red',
  )
  expect(fixed).toMatch(
    '&[data-v-test]:where(.outer .s[data-v-test-s] + .g + .e) { color:red',
  )
  expect(fixed).not.toMatch('.outer * .s')
  expect(fixed).not.toMatch('&:where(.outer .s + .g .e)')
  // Control: the simple-slot shape (no `* `) keeps its old qualifier
  // — the id is only carried when a leading universal was dropped.
  const simple = compileScoped(
    `.outer { :slotted(.s) + :global(.g) { + .e, :global(.e) { color:red; > span {} } } }`,
  )
  expect(simple).toMatch('&:where(.outer .s + .g .e) { color:red')
  // Control: a descendant inside the slot argument keeps its space
  // and no id is attached (no leading `* ` was dropped).
  const desc = compileScoped(
    `.outer { :slotted(.s .t) + :global(.g) { + .e, :global(.e) { color:red; > span {} } } }`,
  )
  expect(desc).toMatch('&:where(.outer .s .t + .g .e) { color:red')
})

test('fix #15205 (round 30): slot argument anchor decides whether the wrapper can carry the id', () => {
  // R30-3 (4822892870): in `:slotted(.s *) { color:red; > span {} }`
  // the slot rewrite puts the id on `.s` (`.s[data-v-test-s] *`), but
  // the wrapper emitted `&[data-v-test-s]`, which checks the `*`
  // descendant instead of `.s` — an ordinary scoped descendant of a
  // slotted `.s` lost red, while a `[data-v-test-s]` descendant of an
  // unslotted `.s` wrongly took it (verified in Chromium 131). The
  // wrap is now skipped when the argument's injection anchor is not
  // its last compound: the declarations stay on the parent rule,
  // whose main selector carries the id — the declaration-only shape.
  const fixed = compileScoped(`:slotted(.s *) { color:red; > span {} }`)
  expect(fixed).toMatch('.s[data-v-test-s] * { color:red;')
  expect(fixed).not.toMatch('&[data-v-test-s] { color:red')
  expect(fixed).toMatch('> span[data-v-test] {}')
  // Control: the declaration-only shape is identical.
  const declOnly = compileScoped(`:slotted(.s *) { color:red }`)
  expect(declOnly).toMatch('.s[data-v-test-s] * { color:red')
  // Control: a simple `:slotted(.s)` keeps the wrapper — the anchor
  // IS the last compound there.
  const simple = compileScoped(`:slotted(.s) { color:red; > span {} }`)
  expect(simple).toMatch('.s {')
  expect(simple).toMatch('&[data-v-test-s] { color:red')
  // Control: a descendant argument keeps the wrapper — the id lands
  // on `.t`, the last compound.
  const desc = compileScoped(`:slotted(.s .t) { color:red; > span {} }`)
  expect(desc).toMatch('.s .t {')
  expect(desc).toMatch('&[data-v-test-s] { color:red')
  const child = compileScoped(`:slotted(.s > .t) { color:red; > span {} }`)
  expect(child).toMatch('.s > .t {')
  expect(child).toMatch('&[data-v-test-s] { color:red')
  // Control: a leading `* ` keeps the wrapper — the anchor `.s` is
  // the last compound after the universal is dropped.
  const star = compileScoped(`:slotted(* .s) { color:red; > span {} }`)
  expect(star).toMatch('.s {')
  expect(star).toMatch('&[data-v-test-s] { color:red')
})

test('fix #15205 (round 30): scope id stays on the anchor inside :has()', () => {
  // R30-4 (4822892862): in `.host:has(> .b :deep(.c)) { color:red;
  // > span {} }` the same-compound `.host` anchor suppressed the scope
  // id inside `:has()`, so a scoped `.host` took red through an
  // unscoped `.b` (verified in Chromium 131: `#h-bad` painted red).
  // A `:has()` argument tests a DESCENDANT, not the subject itself,
  // so only an actual `:deep()` unwrap may suppress there — `.b`
  // (before `:deep()`, in this component) keeps `[data-v-test]`;
  // only `.c` stays unscoped.
  const fixed = compileScoped(
    `.host:has(> .b :deep(.c)) { color:red; > span {} }`,
  )
  expect(fixed).toMatch(
    '.host[data-v-test]:has(> .b[data-v-test] .c) { color:red;',
  )
  // Control: the declaration-only shape is the same.
  const declOnly = compileScoped(`.host:has(> .b :deep(.c)) { color:red }`)
  expect(declOnly).toMatch(
    '.host[data-v-test]:has(> .b[data-v-test] .c) { color:red',
  )
  // Control: a `:has()` with a plain descendant (no combinator) —
  // `.b` keeps its id too.
  const desc = compileScoped(
    `.host:has(.b :deep(.c)) { color:red; > span {} }`,
  )
  expect(desc).toMatch(
    '.host[data-v-test]:has(.b[data-v-test] .c) { color:red;',
  )
  // Control: grouping alternatives inside `:has()` keep their ids.
  const hasIs = compileScoped(
    `.host:has(> :is(.b, .d) :deep(.c)) { color:red; > span {} }`,
  )
  expect(hasIs).toMatch(
    '.host[data-v-test]:has(> :is(.b[data-v-test], .d[data-v-test]) .c) { color:red;',
  )
  // Control: a `:deep()` BEFORE the `:has()` still suppresses —
  // `.b` stays unscoped (deep scope inherited from the actual
  // `:deep()` unwrap, the R28-4 rule).
  const afterDeep = compileScoped(
    `.host :deep(.x) :has(> .b :deep(.c)) { color:red; > span {} }`,
  )
  expect(afterDeep).toMatch(
    '.host[data-v-test] .x :has(> .b .c) { color:red;',
  )
  // Control: the R28-4 `:is()` shape is unchanged — its alternatives
  // test the same element as the anchor, so they stay unscoped.
  const isControl = compileScoped(
    `.host :deep(.x) :is(.y, .z :deep(.w)) { color:red; > span {} }`,
  )
  expect(isControl).toMatch(
    '.host[data-v-test] .x :is(.y, .z .w) { color:red;',
  )
  // Guard: `:not()` with a combinator keeps its existing behaviour
  // (adjacent residual, out of scope for this round).
  const notControl = compileScoped(
    `.host:not(.b :deep(.c)) { color:red; > span {} }`,
  )
  expect(notControl).toMatch(
    '.host[data-v-test]:not(.b .c) { color:red;',
  )
})

test('fix #15205 (round 31): leading combinator inside :has() keeps :deep() unscoped', () => {
  // R31-2 (4823256090): in `.host:has(> :deep(.c)) { color:red;
  // > span {} }` the R30-4 grouping recursion (`deep ||
  // hasDeepUnwrap` for `:has()`) ran the argument with `deep=false`,
  // and the `:deep()` unwrap — unlike `:slotted()` / `:global()` —
  // never cleared the pending injection, so the wrap block forced it
  // back on (`shouldInject = ruleDeep`) and the id landed BEFORE the
  // leading combinator (`:has([data-v-test]>  .c)`): a scoped `.host`
  // with an unscoped direct `.c` child lost red, while a `.c` inside
  // a scoped `.b` wrongly took it (verified in Chromium 131). A
  // `:deep()` with no anchor yet in a selector starting with a
  // combinator now suppresses the injection — the leading combinator
  // already anchors the deep content to the subject. (The double
  // space in `>  .c` is the pre-existing unwrap spacing artefact,
  // not part of the finding — the regex below tolerates it.)
  const fixed = compileScoped(
    `.host:has(> :deep(.c)) { color:red; > span {} }`,
  )
  expect(fixed).toMatch(
    /\.host\[data-v-test\]:has\(>\s+\.c\) \{ color:red;/,
  )
  expect(fixed).not.toMatch('[data-v-test]>')
  // Control: the declaration-only shape is the same.
  const declOnly = compileScoped(`.host:has(> :deep(.c)) { color:red }`)
  expect(declOnly).toMatch(
    /\.host\[data-v-test\]:has\(>\s+\.c\) \{ color:red/,
  )
  expect(declOnly).not.toMatch('[data-v-test]>')
  // Control: `.b` before `:deep()` still gets the scope id (the
  // R30-4 fix, intact).
  const bControl = compileScoped(
    `.host:has(> .b :deep(.c)) { color:red; > span {} }`,
  )
  expect(bControl).toMatch(
    '.host[data-v-test]:has(> .b[data-v-test] .c) { color:red;',
  )
  // Control: deep inherited from an earlier `:deep()` still
  // suppresses — `.b` stays unscoped.
  const afterDeep = compileScoped(
    `.host :deep(.x) :has(> .b .c) { color:red; > span {} }`,
  )
  expect(afterDeep).toMatch(
    '.host[data-v-test] .x :has(> .b .c) { color:red;',
  )
  // Control: a plain `:deep()` (no leading combinator) keeps the
  // usual leading injection.
  const plainDeep = compileScoped(`:deep(.x) { color:red }`)
  expect(plainDeep).toMatch('[data-v-test] .x { color:red')
})

test('fix #15205 (round 29): slot id survives a nested rule when the slot is not last', () => {
  // R29 residual (4822399833 follow-up): in
  // `.outer { :slotted(* .s) + .g { + .e, :global(.e)
  // { color:red; > span {} } } }` the main rewrite lost
  // `[data-v-test-s]` (`.s + .g`) — the wrap block forced
  // `shouldInject = ruleDeep` (false) in the `:slotted()`
  // recursion, and the bare `&[data-v-test-s]` wrapper would have
  // scoped `.g` instead of `.s`, so the id lived nowhere and an
  // ordinary `.s` let `.e` take red (verified in Chromium 131).
  // A bare `&[id-s]` wrapper appends the id to the END of the parent
  // selector, so when the slot pseudo does not close the selector
  // the wrap is now skipped entirely: the declarations stay on the
  // parent rule, whose main selector carries the slot id.
  const fixed = compileScoped(
    `.outer { :slotted(* .s) + .g { + .e, :global(.e) { color:red; > span {} } } }`,
  )
  expect(fixed).toMatch('.s[data-v-test-s] + .g {')
  // Round 30 / R30-2: the qualifier carries the slot id on `.s`
  // (the `* ` was dropped from the slot argument).
  expect(fixed).toMatch(
    '&:where(.outer .s[data-v-test-s] + .g .e) { color:red',
  )
  expect(fixed).not.toMatch('.s + .g {')
  expect(fixed).not.toMatch('&[data-v-test-s] { color:red')
  // Variant: the same shape with declarations on the middle rule —
  // they stay on the parent instead of moving into a dead wrapper.
  const withDecl = compileScoped(
    `.outer { :slotted(.s) + .g { color:red; > span {} } }`,
  )
  expect(withDecl).toMatch('.s[data-v-test-s] + .g { color:red;')
  expect(withDecl).not.toMatch('&[data-v-test-s]')
  // Variant: slot not last before a descendant compound.
  const notLast = compileScoped(
    `.outer { :slotted(.s) .t { color:red; > span {} } }`,
  )
  expect(notLast).toMatch('.s[data-v-test-s] .t { color:red;')
  expect(notLast).not.toMatch('&[data-v-test-s]')
  // Control: slot-last keeps the old shape — the id still lives on
  // the wrapper and `.s` itself stays bare.
  const last = compileScoped(
    `.outer { .foo :slotted(.s) { color:red; > span {} } }`,
  )
  expect(last).toMatch('.foo .s {')
  expect(last).toMatch('&[data-v-test-s] { color:red')
  expect(last).not.toMatch('.s[data-v-test-s]')
  // Control: the R28-1 shape (bare global wrapper) is unchanged.
  const r281 = compileScoped(
    `.outer { + :global(.g) :slotted(.s) { color:red; > span {} } }`,
  )
  expect(r281).toMatch('+ .g .s[data-v-test-s] {')
  expect(r281).toMatch('& { color:red')
  // Guard: a multi-member single slotted branch with mixed positions
  // keeps the id on both members, declarations on the parent.
  const mixed = compileScoped(
    `.outer { :slotted(.s), :slotted(.t) + .g { color:red; > span {} } }`,
  )
  expect(mixed).toMatch('.s[data-v-test-s],.t[data-v-test-s] + .g { color:red;')
})

test('fix #15205 (round 29): nested deep groupings stay unscoped, slot keeps its id', () => {
  // The same wrap-block forcing (`shouldInject = ruleDeep`) also
  // injected a plain scope id into recursions running under deep
  // scope: the nested form of R28-4 gained `[data-v-test]` on its
  // alternatives, and the nested form of R29-1 gained a
  // `[data-v-test]` prefix beside the slot id — both contradicting
  // their decl-only forms (verified against the pre-fix output).
  // The forcing now skips recursions under deep scope.
  const nestedR284 = compileScoped(
    `.host :deep(.x) :is(.y, .z :deep(.w)) { color:red; > span {} }`,
  )
  expect(nestedR284).toMatch(
    '.host[data-v-test] .x :is(.y, .z .w) { color:red;',
  )
  expect(nestedR284).not.toMatch('.y[data-v-test]')
  expect(nestedR284).not.toMatch('.z[data-v-test]')
  const nestedR291 = compileScoped(
    `.host :deep(.x) :is(:slotted(.s), .z :deep(.w)) { color:red; > span {} }`,
  )
  expect(nestedR291).toMatch(
    '.host[data-v-test] .x :is(.s[data-v-test-s], .z .w) { color:red;',
  )
  expect(nestedR291).not.toMatch('[data-v-test].s[data-v-test-s]')
  const nestedWhere = compileScoped(
    `.host :deep(.x) :where(:slotted(.s), .z :deep(.w)) { color:red; > span {} }`,
  )
  expect(nestedWhere).toMatch(
    '.host[data-v-test] .x :where(.s[data-v-test-s], .z .w) { color:red;',
  )
  // Guard: a rule under inherited deep scope keeps the slot id on
  // its main selector — its wrappers are bare `&` and carry no id
  // at all, so `.outer :deep(.x) { :slotted(.s) {...} }` lost
  // `[data-v-test-s]` entirely before this fix.
  const inherited = compileScoped(
    `.outer :deep(.x) { :slotted(.s) { color:red; > span {} } }`,
  )
  expect(inherited).toMatch('.s[data-v-test-s] {')
  expect(inherited).toMatch('& { color:red')
  const inheritedNotLast = compileScoped(
    `.outer :deep(.x) { :slotted(.s) + .g { color:red; > span {} } }`,
  )
  expect(inheritedNotLast).toMatch('.s[data-v-test-s] + .g {')
  // Guard: a slotted branch inside an intact `:is()` grouping takes
  // the branch's policy on its wrapper, not the calling recursion's
  // (the walk never recurses there, so the top call would otherwise
  // emit a plain-id wrapper and lose the declarations entirely).
  const intactIs = compileScoped(
    `.outer { :is(:slotted(.a), :slotted(.b)) { color:red; > span {} } }`,
  )
  expect(intactIs).toMatch(':is(.a,.b) {')
  expect(intactIs).toMatch('&[data-v-test-s] { color:red')
  expect(intactIs).not.toMatch('&[data-v-test] { color:red')
})

test('fix #15205 (round 30): split-list specificity when declarations stay on the parent', () => {
  // R30-1 (4822892841): in
  // `:global(.a .s + .g.hot.hot) { color:blue }` before
  // `.a, .b :deep(.c) { :slotted(.s) + .g { color:red; > span {} } }`
  // the `.a` branch skips the wrap (the slot is not last), so the
  // declarations stay on the parent rule — but the padding pass
  // returned early for rules with nested style rules, and red fell to
  // (0,4,0) flattened, losing to blue (0,5,0) (verified in Chromium
  // 131: `#g1` painted blue). The parent rule now gets the same
  // split-list compensation as the declaration-only control (`.g` ->
  // `.g.g`, flattened (0,5,0), tying blue and winning by source
  // order); the nested `span` keeps its own selector text.
  const fixed = compileScoped(
    `:global(.a .s + .g.hot.hot) { color:blue }\n.a, .b :deep(.c) { :slotted(.s) + .g { color:red; > span {} } }`,
  )
  // Round 31 / R31-3 (4823256104): the declarations now live in
  // their own padded rule (no trailing `;` — it holds only the
  // declaration), while the unpadded selector stays the anchor for
  // the span rule.
  expect(fixed).toMatch('.s[data-v-test-s] + .g.g { color:red')
  expect(fixed).toMatch('.s[data-v-test-s] + .g {\n> span[data-v-test] {}')
  expect(fixed).toMatch('> span[data-v-test] {}')
  expect(fixed).not.toMatch('> span:is(span)')
  // Control: the declaration-only shape is unchanged.
  const declOnly = compileScoped(
    `:global(.a .s + .g.hot.hot) { color:blue }\n.a, .b :deep(.c) { :slotted(.s) + .g { color:red } }`,
  )
  expect(declOnly).toMatch('.s[data-v-test-s] + .g.g { color:red')
  // Control: the `.b` branch still wraps (its declarations live in a
  // bare `&`, flattened (0,6,0)) and is untouched.
  expect(fixed).toMatch('.b[data-v-test] .c {')
  expect(fixed).toMatch('& { color:red')
})

test('fix #15205 (round 31): declaration padding does not lift nested child rules', () => {
  // R31-3 (4823256104): the R30-1 padding (`.g` -> `.g.g`) was
  // applied to the parent rule's selector in place — but that
  // selector is also the nesting anchor for its child rules, so the
  // flattened nested `span` was lifted from (0,5,1) to (0,6,1) and
  // flipped past the blue rule that previously tied (0,5,1) and won
  // by source order (verified in Chromium 131: `#sp1` painted red).
  // The padding now lives on a separate declaration-only rule
  // (exactly the declaration-only shape), while the unpadded
  // selector stays the anchor for the child rules — `#g1` stays red
  // and `#sp1` goes back to blue.
  const fixed = compileScoped(
    `:global(.a .s + .g.hot.hot) { color:blue }\n.a, .b :deep(.c) { :slotted(.s) + .g { color:red; > span { color:red } } }\n:global(.a .s + .g.hot > span.hot) { color:blue }`,
  )
  expect(fixed).toMatch('.s[data-v-test-s] + .g.g { color:red')
  expect(fixed).toMatch(
    '.s[data-v-test-s] + .g {\n> span[data-v-test] { color:red',
  )
  expect(fixed).not.toMatch('.g.g {\n> span')
  // The padded declaration rule precedes the anchor rule (the
  // declarations sat before the nested rule in the source).
  expect(
    fixed.indexOf('.s[data-v-test-s] + .g.g { color:red'),
  ).toBeLessThan(fixed.indexOf('.s[data-v-test-s] + .g {\n> span'))
  // Control: the declaration-only shape is unchanged.
  const declOnly = compileScoped(
    `:global(.a .s + .g.hot.hot) { color:blue }\n.a, .b :deep(.c) { :slotted(.s) + .g { color:red } }\n:global(.a .s + .g.hot > span.hot) { color:blue }`,
  )
  expect(declOnly).toMatch('.s[data-v-test-s] + .g.g { color:red')
  // Control: the `.b` branch still wraps and is untouched.
  expect(fixed).toMatch('.b[data-v-test] .c {')
  expect(fixed).toMatch('& { color:red')
  // Control: declarations after the nested rule keep their source
  // order — the padded clone goes after the anchor rule.
  const declLast = compileScoped(
    `:global(.a .s + .g.hot.hot) { color:blue }\n.a, .b :deep(.c) { :slotted(.s) + .g { > span { color:red } color:red } }`,
  )
  expect(declLast).toMatch(
    '.s[data-v-test-s] + .g {\n> span[data-v-test] { color:red',
  )
  expect(declLast).toMatch('.s[data-v-test-s] + .g.g { color:red')
  expect(
    declLast.indexOf('.s[data-v-test-s] + .g {\n> span'),
  ).toBeLessThan(declLast.indexOf('.s[data-v-test-s] + .g.g { color:red'))
})

test('fix #15205 (round 31): slot id lands on each :is() alternative in the reconstructed qualifier', () => {
  // R31-4 (4823256116): in
  // `.outer { :slotted(* :is(.s *, .t)) + :global(.g) { + .e,
  // :global(.e) { color:red; > span {} } } }` the main rewrite put
  // the slot id on each alternative's anchor
  // (`:is(.s[data-v-test-s] *, .t[data-v-test-s])`), but the
  // reconstructed qualifier appended it AFTER the grouping
  // (`:is(.s *, .t)[data-v-test-s]`) — for the `.s *` alternative
  // that scopes the descendant, not the slotted `.s`, so a `.g`
  // preceded by an untagged descendant of a slotted `.s` lost the
  // global declaration for `.e` (verified in Chromium 131). The
  // qualifier now recurses into the alternatives, like the main
  // rewrite.
  const fixed = compileScoped(
    `.outer { :slotted(* :is(.s *, .t)) + :global(.g) { + .e, :global(.e) { color:red; > span {} } } }`,
  )
  expect(fixed).toMatch(':is(.s[data-v-test-s] *, .t[data-v-test-s]) + .g {')
  expect(fixed).toMatch(
    '&:where(.outer :is(.s[data-v-test-s] *, .t[data-v-test-s]) + .g .e) { color:red',
  )
  expect(fixed).toMatch(
    '&[data-v-test]:where(.outer :is(.s[data-v-test-s] *, .t[data-v-test-s]) + .g + .e) { color:red',
  )
  expect(fixed).not.toMatch(':is(.s *, .t)[data-v-test-s]')
  // Control: the declaration-only shape has no qualifier — main
  // rewrite only.
  const declOnly = compileScoped(
    `.outer { :slotted(* :is(.s *, .t)) + :global(.g) { + .e, :global(.e) { color:red } } }`,
  )
  expect(declOnly).toMatch(
    ':is(.s[data-v-test-s] *, .t[data-v-test-s]) + .g {',
  )
  expect(declOnly).not.toMatch(':where(')
  // Control: plain alternatives keep the after-grouping form — the
  // matched element IS the anchor there, so both forms are
  // equivalent.
  const plain = compileScoped(
    `.outer { :slotted(* :is(.s, .t)) + :global(.g) { + .e, :global(.e) { color:red; > span {} } } }`,
  )
  expect(plain).toMatch(
    '&:where(.outer :is(.s, .t)[data-v-test-s] + .g .e) { color:red',
  )
  // Control: the `:where()` variant recurses the same way.
  const where = compileScoped(
    `.outer { :slotted(* :where(.s *, .t)) + :global(.g) { + .e, :global(.e) { color:red; > span {} } } }`,
  )
  expect(where).toMatch(
    '&:where(.outer :where(.s[data-v-test-s] *, .t[data-v-test-s]) + .g .e) { color:red',
  )
  expect(where).not.toMatch(':where(.s *, .t)[data-v-test-s]')
  // Control: a descendant alternative (`.s .t`) keeps the
  // after-grouping form — the main rewrite puts the id on `.t`
  // (`.s .t[data-v-test-s]`), the matched element, so scoping the
  // grouping itself is equivalent there.
  const desc = compileScoped(
    `.outer { :slotted(* :is(.s .t, .u)) + :global(.g) { + .e, :global(.e) { color:red; > span {} } } }`,
  )
  expect(desc).toMatch(':is(.s .t[data-v-test-s], .u[data-v-test-s]) + .g {')
  expect(desc).toMatch(
    '&:where(.outer :is(.s .t, .u)[data-v-test-s] + .g .e) { color:red',
  )
  // Control: a leading `*` inside an alternative is dropped, like
  // the main rewrite — the id lands on `.s`, not on `* .s`.
  const starAlt = compileScoped(
    `.outer { :slotted(* :is(* .s, .t *)) + :global(.g) { + .e, :global(.e) { color:red; > span {} } } }`,
  )
  expect(starAlt).toMatch(
    '&:where(.outer :is(.s[data-v-test-s], .t[data-v-test-s] *) + .g .e) { color:red',
  )
  expect(starAlt).not.toMatch('* .s[data-v-test-s]')
  // Control: a grouping nested inside an alternative recurses too —
  // qualifier and main rewrite agree at every level.
  const nestedIs = compileScoped(
    `.outer { :slotted(* :is(.s *, :is(.a, .b *))) + :global(.g) { + .e, :global(.e) { color:red; > span {} } } }`,
  )
  expect(nestedIs).toMatch(
    '&:where(.outer :is(.s[data-v-test-s] *, :is(.a[data-v-test-s], .b[data-v-test-s] *)) + .g .e) { color:red',
  )
  expect(nestedIs).not.toMatch(':is(.s *, :is(.a, .b *))[data-v-test-s]')
})

test('fix #15205 (round 32): nested :deep() after a combinator keeps its scope on the nesting anchor', () => {
  // R32-1 (4823962942): in `.host { > :deep(.c) { color:red } }`
  // the R31-2 guard suppressed the injection for a `:deep()` with
  // no anchor yet in a selector starting with a combinator — but
  // that guard was written for `:has()` arguments, where an outer
  // anchor (`.host`) carries the scope. Here there is no outer
  // anchor at all (the parent rule carries no id of its own), so
  // the output was `.host { > .c }` — fully unscoped, and a `.c`
  // under any `.host` took red (verified in Chromium 131). The
  // scope now lands on the nesting anchor instead
  // (`&[data-v-test] > .c`, flattened
  // `.host[data-v-test] > .c`). (The double space in `>  .c` is
  // the pre-existing unwrap spacing artefact, not part of the
  // finding — the regex below tolerates it.)
  const fixed = compileScoped(`.host { > :deep(.c) { color:red } }`)
  expect(fixed).toMatch(/&\[data-v-test\]>\s+\.c \{ color:red/)
  expect(fixed).not.toMatch('.host {\n>  .c')
  // Variant: with a nested rule of its own, the anchor is still
  // scoped and the child rule is untouched.
  const nested = compileScoped(
    `.host { > :deep(.c) { color:red; > span {} } }`,
  )
  expect(nested).toMatch(/&\[data-v-test\]>\s+\.c \{ color:red;/)
  // Control: the R31-2 `:has()` case keeps its suppression — the
  // anchor there is `.host`, not `&`.
  const has = compileScoped(`.host:has(> :deep(.c)) { color:red }`)
  expect(has).toMatch(/\.host\[data-v-test\]:has\(>\s+\.c\) \{ color:red/)
  expect(has).not.toMatch('&[data-v-test]')
  // Control: a plain nested rule still scopes its own subject.
  const plain = compileScoped(`.host { > .c { color:red } }`)
  expect(plain).toMatch('> .c[data-v-test] { color:red')
  expect(plain).not.toMatch('&[data-v-test]')
  // Control: the flat form is unchanged.
  const flat = compileScoped(`.host > :deep(.c) { color:red }`)
  expect(flat).toMatch(/\.host\[data-v-test\] >\s+\.c \{ color:red/)
})

test('fix #15205 (round 32): standalone :has() with a deep argument keeps its scope id on the subject', () => {
  // R32-2 (4823962953): in `:has(> :deep(.c)) { color:red }` the
  // R31-2 guard suppressed the argument's own injection — but the
  // outer compound has no anchor at all, so the whole selector lost
  // its scope id and any element with a direct `.c` child took red
  // (verified in Chromium 131). The id now lands on the subject
  // itself, after the pseudo (`:has(> .c)[data-v-test]`) — the same
  // form the nested-rule variant already emits, so decl-only and
  // nested agree. (The double space in `>  .c` is the pre-existing
  // unwrap spacing artefact — the regex tolerates it.)
  const fixed = compileScoped(`:has(> :deep(.c)) { color:red }`)
  expect(fixed).toMatch(/:has\(>\s+\.c\)\[data-v-test\] \{ color:red/)
  // Variant: with a nested rule, the form is unchanged (it was
  // already correct — the wrap block forced the id onto the
  // subject) and now matches the decl-only form exactly.
  const nested = compileScoped(`:has(> :deep(.c)) { color:red; > span {} }`)
  expect(nested).toMatch(/:has\(>\s+\.c\)\[data-v-test\] \{ color:red;/)
  // Control: `.host` still carries the scope — no id after `:has()`.
  const host = compileScoped(`.host:has(> :deep(.c)) { color:red }`)
  expect(host).toMatch(/\.host\[data-v-test\]:has\(>\s+\.c\) \{ color:red/)
  expect(host).not.toMatch(/:has\([^)]*\)\[data-v-test\]/)
  // Control: an id inside the argument (`.b`) still confines the
  // match — no subject id is added.
  const b = compileScoped(`:has(> .b :deep(.c)) { color:red }`)
  expect(b).toMatch(':has(> .b[data-v-test] .c) { color:red')
  expect(b).not.toMatch(/:has\([^)]*\)\[data-v-test\]/)
  const noLead = compileScoped(`:has(.b :deep(.c)) { color:red }`)
  expect(noLead).toMatch(':has(.b[data-v-test] .c) { color:red')
  expect(noLead).not.toMatch(/:has\([^)]*\)\[data-v-test\]/)
  const hostB = compileScoped(`.host:has(> .b :deep(.c)) { color:red }`)
  expect(hostB).toMatch(
    '.host[data-v-test]:has(> .b[data-v-test] .c) { color:red',
  )
  // Guard: with several arguments, ONE unscoped alternative is
  // enough to need the subject id — it confines every alternative.
  const multi = compileScoped(
    `:has(> .b :deep(.c), > :deep(.d)) { color:red }`,
  )
  expect(multi).toMatch(
    /:has\(> \.b\[data-v-test\] \.c,>\s+\.d\)\[data-v-test\] \{ color:red/,
  )
})

test('fix #15205 (round 32): interleaved declaration runs keep their source order in split clones', () => {
  // R32-3 (4823962960): in
  // `.a, .b :deep(.c) { :slotted(.s) + .g { color: green; :where(&).g.g.g.g { color: blue } color: red; } }`
  // the R31-3 split cloned EVERY declaration into one sibling
  // placed before the blue rule, so the padded red (0,5,0) lost
  // to blue (0,5,0) on source order (verified in Chromium 131:
  // #g1 blue). Each declaration run now gets its own padded
  // sibling in place, and the nested blue rule stays on the
  // UNPADDED selector — red ties blue and wins by order (#g1 red).
  const fixed = compileScoped(
    `.a, .b :deep(.c) { :slotted(.s) + .g { color: green; :where(&).g.g.g.g { color: blue } color: red; } }`,
  )
  expect(fixed).toMatch('.s[data-v-test-s] + .g.g { color: green;')
  expect(fixed).toMatch(
    '.s[data-v-test-s] + .g {\n:where(&).g.g.g.g[data-v-test] { color: blue',
  )
  expect(fixed).toMatch('.s[data-v-test-s] + .g.g { color: red;')
  // Order: the padded red must come AFTER the blue rule.
  const aBranch = fixed.slice(0, fixed.indexOf('.b[data-v-test]'))
  expect(aBranch.indexOf('color: red')).toBeGreaterThan(
    aBranch.indexOf('color: blue'),
  )
  // The retained (blue) sibling must NOT carry the padded selector
  // — that was the bug in the first, uncommitted R32-3 attempt.
  expect(fixed).not.toMatch(
    '.s[data-v-test-s] + .g.g {\n:where(&).g.g.g.g[data-v-test]',
  )
  // Control: decl-only (no nested rule) still pads in place.
  const declOnly = compileScoped(
    `.a, .b :deep(.c) { :slotted(.s) + .g { color: green; color: red; } }`,
  )
  expect(declOnly).toMatch(
    '.s[data-v-test-s] + .g.g { color: green; color: red;',
  )
  // Control: single branch (no split clone) keeps the declarations
  // in place, unpadded.
  const single = compileScoped(
    `.a { :slotted(.s) + .g { color: green; :where(&).g.g.g.g { color: blue } color: red; } }`,
  )
  expect(single).toMatch('.s[data-v-test-s] + .g { color: green;')
  expect(single).toMatch(':where(&).g.g.g.g[data-v-test] { color: blue')
  expect(single).not.toMatch('.g.g { color: green;')
})

test('fix #15205 (round 32): conditional at-rules holding only declarations join the padded declaration run', () => {
  // R32-4 (4823962974): in
  // `:global(.a .s + .g.hot.hot) { color:blue }` +
  // `.a, .b :deep(.c) { :slotted(.s) + .g { background:red; @media all { color:red } > span {} } }`
  // the split clone moved direct declarations onto the padded
  // selector but left `@media` behind on the unpadded one, so the
  // media red (0,4,0) lost to blue (0,5,0) — and the mere
  // presence of `> span {}` flipped the result (verified in
  // Chromium 131: #g1 blue with span, red without). A conditional
  // holding only declarations now joins the declaration run, so
  // the media red is padded (0,5,0) and wins by order (#g1 red),
  // while `> span` stays on the unpadded path.
  const fixed = compileScoped(
    `:global(.a .s + .g.hot.hot) { color:blue }\n.a, .b :deep(.c) { :slotted(.s) + .g { background:red; @media all { color:red } > span {} } }`,
  )
  expect(fixed).toMatch(
    '.s[data-v-test-s] + .g.g { background:red;\n@media all { color:red',
  )
  expect(fixed).toMatch('.s[data-v-test-s] + .g {\n> span[data-v-test] {}')
  // Control: without `> span`, the media red was already padded.
  const noSpan = compileScoped(
    `:global(.a .s + .g.hot.hot) { color:blue }\n.a, .b :deep(.c) { :slotted(.s) + .g { background:red; @media all { color:red } } }`,
  )
  expect(noSpan).toMatch(
    '.s[data-v-test-s] + .g.g { background:red;\n@media all { color:red',
  )
  // Control: direct declarations (no media) still pad the same way.
  const noMedia = compileScoped(
    `:global(.a .s + .g.hot.hot) { color:blue }\n.a, .b :deep(.c) { :slotted(.s) + .g { background:red; color:red; > span {} } }`,
  )
  expect(noMedia).toMatch(
    '.s[data-v-test-s] + .g.g { background:red; color:red',
  )
  expect(noMedia).toMatch('.s[data-v-test-s] + .g {\n> span[data-v-test] {}')
  // Control: a conditional holding a nested style rule stays
  // retained — it cannot join the declaration run. (No trailing
  // `;` after `background:red`: it is the only declaration in its
  // segment, so postcss serialises it without one.)
  const mediaNested = compileScoped(
    `.a, .b :deep(.c) { :slotted(.s) + .g { background:red; @media all { > span { color:red } } } }`,
  )
  expect(mediaNested).toMatch('.s[data-v-test-s] + .g.g { background:red')
  expect(mediaNested).toMatch(
    '.s[data-v-test-s] + .g {\n@media all {\n> span[data-v-test] { color:red',
  )
})

test('fix #15205 (round 32): nested grouping not in the last compound gets per-alternative slot ids in the qualifier', () => {
  // R32-5 (4823962984): in
  // `.outer { :slotted(* :is(:is(.s, .t) *, .u)) + :global(.g) { + .e, :global(.e) { color:red; > span {} } } }`
  // the qualifier put the slot id AFTER the outer grouping
  // (`:is(:is(.s, .t) *, .u)[data-v-test-s]`), but the nested
  // grouping is followed by `*`, so the outer grouping matches
  // the untagged descendant — the qualifier demanded
  // `[data-v-test-s]` on it and `.e` lost red (verified in
  // Chromium 131). The guard now returns true before recursing
  // when the nested grouping is not in the enclosing alternative's
  // last compound, so the id lands per alternative, like the main
  // rewrite.
  const fixed = compileScoped(
    `.outer { :slotted(* :is(:is(.s, .t) *, .u)) + :global(.g) { + .e, :global(.e) { color:red; > span {} } } }`,
  )
  expect(fixed).toMatch(
    ':where(.outer :is(:is(.s[data-v-test-s], .t[data-v-test-s]) *, .u[data-v-test-s]) + .g + .e) { color:red',
  )
  expect(fixed).toMatch(
    ':where(.outer :is(:is(.s[data-v-test-s], .t[data-v-test-s]) *, .u[data-v-test-s]) + .g .e) { color:red',
  )
  expect(fixed).not.toMatch(':is(:is(.s, .t) *, .u)[data-v-test-s]')
  // Control: a nested grouping IN the last compound keeps the
  // after-grouping form — the element the grouping matches IS the
  // slotted node there. (Assert the qualifier lines specifically:
  // the main rewrite's first line legitimately carries
  // per-alternative ids, so a bare `not.toMatch` on the inner
  // grouping would false-positive on it.)
  const control = compileScoped(
    `.outer { :slotted(* :is(:is(.s, .t), .u)) + :global(.g) { + .e, :global(.e) { color:red; > span {} } } }`,
  )
  expect(control).toMatch(
    '&[data-v-test]:where(.outer :is(:is(.s, .t), .u)[data-v-test-s] + .g + .e) { color:red',
  )
  expect(control).toMatch(
    '&:where(.outer :is(:is(.s, .t), .u)[data-v-test-s] + .g .e) { color:red',
  )
})

test('fix #15205 (round 32): trailing whitespace before ) does not split the slot id from its anchor', () => {
  // R32-6 (4823963006): in
  // `.outer { :slotted(* :is(.s *, .t )) + :global(.g) { + .e, :global(.e) { color:red; > span {} } } }`
  // the qualifier emitted `.t [data-v-test-s]` — the space the
  // parser keeps as the anchor's trailing whitespace was
  // serialised between `.t` and the attribute, turning it into a
  // descendant combinator, so `.e` lost red (verified in Chromium
  // 131). The helper now clears the anchor's trailing whitespace
  // before inserting the attribute.
  const fixed = compileScoped(
    `.outer { :slotted(* :is(.s *, .t )) + :global(.g) { + .e, :global(.e) { color:red; > span {} } } }`,
  )
  expect(fixed).toMatch(
    ':where(.outer :is(.s[data-v-test-s] *, .t[data-v-test-s]) + .g + .e) { color:red',
  )
  expect(fixed).not.toMatch('.t [data-v-test-s]')
  // Control: the no-space form is unchanged.
  const control = compileScoped(
    `.outer { :slotted(* :is(.s *, .t)) + :global(.g) { + .e, :global(.e) { color:red; > span {} } } }`,
  )
  expect(control).toMatch(
    ':where(.outer :is(.s[data-v-test-s] *, .t[data-v-test-s]) + .g + .e) { color:red',
  )
  expect(control).not.toMatch('.t [data-v-test-s]')
  // Control: the main rewrite (simple form) was already correct.
  const simple = compileScoped(`:slotted(* :is(.s *, .t )) { color:red }`)
  expect(simple).toMatch(':is(.s[data-v-test-s] *, .t[data-v-test-s])')
  expect(simple).not.toMatch('.t [data-v-test-s]')
})

test('fix #15205 (round 33): the :has() scope fallback stays out of :is() and :where()', () => {
  // R33-2 (4824801907): in `:is(.b :deep(.c), :global(.g)) {
  // color:red }` the R32-2 gate saw `.g` without a scope id and
  // added `[data-v-test]` after `:is()`, blocking both the untagged
  // deep `.c` and the untagged global `.g` even though `.b` carried
  // the id (verified in Chromium 131: both stayed plain). `:is()`
  // tests the subject itself, so its alternatives already carry
  // their own scope policies; the fallback now applies to `:has()`
  // only, and `:is()` / `:where()` keep the pre-R32-2 unconditional
  // suppression.
  const fixed = compileScoped(
    `:is(.b :deep(.c), :global(.g)) { color:red }`,
  )
  expect(fixed).toMatch(':is(.b[data-v-test] .c,.g) { color:red')
  expect(fixed).not.toMatch(/:is\([^)]*\)\[data-v-test\]/)
  const where = compileScoped(
    `:where(.b :deep(.c), :global(.g)) { color:red }`,
  )
  expect(where).toMatch(':where(.b[data-v-test] .c,.g) { color:red')
  expect(where).not.toMatch(/:where\([^)]*\)\[data-v-test\]/)
  // Variant: with a nested rule, the form agrees — the wrap block's
  // forcing (`shouldInject = ruleDeep`) used to re-add the subject id
  // here, but it is skipped when the container-pseudo branch
  // suppressed the injection for `:is()` / `:where()`.
  const nested = compileScoped(
    `:is(.b :deep(.c), :global(.g)) { color:red; > span {} }`,
  )
  expect(nested).toMatch(':is(.b[data-v-test] .c,.g) { color:red;')
  expect(nested).not.toMatch(/:is\([^)]*\)\[data-v-test\]/)
  // Control: a single scoped alternative is unchanged.
  const single = compileScoped(`:is(.b :deep(.c)) { color:red }`)
  expect(single).toMatch(':is(.b[data-v-test] .c) { color:red')
  expect(single).not.toMatch(/:is\([^)]*\)\[data-v-test\]/)
  // Control: an ordinary unscoped alternative still gets its own id.
  const x = compileScoped(`:is(.b :deep(.c), .x) { color:red }`)
  expect(x).toMatch(':is(.b[data-v-test] .c, .x[data-v-test]) { color:red')
  expect(x).not.toMatch(/:is\([^)]*\)\[data-v-test\]/)
  // Control: the R32-2 :has() behaviour is unchanged — the subject
  // id is still needed when no argument carries scope, and still
  // suppressed when every argument does.
  const has = compileScoped(`:has(> .b :deep(.c), > :deep(.d)) { color:red }`)
  expect(has).toMatch(
    /:has\(> \.b\[data-v-test\] \.c,>\s+\.d\)\[data-v-test\] \{ color:red/,
  )
  const hasScoped = compileScoped(`:has(> .b :deep(.c)) { color:red }`)
  expect(hasScoped).toMatch(':has(> .b[data-v-test] .c) { color:red')
  expect(hasScoped).not.toMatch(/:has\([^)]*\)\[data-v-test\]/)
  // Control: :not() with mixed deep/global alternatives KEEPS the
  // subject id (round 34 / R34-1, 4825283320): a negation does not
  // confine the match, so `:not(.b[data-v-test] .c,.g)` alone styled
  // elements outside the component (verified in Chromium 131). The
  // id lands after the pseudo, while the deep/global alternatives
  // keep their own scope.
  const not = compileScoped(
    `:not(.b :deep(.c), :global(.g)) { color:red }`,
  )
  expect(not).toMatch(':not(.b[data-v-test] .c,.g)[data-v-test] { color:red')
  // Variant: with a nested rule, the wrap block's forcing
  // (`shouldInject = ruleDeep`) restores the same subject id — the
  // R34-1 gate no longer blocks it for `:not()`.
  const notNested = compileScoped(
    `:not(.b :deep(.c), :global(.g)) { color:red; > span {} }`,
  )
  expect(notNested).toMatch(
    ':not(.b[data-v-test] .c,.g)[data-v-test] { color:red;',
  )
  // Variant: a `:not()` combined with `:has()` (round 34 residual):
  // the alternatives are rewritten in place (no split — splitting
  // would change `:not(A, B)` semantics) and the subject id lands
  // after `:not()`, before `:has()`.
  const notHas = compileScoped(
    `:not(.b :deep(.c), :global(.g)):has(> .x) { color:red }`,
  )
  expect(notHas).toMatch(
    ':not(.b[data-v-test] .c,.g)[data-v-test]:has(> .x) { color:red',
  )
  expect(notHas).not.toMatch(':deep(')
  expect(notHas).not.toMatch(':global(')
  // Control: a single-deep `:not()` keeps its subject id too.
  const notSingle = compileScoped(`:not(.b :deep(.c)) { color:red }`)
  expect(notSingle).toMatch(':not(.b[data-v-test] .c)[data-v-test] { color:red')
  // Control: `:not()` with a plain alternative still scopes it.
  const notPlain = compileScoped(`:not(.b :deep(.c), .x) { color:red }`)
  expect(notPlain).toMatch(
    ':not(.b[data-v-test] .c, .x[data-v-test])[data-v-test] { color:red',
  )
})

test('fix #15205 (round 33): a later :has() does not drop the pending nesting anchor', () => {
  // R33-3 (4824801915): in
  // `.host { > :deep(.c):has(> :deep(.d)) { color:red } }` the first
  // `:deep()` requested a scoped nesting anchor, but the later
  // `:has()` set `node`, so the `!node` guard dropped the request
  // and the compiler put `[data-v-test]` on the deep `.c` compound
  // instead — an unscoped `.c` under a scoped `.host` lost red
  // (verified in Chromium 131). The anchor request now survives the
  // later pseudo: the id lands on `&` (`&[data-v-test] > .c`,
  // flattened `.host[data-v-test] > .c`), and the `:has()` argument
  // itself stays free of synthetic anchors.
  const fixed = compileScoped(
    `.host { > :deep(.c):has(> :deep(.d)) { color:red } }`,
  )
  expect(fixed).toMatch(/&\[data-v-test\]>\s+\.c:has\(>\s+\.d\) \{ color:red/)
  expect(fixed).not.toMatch(/\.c:has\([^)]*\)\[data-v-test\]/)
  // Variant: with a nested rule of its own, the anchor is still
  // scoped and the child rule is untouched.
  const nested = compileScoped(
    `.host { > :deep(.c):has(> :deep(.d)) { color:red; > span {} } }`,
  )
  expect(nested).toMatch(/&\[data-v-test\]>\s+\.c:has\(>\s+\.d\) \{ color:red;/)
  expect(nested).not.toMatch(/\.c:has\([^)]*\)\[data-v-test\]/)
  // Variant: an `:is()` after `:deep()` claims `node` the same way
  // (verification residual) — the anchor survives there too.
  const is = compileScoped(
    `.host { > :deep(.c):is(.x) { color:red } }`,
  )
  expect(is).toMatch(/&\[data-v-test\]>\s+\.c:is\(\.x\) \{ color:red/)
  expect(is).not.toMatch(/\.c:is\([^)]*\)\[data-v-test\]/)
  // Control: the R32-1 shape without a later pseudo is unchanged.
  const plain = compileScoped(`.host { > :deep(.c) { color:red } }`)
  expect(plain).toMatch(/&\[data-v-test\]>\s+\.c \{ color:red/)
  // Control: the flat form is unchanged (its anchor is `.host`).
  const flat = compileScoped(
    `.host > :deep(.c):has(> :deep(.d)) { color:red }`,
  )
  expect(flat).toMatch(/\.host\[data-v-test\] >\s+\.c:has\(>\s+\.d\) \{ color:red/)
  expect(flat).not.toMatch('&[data-v-test]')
  // Control: a plain `.c` (not deep) still scopes itself.
  const local = compileScoped(
    `.host { > .c:has(> :deep(.d)) { color:red } }`,
  )
  expect(local).toMatch('> .c[data-v-test]:has(>  .d) { color:red')
  expect(local).not.toMatch('&[data-v-test]')
})

test('fix #15205 (round 33): the nesting anchor uses the slot id under a slotted parent', () => {
  // R33-4 (4824801923): in `:slotted(.host) { > :deep(.c) {
  // color:red } }` the child received no `slotted` flag, so the
  // synthetic `&` got `[data-v-test]` — and a `.host` carrying only
  // `[data-v-test-s]` no longer received the deep style (verified in
  // Chromium 131: plain with `-s`, red with the plain id — the anchor
  // id is the only gate). The anchor now inherits the parent
  // branch's slot check (`&[data-v-test-s]`), while a plain `.host`
  // keeps the ordinary id and `.c` stays unscoped.
  const fixed = compileScoped(
    `:slotted(.host) { > :deep(.c) { color:red } }`,
  )
  expect(fixed).toMatch(/&\[data-v-test-s\]>\s+\.c \{ color:red/)
  expect(fixed).not.toMatch('&[data-v-test]')
  // Variant: with a nested rule of its own, the anchor is still
  // slotted and the child rule is untouched.
  const nested = compileScoped(
    `:slotted(.host) { > :deep(.c) { color:red; > span {} } }`,
  )
  expect(nested).toMatch(/&\[data-v-test-s\]>\s+\.c \{ color:red;/)
  expect(nested).not.toMatch('&[data-v-test]')
  // Control: a plain `.host` parent keeps the ordinary id.
  const plain = compileScoped(`.host { > :deep(.c) { color:red } }`)
  expect(plain).toMatch(/&\[data-v-test\]>\s+\.c \{ color:red/)
  expect(plain).not.toMatch('[data-v-test-s]')
  // Control: the flat form is unchanged (it already checks the slot
  // id on `.host`).
  const flat = compileScoped(`:slotted(.host) > :deep(.c) { color:red }`)
  expect(flat).toMatch('.host[data-v-test-s] >  .c { color:red')
  expect(flat).not.toMatch('&[data-v-test-s]')
  // Control: a slotted parent whose subject is NOT the slot node
  // (`:slotted(.a) .b` — the slot sits on the ancestor) keeps the
  // ordinary id on the anchor (`.a` itself still carries `-s`).
  const ancestor = compileScoped(
    `:slotted(.a) .b { > :deep(.c) { color:red } }`,
  )
  expect(ancestor).toMatch('.a[data-v-test-s] .b {')
  expect(ancestor).toMatch(/&\[data-v-test\]>\s+\.c \{ color:red/)
  expect(ancestor).not.toMatch('&[data-v-test-s]')
  // Round 34 / R34-3 (4825283364): the slot-policy lookup walks up
  // through conditional groups — a `@media` / `@supports` between the
  // slotted parent and the child no longer breaks the lookup, so the
  // anchor keeps the slot id (`&[data-v-test-s]`).
  const media = compileScoped(
    `:slotted(.host) { @media all { > :deep(.c) { color:red } } }`,
  )
  expect(media).toMatch(/&\[data-v-test-s\]>\s+\.c \{ color:red/)
  expect(media).not.toMatch(/&\[data-v-test\][^s]/)
  const supports = compileScoped(
    `:slotted(.host) { @supports (display:grid) { > :deep(.c) { color:red } } }`,
  )
  expect(supports).toMatch(/&\[data-v-test-s\]>\s+\.c \{ color:red/)
  expect(supports).not.toMatch(/&\[data-v-test\][^s]/)
  // Control: the walk stops at the FIRST style rule — an ordinary
  // `.host` parent under a slotted grandparent keeps the ordinary id.
  const grandparent = compileScoped(
    `:slotted(.outer) { .host { @media all { > :deep(.c) { color:red } } } }`,
  )
  expect(grandparent).toMatch(/&\[data-v-test\]>\s+\.c \{ color:red/)
  expect(grandparent).not.toMatch('&[data-v-test-s]>')
  // Control: an ordinary parent through `@media` keeps the ordinary
  // id (the fix must not turn every conditional-group lookup slotted).
  const ordinaryMedia = compileScoped(
    `.host { @media all { > :deep(.c) { color:red } } }`,
  )
  expect(ordinaryMedia).toMatch(/&\[data-v-test\]>\s+\.c \{ color:red/)
  expect(ordinaryMedia).not.toMatch('[data-v-test-s]')
})

test('fix #15205 (round 34): a slotted grouping with a descendant-tailed alternative keeps the slot id per alternative', () => {
  // R34-5 (4825283376): `:slotted(:is(.s *, .t))` cannot take a single
  // `&[data-v-test-s]` nesting anchor — the id would land on `*` for
  // the `.s *` alternative (verified in Chromium 131: `.c` under a
  // slotted `.s` stayed plain), while an ordinary id would demand
  // `[data-v-test]` from the slot-only `.t`. The parent rule now
  // carries the slot id per alternative on its own selector, and the
  // anchor stays bare — exactly the flat form.
  const fixed = compileScoped(
    `:slotted(:is(.s *, .t)) { > :deep(.c) { color:red } }`,
  )
  expect(fixed).toMatch(
    ':is(.s[data-v-test-s] *, .t[data-v-test-s]) {',
  )
  expect(fixed).toMatch(/&>\s+\.c \{ color:red/)
  expect(fixed).not.toMatch('&[data-v-test')
  // Control: the flat form is unchanged and identical in effect.
  const flat = compileScoped(
    `:slotted(:is(.s *, .t)) > :deep(.c) { color:red }`,
  )
  expect(flat).toMatch(
    ':is(.s[data-v-test-s] *, .t[data-v-test-s]) >  .c { color:red',
  )
  // Control: plain alternatives need no per-alternative placement —
  // the single `&[data-v-test-s]` anchor is still correct there.
  const plain = compileScoped(
    `:slotted(:is(.s, .t)) { > :deep(.c) { color:red } }`,
  )
  expect(plain).toMatch(':is(.s, .t) {')
  expect(plain).toMatch(/&\[data-v-test-s\]>\s+\.c \{ color:red/)
  // Control: a single slotted subject keeps the slot anchor.
  const single = compileScoped(
    `:slotted(.t) { > :deep(.c) { color:red } }`,
  )
  expect(single).toMatch('.t {')
  expect(single).toMatch(/&\[data-v-test-s\]>\s+\.c \{ color:red/)
  // Control: a declaration-only child stays on the parent rule, whose
  // selector now carries the per-alternative slot ids.
  const declChild = compileScoped(
    `:slotted(:is(.s *, .t)) { color:red; > span {} }`,
  )
  expect(declChild).toMatch(
    ':is(.s[data-v-test-s] *, .t[data-v-test-s]) { color:red;',
  )
  expect(declChild).toMatch('> span[data-v-test] {}')
})

test('fix #15205 (round 33): declarations inside mixed conditional groups are padded', () => {
  // R33-5 (4824801935): in the cascade fixture (line 3543), moving
  // `> span {}` inside `@media all` after `color:red` made the
  // classifier retain the WHOLE media group on the unpadded selector,
  // so the media red (0,4,0) lost to blue (0,5,0) when the condition
  // held, even though the nested `span` does not participate in that
  // match (verified in Chromium 131: #g1 blue). The conditional is
  // now split at its declaration-run boundaries: `@media all {
  // color:red }` rides the padded selector, `@media all {
  // > span {} }` stays unpadded — condition and source order kept
  // per run.
  const fixed = compileScoped(
    `:global(.a .s + .g.hot.hot) { color:blue }\n.a, .b :deep(.c) { :slotted(.s) + .g { background:red; @media all { color:red; > span {} } } }`,
  )
  expect(fixed).toMatch(
    '.s[data-v-test-s] + .g.g { background:red;\n@media all { color:red',
  )
  expect(fixed).toMatch(
    '.s[data-v-test-s] + .g {\n@media all {\n> span[data-v-test] {}',
  )
  // The same split applies to `@supports`.
  const supports = compileScoped(
    `:global(.a .s + .g.hot.hot) { color:blue }\n.a, .b :deep(.c) { :slotted(.s) + .g { background:red; @supports (display:grid) { color:red; > span {} } } }`,
  )
  expect(supports).toMatch(
    '.s[data-v-test-s] + .g.g { background:red;\n@supports (display:grid) { color:red',
  )
  expect(supports).toMatch(
    '.s[data-v-test-s] + .g {\n@supports (display:grid) {\n> span[data-v-test] {}',
  )
  // Control: a conditional holding a nested style rule ONLY stays
  // retained — it cannot join the declaration run.
  const mediaNested = compileScoped(
    `.a, .b :deep(.c) { :slotted(.s) + .g { background:red; @media all { > span { color:red } } } }`,
  )
  expect(mediaNested).toMatch('.s[data-v-test-s] + .g.g { background:red')
  expect(mediaNested).toMatch(
    '.s[data-v-test-s] + .g {\n@media all {\n> span[data-v-test] { color:red',
  )
  // Control: an interleaved run inside the conditional (decl, rule,
  // decl) splits into three groups in order. (No trailing `;` after
  // `color:red` / `color:blue`: each is the only declaration in its
  // segment, so postcss serialises it without one.)
  const interleaved = compileScoped(
    `.a, .b :deep(.c) { :slotted(.s) + .g { background:red; @media all { color:red; > span {} color:blue } } }`,
  )
  expect(interleaved).toMatch(
    '.s[data-v-test-s] + .g.g { background:red;\n@media all { color:red\n}',
  )
  expect(interleaved).toMatch(
    '.s[data-v-test-s] + .g {\n@media all {\n> span[data-v-test] {}',
  )
  expect(interleaved).toMatch(
    '.s[data-v-test-s] + .g.g {\n@media all { color:blue\n}',
  )
  // Round 34 / R34-2 (4825283307): the ordering checks below are
  // vacuous without existence — `aBranch.indexOf('color:red')` is
  // `-1` when the red run is absent, and `-1 < indexOf(span)` passes
  // anyway; `toMatch` is position-insensitive, so a red run moved
  // into the `.b` branch still matches. Pin the branch marker and
  // every expected position in `aBranch` BEFORE checking order.
  const aBranch = interleaved.slice(0, interleaved.indexOf('.b[data-v-test]'))
  expect(interleaved).toContain('.b[data-v-test]')
  expect(aBranch).toContain('color:red')
  expect(aBranch).toContain('> span[data-v-test]')
  expect(aBranch).toContain('color:blue')
  // Order: the red run comes before the span run, the blue run after.
  expect(aBranch.indexOf('color:red')).toBeLessThan(
    aBranch.indexOf('> span[data-v-test]'),
  )
  expect(aBranch.indexOf('> span[data-v-test]')).toBeLessThan(
    aBranch.indexOf('color:blue'),
  )
})

test('fix #15205 (round 33): declaration-only conditional groups classify recursively', () => {
  // R33-6 (4824801950): in the same cascade fixture, changing
  // `@media all { color:red }` to
  // `@media all { @supports (display:grid) { color:red } }` made the
  // media group fail the one-level check (its immediate child is an
  // at-rule), so red stayed on the unpadded selector and lost to blue
  // when both conditions held (verified in Chromium 131: #g1 blue).
  // The classification is now recursive: a conditional whose contents
  // are (transitively) only declarations joins the padded run, while
  // a group holding an actual nested style rule stays unpadded.
  const fixed = compileScoped(
    `:global(.a .s + .g.hot.hot) { color:blue }\n.a, .b :deep(.c) { :slotted(.s) + .g { background:red; @media all { @supports (display:grid) { color:red } } > span {} } }`,
  )
  expect(fixed).toMatch(
    '.s[data-v-test-s] + .g.g { background:red;\n@media all {\n@supports (display:grid) { color:red',
  )
  expect(fixed).toMatch('.s[data-v-test-s] + .g {\n> span[data-v-test] {}')
  // Control: without `> span {}` there is no split at all — the
  // media red was already padded there.
  const noSpan = compileScoped(
    `:global(.a .s + .g.hot.hot) { color:blue }\n.a, .b :deep(.c) { :slotted(.s) + .g { background:red; @media all { @supports (display:grid) { color:red } } } }`,
  )
  expect(noSpan).toMatch(
    '.s[data-v-test-s] + .g.g { background:red;\n@media all {\n@supports (display:grid) { color:red',
  )
  // Control: a nested group holding a nested style rule stays on the
  // unpadded path (already correct — the fix must not pad it).
  const nestedRule = compileScoped(
    `.a, .b :deep(.c) { :slotted(.s) + .g { background:red; @media all { @supports (display:grid) { > span { color:red } } } } }`,
  )
  expect(nestedRule).toMatch('.s[data-v-test-s] + .g.g { background:red')
  expect(nestedRule).toMatch(
    '.s[data-v-test-s] + .g {\n@media all {\n@supports (display:grid) {\n> span[data-v-test] { color:red',
  )
  // Joint R33-5 + R33-6: a mixed group INSIDE a nested conditional
  // splits at both levels — the declaration run is padded (with its
  // conditions), the nested rule stays unpadded.
  const mixedNested = compileScoped(
    `:global(.a .s + .g.hot.hot) { color:blue }\n.a, .b :deep(.c) { :slotted(.s) + .g { background:red; @media all { @supports (display:grid) { color:red; > span {} } } } }`,
  )
  expect(mixedNested).toMatch(
    '.s[data-v-test-s] + .g.g { background:red;\n@media all {\n@supports (display:grid) { color:red',
  )
  expect(mixedNested).toMatch(
    '.s[data-v-test-s] + .g {\n@media all {\n@supports (display:grid) {\n> span[data-v-test] {}',
  )
})

test('fix #15205 (round 34): an unnamed @layer with mixed content stays one cascade layer', () => {
  // R34-6 (4825283354): splitting `@layer { &.hot { color:blue }
  // color:red }` into two anonymous blocks made the later (red) layer
  // win regardless of specificity (verified in Chromium 131: #g1 red,
  // where one layer gives blue). The layer is now kept whole — its
  // declarations and nested rules stay in one block, on the unpadded
  // selector, in source order.
  const fixed = compileScoped(
    `.a, .b :deep(.c) { :slotted(.s) + .g { background:red; @layer { &.hot { color:blue } color:red } } }`,
  )
  expect(fixed).toMatch(
    '.s[data-v-test-s] + .g {\n@layer {\n&.hot[data-v-test] { color:blue\n} color:red\n}',
  )
  expect(fixed).not.toMatch('@layer { color:red')
  // Control: the same layer inside `@media` is kept whole too (the
  // guard sits in the recursive splitter).
  const inMedia = compileScoped(
    `.a, .b :deep(.c) { :slotted(.s) + .g { background:red; @media all { @layer { &.hot { color:blue } color:red } } } }`,
  )
  expect(inMedia).toMatch(
    '@media all {\n@layer {\n&.hot[data-v-test] { color:blue\n} color:red\n}',
  )
  // Control: a decl-only layer still joins the padded run, and a
  // rule-only layer stays one block — both were already correct.
  const declOnly = compileScoped(
    `.a, .b :deep(.c) { :slotted(.s) + .g { background:red; @layer { color:red } } }`,
  )
  expect(declOnly).toMatch(
    '.s[data-v-test-s] + .g.g { background:red;\n@layer { color:red',
  )
  const ruleOnly = compileScoped(
    `.a, .b :deep(.c) { :slotted(.s) + .g { background:red; @layer { &.hot { color:blue } } } }`,
  )
  expect(ruleOnly).toMatch(
    '.s[data-v-test-s] + .g {\n@layer {\n&.hot[data-v-test] { color:blue',
  )
  // Control: a NAMED layer keeps the old split — blocks sharing one
  // name are one layer, so splitting them is harmless.
  const named = compileScoped(
    `.a, .b :deep(.c) { :slotted(.s) + .g { background:red; @layer foo { &.hot { color:blue } color:red } } }`,
  )
  expect(named).toMatch('@layer foo { color:red')
})

test('fix #15205 (round 34): a conditional group holding the only declaration still triggers the padding split', () => {
  // R34-7 (4825283345): without a direct declaration (`background:red`
  // removed from the R33-5 fixture) the guard in
  // `padSplitCloneSpecificity` returned before the split — the media
  // red stayed on the unpadded selector and lost to blue (verified in
  // Chromium 131: #g1 blue). The guard now also sees declarations
  // nested in conditional groups, so the media red rides the padded
  // selector exactly like the with-background control.
  const fixed = compileScoped(
    `:global(.a .s + .g.hot.hot) { color:blue }\n.a, .b :deep(.c) { :slotted(.s) + .g { @media all { color:red; > span {} } } }`,
  )
  expect(fixed).toMatch(
    '.s[data-v-test-s] + .g.g {\n@media all { color:red\n}',
  )
  expect(fixed).toMatch(
    '.s[data-v-test-s] + .g {\n@media all {\n> span[data-v-test] {}',
  )
  // The same split applies to `@supports`.
  const supports = compileScoped(
    `:global(.a .s + .g.hot.hot) { color:blue }\n.a, .b :deep(.c) { :slotted(.s) + .g { @supports (display:grid) { color:red; > span {} } } }`,
  )
  expect(supports).toMatch(
    '.s[data-v-test-s] + .g.g {\n@supports (display:grid) { color:red\n}',
  )
  expect(supports).toMatch(
    '.s[data-v-test-s] + .g {\n@supports (display:grid) {\n> span[data-v-test] {}',
  )
  // Control: declarations inside a nested style rule do NOT trigger
  // the split of the outer rule — they belong to the child's selector.
  const nestedRule = compileScoped(
    `.a, .b :deep(.c) { :slotted(.s) + .g { @media all { > span { color:red } } } }`,
  )
  expect(nestedRule).not.toMatch('.g.g')
  expect(nestedRule).toMatch(
    '.s[data-v-test-s] + .g {\n@media all {\n> span[data-v-test] { color:red',
  )
})

test('fix #15205 (round 35): a pseudo-only subject after :not() takes the scope id', () => {
  // R35-1 (4826409712): `:not(:deep(.foo)) :hover` left the subject
  // without an id — the R34-1 deferral kept it off the `:not()`, and
  // a pseudo-only compound cannot claim the anchor, so the fallback
  // prepended it before the `:not()` (the ancestor). A scoped element
  // hovered under an unscoped ancestor lost the style, and an
  // unscoped descendant of a scoped ancestor took it directly
  // (verified in Chromium 131 with `background-color`). The id now
  // lands at the start of the final compound.
  const fixed = compileScoped(`:not(:deep(.foo)) :hover { color:red }`)
  expect(fixed).toMatch(
    ':not([data-v-test] .foo) [data-v-test]:hover { color:red',
  )
  expect(fixed).not.toMatch('[data-v-test]:not(')
  // A child combinator places it the same way.
  const child = compileScoped(
    `:not(:deep(.foo)) > :hover { color:red }`,
  )
  expect(child).toMatch(
    ':not([data-v-test] .foo) > [data-v-test]:hover { color:red',
  )
  // Control: a class subject still claims the anchor itself.
  const bar = compileScoped(`:not(:deep(.foo)) .bar { color:red }`)
  expect(bar).toMatch(':not([data-v-test] .foo) .bar[data-v-test]')
  // Control: a single-compound `:hover` keeps its existing form.
  const same = compileScoped(`:not(:deep(.foo)):hover { color:red }`)
  expect(same).toMatch(
    ':not([data-v-test] .foo)[data-v-test]:hover { color:red',
  )
  // Control: no `:deep()` inside the negation — the generic prepend
  // is pre-existing behaviour there, unchanged.
  const noDeep = compileScoped(`:not(.foo) :hover { color:red }`)
  expect(noDeep).toMatch('[data-v-test]:not(.foo) :hover { color:red')
})

test('fix #15205 (round 36): a :deep() target after a negated deep selector stays unscoped', () => {
  // R36-5 (4827227138): `:not(:deep(.foo)) > :deep(:hover)` compiled
  // to the SAME string as the plain `:not(:deep(.foo)) > :hover`
  // (round 35 / R35-1) — `:not([data-v-test] .foo) > [data-v-test]:hover`
  // — although the two mean opposite things: the plain subject must
  // carry the id, the deep target must NOT. The R35-1 fallback
  // (`deferredNotAnchor`) could not tell a final compound that IS
  // the deep target from an ordinary pseudo-only subject, so the id
  // landed on `:hover` and a hovered child without the attribute
  // never matched (verified in Chromium 131: e2 plain). When the
  // final compound holds a node spliced in by a `:deep()` unwrap,
  // the fallback now stays off and the id prepends onto the `:not()`
  // compound (the parent) instead.
  const child = compileScoped(
    `:not(:deep(.foo)) > :deep(:hover) { color:red }`,
  )
  // NOTE: two spaces after `>` — the `:deep()` unwrap inserts a
  // space combinator beside the authored one. Whitespace around a
  // combinator is insignificant, so this is the same selector the
  // review's fixed form spells with one space.
  expect(child).toMatch(
    '[data-v-test]:not([data-v-test] .foo) >  :hover { color:red',
  )
  expect(child).not.toMatch('[data-v-test]:hover')
  // The descendant combinator has the same problem.
  const desc = compileScoped(
    `:not(:deep(.foo)) :deep(:hover) { color:red }`,
  )
  expect(desc).toMatch(
    '[data-v-test]:not([data-v-test] .foo) :hover { color:red',
  )
  expect(desc).not.toMatch('[data-v-test]:hover')
  // Control: the plain R35-1 subjects keep their id on `:hover`.
  const plainChild = compileScoped(
    `:not(:deep(.foo)) > :hover { color:red }`,
  )
  expect(plainChild).toMatch(
    ':not([data-v-test] .foo) > [data-v-test]:hover { color:red',
  )
  const plainDesc = compileScoped(
    `:not(:deep(.foo)) :hover { color:red }`,
  )
  expect(plainDesc).toMatch(
    ':not([data-v-test] .foo) [data-v-test]:hover { color:red',
  )
  // Control: a class deep target keeps its existing form — the id
  // prepends onto the `:not()` compound there too, `.bar` bare.
  const bar = compileScoped(
    `:not(:deep(.foo)) > :deep(.bar) { color:red }`,
  )
  expect(bar).toMatch(
    '[data-v-test]:not([data-v-test] .foo) >  .bar { color:red',
  )
})

test('fix #15205 (round 35): deep children of a mixed :slotted() list keep the bare anchor', () => {
  // R35-2 (4826409725): `:slotted(:is(.s *, .t)), :slotted(.u)` fell
  // back to the ordinary nesting anchor `&[data-v-test]` — each
  // member failed the OTHER all-or-nothing check (the grouped member
  // fails the trailing-slot check, the plain member fails the
  // per-alternative grouping check), so no check passed for the whole
  // list. Slot content never carries the ordinary id, so the nested
  // `.c` never matched (a regression of R34-5, verified in Chromium
  // 131: u1/t1/s1 plain). The anchor is bare when EVERY member
  // already carries its own slot id.
  const fixed = compileScoped(
    `:slotted(:is(.s *, .t)), :slotted(.u) { > :deep(.c) { color:red } }`,
  )
  expect(fixed).toMatch(
    ':is(.s[data-v-test-s] *, .t[data-v-test-s]),.u[data-v-test-s] {',
  )
  expect(fixed).toMatch(/&>\s+\.c \{ color:red/)
  expect(fixed).not.toMatch('&[data-v-test')
  // Control: a single plain slotted subject keeps `&[data-v-test-s]`.
  const single = compileScoped(`:slotted(.u) { > :deep(.c) { color:red } }`)
  expect(single).toMatch(/&\[data-v-test-s\]>\s+\.c \{ color:red/)
  // Control: a single grouped slotted subject keeps the bare `&`.
  const grouped = compileScoped(
    `:slotted(:is(.s *, .t)) { > :deep(.c) { color:red } }`,
  )
  expect(grouped).toMatch(/&>\s+\.c \{ color:red/)
  // Control: no slot at all keeps the ordinary anchor.
  const plain = compileScoped(`.u { > :deep(.c) { color:red } }`)
  expect(plain).toMatch(/&\[data-v-test\]>\s+\.c \{ color:red/)
  // Control (round 36 / R36-1, 4827227084): a genuinely mixed
  // ordinary/slotted list no longer keeps the uniform ordinary
  // anchor — one `&` cannot serve both policies, so the nested rule
  // splits once per branch group (see the round-36 test below).
  const mixedOrdinary = compileScoped(
    `:slotted(.u), .v { > :deep(.c) { color:red } }`,
  )
  expect(mixedOrdinary).toMatch(
    '&[data-v-test-s]:where(.u)>  .c { color:red',
  )
  expect(mixedOrdinary).toMatch(
    '&[data-v-test]:where(.v)>  .c { color:red',
  )
  expect(mixedOrdinary).not.toMatch(/&\[data-v-test\]>\s+\.c \{ color:red/)
})

test('fix #15205 (round 35): splitting a mixed list keeps the authored layer order', () => {
  // R35-3 (4826409656): cloning the whole subtree per policy group
  // emitted every authored `@layer` twice — the ordinary clone's
  // layers first, then the deep clone's — so a deep rule from the
  // first layer landed after an ordinary rule from the second, and
  // the cascade winner flipped (verified in Chromium 131: the span
  // went red where the authored order gives blue). Each authored
  // anonymous layer is now ONE block holding one branch rule per
  // policy group, in authored order.
  const fixed = compileScoped(
    `.a, .b :deep(.c) {\n  @layer { span { color: red } }\n  @layer { > span { color: blue } }\n}`,
  )
  expect(fixed.match(/@layer \{/g)).toHaveLength(2)
  expect(fixed).toMatch(
    '@layer {.a {\nspan[data-v-test][data-v-test] { color: red',
  )
  expect(fixed).toMatch('}.b[data-v-test] .c {\nspan { color: red')
  expect(fixed).toMatch(
    '@layer {.a {\n> span[data-v-test][data-v-test] { color: blue',
  )
  expect(fixed.indexOf('span { color: red')).toBeLessThan(
    fixed.indexOf('> span[data-v-test][data-v-test] { color: blue'),
  )
  // Round 36 / R36-n1 (nitpick, body-only): the comment above says
  // each authored anonymous layer holds one branch rule per policy
  // group, but nothing checked the DEEP branch of the LAST layer —
  // deleting the deep blue rule from it still passed every
  // assertion above (verified by output mutation). The final
  // `@layer` block must hold the deep blue branch: `> span` under
  // `.b[data-v-test] .c` with no scope id on `span`.
  // Round 37 / R37-m4 (4828174089): `toMatch` searches the WHOLE
  // stylesheet, so moving the deep-blue branch into the FIRST layer
  // still passed — the layer count and the order checks cannot see
  // it. Pin the deep-blue branch inside the LAST layer block itself.
  // Round 38 / R38-9 (4828844712): slicing from the last
  // `@layer {` to the END of the stylesheet is still not a pin —
  // a deep-blue branch moved AFTER the final layer's closing brace
  // stays inside the slice and passes. Bound the extraction to the
  // matching closing brace of the final `@layer` block
  // (brace-counted), so anything emitted after it is out of scope.
  const finalLayerBlock = (css: string): string => {
    const start = css.lastIndexOf('@layer {')
    let depth = 0
    for (let i = start; i < css.length; i++) {
      if (css[i] === '{') depth++
      else if (css[i] === '}') {
        depth--
        if (depth === 0) return css.slice(start, i + 1)
      }
    }
    return css.slice(start)
  }
  const lastLayer = finalLayerBlock(fixed)
  expect(lastLayer).toContain('}.b[data-v-test] .c {\n> span { color: blue')
  // Control: three layers stay in authored order too.
  const three = compileScoped(
    `.a, .b :deep(.c) {\n  @layer { span { color: red } }\n  @layer { span { color: green } }\n  @layer { > span { color: blue } }\n}`,
  )
  expect(three.match(/@layer \{/g)).toHaveLength(3)
  expect(three.indexOf('color: green')).toBeGreaterThan(
    three.indexOf('span { color: red'),
  )
  expect(three.indexOf('color: green')).toBeLessThan(
    three.indexOf('> span[data-v-test][data-v-test]'),
  )
  // Same gap in the three-layer control: the deep blue branch of
  // the last layer was unchecked there too — pin it inside the
  // last layer block as well (brace-bounded, see R38-9 above).
  const lastLayerThree = finalLayerBlock(three)
  expect(lastLayerThree).toContain(
    '}.b[data-v-test] .c {\n> span { color: blue',
  )
  // Control: named layers take the same per-layer-instance split
  // (round 36 / R36-4, 4827227111): the R35-3 claim that the old
  // whole-subtree clones are "harmless" for named layers was wrong
  // — once the ordinary and deep branches overlap at equal
  // specificity, the deep clone landing last flips the winner. Each
  // authored `@layer foo` is now one block, so the count is 2, not 4.
  const named = compileScoped(
    `.a, .b :deep(.c) {\n  @layer foo { span { color: red } }\n  @layer foo { > span { color: blue } }\n}`,
  )
  expect(named.match(/@layer foo \{/g)).toHaveLength(2)
  expect(named).toMatch(
    '@layer foo {.a {\nspan[data-v-test][data-v-test] { color: red',
  )
  // Control: a mixed list without layers splits exactly as before.
  const noLayer = compileScoped(
    `.a, .b :deep(.c) {\n  span { color: red }\n  > span { color: blue }\n}`,
  )
  expect(noLayer).toMatch(
    '.a {\nspan[data-v-test][data-v-test] { color: red',
  )
  expect(noLayer).toMatch('}.b[data-v-test] .c {\nspan { color: red')
  expect(noLayer).not.toMatch('@layer')
})

test('fix #15205 (round 36): deep children of a genuinely mixed :slotted() list split per branch', () => {
  // R36-1 (4827227084): `:slotted(.u), .v { > :deep(.c) {...} }`
  // took ONE uniform nesting anchor `&[data-v-test]` — slot content
  // never carries the ordinary id, so the `.c` under
  // `.u[data-v-test-s]` never matched (verified in Chromium 131:
  // c-u plain). One `&` cannot serve both policies, so the nested
  // rule now splits once per branch group — the same per-branch
  // shape the declaration wrappers already use (round 12): each
  // clone carries its branch's anchor id and a `:where()` qualifier
  // restricting `&` to that branch's members.
  const fixed = compileScoped(
    `:slotted(.u), .v { > :deep(.c) { color:red } }`,
  )
  expect(fixed).toMatch(
    '.u, .v {\n&[data-v-test-s]:where(.u)>  .c { color:red',
  )
  expect(fixed).toMatch(
    '&[data-v-test]:where(.v)>  .c { color:red',
  )
  // No uniform anchor survives: the old buggy form must be gone.
  expect(fixed).not.toMatch(/&\[data-v-test\]>\s+\.c \{ color:red/)
  // Control: two deep children under the same mixed parent both
  // split, one clone per branch each.
  const twoDeep = compileScoped(
    `:slotted(.u), .v { > :deep(.c) { color:red } > :deep(.d) { color:blue } }`,
  )
  expect(twoDeep.match(/&\[data-v-test-s\]:where\(\.u\)>/g)).toHaveLength(2)
  expect(twoDeep.match(/&\[data-v-test\]:where\(\.v\)>/g)).toHaveLength(2)
  // Control: a non-deep nested rule under the same parent is
  // untouched (the P4 residual — out of scope for this round).
  const nonDeep = compileScoped(`:slotted(.u), .v { .x { color:red } }`)
  expect(nonDeep).toMatch('.x[data-v-test] { color:red')
  expect(nonDeep).not.toMatch(':where(')
  // Control: declarations under the same parent keep the branched
  // wrappers (round 12) exactly once per branch — the split of the
  // nested rule does not duplicate them.
  const withDecl = compileScoped(
    `:slotted(.u), .v { color:green; > :deep(.c) { color:red } }`,
  )
  expect(
    withDecl.match(/&\[data-v-test-s\]:where\(\.u\) \{ color:green/g),
  ).toHaveLength(1)
  expect(
    withDecl.match(/&\[data-v-test\]:where\(\.v\) \{ color:green/g),
  ).toHaveLength(1)
})

test('fix #15205 (round 36): source order inside one anonymous layer is preserved', () => {
  // R36-3 (4827227120): `span { color:red }` before
  // `> span { color:blue }` inside ONE anonymous layer under
  // `.a, .b :deep(.c)`. The per-layer split emitted every ordinary
  // branch first, then every deep branch — ordinary-blue landed
  // before deep-red, and on a scoped `span` directly under a scoped
  // `.a` inside `.b[data-v-test] .c` the two match at equal
  // specificity (0,3,1), so the later deep-red won where the
  // authored order gives blue (verified in Chromium 131: the span
  // went red). Each layer now emits both policy branches per child
  // rule before moving to the next run, so the authored
  // interleaving survives.
  const fixed = compileScoped(
    `.a, .b :deep(.c) {\n  @layer { span { color: red } > span { color: blue } }\n}`,
  )
  expect(fixed.match(/@layer \{/g)).toHaveLength(1)
  // The decisive pair: deep-red (first authored run) must precede
  // ordinary-blue (second authored run) — the authored run order
  // inside the layer is ord-red, deep-red, ord-blue, deep-blue.
  // The buggy split emitted ord-red, ord-blue, deep-red, deep-blue.
  // Round 37 / R37-m1+m2 (4828174111): the order check below is
  // vacuous without existence — `indexOf` returns `-1` for a
  // missing rule, and `-1 < any-position` passes. Deleting the
  // deep-red branch (or the ordinary-blue one) still passed.
  // Pin both positions before comparing them.
  expect(
    fixed.indexOf('}.b[data-v-test] .c {\nspan { color: red'),
  ).toBeGreaterThanOrEqual(0)
  expect(
    fixed.indexOf('> span[data-v-test][data-v-test] { color: blue'),
  ).toBeGreaterThanOrEqual(0)
  expect(
    fixed.indexOf('}.b[data-v-test] .c {\nspan { color: red'),
  ).toBeLessThan(
    fixed.indexOf('> span[data-v-test][data-v-test] { color: blue'),
  )
  // The deep-blue branch of the second run survives too.
  expect(fixed).toMatch('}.b[data-v-test] .c {\n> span { color: blue')
  // Control: the two-layer R35-3 fixture is unchanged — each layer
  // still holds one branch rule per policy group, in authored order.
  const two = compileScoped(
    `.a, .b :deep(.c) {\n  @layer { span { color: red } }\n  @layer { > span { color: blue } }\n}`,
  )
  expect(two.match(/@layer \{/g)).toHaveLength(2)
  expect(two).toMatch(
    '@layer {.a {\nspan[data-v-test][data-v-test] { color: red',
  )
  expect(two).toMatch(
    '@layer {.a {\n> span[data-v-test][data-v-test] { color: blue',
  )
})

test('fix #15205 (round 36): the named-layer control keeps the authored cascade winner', () => {
  // R36-4 (4827227111): the R35-3 named-layer control — two authored
  // `@layer foo` blocks, `span { color:red }` then
  // `> span { color:blue }` — emitted FOUR blocks (whole-subtree
  // clones): ordinary-red, ordinary-blue, deep-red, deep-blue inside
  // the one layer `foo`. On the overlap span (scoped `span` directly
  // under scoped `.a` inside `.b[data-v-test] .c`) ordinary-blue and
  // deep-red tie at (0,3,1), so the later deep-red won where the
  // authored order gives blue (verified in Chromium 131: the span
  // went red). This invalidates the R35-3 comment that whole-subtree
  // clones are "harmless" for named layers — they are only harmless
  // while the branches never overlap. Each authored `@layer foo`
  // is now ONE block holding one branch rule per policy group, in
  // authored order, so ordinary-blue (last authored) stays last.
  const fixed = compileScoped(
    `.a, .b :deep(.c) {\n  @layer foo { span { color: red } }\n  @layer foo { > span { color: blue } }\n}`,
  )
  expect(fixed.match(/@layer foo \{/g)).toHaveLength(2)
  expect(fixed).toMatch(
    '@layer foo {.a {\nspan[data-v-test][data-v-test] { color: red',
  )
  expect(fixed).toMatch(
    '@layer foo {.a {\n> span[data-v-test][data-v-test] { color: blue',
  )
  // The decisive pair again: deep-red (first authored block) must
  // precede ordinary-blue (second authored block).
  // Round 37 / R37-m1+m2 (4828174111): the order check below is
  // vacuous without existence — `indexOf` returns `-1` for a
  // missing rule, and `-1 < any-position` passes. Deleting the
  // deep-red branch (or the ordinary-blue one) still passed.
  // Pin both positions before comparing them.
  expect(
    fixed.indexOf('}.b[data-v-test] .c {\nspan { color: red'),
  ).toBeGreaterThanOrEqual(0)
  expect(
    fixed.indexOf('> span[data-v-test][data-v-test] { color: blue'),
  ).toBeGreaterThanOrEqual(0)
  expect(
    fixed.indexOf('}.b[data-v-test] .c {\nspan { color: red'),
  ).toBeLessThan(
    fixed.indexOf('> span[data-v-test][data-v-test] { color: blue'),
  )
  // The deep-blue branch of the second block survives too.
  expect(fixed).toMatch('}.b[data-v-test] .c {\n> span { color: blue')
  // Control: three named layers stay in authored order as well.
  const three = compileScoped(
    `.a, .b :deep(.c) {\n  @layer foo { span { color: red } }\n  @layer foo { span { color: green } }\n  @layer foo { > span { color: blue } }\n}`,
  )
  expect(three.match(/@layer foo \{/g)).toHaveLength(3)
  expect(three.indexOf('color: green')).toBeGreaterThan(
    three.indexOf('span { color: red'),
  )
  expect(three.indexOf('color: green')).toBeLessThan(
    three.indexOf('> span[data-v-test][data-v-test]'),
  )
})

test('fix #15205 (round 36): non-layer runs keep their authored position against @layer blocks', () => {
  // R36-2 (4827227129): `.x {}` before an anonymous `@layer`
  // (blue), `.host { @layer { span { color:red } } }` after it.
  // The split collected ALL non-layer children and emitted them at
  // the first such child's position — the `.host` run (with its
  // nested red layer) landed BEFORE the blue layer, so the red
  // layer registered first and blue won the cascade where the
  // authored order gives red (verified in Chromium 131: both
  // overlap spans went blue). Each contiguous run of non-layer
  // children is now emitted at its own authored position.
  const fixed = compileScoped(
    `.a, .b :deep(.c) {\n  .x {}\n  @layer { span { color: blue } }\n  .host { @layer { span { color: red } } }\n}`,
  )
  // The blue layer (authored first) precedes the red layer nested
  // in the later `.host` run.
  // Round 37 / R37-m1 (4828174111): same vacuity as above —
  // dropping the blue declaration alone still passed (`-1 < N`).
  // Pin both positions before comparing them.
  expect(
    fixed.indexOf('span[data-v-test][data-v-test] { color: blue'),
  ).toBeGreaterThanOrEqual(0)
  expect(
    fixed.indexOf('span[data-v-test][data-v-test] { color: red'),
  ).toBeGreaterThanOrEqual(0)
  expect(
    fixed.indexOf('span[data-v-test][data-v-test] { color: blue'),
  ).toBeLessThan(
    fixed.indexOf('span[data-v-test][data-v-test] { color: red'),
  )
  // The `.host` run itself stays after the blue layer.
  expect(fixed.indexOf('@layer {.a {')).toBeLessThan(
    fixed.indexOf('.host {'),
  )
  // Control R36-2b: no leading non-layer child — already correct,
  // still blue layer first, `.host` run after it.
  const noLead = compileScoped(
    `.a, .b :deep(.c) {\n  @layer { span { color: blue } }\n  .host { span { color: red } }\n}`,
  )
  expect(
    noLead.indexOf('span[data-v-test][data-v-test] { color: blue'),
  ).toBeLessThan(
    noLead.indexOf('span[data-v-test][data-v-test] { color: red'),
  )
  // Control R36-2d: layers only — two blocks, authored order kept.
  const onlyLayers = compileScoped(
    `.a, .b :deep(.c) {\n  @layer { span { color: blue } }\n  @layer { span { color: red } }\n}`,
  )
  expect(onlyLayers.match(/@layer \{/g)).toHaveLength(2)
  expect(
    onlyLayers.indexOf('span[data-v-test][data-v-test] { color: blue'),
  ).toBeLessThan(
    onlyLayers.indexOf('span[data-v-test][data-v-test] { color: red'),
  )
})

test('fix #15205 (round 28): slot-unwrap ancestors survive in descendant qualifier contexts', () => {
  // R28-2 (4821948910): in
  // `.outer { :slotted(.s) + :global(.g) { + .e, :global(.e) { color:red; > span {} } } }`
  // the main rewrite kept `.s + .g` in the parent list, but
  // `hasLeadingCombinatorGlobal` saw the authored `:slotted(.s)`
  // pseudo in the prefix and returned false, so the qualifier
  // context reduced to bare `.g` — `&:where(.g .e)` admitted an
  // unscoped sibling `.e` through an outer `.g` (verified in
  // Chromium 131). The predicate now recognises scope pseudos the
  // main rewrite unwraps in place (`:slotted()` / `:deep()`), so the
  // context keeps the resolved anchor `.outer .s + .g`.
  const fixed = compileScoped(
    `.outer { :slotted(.s) + :global(.g) { + .e, :global(.e) { color:red; > span {} } } }`,
  )
  expect(fixed).toMatch('.s[data-v-test-s] + .g {')
  expect(fixed).toMatch('&:where(.outer .s + .g .e) { color:red')
  expect(fixed).toMatch('&[data-v-test]:where(.outer .s + .g + .e) { color:red')
  expect(fixed).not.toMatch('&:where(.g .e) { color:red')
  // Control: the round-27 G2 shape (leading combinator, no
  // `:slotted`) is unchanged.
  const g2 = compileScoped(
    `.outer { + :global(.g) { + .e, :global(.e) { color: red; > span {} } } }`,
  )
  expect(g2).toMatch('&:where(.outer + .g .e) { color: red')
  expect(g2).toMatch('&[data-v-test]:where(.outer + .g + .e) { color: red')
  // Control: a real authored prefix compound before `:global()`
  // still keeps the whole-selector replacement (context `.g`).
  const prefixCompound = compileScoped(
    `.outer { .foo :slotted(.s) + :global(.g) { + .e, :global(.e) { color: red; > span {} } } }`,
  )
  expect(prefixCompound).toMatch('&:where(.g .e) { color: red')
  expect(prefixCompound).not.toMatch('&:where(.outer .foo .g .e)')
  // Control: a grouping pseudo in the prefix is not an in-place
  // unwrap — the replacement is kept there too.
  const isPrefix = compileScoped(
    `.outer { :is(.a, .b) + :global(.g) { + .e, :global(.e) { color: red; > span {} } } }`,
  )
  expect(isPrefix).toMatch('&:where(.g .e) { color: red')
  // Guard: a `:deep()` prefix is accepted the same way — the deep
  // anchor survives in the parent list (the qualifier itself is
  // elided under inherited deep scope, so the bare `&` is unchanged).
  const deepPrefix = compileScoped(
    `.outer { :deep(.x) + :global(.g) { + .e, :global(.e) { color:red; > span {} } } }`,
  )
  expect(deepPrefix).toMatch('[data-v-test] .x + .g {')
  expect(deepPrefix).toMatch('& { color:red')
})

test('fix #15205 (round 28): slot id survives a nested style rule after a leading-combinator :global()', () => {
  // R28-1 (4821948905): in
  // `.outer { + :global(.g) :slotted(.s) { color:red; > span {} } }`
  // the `:slotted()` recursion's wrap block forced
  // `shouldInject = ruleDeep` (false — the rule holds no `:deep()`),
  // so `.s` lost `[data-v-test-s]` while the global branch's wrapper
  // stayed a bare `&` — the slot id lived nowhere, and a non-slot
  // `.s` under a sibling `.g` took red (verified in Chromium 131).
  // The recursion now keeps its injection decision when the wrap
  // emitted a bare global wrapper, so the id lands on `.s` itself.
  const fixed = compileScoped(
    `.outer { + :global(.g) :slotted(.s) { color:red; > span {} } }`,
  )
  expect(fixed).toMatch('+ .g .s[data-v-test-s] {')
  expect(fixed).toMatch('& { color:red')
  expect(fixed).not.toMatch('+ .g .s {')
  // Control: without `:global()`, the id still lives on the wrapper
  // (`&[data-v-test-s]`) and `.s` itself stays bare — unchanged.
  const noGlobal = compileScoped(
    `.outer { :slotted(.s) { color:red; > span {} } }`,
  )
  expect(noGlobal).toMatch('.s {')
  expect(noGlobal).toMatch('&[data-v-test-s] { color:red')
  expect(noGlobal).not.toMatch('.s[data-v-test-s]')
  // Control: the decl-only form already kept the id — unchanged.
  const declOnly = compileScoped(
    `.outer { + :global(.g) :slotted(.s) { color:red } }`,
  )
  expect(declOnly).toMatch('+ .g .s[data-v-test-s] { color:red')
  // Guard: `:is()` alternatives under the same global branch still
  // drop their id (`slotted === false` there) — their content sits
  // under the global element, so no id is owed.
  const isAlt = compileScoped(
    `.outer { + :global(.g) :is(.a, .b) { color:red; > span {} } }`,
  )
  expect(isAlt).toMatch('+ .g :is(.a, .b) {')
  expect(isAlt).toMatch('& { color:red')
  expect(isAlt).not.toMatch('.a[data-v-test]')
  expect(isAlt).not.toMatch('.b[data-v-test]')
})

test('fix #15205 (round 23): a remaining mandatory-global subject globalises its anchor entry', () => {
  // 4819995421 (m2): in
  // `:is(.a,:global(.g)) :is(:global(.x)):is(.x,:global(.q))` the `.g`
  // anchor entry stripped `.q` from the subject but kept the
  // mandatory-global `:is(:global(.x))` — and still hardcoded
  // `global: false`, so its `&[data-v-test]` gate rejected the
  // unscoped `.g .x` (verified in Chromium 131). The anchor entry now
  // derives its policy from the stripped subject: a remaining
  // uniform-global subject group makes the entry global, so all
  // entries collapse to one bare `&` wrapper over the parent selector
  // (which already names exactly `.x` / `.x.q` under `.a` / `.g`).
  // The `.q`-only element stays black — the subject still requires
  // `.x` — and the nested `> span` keeps its scope id.
  const fixed = compileScoped(
    `:is(.a,:global(.g)) :is(:global(.x)):is(.x,:global(.q)) { color: red; > span { color: blue; } }`,
  )
  expect(fixed).toMatch(':is(.a,.g) :is(.x):is(.x,.q) {')
  expect(fixed).toMatch('& { color: red;')
  expect(fixed).toMatch('> span[data-v-test] { color: blue;')
  expect(fixed).not.toMatch('&[data-v-test]')
  expect(fixed).not.toMatch(':global')
  expect((fixed.match(/color: red/g) || []).length).toBe(1)
  // Control: the no-`.q` variant (uniform-global subject) collapses
  // the same way, and the decl-only path is untouched.
  const noQ = compileScoped(
    `:is(.a,:global(.g)) :is(:global(.x)) { color: red; > span { color: blue; } }`,
  )
  expect(noQ).toMatch('& { color: red;')
  expect(noQ).not.toMatch('&[data-v-test]')
  const declOnly = compileScoped(
    `:is(.a,:global(.g)) :is(:global(.x)):is(.x,:global(.q)) { color: red; }`,
  )
  expect(declOnly).toMatch(
    ':is(.a[data-v-test],.g) :is(:global(.x)):is(.x,:global(.q))',
  )
})

test('fix #15205 (round 23): :global() compounds stay whole in subject-position groups', () => {
  // 4819995427 (m3): `normalizeGlobalAlternatives` split a `:global()`
  // compound into separate alternatives (`.g.h` -> `.g`, `.h`), so the
  // parent line of `.a :is(.fallback, :global(.g.h))` read
  // `.a :is(.fallback,.g,.h)` and a nested `> span` under `.a .g`
  // (without `.h`) wrongly took blue (verified in Chromium 131). The
  // `:global()` inner selector is now inserted as ONE alternative, so
  // the compound stays whole in every group position. NOTE: the
  // review's literal fixture (`:is(...) :hover`) never reproduced —
  // the group there is unwrapped before normalize runs — so this
  // regression test MUST use the subject-position form below.
  const fixed = compileScoped(
    `.a :is(.fallback, :global(.g.h)) { color: red; > span { color: blue; } }`,
  )
  expect(fixed).toMatch('.a :is(.fallback,.g.h) {')
  expect(fixed).toMatch('&[data-v-test]:where(.a .fallback) { color: red;')
  expect(fixed).toMatch('&:where(.a .g.h) { color: red;')
  expect(fixed).not.toMatch(':is(.fallback,.g,.h)')
  expect((fixed.match(/color: blue/g) || []).length).toBe(1)
  // Two-group control: the subject group stays whole too.
  const two = compileScoped(
    `:is(.fallback, :global(.g.h)) :is(.x, :global(.y.z)) { color: red; > span { color: blue; } }`,
  )
  expect(two).toMatch(':is(.fallback,.g.h) :is(.x,.y.z) {')
  expect(two).not.toMatch('.y,.z')
  // Control: the decl-only path is untouched.
  const declOnly = compileScoped(
    `.a :is(.fallback, :global(.g.h)) { color: red; }`,
  )
  expect(declOnly).toMatch('.a[data-v-test] :is(.fallback, :global(.g.h))')
})

test('fix #15205 (round 15): leading combinator resolves even when the selector holds &', () => {
  // 4817303709: the `&` inside `:has()` sent the whole selector down
  // the substitution path, which never touched the leading combinator,
  // so the wrapper emitted `:where(> .b:has(+ .outer))` — a relative
  // selector browsers discard — and a scoped `.b` directly under
  // `.outer` and immediately followed by an `.outer` sibling lost red
  // (verified in Chromium 131). The leading combinator now resolves
  // to the same grouped context as the explicit `&` inside `:has()`.
  const fixed = compileScoped(
    `.outer { > .b:has(+ &), :slotted(.x) { color: red; > span { color: blue; } } }`,
  )
  expect(fixed).toMatch(
    '&[data-v-test]:where(:is(.outer) > .b:has(+ :is(.outer)))',
  )
  expect(fixed).toMatch('&[data-v-test-s]:where(.x)')
  expect(fixed).not.toMatch(':where(>')
  expect((fixed.match(/color: blue/g) || []).length).toBe(1)
  // Control: the no-`&` leading-combinator path is unchanged.
  const control = compileScoped(
    `.outer { > .b, :slotted(.x) { color: red; > span { color: blue; } } }`,
  )
  expect(control).toMatch('&[data-v-test]:where(.outer > .b)')
  // Control: the decl-only path is untouched — it never expanded.
  const declOnly = compileScoped(
    `.outer { > .b:has(+ &), :slotted(.x) { color: red; } }`,
  )
  expect(declOnly).toMatch('> .b[data-v-test]:has(+ &),.x[data-v-test-s]')
})

test('fix #15205 (round 15): many & no longer enumerate combinations', () => {
  // 4817303710 + 4817303713: with 2 parents × 17 `&` the old cartesian
  // loop built 131,072 combinations and died with RangeError (empty
  // CSS) in BOTH the branched and the declaration-only form. The
  // grouped `:is()` substitution emits one selector per branch, so the
  // branched form now compiles too (the decl-only form was already
  // saved by the lazy prepass). compileScoped fails on compile errors,
  // so reaching the assertions is itself the regression check.
  const manyAmpersands = '& '.repeat(17).trim()
  const branched = compileScoped(
    `.a, .b { ${manyAmpersands}, :slotted(.c) { color: red; > span { color: blue; } } }`,
  )
  expect(branched).toMatch('color: red')
  expect(branched).toMatch(':is(.a, .b)')
  expect((branched.match(/color: blue/g) || []).length).toBe(1)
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
  test('fix #15205 (round 37): statement-form @layer survives the mixed-list split', () => {
    // R37-M1 (4828174135): a statement-form `@layer theme, base;`
    // (no block) inside a mixed list crashed the block splitter —
    // `removeAll()` on a PostCSS node with no `nodes` array — and
    // compileStyle returned EMPTY css, taking the valid `> span`
    // rule with it. A statement-form layer has no block to split,
    // so it stays verbatim in the unlayered run, one copy per
    // policy branch (the statement is idempotent).
    const fixed = compileScoped(
      `.a, .b :deep(.c) { @layer theme, base; > span { color:red } }`,
    )
    expect(fixed.match(/@layer theme, base;/g)).toHaveLength(2)
    expect(fixed).toMatch('> span[data-v-test][data-v-test] { color:red')
    expect(fixed).toMatch('> span { color:red')
    // Control: the nested-rule variant from the review crashes the
    // same way at head.
    const nested = compileScoped(
      `.a, .b :deep(.c) { @layer theme, base; span { color:red } }`,
    )
    expect(nested.match(/@layer theme, base;/g)).toHaveLength(2)
    expect(nested).toMatch('span[data-v-test][data-v-test] { color:red')
    // Control: block-form layers still split per layer instance.
    const block = compileScoped(
      `.a, .b :deep(.c) { @layer { > span { color:red } } }`,
    )
    expect(block.match(/@layer \{/g)).toHaveLength(1)
    expect(block).toMatch('> span[data-v-test][data-v-test] { color:red')
    // Control: the non-mixed shape never entered the splitter.
    const nonMixed = compileScoped(
      `.a { @layer theme, base; > span { color:red } }`,
    )
    expect(nonMixed).toMatch('@layer theme, base;')
    expect(nonMixed).toMatch('> span[data-v-test] { color:red')
  })
  test('fix #15205 (round 37): no nesting-anchor split under inherited deep scope', () => {
    // R37-M2+m6 (4828174199 + 4828174184): the nesting-anchor
    // split forgot the `!deep` guard the mixed-list split carries
    // — under an inherited deep scope every clone inherits
    // `deep=true`, so the anchor is never scoped and the clones
    // emit byte-identical CSS, doubling the subtree at every level
    // (2^N leaf copies, 4,096 at depth 12). One level already
    // doubled the leaf rule; twelve levels blew the output to
    // 282 KB. The split is skipped under inherited deep scope.
    const fixed = compileScoped(
      `.host :deep(.x) { :slotted(.u), .v { > :deep(.c) { color:red } } }`,
    )
    expect(fixed.match(/>\s+\.c \{ color:red/g)).toHaveLength(1)
    // Control: the same nesting under a NON-deep parent still
    // splits once per branch (the #15205 fix itself).
    const split = compileScoped(
      `:slotted(.u), .v { > :deep(.c) { color:red } }`,
    )
    expect(split).toMatch('&[data-v-test-s]:where(.u)>  .c { color:red')
    expect(split).toMatch('&[data-v-test]:where(.v)>  .c { color:red')
    // Control: depth stays linear — a 4-level nest still holds
    // exactly one leaf rule.
    const deep4 = compileScoped(
      `:deep(.o3) { :slotted(.u), .v { > :deep(.c3) { :deep(.o2) { :slotted(.u), .v { > :deep(.c2) { :deep(.o1) { :slotted(.u), .v { > :deep(.c1) { :deep(.o0) { :slotted(.u), .v { > :deep(.c0) { > :deep(.leaf) { color:red } } } } } } } } } } } } }`,
    )
    expect(deep4.match(/>\s+\.leaf \{ color:red/g)).toHaveLength(1)
  })
  test('fix #15205 (round 37): child-rule order inside an unlayered run is preserved', () => {
    // R37-m8 (4828174146): the R36-3 per-child fix only reached
    // the `@layer` branch — `flushRun` still emitted the WHOLE
    // run per policy group (every ordinary child, then every deep
    // child), so ordinary-blue landed before deep-red and flipped
    // the cascade winner at equal specificity (verified in
    // Chromium 131: the span went red where the authored order
    // gives blue). Each run now emits both policy branches per
    // child, in authored order.
    const fixed = compileScoped(
      `.a, .b :deep(.c) { @layer { em { color:black } } span { color:red } > span { color:blue } }`,
    )
    expect(fixed.indexOf('}.b[data-v-test] .c {\nspan { color:red')).toBeGreaterThanOrEqual(0)
    expect(
      fixed.indexOf('}.b[data-v-test] .c {\nspan { color:red'),
    ).toBeLessThan(
      fixed.indexOf('> span[data-v-test][data-v-test] { color:blue'),
    )
    expect(fixed.indexOf('> span[data-v-test][data-v-test] { color:blue')).toBeGreaterThanOrEqual(0)
    // Control: the layer block still precedes the run (authored
    // first), and the run keeps its position against it (R36-2).
    expect(fixed.indexOf('em[data-v-test][data-v-test] { color:black')).toBeLessThan(
      fixed.indexOf('span[data-v-test][data-v-test] { color:red'),
    )
  })
  test('fix #15205 (round 37): a nested @layer stays one block across policy branches', () => {
    // R37-m3+m9 (4828174171 + 4828174160): a nested anonymous
    // `@layer` was cloned whole per policy group — each anonymous
    // block is its own layer (ordered by first appearance), so
    // deep-red (second sublayer) beat ordinary-blue (first
    // sublayer) although both were authored in ONE layer (verified
    // in Chromium 131: the span went red where the authored order
    // gives blue). The sublayer is now emitted ONCE, holding one
    // branch per policy group per child rule, in authored order.
    const fixed = compileScoped(
      `.a, .b :deep(.c) { @layer { @layer { span { color:red } > span { color:blue } } } }`,
    )
    expect(fixed.match(/@layer \{/g)).toHaveLength(2)
    // Round 38 / R38-4 (4828844741): the order comparison alone
    // is blind when the deep-red rule is missing — indexOf returns
    // −1 and −1 < blueIdx stays true — so both positions must exist
    // before they are compared.
    const fixedRedIdx = fixed.indexOf(
      '}.b[data-v-test] .c {\nspan { color:red',
    )
    const fixedBlueIdx = fixed.indexOf(
      '> span[data-v-test][data-v-test] { color:blue',
    )
    expect(fixedRedIdx).toBeGreaterThanOrEqual(0)
    expect(fixedBlueIdx).toBeGreaterThanOrEqual(0)
    expect(fixedRedIdx).toBeLessThan(fixedBlueIdx)
    // Control: the same shape inside a NAMED outer layer (m9) —
    // one inner block there too.
    const named = compileScoped(
      `.a, .b :deep(.c) { @layer theme { @layer { span { color:red } > span { color:blue } } } }`,
    )
    expect(named.match(/@layer \{/g)).toHaveLength(1)
    expect(named.match(/@layer theme \{/g)).toHaveLength(1)
    const namedRedIdx = named.indexOf(
      '}.b[data-v-test] .c {\nspan { color:red',
    )
    const namedBlueIdx = named.indexOf(
      '> span[data-v-test][data-v-test] { color:blue',
    )
    expect(namedRedIdx).toBeGreaterThanOrEqual(0)
    expect(namedBlueIdx).toBeGreaterThanOrEqual(0)
    expect(namedRedIdx).toBeLessThan(namedBlueIdx)
    // Control: a doubly-nested sublayer stays one block as well.
    const deep = compileScoped(
      `.a, .b :deep(.c) { @layer { @layer { @layer { span { color:red } > span { color:blue } } } } }`,
    )
    expect(deep.match(/@layer \{/g)).toHaveLength(3)
    const deepRedIdx = deep.indexOf(
      '}.b[data-v-test] .c {\nspan { color:red',
    )
    const deepBlueIdx = deep.indexOf(
      '> span[data-v-test][data-v-test] { color:blue',
    )
    expect(deepRedIdx).toBeGreaterThanOrEqual(0)
    expect(deepBlueIdx).toBeGreaterThanOrEqual(0)
    expect(deepRedIdx).toBeLessThan(deepBlueIdx)
  })
  test('fix #15205 (round 37): the slot id stays on the slot argument anchor, not on `&`', () => {
    // R37-m5+m7 (4828174219 + 4828174209): in
    // `:slotted(.s *), .v { > :deep(.c) {...} }` the slot branch
    // emitted `&[data-v-test-s]:where(.s *)` — `&` expands to the
    // parent selector `.s *`, whose subject is the `*` descendant,
    // so the slot id was demanded from the `*` instead of the
    // slotted `.s` (verified in Chromium 131: the `.c` under an
    // untagged descendant stayed plain, and slot fallback content
    // lost red). The `&` now stays bare and the slot check moves
    // into the qualifier: `&:where(.s[data-v-test-s] *)`.
    const fixed = compileScoped(
      `:slotted(.s *), .v { > :deep(.c) { color:red } }`,
    )
    expect(fixed).toMatch(
      '&:where(.s[data-v-test-s] *)>  .c { color:red',
    )
    expect(fixed).not.toMatch('&[data-v-test-s]:where(.s *)')
    expect(fixed).toMatch('&[data-v-test]:where(.v)>  .c { color:red')
    // Control: a subject anchor keeps the `&[id-s]` form.
    const simple = compileScoped(
      `:slotted(.u), .v { > :deep(.c) { color:red } }`,
    )
    expect(simple).toMatch('&[data-v-test-s]:where(.u)>  .c { color:red')
    // Control: the single-branch shape is untouched.
    const single = compileScoped(
      `:slotted(.u) { > :deep(.c) { color:red } }`,
    )
    expect(single).toMatch('&[data-v-test-s]>  .c { color:red')
    // Control: a descendant anchor that IS the last compound
    // (`.s .t`) keeps the `&[id-s]` form too.
    const desc = compileScoped(
      `:slotted(.s .t), .v { > :deep(.c) { color:red } }`,
    )
    expect(desc).toMatch('&[data-v-test-s]:where(.s .t)>  .c { color:red')
  })
  test('fix #15205 (round 38): trailing space before `)` keeps the slot id in the compound', () => {
    // R38-1 (4828844837): the parser keeps the space before `)` on
    // `.u` (`:slotted(.u )`), and the qualifier path inserted the
    // slot attribute after it without clearing the whitespace, so
    // the qualifier read `.u [data-v-test-s]` (descendant) instead
    // of `.u[data-v-test-s]` (compound) — a slot-tagged `.u` no
    // longer matched its own qualifier and its `.c` lost red
    // (verified in Chromium 131). The descendant combinator of
    // the `.s *` branch is untouched.
    // Round 38 / R38-3 (4828844798): the subdivision splits this
    // mixed group by anchor kind, so the fixture now emits TWO
    // nesting anchors instead of one combined qualifier — a bare
    // `&` for the `.s *` branch and `&[data-v-test-s]` for the
    // `.u` branch, which keeps `.u`'s id counted (specificity
    // (0,2,0) inner + outer `.u` = (0,3,0), tying blue). The
    // descendant combinator of the `.s *` branch is untouched, and
    // `.u` still carries its id in the compound (no `.u [id-s]`).
    const fixed = compileScoped(
      `:slotted(.s *), :slotted(.u ), .v { > :deep(.c) { color:red } }`,
    )
    expect(fixed).toMatch('&:where(.s[data-v-test-s] *)>  .c { color:red')
    expect(fixed).toMatch('&[data-v-test-s]:where(.u)>  .c { color:red')
    expect(fixed).not.toMatch('.u [data-v-test-s]')
    // Control: the no-space form subdivides the same way.
    const plain = compileScoped(
      `:slotted(.s *), :slotted(.u), .v { > :deep(.c) { color:red } }`,
    )
    expect(plain).toMatch('&:where(.s[data-v-test-s] *)>  .c { color:red')
    expect(plain).toMatch('&[data-v-test-s]:where(.u)>  .c { color:red')
  })
  test('fix #15205 (round 38): a mixed slotted group splits by anchor kind so a subject slot keeps its counted id', () => {
    // R38-3 (4828844798): a slotted group mixing a non-subject
    // anchor (`.s` in `:slotted(.s *)`, subject is the `*`
    // descendant) with a subject anchor (`.u` in `:slotted(.u)`)
    // used to demote the WHOLE group to a bare `&`, moving `.u`'s
    // id into `:where()` (specificity 0) — red fell to (0,2,0)
    // and lost to blue at (0,3,0) (verified in Chromium 131).
    // The group now subdivides by anchor kind: the `.s *` branch
    // keeps its bare anchor, the `.u` branch keeps
    // `&[data-v-test-s]` (id counted), so red ties blue at
    // (0,3,0) and wins by source order.
    const fixed = compileScoped(
      `:global(.u.hot > .c) { color:blue }\n:slotted(.s *), :slotted(.u), .v { > :deep(.c) { color:red } }`,
    )
    expect(fixed).toMatch('&:where(.s[data-v-test-s] *)>  .c { color:red')
    expect(fixed).toMatch('&[data-v-test-s]:where(.u)>  .c { color:red')
    expect(fixed).toMatch('&[data-v-test]:where(.v)>  .c { color:red')
    // Cross-check with R38-8 (4828844815): a grouping alternative
    // in the same mixed group subdivides the same way — the
    // `.s *` alternative keeps its id per alternative, `.u`
    // keeps its counted anchor, `.t` keeps its own.
    const xfix = compileScoped(
      `:global(.u.hot > .c) { color:blue }\n:slotted(:is(.s *, .t)), :slotted(.u), .v { > :deep(.c) { color:red } }`,
    )
    expect(xfix).toMatch(
      '&:where(:is(.s[data-v-test-s] *, .t[data-v-test-s]))>  .c { color:red',
    )
    expect(xfix).toMatch('&[data-v-test-s]:where(.u)>  .c { color:red')
    expect(xfix).toMatch('&[data-v-test]:where(.v)>  .c { color:red')
  })
  test('fix #15205 (round 38): split clones keep the full-list specificity on their own declarations', () => {
    // R38-6 + R38-7 (4828844773, one root): a declaration-only
    // clone from `makeBranch` (flushRun / appendLayerKids) lost the
    // full-list compensation — `padSplitCloneSpecificity` only
    // counted deficits from split-clone ANCESTORS, and a top-level
    // clone has none — so `.a[data-v-test]` (0,2,0) lost to blue
    // at (0,3,0) (verified in Chromium 131). The clone now also
    // pads against its own `__splitParentList`: maxParent − own.
    // R38-6: unlayered run before @layer.
    const r6 = compileScoped(
      `:global(.a.hot.hot) { color:blue }\n.a, .b :deep(.c) { color:red; > span { color:black } @layer { em { color:black } } }`,
    )
    expect(r6).toMatch('.a[data-v-test][data-v-test] { color:red')
    // R38-7: the same run after @layer (interleaved policy
    // branches), plus the decl-first control — the defect is in
    // both orders, not only when the layer leads.
    const r7 = compileScoped(
      `.a.hot { color:blue }\n.a, .b :deep(.c) { @layer { em { color:black } } color:red; > span { color:green } }`,
    )
    expect(r7).toMatch('.a[data-v-test][data-v-test] { color:red')
    const r7decl = compileScoped(
      `.a.hot { color:blue }\n.a, .b :deep(.c) { color:red; @layer { em { color:black } } > span { color:green } }`,
    )
    expect(r7decl).toMatch('.a[data-v-test][data-v-test] { color:red')
    // Named-layer variant takes the same appendLayerKids path.
    const named = compileScoped(
      `:global(.a.hot.hot) { color:blue }\n.a, .b :deep(.c) { color:red; > span { color:black } @layer theme { em { color:black } } }`,
    )
    expect(named).toMatch('.a[data-v-test][data-v-test] { color:red')
    // The deep branch already sits at (0,3,0) and must not be
    // over-padded.
    expect(r6).toMatch('.b[data-v-test] .c { color:red')
    expect(r6).not.toMatch('.b[data-v-test][data-v-test] .c')
  })
  test('fix #15205 (round 38): bare slot-anchor state stays local to one selector rewrite', () => {
    // R38-2 (4828844784): `__nestingAnchorBareSlot` lived on the
    // rule object, so the first selector's `:slotted(.s *)` set it
    // and the second selector's recursive `:slotted(.y)` read the
    // stale value before making its own nesting anchor, dropping
    // `[data-v-test-s]` from `.y` — an untagged `.y` under `.d`
    // then took red (verified in Chromium 131). Each selector
    // rewrite now keeps its own flag, so the explicit `:slotted()`
    // argument keeps its id.
    const fixed = compileScoped(
      `:slotted(.s *), .v { > :deep(.c) :slotted(.x), > :deep(.d) :slotted(.y) { color:red } }`,
    )
    expect(fixed).toMatch('.d .y[data-v-test-s]')
    expect(fixed).toMatch('.c .x[data-v-test-s]')
    // Control: the y-only shape keeps its id too.
    const single = compileScoped(
      `:slotted(.s *), .v { > :deep(.d) :slotted(.y) { color:red } }`,
    )
    expect(single).toMatch('.d .y[data-v-test-s]')
  })
  test('fix #15205 (round 38): slot anchors inside grouping alternatives take the id per alternative', () => {
    // R38-8 (4828844815): the anchor check saw the `:is()` pseudo
    // in the last compound and kept `&[data-v-test-s]`, but for the
    // descendant-tailed alternative (`.s *`) an id after the
    // grouping lands on the `*` descendant, not on `.s` — the `.c`
    // under a `.s *` descendant stayed plain (verified in
    // Chromium 131). The anchor now stays bare and the qualifier
    // carries the id per alternative, like the flat control.
    const fixed = compileScoped(
      `:slotted(:is(.s *, .t)), .v { > :deep(.c) { color:red } }`,
    )
    expect(fixed).toMatch(
      '&:where(:is(.s[data-v-test-s] *, .t[data-v-test-s]))>  .c { color:red',
    )
    expect(fixed).not.toMatch('&[data-v-test-s]:where(:is(.s *, .t))')
    // Control: the flat shape is unchanged.
    const flat = compileScoped(
      `:slotted(:is(.s *, .t)) > :deep(.c) { color:red }`,
    )
    expect(flat).toMatch(
      ':is(.s[data-v-test-s] *, .t[data-v-test-s]) >  .c { color:red',
    )
  })
  test('fix #15205 (round 38): a bare slot qualifier binds to the nesting context', () => {
    // R38-5 (4828844753): a bare nesting anchor (`&`, no `[id-s]`)
    // leaves the slot check to the qualifier alone, so the
    // qualifier must be anchored under the nesting context — the
    // bare `:where(.s[data-v-test-s] *)` also admitted `.v`, a
    // sibling of `.outer` under the same slotted `.s`, and its
    // `.c` took red (verified in Chromium 131). The qualifier now
    // resolves the implicit descendant nesting, like an explicit
    // `&` or a leading combinator.
    const fixed = compileScoped(
      `.outer { :slotted(.s *), + .v { > :deep(.c) { color:red } } }`,
    )
    expect(fixed).toMatch(
      '&:where(.outer .s[data-v-test-s] *)>  .c { color:red',
    )
    expect(fixed).toMatch('&[data-v-test]:where(.outer + .v)>  .c { color:red')
    // Control: without the nesting context the qualifier is
    // unchanged (the R37-m5+m7 shape).
    const top = compileScoped(
      `:slotted(.s *), .v { > :deep(.c) { color:red } }`,
    )
    expect(top).toMatch('&:where(.s[data-v-test-s] *)>  .c { color:red')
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
