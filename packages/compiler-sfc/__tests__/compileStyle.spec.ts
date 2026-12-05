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

test('fix #12404: :global selector with following selector', () => {
  const output = compileScoped(`:global(body) h1 { background-color: purple; }`);
  expect(output).toMatch(`body h1[data-v-test] { background-color: purple;`);
  // A pseudo-only compound after :global() is still an anchor: without
  // it the scope id is lost entirely and the rule leaks outside the
  // component (`:global(body) :hover` -> `body :hover`).
  expect(compileScoped(`:global(body) :hover { color: red; }`)).toMatch(
    `body :hover[data-v-test] { color: red;`,
  )
  expect(compileScoped(`:global(body) ::before { content: "x"; }`)).toMatch(
    // The scope id goes BEFORE the pseudo-element: an attribute after
    // `::before` is invalid CSS and the browser drops the whole rule
    // (round 2 / N2).
    `body [data-v-test]::before { content: "x";`,
  )
  expect(compileScoped(`:global(body) :hover::before { content: "x"; }`)).toMatch(
    `body :hover[data-v-test]::before { content: "x";`,
  )
  // A `:is`/`:where` holding `:deep()` is not a scope anchor by itself:
  // the id belongs on the ancestor of the deep target, not after the
  // container, or `:deep()` is defeated (round 2 / N1).
  expect(compileScoped(`:global(body) :is(:deep(.child)) { color: red; }`)).toMatch(
    `body :is([data-v-test] .child) { color: red;`,
  )
  expect(
    compileScoped(`:global(body) :where(:deep(.child)) { color: red; }`),
  ).toMatch(`body :where([data-v-test] .child) { color: red;`)
  expect(
    compileScoped(`:global(body) :is(.a, .b :deep(.c)) { color: red; }`),
  ).toMatch(`body :is(.a[data-v-test], .b[data-v-test] .c) { color: red;`)
  // Standalone :global() still gets no scope id at all.
  expect(compileScoped(`:global(body) { color: red; }`)).toMatch(
    `body { color: red;`,
  )
  // Nodes spliced in by :global() must not be rewritten: they are
  // global, so the traversal must not scope them or drop them.
  expect(compileScoped(`:global(:is(.foo)) { color: red; }`)).toMatch(
    `:is(.foo) { color: red;`,
  )
  expect(compileScoped(`:global(*) { color: red; }`)).toMatch(
    `* { color: red;`,
  )
  expect(compileScoped(`:global(.a) :is(.b) { color: red; }`)).toMatch(
    `.a :is(.b[data-v-test]) { color: red;`,
  )
  expect(compileScoped(`:global(.a) :where(.b) { color: red; }`)).toMatch(
    `.a :where(.b[data-v-test]) { color: red;`,
  )
});

test('fix #12404 (round 3): :global scope with :deep suffixes and split clones', () => {
  // R1: a split clone must inherit the spliced :global nodes, or the
  // global node becomes a local anchor inside the clone.
  expect(
    compileScoped(
      `:global(body) :is(:deep(.child), .plain) .tail { color: red; }`,
    ),
  ).toMatch(
    `body :is([data-v-test] .child) .tail, body :is(.plain) .tail[data-v-test] { color: red;`,
  )
  // R2a: a prefix before :global() must not leave stale traversal
  // state behind — the scope belongs on the deep target's ancestor.
  expect(
    compileScoped(`.host :global(body) :is(:deep(.child)) { color: red; }`),
  ).toMatch(`body :is([data-v-test] .child) { color: red;`)
  // R2b: a :deep() container removed with the prefix must not swallow
  // the scope for the remaining selector (it leaked unscoped before).
  expect(
    compileScoped(`:is(:deep(.old)) :global(body) h1 { color: red; }`),
  ).toMatch(`body h1[data-v-test] { color: red;`)
  // R3: a deep-only suffix still needs its scope — on a scoped
  // ancestor compound before the deep target, not on the target.
  expect(compileScoped(`:global(body) :deep(.x) { color: red; }`)).toMatch(
    `body [data-v-test] .x { color: red;`,
  )
  // R3 with no space between the global part and :deep().
  expect(compileScoped(`:global(body):deep(.x) { color: red; }`)).toMatch(
    `body [data-v-test] .x { color: red;`,
  )
  // R3 for :slotted(): no ancestor is synthesized — the `-s`
  // attribute already scopes slot content, and an extra ancestor
  // compound could never match direct slot content (round 4 / S1).
  expect(
    compileScoped(`:global(body) :slotted(.x) { color: red; }`),
  ).toMatch(`body .x[data-v-test-s] { color: red;`)
  // R4: a suffix after :deep() — even across a combinator — belongs to
  // the deep target and must not carry the scope; the scope stays on
  // the inserted ancestor compound (R3).
  expect(
    compileScoped(`:global(body) :deep(.x) :hover { color: red; }`),
  ).toMatch(`body [data-v-test] .x :hover { color: red;`)
  expect(
    compileScoped(`:global(body) :deep(.x) .y { color: red; }`),
  ).toMatch(`body [data-v-test] .x .y { color: red;`)
  expect(
    compileScoped(`:global(body) :deep(.x) h1 { color: red; }`),
  ).toMatch(`body [data-v-test] .x h1 { color: red;`)
  // Controls: a local compound before :deep() keeps its scope, and a
  // plain suffix after :global() is unchanged.
  expect(
    compileScoped(`:global(body) .a :deep(.x) { color: red; }`),
  ).toMatch(`body .a[data-v-test] .x { color: red;`)
  expect(
    compileScoped(`:global(body) .a :deep(.x) :hover { color: red; }`),
  ).toMatch(`body .a[data-v-test] .x :hover { color: red;`)
  expect(compileScoped(`:global(body) h1 { color: red; }`)).toMatch(
    `body h1[data-v-test] { color: red;`,
  )
})

