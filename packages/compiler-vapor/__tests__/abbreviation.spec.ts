/**
 * @vitest-environment jsdom
 */

import { NodeTypes } from '@vue/compiler-dom'
import { compile } from '../src'

// parse the way the runtime does (`template.innerHTML`): the template content
// parser accepts any root, while a document body would drop `<td>` and the like
const t = document.createElement('template')

function parseHTML(html: string): string {
  t.innerHTML = html
  return t.innerHTML
}

function getCompiledTemplates(template: string): string[] {
  const { ast } = compile(template)
  return Array.from(ast.template.keys())
}

function checkAbbr(
  template: string,
  abbreviation: string | string[],
  expected: string | string[],
): void {
  const abbreviations = Array.isArray(abbreviation)
    ? abbreviation
    : [abbreviation]
  const expectations = Array.isArray(expected) ? expected : [expected]
  // verify compiler generates the abbreviated templates
  expect(getCompiledTemplates(template)).toEqual(abbreviations)
  // verify browser parses each abbreviation back to expected HTML
  abbreviations.forEach((abbr, i) => {
    expect(parseHTML(abbr)).toBe(expectations[i])
  })
}

test('template abbreviation', () => {
  // basic - last child can omit closing tag
  checkAbbr('<div>hello</div>', '<div>hello', '<div>hello</div>')
  checkAbbr(
    '<div><div>hello</div></div>',
    '<div><div>hello',
    '<div><div>hello</div></div>',
  )

  // non-last child needs closing tag
  checkAbbr(
    '<div><span>foo</span><span></span></div>',
    '<div><span>foo</span><span>',
    '<div><span>foo</span><span></span></div>',
  )
  checkAbbr(
    '<div><hr><div></div></div>',
    '<div><hr><div>',
    '<div><hr><div></div></div>',
  )
  checkAbbr(
    '<div><div></div><hr></div>',
    '<div><div></div><hr>',
    '<div><div></div><hr></div>',
  )

  // multi-root: each root generates its own template
  checkAbbr(
    '<span></span>hello',
    ['<span>', 'hello'],
    ['<span></span>', 'hello'],
  )
})

test('formatting tags', () => {
  // formatting tags on rightmost path can omit closing tag
  checkAbbr('<div><b>bold</b></div>', '<div><b>bold', '<div><b>bold</b></div>')
  checkAbbr(
    '<div><i><b>text</b></i></div>',
    '<div><i><b>text',
    '<div><i><b>text</b></i></div>',
  )

  // formatting tags NOT on rightmost path need closing tag
  checkAbbr(
    '<div><b>bold</b><span></span></div>',
    '<div><b>bold</b><span>',
    '<div><b>bold</b><span></span></div>',
  )
  checkAbbr(
    '<div><b>1</b><b>2</b></div>',
    '<div><b>1</b><b>2',
    '<div><b>1</b><b>2</b></div>',
  )
})

test('same-name nested tags', () => {
  // same-name on rightmost path can omit
  checkAbbr(
    '<div><div>inner</div></div>',
    '<div><div>inner',
    '<div><div>inner</div></div>',
  )

  // same-name NOT on rightmost path needs closing tag
  checkAbbr(
    '<div><div>a</div><div>b</div></div>',
    '<div><div>a</div><div>b',
    '<div><div>a</div><div>b</div></div>',
  )
  checkAbbr(
    '<span><span>1</span><span>2</span></span>',
    '<span><span>1</span><span>2',
    '<span><span>1</span><span>2</span></span>',
  )
})

test('same-name descendant before an ancestor close', () => {
  checkAbbr(
    '<div><div><section><div>x</div></section></div><p>after</p></div>',
    '<div><div><section><div>x</div></div><p>after',
    '<div><div><section><div>x</div></section></div><p>after</p></div>',
  )
})

test('same-name boundary does not cross component templates', () => {
  checkAbbr(
    '<main><div><Comp><div><section><div>x</div></section></div></Comp></div><p>after</p></main>',
    ['<div><section><div>x', '<main><div></div><p>after'],
    [
      '<div><section><div>x</div></section></div>',
      '<main><div></div><p>after</p></main>',
    ],
  )
})

test('same-name boundary does not cross invalid nesting templates', () => {
  checkAbbr(
    '<main><div><p><div>x</div></p></div><section>after</section></main>',
    ['<div>x', '<main><div><p></div><section>after'],
    ['<div>x</div>', '<main><div><p></p></div><section>after</section></main>'],
  )
})

