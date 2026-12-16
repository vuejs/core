import { makeCompile } from './_utils'
import {
  compile,
  transformChildren,
  transformElement,
  transformKey,
  transformText,
  transformVBind,
  transformVIf,
  transformVShow,
  transformVSlot,
} from '@vue/compiler-vapor'
import { transformTransition } from '../../src/transforms/transformTransition'
import { BindingTypes, DOMErrorCodes, parserOptions } from '@vue/compiler-dom'

const compileWithElementTransform = makeCompile({
  nodeTransforms: [
    transformText,
    transformVIf,
    transformKey,
    transformElement,
    transformVSlot,
    transformChildren,
    transformTransition,
  ],
  directiveTransforms: {
    bind: transformVBind,
    show: transformVShow,
  },
})

describe('compiler: transition', () => {
  test('basic', () => {
    const { code } = compileWithElementTransform(
      `<Transition><h1 v-show="show">foo</h1></Transition>`,
    )
    expect(code).toMatchSnapshot()
  })

  test('v-show + appear', () => {
    const { code } = compileWithElementTransform(
      `<Transition appear><h1 v-show="show">foo</h1></Transition>`,
    )
    expect(code).toMatchSnapshot()
  })

  test('work with v-if', () => {
    const { code } = compileWithElementTransform(
      `<Transition><h1 v-if="show">foo</h1></Transition>`,
    )

    expect(code).toMatchSnapshot()
  })

  test('work with dynamic keyed children', () => {
    const { code } = compileWithElementTransform(
      `<Transition>
        <h1 :key="key">foo</h1>
      </Transition>`,
    )

    expect(code).toMatchSnapshot()
    expect(code).contains('_createKeyedFragment(() => (_ctx.key)')
  })

  function checkWarning(template: string, shouldWarn = true) {
    const onError = vi.fn()
    compileWithElementTransform(template, { onError })
    if (shouldWarn) {
      expect(onError).toHaveBeenCalled()
      expect(onError.mock.calls).toMatchObject([
        [{ code: DOMErrorCodes.X_TRANSITION_INVALID_CHILDREN }],
      ])
    } else {
      expect(onError).not.toHaveBeenCalled()
    }
  }

  test('warns if multiple children', () => {
    checkWarning(
      `<Transition>
        <h1>foo</h1>
        <h2>bar</h2>
      </Transition>`,
      true,
    )
  })

  test('warns with v-for', () => {
    checkWarning(
      `
      <transition>
        <div v-for="i in items">hey</div>
      </transition>
      `,
      true,
    )
  })

  test('warns with multiple v-if + v-for', () => {
    checkWarning(
      `
      <transition>
        <div v-if="a" v-for="i in items">hey</div>
        <div v-else v-for="i in items">hey</div>
      </transition>
      `,
      true,
    )
  })

  test('warns with template v-if', () => {
    checkWarning(
      `
      <transition>
        <template v-if="ok"></template>
      </transition>
      `,
      true,
    )
  })

  test('does not warn with template v-if containing one child', () => {
    checkWarning(
      `
      <transition>
        <template v-if="ok">
          <div>hey</div>
        </template>
      </transition>
      `,
      false,
    )
  })

  test('warns with template v-if containing multiple children', () => {
    checkWarning(
      `
      <transition>
        <template v-if="ok">
          <div>hey</div>
          <div>there</div>
        </template>
      </transition>
      `,
      true,
    )
  })

  test('warns with template v-if containing v-for', () => {
    checkWarning(
      `
      <transition>
        <template v-if="ok">
          <div v-for="i in items">hey</div>
        </template>
      </transition>
      `,
      true,
    )
  })

  test('warns with multiple templates', () => {
    checkWarning(
      `
      <transition>
        <template v-if="a"></template>
        <template v-else></template>
      </transition>
      `,
      true,
    )
  })

  test('does not warn with multiple templates containing one child each', () => {
    checkWarning(
      `
      <transition>
        <template v-if="a"><div>hey</div></template>
        <template v-else><div>there</div></template>
      </transition>
      `,
      false,
    )
  })

  test('warns if multiple children with v-if', () => {
    checkWarning(
      `
      <transition>
        <div v-if="one">hey</div>
        <div v-if="other">hey</div>
      </transition>
      `,
      true,
    )
  })

  test('does not warn with regular element', () => {
    checkWarning(
      `
      <transition>
        <div>hey</div>
      </transition>
      `,
      false,
    )
  })

  test('does not warn with one single v-if', () => {
    checkWarning(
      `
      <transition>
        <div v-if="a">hey</div>
      </transition>
      `,
      false,
    )
  })

  test('does not warn with v-if v-else-if v-else', () => {
    checkWarning(
      `
      <transition>
        <div v-if="a">hey</div>
        <div v-else-if="b">hey</div>
        <div v-else>hey</div>
      </transition>
      `,
      false,
    )
  })

  test('does not warn with v-if v-else', () => {
    checkWarning(
      `
      <transition>
        <div v-if="a">hey</div>
        <div v-else>hey</div>
      </transition>
      `,
      false,
    )
  })

  test('does not warn with multiple children in v-if branch', () => {
    checkWarning(
      `
      <transition>
        <h1 v-if="condition">
          <span>True</span>
          <span>True</span>
        </h1>
        <h1 v-else>False</h1>
      </transition>
      `,
      false,
    )
  })

  test('inject persisted when child has v-show', () => {
    expect(
      compileWithElementTransform(`
        <Transition>
          <div v-show="ok" />
        </Transition>
    `).code,
    ).toMatchSnapshot()
  })

  test('does not inject persisted when v-if owns a v-show child', () => {
    const { code } = compileWithElementTransform(
      `<Transition><div v-if="show" v-show="true" /></Transition>`,
    )

    expect(code).toContain('_createIf')
    expect(code).toContain('_applyVShow')
    expect(code).not.toContain('persisted')
  })

  // #15372
  test('should drop comment children to match vdom runtime and SSR behavior', () => {
    // vdom runtime filters comment children of Transition/TransitionGroup and
    // SSR omits them (#5351, #11961) - vapor drops them at compile time
    const { code } = compile(
      `<transition>
        <!-- comment -->
        <div>foo</div>
      </transition>`,
      { prefixIdentifiers: true },
    )
    expect(code).not.toContain('comment')
    expect(code).toMatchSnapshot()

    const { code: groupCode } = compile(
      `<transition-group tag="ul">
        <!-- comment -->
        <li key="a">a</li>
        <li key="b">b</li>
      </transition-group>`,
      { prefixIdentifiers: true },
    )
    expect(groupCode).not.toContain('comment')
    expect(groupCode).toMatchSnapshot()
  })

  test('the v-if/else-if/else branches in Transition should ignore comments', () => {
    const { code } = compile(
      `
    <transition>
      <div v-if="a">hey</div>
      <!-- this should be ignored -->
      <div v-else-if="b">hey</div>
      <!-- this should be ignored -->
      <div v-else>
        <p v-if="c"/>
        <!-- this should not be ignored -->
        <p v-else/>
      </div>
    </transition>
    `,
      { prefixIdentifiers: true },
    )
    expect(code).toMatchSnapshot()
    expect(code).not.toContain('this should be ignored')
    expect(code).toContain('this should not be ignored')
  })

  test('child of a non-root transition is a root template', () => {
    const { code } = compileWithElementTransform(
      `<div><Transition><p class="y">z</p></Transition></div>`,
    )
    expect(code).toMatchSnapshot()
    // the child inherits the transition's fallthrough attrs, so its template
    // is a root one (class / style layered, not overwritten)
    expect(code).contains('_template("<p class=y>z", 3)')
  })

  test('child of a transition under a v-for is a root template', () => {
    // a v-for only cuts the chain between a host and its root; the
    // transition's fallthrough reaches its child wherever the transition sits
    const { code } = compile(
      `<div v-for="i in l">
        <Transition>
          <p v-if="ok" class="y">y</p>
          <p v-else class="n">n</p>
        </Transition>
      </div>`,
      { prefixIdentifiers: true },
    )
    expect(code).toMatchSnapshot()
    expect(code).contains('_template("<p class=y>y", 1)')
    expect(code).contains('_template("<p class=n>n", 1)')
  })

  test('TransitionGroup takes the namespace of its wrapper', () => {
    const compileGroup = (
      src: string,
      options?: Parameters<typeof compile>[1],
    ) => compile(src, { prefixIdentifiers: true, ...options }).code
    const group = (tag: string, attrs = '') =>
      `<TransitionGroup ${tag}${attrs}>
        <i v-for="i in l" :key="i"/>
      </TransitionGroup>`
    const hint = '_setTagNs('

    // from where the group sits
    expect(compileGroup(`<svg>${group('tag="g"')}</svg>`)).contains(
      `${hint}{ tag: "g" }, 1)`,
    )
    expect(
      compileGroup(`<svg>${group('tag="g"', ' v-if="ok"')}</svg>`),
    ).contains(`${hint}{ tag: "g" }, 1)`)
    expect(compileGroup(`<svg>${group(':tag="t"')}</svg>`)).contains(
      `${hint}{ tag: () => (_ctx.t) }, 1)`,
    )
    expect(compileGroup(`<math>${group('tag="mrow"')}</math>`)).contains(
      `${hint}{ tag: "mrow" }, 2)`,
    )
    expect(
      compileGroup(
        `<svg><foreignObject>${group('tag="div"')}</foreignObject></svg>`,
      ),
    ).not.contains(hint)
    // the hint rides on the props: none without props of its own
    expect(compileGroup(`<svg>${group('')}</svg>`)).not.contains(hint)

    // from a static tag, for that tag only
    expect(compileGroup(group('tag="g"'))).contains(
      `${hint}{ tag: "g" }, 1, "g")`,
    )
    expect(compileGroup(group('tag="svg"'))).contains(
      `${hint}{ tag: "svg" }, 1, "svg")`,
    )
    expect(compileGroup(group('tag="mrow"'))).contains(
      `${hint}{ tag: "mrow" }, 2, "mrow")`,
    )
    expect(compileGroup(group('tag="ul"'))).not.contains(hint)
    // an html tag as well as an svg one
    expect(compileGroup(group('tag="a"'))).not.contains(hint)
    expect(compileGroup(group(':tag="t"'))).not.contains(hint)
    // a compilation with namespaces of its own: from the position only
    const getNamespace: NonNullable<typeof parserOptions.getNamespace> = (
      tag,
      parent,
      rootNamespace,
    ) => parserOptions.getNamespace!(tag, parent, rootNamespace)
    expect(compileGroup(group('tag="g"'), { getNamespace })).not.contains(hint)
    // the DOM's own, passed along, is not one of its own
    expect(
      compileGroup(group('tag="g"'), {
        getNamespace: parserOptions.getNamespace,
      }),
    ).contains(`${hint}{ tag: "g" }, 1, "g")`)
    expect(
      compileGroup(`<svg>${group('tag="g"')}</svg>`, { getNamespace }),
    ).contains(`${hint}{ tag: "g" }, 1)`)
  })

  test('default compile() injects persisted for v-show child', () => {
    const { code } = compile(`<Transition><div v-show="ok" /></Transition>`, {
      prefixIdentifiers: true,
    })
    expect(code).toContain('persisted: ""')
  })

  test('TransitionGroup emits VaporStaticTransitionGroup only when non-root with static tag and slots', () => {
    const compileGroup = (src: string) =>
      compile(src, { prefixIdentifiers: true }).code

    // non-root static tag / tagless / dynamic non-tag props -> static variant
    expect(
      compileGroup(
        `<div><TransitionGroup tag="ul"><li v-for="i in l" :key="i" /></TransitionGroup></div>`,
      ),
    ).toContain('_VaporStaticTransitionGroup')
    expect(
      compileGroup(
        `<div><TransitionGroup><li v-for="i in l" :key="i" /></TransitionGroup></div>`,
      ),
    ).toContain('_VaporStaticTransitionGroup')
    expect(
      compileGroup(
        `<div><TransitionGroup tag="ul" :name="name"><li v-for="i in l" :key="i" /></TransitionGroup></div>`,
      ),
    ).toContain('_VaporStaticTransitionGroup')
    expect(
      compileGroup(
        `<div><TransitionGroup tag="ul"><template v-if="ok"><li key="a" /></template></TransitionGroup></div>`,
      ),
    ).toContain('_VaporStaticTransitionGroup')
    expect(
      compileGroup(`<div><TransitionGroup v-if="ok" tag="ul" /></div>`),
    ).toContain('_VaporStaticTransitionGroup')
    expect(
      compileGroup(
        `<Transition><slot><div><TransitionGroup tag="ul" /></div></slot></Transition>`,
      ),
    ).toContain('_VaporStaticTransitionGroup')

    // dynamic tag / v-bind spread / dynamic attr / dynamic slot / single root -> full variant
    for (const src of [
      `<div><TransitionGroup :tag="t"><li v-for="i in l" :key="i" /></TransitionGroup></div>`,
      `<div><TransitionGroup v-bind="obj"><li v-for="i in l" :key="i" /></TransitionGroup></div>`,
      `<div><TransitionGroup :[k]="v"><li v-for="i in l" :key="i" /></TransitionGroup></div>`,
      `<div><TransitionGroup tag="ul"><template v-if="ok" #default><li key="a" /></template></TransitionGroup></div>`,
      `<TransitionGroup tag="ul"><li v-for="i in l" :key="i" /></TransitionGroup>`,
      `<Transition><TransitionGroup tag="ul"><li v-for="i in l" :key="i" /></TransitionGroup></Transition>`,
      `<Transition><slot><TransitionGroup tag="ul"><li key="a" /></TransitionGroup></slot></Transition>`,
      `<Transition><slot><TransitionGroup v-if="ok" tag="ul" /></slot></Transition>`,
    ]) {
      const code = compileGroup(src)
      expect(code).toContain('_VaporTransitionGroup')
      expect(code).not.toContain('_VaporStaticTransitionGroup')
    }
  })

  test('uses the static TransitionGroup helper alias when a binding shadows it', () => {
    const { code } = compile(`<div><TransitionGroup tag="ul" /></div>`, {
      mode: 'module',
      bindingMetadata: {
        _VaporStaticTransitionGroup: BindingTypes.SETUP_CONST,
      },
    })
    expect(code).toContain(
      'VaporStaticTransitionGroup as _VaporStaticTransitionGroup1',
    )
    expect(code).toContain('_createComponent(_VaporStaticTransitionGroup1,')
  })

  test('Transition emits VaporDefaultTransition only when non-root without non-default mode', () => {
    const compileTransition = (src: string) =>
      compile(src, { prefixIdentifiers: true }).code

    // non-root default mode (no mode, mode="default", mode="", dynamic non-mode props, v-show) -> default variant
    for (const src of [
      `<div><Transition><div v-if="ok" /></Transition></div>`,
      `<div><transition name="fade"><div v-if="ok" /></transition></div>`,
      `<div><Transition mode="default"><div v-if="ok" /></Transition></div>`,
      `<div><Transition mode=""><div v-if="ok" /></Transition></div>`,
      `<div><Transition :name="name" appear :duration="200" @enter="fn"><div v-if="ok" /></Transition></div>`,
      `<div><Transition><div v-show="ok" /></Transition></div>`,
      `<div><Transition v-if="ok"><span /></Transition></div>`,
      `<div /><Transition><span v-if="ok" /></Transition>`,
      `<Comp><template #default><div><Transition><span v-if="ok" /></Transition></div></template></Comp>`,
    ]) {
      const code = compileTransition(src)
      expect(code).toContain('_VaporDefaultTransition')
      expect(code).not.toContain('_VaporTransition,')
    }
    expect(
      compileTransition(
        `<Transition><slot><div><Transition><span v-if="ok" /></Transition></div></slot></Transition>`,
      ),
    ).toContain('_VaporDefaultTransition')

    // non-default mode / dynamic mode / v-bind spread / dynamic attr / single root / direct slot root -> full variant
    for (const src of [
      `<div><Transition mode="out-in"><div v-if="ok" /><span v-else /></Transition></div>`,
      `<div><Transition mode="in-out"><div v-if="ok" /><span v-else /></Transition></div>`,
      `<div><Transition mode="invalid"><div v-if="ok" /></Transition></div>`,
      `<div><Transition :mode="m"><div v-if="ok" /></Transition></div>`,
      `<div><Transition :mode="'out-in'"><div v-if="ok" /></Transition></div>`,
      `<div><Transition v-bind="obj"><div v-if="ok" /></Transition></div>`,
      `<div><Transition :[k]="v"><div v-if="ok" /></Transition></div>`,
      `<div><Transition v-model:mode="m"><div v-if="ok" /></Transition></div>`,
      `<Transition><div v-if="ok" /></Transition>`,
      `<Transition v-if="ok"><div /></Transition>`,
      `<Comp><Transition><div v-if="ok" /></Transition></Comp>`,
      `<Transition><slot><Transition><div v-if="ok" /></Transition></slot></Transition>`,
      `<Transition><slot><Transition v-if="ok"><div /></Transition></slot></Transition>`,
    ]) {
      const code = compileTransition(src)
      expect(code).toContain('_VaporTransition')
      expect(code).not.toContain('_VaporDefaultTransition')
    }
  })

  test('uses the default Transition helper alias when a binding shadows it', () => {
    const { code } = compile(
      `<div><Transition><div v-if="ok" /></Transition></div>`,
      {
        mode: 'module',
        bindingMetadata: {
          _VaporDefaultTransition: BindingTypes.SETUP_CONST,
        },
      },
    )
    expect(code).toContain('VaporDefaultTransition as _VaporDefaultTransition1')
    expect(code).toContain('_createComponent(_VaporDefaultTransition1,')
  })
})