test('fix #12404 (round 4): slotted needs no ancestor, no double scope, inherited deep', () => {
  // S1: `:slotted()` is already scoped by its `-s` attribute — the
  // ancestor synthesis is for `:deep()` only.
  expect(
    compileScoped(`:global(.context) :slotted(.x) { color: red; }`),
  ).toMatch(`.context .x[data-v-test-s] { color: red;`)
  // Deep keeps its ancestor synthesis.
  expect(
    compileScoped(`:global(.context) :deep(.x) { color: red; }`),
  ).toMatch(`.context [data-v-test] .x { color: red;`)
  // S2: with nested children the ancestor must appear exactly once —
  // the nested-rule block must not re-enable injection after the
  // :global handler settled the scope.
  const nested = compileScoped(
    `:global(body) :deep(.x) { color: red; .y { color: green; } }`,
  )
  expect(nested).toMatch(`body [data-v-test] .x { color: red;`)
  expect(nested).not.toMatch(`[data-v-test][data-v-test]`)
  // S3: an inherited `deep` context (here `:is()` under a scoped
  // anchor) already scopes the rule — no second attribute.
  expect(
    compileScoped(
      `.host :is(:global(.remote) :deep(.target)) { color: red; }`,
    ),
  ).toMatch(`.host[data-v-test] :is(.remote .target) { color: red;`)
  // S3 with nested children: the same, no doubled attribute inside
  // the `:is()` branch either.
  const nestedDeep = compileScoped(
    `.host :is(:global(.remote) :deep(.target)) { color: red; .y { color: green; } }`,
  )
  expect(nestedDeep).toMatch(
    `.host[data-v-test] :is(.remote .target) { color: red;`,
  )
  expect(nestedDeep).not.toMatch(`[data-v-test][data-v-test]`)
  // Top-level synthesis is untouched.
  expect(
    compileScoped(`:global(.remote) :deep(.target) { color: red; }`),
  ).toMatch(`.remote [data-v-test] .target { color: red;`)
})

test('fix #12404 (round 5): deprecated deep combinators and pseudo-only anchors', () => {
  // V1: a deprecated deep combinator (>>> or /deep/) after :global()
  // is a deep boundary just like :deep() — the scope id belongs on
  // an ancestor compound, not on the deep target (which lives in a
  // child component and never carries the scope id).
  expect(compileScoped(`:global(body) >>> .x { color: red; }`)).toMatch(
    `body [data-v-test] .x { color: red;`,
  )
  expect(
    compileScoped(`:global(body) /deep/ .x { color: red; }`),
  ).toMatch(`body [data-v-test] .x { color: red;`)
  expect(compileScoped(`:global(body)>>> .x { color: red; }`)).toMatch(
    `body [data-v-test] .x { color: red;`,
  )
  // A pseudo-only deep target gets the ancestor form too.
  expect(compileScoped(`:global(body) >>> :hover { color: red; }`)).toMatch(
    `body [data-v-test] :hover { color: red;`,
  )
  // A real anchor before the combinator still takes the scope.
  expect(
    compileScoped(`:global(body) .a >>> .x { color: red; }`),
  ).toMatch(`body .a[data-v-test] .x { color: red;`)
  // The deprecation warning is retained.
  expect(
    `the >>> and /deep/ combinators have been deprecated.`,
  ).toHaveBeenWarned()
  // Controls: :deep() keeps its ancestor synthesis, and a deprecated
  // combinator without :global() is unchanged.
  expect(compileScoped(`:global(body) :deep(.x) { color: red; }`)).toMatch(
    `body [data-v-test] .x { color: red;`,
  )
  expect(compileScoped(`body >>> .x { color: red; }`)).toMatch(
    `body[data-v-test] .x { color: red;`,
  )

  // V2: a pseudo-only compound before a :is()/etc. container holding
  // :deep() is a scope anchor — the id lands on it, not inside the
  // container where it could match out-of-component content.
  expect(
    compileScoped(`:global(body) :hover :is(:deep(.x)) { color: red; }`),
  ).toMatch(`body :hover[data-v-test] :is(.x) { color: red;`)
  expect(
    compileScoped(`:global(body) :focus :is(:deep(.x)) { color: red; }`),
  ).toMatch(`body :focus[data-v-test] :is(.x) { color: red;`)
  // No local anchor before the container: the id still lands inside
  // it (unchanged).
  expect(
    compileScoped(`:global(body) :is(:deep(.child)) { color: red; }`),
  ).toMatch(`body :is([data-v-test] .child) { color: red;`)
  // A mixed :is() is no longer split once the anchor is recorded:
  // the scope sits on the last local compound before the deep
  // boundary and constrains both branches.
  expect(
    compileScoped(`:hover :is(:deep(.x), .plain) .tail { color: red; }`),
  ).toMatch(`:hover[data-v-test] :is(.x, .plain) .tail { color: red;`)
  // A non-deep :is() is untouched: with no deep container following,
  // a pseudo-only compound is not recorded as an anchor.
  expect(compileScoped(`:hover :is(.x) { color: red; }`)).toMatch(
    `:hover :is(.x[data-v-test]) { color: red;`,
  )
  // Trailing pseudo-only compounds keep their long-standing output.
  expect(compileScoped(`.a :hover { color: red; }`)).toMatch(
    `.a[data-v-test] :hover { color: red;`,
  )
  expect(compileScoped(`.foo:after { color: red; }`)).toMatch(
    `.foo[data-v-test]:after { color: red;`,
  )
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