test('void tags', () => {
  // void tags never need closing tags
  checkAbbr('<div><br></div>', '<div><br>', '<div><br></div>')
  checkAbbr('<div><hr></div>', '<div><hr>', '<div><hr></div>')
  checkAbbr('<div><input></div>', '<div><input>', '<div><input></div>')
  checkAbbr('<div><img></div>', '<div><img>', '<div><img></div>')
})

test('deeply nested', () => {
  checkAbbr(
    '<div><div><div><span>deep</span></div></div></div>',
    '<div><div><div><span>deep',
    '<div><div><div><span>deep</span></div></div></div>',
  )
  checkAbbr(
    '<div><div><span>a</span><span>b</span></div></div>',
    '<div><div><span>a</span><span>b',
    '<div><div><span>a</span><span>b</span></div></div>',
  )
})

test('always close tags', () => {
  // button always needs closing tag unless on rightmost path
  checkAbbr(
    '<div><button>click</button></div>',
    '<div><button>click',
    '<div><button>click</button></div>',
  )
  checkAbbr(
    '<div><button>click</button><span>sibling</span></div>',
    '<div><button>click</button><span>sibling',
    '<div><button>click</button><span>sibling</span></div>',
  )

  // select always needs closing tag unless rightmost
  checkAbbr(
    '<div><select></select></div>',
    '<div><select>',
    '<div><select></select></div>',
  )
  checkAbbr(
    '<div><select></select><span>sibling</span></div>',
    '<div><select></select><span>sibling',
    '<div><select></select><span>sibling</span></div>',
  )

  // table always needs closing tag unless rightmost
  checkAbbr(
    '<div><table></table></div>',
    '<div><table>',
    '<div><table></table></div>',
  )
  checkAbbr(
    '<div><table></table><span>sibling</span></div>',
    '<div><table></table><span>sibling',
    '<div><table></table><span>sibling</span></div>',
  )

  // textarea always needs closing tag unless rightmost
  checkAbbr(
    '<div><textarea></textarea></div>',
    '<div><textarea>',
    '<div><textarea></textarea></div>',
  )
  checkAbbr(
    '<div><textarea></textarea><span>sibling</span></div>',
    '<div><textarea></textarea><span>sibling',
    '<div><textarea></textarea><span>sibling</span></div>',
  )

  // native <template> now always goes through createElement path
  // checkAbbr(
  //   '<div><template></template></div>',
  //   '<div><template>',
  //   '<div><template></template></div>',
  // )
  // checkAbbr(
  //   '<div><template></template><span>sibling</span></div>',
  //   '<div><template></template><span>sibling',
  //   '<div><template></template><span>sibling</span></div>',
  // )

  // title always needs closing tag unless rightmost
  checkAbbr(
    '<div><title></title></div>',
    '<div><title>',
    '<div><title></title></div>',
  )
  checkAbbr(
    '<div><title></title><span>sibling</span></div>',
    '<div><title></title><span>sibling',
    '<div><title></title><span>sibling</span></div>',
  )

  // without always-close elements, normal abbreviation should work
  checkAbbr(
    '<div><form><input></form></div>',
    '<div><form><input>',
    '<div><form><input></form></div>',
  )
})

test('inline/block ancestor relationships', () => {
  // Inline element containing block element with sibling after inline
  // The block element must close because inline ancestor needs to close
  checkAbbr(
    '<div><span><div>text</div></span><p>after</p></div>',
    '<div><span><div>text</div></span><p>after',
    '<div><span><div>text</div></span><p>after</p></div>',
  )

  // Same situation but deeper nesting
  checkAbbr(
    '<div><span><p>text</p></span><span>after</span></div>',
    '<div><span><p>text</p></span><span>after',
    '<div><span><p>text</p></span><span>after</span></div>',
  )

  // Inline containing block on rightmost path - can omit
  checkAbbr(
    '<div><span><div>text</div></span></div>',
    '<div><span><div>text',
    '<div><span><div>text</div></span></div>',
  )

  // Normal case - no inline/block issue
  checkAbbr('<div><p>text</p></div>', '<div><p>text', '<div><p>text</p></div>')

  // Sibling after parent but no inline/block issue
  checkAbbr(
    '<div><div><p>text</p></div><span>after</span></div>',
    '<div><div><p>text</div><span>after',
    '<div><div><p>text</p></div><span>after</span></div>',
  )

  // Multi-level inline nesting with block inside
  // Outer span is not rightmost -> Needs close -> Inner block needs close
  checkAbbr(
    '<div><span><b><div>text</div></b></span><p>after</p></div>',
    '<div><span><b><div>text</div></b></span><p>after',
    '<div><span><b><div>text</div></b></span><p>after</p></div>',
  )

  // Mixed nesting: div > span > div > span > div
  // The middle div is inside a span that needs closing (because of outer structure)
  // Both inner divs need closing because they are inside spans that need closing
  checkAbbr(
    '<div><span><div><span><div>text</div></span></div></span><p>after</p></div>',
    '<div><span><div><span><div>text</div></span></div></span><p>after',
    '<div><span><div><span><div>text</div></span></div></span><p>after</p></div>',
  )
})

test('form end tag', () => {
  // `</form>` removes only the form element, so a descendant left open would
  // swallow the form's next sibling
  checkAbbr(
    '<div><form><div>x</div></form><p>y</p></div>',
    '<div><form><div>x</div></form><p>y',
    '<div><form><div>x</div></form><p>y</p></div>',
  )
  checkAbbr(
    '<div><form><div><b>x</b></div></form><p>y</p></div>',
    '<div><form><div><b>x</b></div></form><p>y',
    '<div><form><div><b>x</b></div></form><p>y</p></div>',
  )

  // a form closed by its parent's end tag leaves the form element pointer set,
  // so the next `<form>` start tag is ignored
  checkAbbr(
    '<div><div><form><input></form></div><div><form><input></form></div></div>',
    '<div><div><form><input></form></div><div><form><input>',
    '<div><div><form><input></form></div><div><form><input></form></div></div>',
  )

  // a form on the rightmost path can still omit
  checkAbbr(
    '<div><p>y</p><form><div>x</div></form></div>',
    '<div><p>y</p><form><div>x',
    '<div><p>y</p><form><div>x</div></form></div>',
  )
})

test('foreign scope boundary elements', () => {
  // the end tag of a foreign parent does not close a child in another namespace
  checkAbbr(
    '<svg><foreignObject><div>text</div></foreignObject><rect/></svg>',
    '<svg><foreignObject><div>text</div></foreignObject><rect>',
    '<svg><foreignObject><div>text</div></foreignObject><rect></rect></svg>',
  )
  checkAbbr(
    '<svg><g><foreignObject><div><p>text</p></div></foreignObject></g><rect/></svg>',
    '<svg><g><foreignObject><div><p>text</div></foreignObject></g><rect>',
    '<svg><g><foreignObject><div><p>text</p></div></foreignObject></g><rect></rect></svg>',
  )
  checkAbbr(
    '<math><mi><span>x</span></mi><mo>+</mo></math>',
    '<math><mi><span>x</span></mi><mo>+',
    '<math><mi><span>x</span></mi><mo>+</mo></math>',
  )
  checkAbbr(
    '<svg><g><desc><div>text</div></desc></g><rect/></svg>',
    '<svg><g><desc><div>text</div></desc></g><rect>',
    '<svg><g><desc><div>text</div></desc></g><rect></rect></svg>',
  )
  checkAbbr(
    '<svg><foreignObject><math><mi>x</mi></math></foreignObject><rect/></svg>',
    '<svg><foreignObject><math><mi>x</mi></math></foreignObject><rect>',
    '<svg><foreignObject><math><mi>x</mi></math></foreignObject><rect></rect></svg>',
  )
  // an ancestor's end tag does not close a foreign scope boundary element
  checkAbbr(
    '<div><p><math><mi>x</mi></math></p><p>next</p></div>',
    '<div><p><math><mi>x</mi></p><p>next',
    '<div><p><math><mi>x</mi></math></p><p>next</p></div>',
  )
  checkAbbr(
    '<div><div><svg><foreignObject>text</foreignObject></svg></div><p>next</p></div>',
    '<div><div><svg><foreignObject>text</foreignObject></div><p>next',
    '<div><div><svg><foreignObject>text</foreignObject></svg></div><p>next</p></div>',
  )
  // rightmost path can still omit
  checkAbbr(
    '<svg><foreignObject><div>text</div></foreignObject></svg>',
    '<svg><foreignObject><div>text',
    '<svg><foreignObject><div>text</div></foreignObject></svg>',
  )
  checkAbbr(
    '<p><math><mi>x</mi></math></p>',
    '<p><math><mi>x',
    '<p><math><mi>x</mi></math></p>',
  )
})

test('nested list end tag', () => {
  // `</li>` is ignored while a nested list is still open, so the next item
  // would land in the nested list
  checkAbbr(
    '<ul><li>a<ul><li>b</li></ul></li><li>c</li></ul>',
    '<ul><li>a<ul><li>b</li></ul></li><li>c',
    '<ul><li>a<ul><li>b</li></ul></li><li>c</li></ul>',
  )
  checkAbbr(
    '<ol><li><div>a<ol><li>b</li></ol></div></li><li>c</li></ol>',
    '<ol><li><div>a<ol><li>b</li></ol></li><li>c',
    '<ol><li><div>a<ol><li>b</li></ol></div></li><li>c</li></ol>',
  )

  // a list item on the rightmost path can still omit
  checkAbbr(
    '<ul><li>a</li><li>b<ul><li>c</li></ul></li></ul>',
    '<ul><li>a</li><li>b<ul><li>c',
    '<ul><li>a</li><li>b<ul><li>c</li></ul></li></ul>',
  )
})

test('descendant that closes an open ancestor', () => {
  // the parser ends an open `<p>` in button scope at a block start tag below
  // it, not only at a child one, so that descendant needs a template of its own
  checkAbbr(
    '<p><span><div>x</div></span></p>',
    ['<div>x', '<p><span>'],
    ['<div>x</div>', '<p><span></span></p>'],
  )
  // the split element starts a template of its own: its descendants see no
  // open `<p>` any more and stay with it
  checkAbbr(
    '<p><span><div><section>x</section></div></span></p>',
    ['<div><section>x', '<p><span>'],
    ['<div><section>x</section></div>', '<p><span></span></p>'],
  )
  // `<a>`, `<button>` and `<form>` start tags close an open one too
  checkAbbr(
    '<a href="#a"><div><a href="#b">x</a></div></a>',
    ['<a href=#b>x', '<a href=#a><div>'],
    ['<a href="#b">x</a>', '<a href="#a"><div></div></a>'],
  )
  checkAbbr(
    '<button><span><button>x</button></span></button>',
    ['<button>x', '<button><span>'],
    ['<button>x</button>', '<button><span></span></button>'],
  )
  checkAbbr(
    '<form><div><form>x</form></div></form>',
    ['<form>x', '<form><div>'],
    ['<form>x</form>', '<form><div></div></form>'],
  )
  // the form element pointer knows no scope: a cell does not shield a form
  checkAbbr(
    '<form><table><tbody><tr><td><form>x</form></td></tr></tbody></table></form>',
    ['<form>x', '<form><table><tbody><tr><td>'],
    [
      '<form>x</form>',
      '<form><table><tbody><tr><td></td></tr></tbody></table></form>',
    ],
  )
  // `<li>` and `<dd>`/`<dt>` close an open one through non-special elements
  // (and through `<div>`, which the parser exempts)
  checkAbbr(
    '<ul><li><span><li>x</li></span></li></ul>',
    ['<li>x', '<ul><li><span>'],
    ['<li>x</li>', '<ul><li><span></span></li></ul>'],
  )
  checkAbbr(
    '<ul><li><div><li>x</li></div></li></ul>',
    ['<li>x', '<ul><li><div>'],
    ['<li>x</li>', '<ul><li><div></div></li></ul>'],
  )
  checkAbbr(
    '<dl><dt><div><dd>x</dd></div></dt></dl>',
    ['<dd>x', '<dl><dt><div>'],
    ['<dd>x</dd>', '<dl><dt><div></div></dt></dl>'],
  )
  // `<rt>` implies the end of an open `<rt>`/`<p>` while a `<ruby>` is in scope
  checkAbbr(
    '<ruby><rt>a</rt><rt><rt>x</rt></rt></ruby>',
    ['<rt>x', '<ruby><rt>a</rt><rt>'],
    ['<rt>x</rt>', '<ruby><rt>a</rt><rt></rt></ruby>'],
  )
  checkAbbr(
    '<ruby><p><rp>x</rp></p></ruby>',
    ['<rp>x', '<ruby><p>'],
    ['<rp>x</rp>', '<ruby><p></p></ruby>'],
  )

  // a scope boundary keeps the ancestor open
  checkAbbr(
    '<p><button><div>x</div></button></p>',
    '<p><button><div>x',
    '<p><button><div>x</div></button></p>',
  )
  checkAbbr(
    '<a><table><tbody><tr><td><a>x</a></td></tr></tbody></table></a>',
    '<a><table><tbody><tr><td><a>x',
    '<a><table><tbody><tr><td><a>x</a></td></tr></tbody></table></a>',
  )
  checkAbbr(
    '<button><table><tbody><tr><td><button>x</button></td></tr></tbody></table></button>',
    '<button><table><tbody><tr><td><button>x',
    '<button><table><tbody><tr><td><button>x</button></td></tr></tbody></table></button>',
  )
  // a special element (other than address/div/p) stops the `<li>` search
  checkAbbr(
    '<ul><li><section><li>x</li></section></li></ul>',
    '<ul><li><section><li>x',
    '<ul><li><section><li>x</li></section></li></ul>',
  )
  checkAbbr(
    '<dl><dd><dl><dd>x</dd></dl></dd></dl>',
    '<dl><dd><dl><dd>x',
    '<dl><dd><dl><dd>x</dd></dl></dd></dl>',
  )
  // `<rt>` only ends an element the parser implies the end of
  checkAbbr(
    '<ruby><span><rt>x</rt></span></ruby>',
    '<ruby><span><rt>x',
    '<ruby><span><rt>x</rt></span></ruby>',
  )
  // a block root sits in a template of its own already
  checkAbbr(
    '<p><span><div v-if="x">a</div></span></p>',
    ['<div>a', '<p><span>'],
    ['<div>a</div>', '<p><span></span></p>'],
  )

  // an html integration point is a scope boundary, but neither a formatting
  // marker nor a reset of the form element pointer
  checkAbbr(
    '<p><svg><foreignObject><div>x</div></foreignObject></svg></p>',
    '<p><svg><foreignObject><div>x',
    '<p><svg><foreignObject><div>x</div></foreignObject></svg></p>',
  )
  checkAbbr(
    '<a><svg><foreignObject><a>x</a></foreignObject></svg></a>',
    ['<a>x', '<a><svg><foreignObject>'],
    ['<a>x</a>', '<a><svg><foreignObject></foreignObject></svg></a>'],
  )
  checkAbbr(
    '<form><svg><foreignObject><form>x</form></foreignObject></svg></form>',
    ['<form>x', '<form><svg><foreignObject>'],
    [
      '<form>x</form>',
      '<form><svg><foreignObject></foreignObject></svg></form>',
    ],
  )
})

test('element renamed by a transform after its parent placed it', () => {
  // the parent decides what shares its template before the children's
  // transforms run; the final check sees the tag they left behind
  const { ast } = compile('<div><span>x</span></div>', {
    nodeTransforms: [
      node => {
        if (node.type === NodeTypes.ELEMENT && node.tag === 'span') {
          node.tag = 'td'
        }
      },
    ],
  })
  expect([...ast.template.keys()]).toEqual(['<td>x', '<div>'])
})

test('special element under a parent whose end tag cannot close it', () => {
  // "any other end tag" (legend, audio, rt, ...) walks the open elements and
  // is ignored at a special one, so a special child has to close itself or
  // the next sibling lands inside it
  checkAbbr(
    '<main><legend><div>x</div></legend><p>y</p></main>',
    '<main><legend><div>x</div></legend><p>y',
    '<main><legend><div>x</div></legend><p>y</p></main>',
  )
  checkAbbr(
    '<div><audio><p>a</p></audio><p>b</p></div>',
    '<div><audio><p>a</p></audio><p>b',
    '<div><audio><p>a</p></audio><p>b</p></div>',
  )
  checkAbbr(
    '<ruby><rt><div>x</div></rt><rt>y</rt></ruby>',
    '<ruby><rt><div>x</div></rt><rt>y',
    '<ruby><rt><div>x</div></rt><rt>y</rt></ruby>',
  )
  // an end tag with handling of its own pops its open descendants
  checkAbbr(
    '<main><button><div>x</div></button><p>y</p></main>',
    '<main><button><div>x</button><p>y',
    '<main><button><div>x</div></button><p>y</p></main>',
  )
  checkAbbr(
    '<main><object><div>x</div></object><p>y</p></main>',
    '<main><object><div>x</object><p>y',
    '<main><object><div>x</div></object><p>y</p></main>',
  )
  // a non-special child is closed along the way
  checkAbbr(
    '<main><legend><span>x</span></legend><p>y</p></main>',
    '<main><legend><span>x</legend><p>y',
    '<main><legend><span>x</span></legend><p>y</p></main>',
  )
  // the special child's own end tag pops whatever is still open below it
  checkAbbr(
    '<main><span><div><p>x</p></div></span><i>y</i></main>',
    '<main><span><div><p>x</div></span><i>y',
    '<main><span><div><p>x</p></div></span><i>y</i></main>',
  )
  // the requirement passes through a child that omits its own end tag
  checkAbbr(
    '<main><legend><span><div>x</div></span></legend><p>y</p></main>',
    '<main><legend><span><div>x</div></legend><p>y',
    '<main><legend><span><div>x</div></span></legend><p>y</p></main>',
  )
})

test('html breakout element in foreign content', () => {
  // the parser moves an html element out of an `<svg>`/`<math>` subtree; vdom
  // creates it in the foreign namespace instead, and so does the runtime when
  // the element is created like a custom element
  checkAbbr(
    '<svg><g><div>x</div></g></svg>',
    ['x', '<svg><g>'],
    ['x', '<svg><g></g></svg>'],
  )
  checkAbbr(
    '<math><mrow><div>x</div></mrow></math>',
    ['x', '<math><mrow>'],
    ['x', '<math><mrow></mrow></math>'],
  )
  // an html integration point takes html children as written
  checkAbbr(
    '<svg><foreignObject><div>x</div></foreignObject></svg>',
    '<svg><foreignObject><div>x',
    '<svg><foreignObject><div>x</div></foreignObject></svg>',
  )
})

test('text in a table part', () => {
  // the parser foster-parents text other than whitespace out of a table part,
  // so such text is created (an empty template) and inserted imperatively
  checkAbbr(
    '<table><tbody>foo<tr><td>x</td></tr></tbody></table>',
    ['', '<table><tbody><!><tr><td>x'],
    ['', '<table><tbody><!----><tr><td>x</td></tr></tbody></table>'],
  )
  checkAbbr(
    '<table><tbody><tr><td>x</td></tr>tail</tbody></table>',
    ['', '<table><tbody><tr><td>x</tr>'],
    ['', '<table><tbody><tr><td>x</td></tr></tbody></table>'],
  )
  // whitespace stays where it is
  checkAbbr(
    '<table><tbody><tr><td>x</td></tr> <tr><td>y</td></tr></tbody></table>',
    '<table><tbody><tr><td>x</tr> <tr><td>y',
    '<table><tbody><tr><td>x</td></tr> <tr><td>y</td></tr></tbody></table>',
  )
})

test('standalone templates under transparent wrappers, slots, and blocks', () => {
  // named slot and default slot siblings each start their own template
  checkAbbr(
    '<AppShell><template #header><h1>title</h1><button>toggle</button></template><form><input><button>add</button></form><select></select></AppShell>',
    ['<h1>title', '<button>toggle', '<form><input><button>add', '<select>'],
    [
      '<h1>title</h1>',
      '<button>toggle</button>',
      '<form><input><button>add</button></form>',
      '<select></select>',
    ],
  )

  // multi-child <template v-if> / <template v-else> branches
  checkAbbr(
    '<div><template v-if="ok"><span>a</span></template><template v-else><label>b</label><button>c</button></template></div>',
    ['<span>a', '<label>b', '<button>c', '<div>'],
    ['<span>a</span>', '<label>b</label>', '<button>c</button>', '<div></div>'],
  )

  // v-if / v-for block inside a non-rightmost parent resets template close state
  checkAbbr(
    '<div><div><div v-if="ok"><div>x</div><button>go</button></div><p>after</p></div><span>tail</span></div>',
    ['<div><div>x</div><button>go', '<div><div><!><p>after</div><span>tail'],
    [
      '<div><div>x</div><button>go</button></div>',
      '<div><div><!----><p>after</p></div><span>tail</span></div>',
    ],
  )
  checkAbbr(
    '<div><form><div v-for="item in items"><form><input></form></div><p>after</p></form><span>tail</span></div>',
    ['<div><form><input>', '<div><form><!><p>after</p></form><span>tail'],
    [
      '<div><form><input></form></div>',
      '<div><form><!----><p>after</p></form><span>tail</span></div>',
    ],
  )

  // invalid nesting split-out element starts its own rightmost path
  checkAbbr(
    '<div><p><div><b>a</b></div></p><span>after</span></div>',
    ['<div><b>a', '<div><p></p><span>after'],
    ['<div><b>a</b></div>', '<div><p></p><span>after</span></div>'],
  )

  // createElement-backed native <template> children start their own templates
  checkAbbr(
    '<template><span>a</span><button>b</button></template>',
    ['<span>a', '<button>b'],
    ['<span>a</span>', '<button>b</button>'],
  )
})
