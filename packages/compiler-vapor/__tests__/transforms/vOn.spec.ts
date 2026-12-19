import { BindingTypes, ErrorCodes, NodeTypes } from '@vue/compiler-dom'
import {
  IRNodeTypes,
  transformChildren,
  transformElement,
  transformVOn,
} from '../../src'
import { makeCompile } from './_utils'

const compileWithVOn = makeCompile({
  nodeTransforms: [transformElement, transformChildren],
  directiveTransforms: {
    on: transformVOn,
  },
})

describe('v-on', () => {
  test('simple expression', () => {
    const { code, ir, helpers } = compileWithVOn(
      `<div @click="handleClick"></div>`,
      {
        bindingMetadata: {
          handleClick: BindingTypes.SETUP_CONST,
        },
      },
    )

    expect(code).matchSnapshot()
    expect(helpers).not.contains('delegate')
    expect(ir.block.effect).toEqual([])
    expect(ir.block.operation).toMatchObject([
      {
        type: IRNodeTypes.SET_EVENT,
        element: 0,
        key: {
          type: NodeTypes.SIMPLE_EXPRESSION,
          content: 'click',
          isStatic: true,
        },
        value: {
          type: NodeTypes.SIMPLE_EXPRESSION,
          content: 'handleClick',
          isStatic: false,
        },
        modifiers: { keys: [], nonKeys: [], options: [] },
        keyOverride: undefined,
        delegate: false,
      },
    ])
  })

  test('event modifier', () => {
    const { code } = compileWithVOn(
      `<a @click.stop="handleEvent"></a>
        <form @submit.prevent="handleEvent"></form>
        <a @click.stop.prevent="handleEvent"></a>
        <div @click.self="handleEvent"></div>
        <div @click.capture="handleEvent"></div>
        <a @click.once="handleEvent"></a>
        <div @scroll.passive="handleEvent"></div>
        <input @click.right="handleEvent" />
        <input @click.left="handleEvent" />
        <input @click.middle="handleEvent" />
        <input @click.enter.right="handleEvent" />
        <input @keyup.enter="handleEvent" />
        <input @keyup.tab="handleEvent" />
        <input @keyup.delete="handleEvent" />
        <input @keyup.esc="handleEvent" />
        <input @keyup.space="handleEvent" />
        <input @keyup.up="handleEvent" />
        <input @keyup.down="handleEvent" />
        <input @keyup.left="handleEvent" />
        <input @keyup.middle="submit" />
        <input @keyup.middle.self="submit" />
        <input @keyup.self.enter="handleEvent" />`,
      {
        bindingMetadata: {
          handleEvent: BindingTypes.SETUP_CONST,
        },
      },
    )
    expect(code).matchSnapshot()
  })

  test('dynamic arg', () => {
    const { code, ir, helpers } = compileWithVOn(
      `<div v-on:[event]="handler"/>`,
    )

    expect(helpers).contains('onBinding')
    expect(helpers).contains('renderEffect')
    expect(ir.block.operation).toMatchObject([])

    expect(ir.block.effect[0].operations[0]).toMatchObject({
      type: IRNodeTypes.SET_EVENT,
      element: 0,
      key: {
        type: NodeTypes.SIMPLE_EXPRESSION,
        content: 'event',
        isStatic: false,
      },
      value: {
        type: NodeTypes.SIMPLE_EXPRESSION,
        content: 'handler',
        isStatic: false,
      },
    })

    expect(code).matchSnapshot()
    expect(code).contains(`const _on_event = e => _ctx.handler(e)`)
    expect(code).contains(`_onBinding(n0, _ctx.event, _on_event)`)
  })

  test('dynamic arg with prefixing', () => {
    const { code } = compileWithVOn(`<div v-on:[event]="handler"/>`, {
      prefixIdentifiers: true,
    })

    expect(code).matchSnapshot()
  })

  test('dynamic arg with event options', () => {
    const { code, helpers } = compileWithVOn(
      `<div v-on:[event].capture.once="handler"/>`,
      {
        prefixIdentifiers: true,
      },
    )

    expect(helpers).contains('onBinding')
    expect(code).matchSnapshot()
    expect(code).contains(`const _on_event = e => _ctx.handler(e)`)
    expect(code).contains(`_onBinding(n0, _ctx.event, _on_event, {`)
    expect(code).contains('capture: true')
    expect(code).contains('once: true')
    expect(code).not.contains('effect: true')
  })

  test('dynamic arg with complex exp prefixing', () => {
    const { ir, code, helpers } = compileWithVOn(
      `<div v-on:[event(foo)]="handler"/>`,
      {
        prefixIdentifiers: true,
      },
    )

    expect(helpers).contains('onBinding')
    expect(helpers).contains('renderEffect')
    expect(ir.block.operation).toMatchObject([])

    expect(ir.block.effect[0].operations[0]).toMatchObject({
      type: IRNodeTypes.SET_EVENT,
      element: 0,
      key: {
        type: NodeTypes.SIMPLE_EXPRESSION,
        content: 'event(foo)',
        isStatic: false,
      },
      value: {
        type: NodeTypes.SIMPLE_EXPRESSION,
        content: 'handler',
        isStatic: false,
      },
    })

    expect(code).matchSnapshot()
  })

  test('should wrap as function if expression is inline statement', () => {
    const { code, ir, helpers } = compileWithVOn(`<div @click="i++"/>`)

    expect(code).matchSnapshot()
    expect(helpers).not.contains('delegate')
    expect(ir.block.effect).toEqual([])
    expect(ir.block.operation).toMatchObject([
      {
        type: IRNodeTypes.SET_EVENT,
        element: 0,
        value: {
          type: NodeTypes.SIMPLE_EXPRESSION,
          content: 'i++',
          isStatic: false,
        },
        delegate: false,
      },
    ])
    expect(code).contains(`_on(n0, "click", () => (_ctx.i++))`)
  })

  test('should wrap in unref if identifier is setup-maybe-ref w/ inline: true', () => {
    const { code, helpers } = compileWithVOn(
      `<div @click="x=y"/><div @click="x++"/><div @click="{ x } = y"/>`,
      {
        mode: 'module',
        inline: true,
        bindingMetadata: {
          x: BindingTypes.SETUP_MAYBE_REF,
          y: BindingTypes.SETUP_MAYBE_REF,
        },
      },
    )
    expect(code).matchSnapshot()
    expect(helpers).contains('unref')
    expect(code).contains(`_on(n0, "click", () => (x.value=_unref(y)))`)
    expect(code).contains(`_on(n1, "click", () => (x.value++))`)
    expect(code).contains(
      `_on(n2, "click", () => ({ x: x.value } = _unref(y)))`,
    )
  })

  test('should handle setup-let assignment w/ inline: true', () => {
    const { code, helpers } = compileWithVOn(
      `<div @click="x=y"/><div @click="x++"/><div @click="{ x } = y"/>`,
      {
        mode: 'module',
        inline: true,
        bindingMetadata: {
          x: BindingTypes.SETUP_LET,
          y: BindingTypes.SETUP_MAYBE_REF,
        },
      },
    )

    expect(code).matchSnapshot()
    expect(helpers).contains('isRef')
    expect(helpers).contains('unref')
    expect(code).contains(
      `_on(n0, "click", () => (_isRef(x) ? x.value = _unref(y) : x=_unref(y)))`,
    )
    expect(code).contains(
      `_on(n1, "click", () => (_isRef(x) ? x.value++ : x++))`,
    )
    expect(code).contains(`_on(n2, "click", () => ({ x } = _unref(y)))`)
  })

  test('should handle multiple inline statement', () => {
    const { ir, code } = compileWithVOn(`<div @click="foo();bar()"/>`)

    expect(code).matchSnapshot()
    expect(ir.block.operation).toMatchObject([
      {
        type: IRNodeTypes.SET_EVENT,
        value: { content: 'foo();bar()' },
      },
    ])
    // should wrap with `{` for multiple statements
    // in this case the return value is discarded and the behavior is
    // consistent with 2.x
    expect(code).contains(`_on(n0, "click", () => {_ctx.foo();_ctx.bar()})`)
  })

  test('should handle multi-line statement', () => {
    const { code, ir } = compileWithVOn(`<div @click="\nfoo();\nbar()\n"/>`)

    expect(code).matchSnapshot()
    expect(ir.block.operation).toMatchObject([
      {
        type: IRNodeTypes.SET_EVENT,
        value: { content: '\nfoo();\nbar()\n' },
      },
    ])
    // should wrap with `{` for multiple statements
    // in this case the return value is discarded and the behavior is
    // consistent with 2.x
    expect(code).contains(
      `_on(n0, "click", () => {\n_ctx.foo();\n_ctx.bar()\n})`,
    )
  })

  test('inline statement w/ prefixIdentifiers: true', () => {
    const { code, ir } = compileWithVOn(`<div @click="foo($event)"/>`, {
      prefixIdentifiers: true,
    })

    expect(code).matchSnapshot()
    expect(ir.block.operation).toMatchObject([
      {
        type: IRNodeTypes.SET_EVENT,
        value: { content: 'foo($event)' },
      },
    ])
    // should NOT prefix $event
    expect(code).contains(`_on(n0, "click", $event => (_ctx.foo($event)))`)
  })

  test('multiple inline statements w/ prefixIdentifiers: true', () => {
    const { ir, code } = compileWithVOn(`<div @click="foo($event);bar()"/>`, {
      prefixIdentifiers: true,
    })

    expect(code).matchSnapshot()
    expect(ir.block.operation).toMatchObject([
      {
        type: IRNodeTypes.SET_EVENT,
        value: { content: 'foo($event);bar()' },
      },
    ])
    // should NOT prefix $event
    expect(code).contains(
      `_on(n0, "click", $event => {_ctx.foo($event);_ctx.bar()})`,
    )
  })

  test('should NOT wrap as function if expression is already function expression', () => {
    const { code, ir } = compileWithVOn(`<div @click="$event => foo($event)"/>`)

    expect(code).matchSnapshot()
    expect(ir.block.operation).toMatchObject([
      {
        type: IRNodeTypes.SET_EVENT,
        value: { content: '$event => foo($event)' },
      },
    ])
    expect(code).contains(`_on(n0, "click", $event => _ctx.foo($event))`)
  })

  test('should NOT wrap as function if expression is already function expression (with Typescript)', () => {
    const { ir, code } = compileWithVOn(
      `<div @click="(e: any): any => foo(e)"/>`,
      { expressionPlugins: ['typescript'] },
    )

    expect(code).matchSnapshot()
    expect(ir.block.operation).toMatchObject([
      {
        type: IRNodeTypes.SET_EVENT,
        value: { content: '(e: any): any => foo(e)' },
      },
    ])
    expect(code).contains(`_on(n0, "click", (e: any): any => _ctx.foo(e))`)
  })

  test('should NOT wrap as function if expression is already function expression (with newlines)', () => {
    const { ir, code } = compileWithVOn(
      `<div @click.delegate="
      $event => {
        foo($event)
      }
    "/>`,
    )

    expect(code).matchSnapshot()
    expect(ir.block.operation).toMatchObject([
      {
        type: IRNodeTypes.SET_EVENT,
        value: {
          content: `
      $event => {
        foo($event)
      }
    `,
        },
      },
    ])
  })

  test('should NOT add a prefix to $event if the expression is a function expression', () => {
    const { ir, code } = compileWithVOn(
      `<div @click="$event => {i++;foo($event)}"></div>`,
      {
        prefixIdentifiers: true,
      },
    )

    expect(ir.block.operation[0]).toMatchObject({
      type: IRNodeTypes.SET_EVENT,
      value: { content: '$event => {i++;foo($event)}' },
    })

    expect(code).matchSnapshot()
  })

  test('should NOT wrap as function if expression is complex member expression', () => {
    const { ir, code } = compileWithVOn(`<div @click="a['b' + c]"/>`)
    expect(ir.block.operation).toMatchObject([
      {
        type: IRNodeTypes.SET_EVENT,
        value: { content: `a['b' + c]` },
      },
    ])

    expect(code).matchSnapshot()
  })

  test('complex member expression w/ prefixIdentifiers: true', () => {
    const { ir, code } = compileWithVOn(`<div @click="a['b' + c]"/>`)
    expect(ir.block.operation).toMatchObject([
      {
        type: IRNodeTypes.SET_EVENT,
        value: { content: `a['b' + c]` },
      },
    ])

    expect(code).matchSnapshot()
    expect(code).contains(`_on(n0, "click", e => _ctx.a['b' + _ctx.c](e))`)
  })

  test('function expression w/ prefixIdentifiers: true', () => {
    const { code, ir } = compileWithVOn(`<div @click="e => foo(e)"/>`, {
      prefixIdentifiers: true,
    })

    expect(code).matchSnapshot()
    expect(ir.block.operation).toMatchObject([
      {
        type: IRNodeTypes.SET_EVENT,
        value: { content: `e => foo(e)` },
      },
    ])
    expect(code).contains(`_on(n0, "click", e => _ctx.foo(e))`)
  })

  test('should error if no expression AND no modifier', () => {
    const onError = vi.fn()
    compileWithVOn(`<div v-on:click />`, { onError })
    expect(onError.mock.calls[0][0]).toMatchObject({
      code: ErrorCodes.X_V_ON_NO_EXPRESSION,
      loc: {
        start: {
          line: 1,
          column: 6,
        },
        end: {
          line: 1,
          column: 16,
        },
      },
    })
  })

  test('should NOT error if no expression but has modifier', () => {
    const onError = vi.fn()
    compileWithVOn(`<div v-on:click.prevent />`, { onError })
    expect(onError).not.toHaveBeenCalled()
  })

  test('should support multiple modifiers and event options w/ prefixIdentifiers: true', () => {
    const { code, ir, helpers } = compileWithVOn(
      `<div @click.stop.prevent.capture.once="test"/>`,
      {
        prefixIdentifiers: true,
      },
    )

    expect(code).matchSnapshot()
    expect(helpers).contains('on')
    expect(ir.block.operation).toMatchObject([
      {
        type: IRNodeTypes.SET_EVENT,
        value: {
          type: NodeTypes.SIMPLE_EXPRESSION,
          content: 'test',
          isStatic: false,
        },
        modifiers: {
          keys: [],
          nonKeys: ['stop', 'prevent'],
          options: ['capture', 'once'],
        },
        keyOverride: undefined,
        delegate: false,
      },
    ])
    expect(code).contains(
      `_on(n0, "click", _withModifiers(e => _ctx.test(e), ["stop","prevent"]), {
    capture: true,
    once: true
  })`,
    )
  })

  test('should support multiple events and modifiers options w/ prefixIdentifiers: true', () => {
    const { code, ir } = compileWithVOn(
      `<div @click.stop="test" @keyup.enter="test" />`,
      {
        prefixIdentifiers: true,
      },
    )

    expect(ir.block.operation).toMatchObject([
      {
        type: IRNodeTypes.SET_EVENT,
        key: {
          type: NodeTypes.SIMPLE_EXPRESSION,
          content: 'click',
          isStatic: true,
        },
        value: {
          type: NodeTypes.SIMPLE_EXPRESSION,
          content: 'test',
          isStatic: false,
        },
        modifiers: {
          keys: [],
          nonKeys: ['stop'],
          options: [],
        },
        delegate: false,
      },
      {
        type: IRNodeTypes.SET_EVENT,
        key: {
          type: NodeTypes.SIMPLE_EXPRESSION,
          content: 'keyup',
          isStatic: true,
        },
        value: {
          type: NodeTypes.SIMPLE_EXPRESSION,
          content: 'test',
          isStatic: false,
        },
        modifiers: {
          keys: ['enter'],
          nonKeys: [],
          options: [],
        },
        delegate: false,
      },
    ])

    expect(code).matchSnapshot()
    expect(code).contains(
      `_on(n0, "click", _withModifiers(e => _ctx.test(e), ["stop"]))
  _on(n0, "keyup", _withKeys(e => _ctx.test(e), ["enter"]))`,
    )
  })

  test('should wrap keys guard for keyboard events or dynamic events', () => {
    const { code, ir } = compileWithVOn(
      `<div @keydown.stop.capture.ctrl.a="test"/>`,
      {
        prefixIdentifiers: true,
      },
    )

    expect(ir.block.operation).toMatchObject([
      {
        type: IRNodeTypes.SET_EVENT,
        element: 0,
        key: {
          type: NodeTypes.SIMPLE_EXPRESSION,
          content: 'keydown',
          isStatic: true,
        },
        value: {
          type: NodeTypes.SIMPLE_EXPRESSION,
          content: 'test',
          isStatic: false,
        },
        modifiers: {
          keys: ['a'],
          nonKeys: ['stop', 'ctrl'],
          options: ['capture'],
        },
      },
    ])

    expect(code).matchSnapshot()
  })

  test('should not wrap keys guard if no key modifier is present', () => {
    const { code, ir } = compileWithVOn(`<div @keyup.exact="test"/>`, {
      prefixIdentifiers: true,
    })
    expect(ir.block.operation).toMatchObject([
      {
        type: IRNodeTypes.SET_EVENT,
        modifiers: { nonKeys: ['exact'] },
      },
    ])

    expect(code).matchSnapshot()
  })

  test('should wrap keys guard for static key event w/ left/right modifiers', () => {
    const { code, ir } = compileWithVOn(`<div @keyup.left="test"/>`, {
      prefixIdentifiers: true,
    })

    expect(ir.block.operation).toMatchObject([
      {
        type: IRNodeTypes.SET_EVENT,
        modifiers: {
          keys: ['left'],
          nonKeys: [],
          options: [],
        },
      },
    ])

    expect(code).matchSnapshot()
  })

  test('should wrap both for dynamic key event w/ left/right modifiers', () => {
    const { code, ir } = compileWithVOn(`<div @[e].left="test"/>`, {
      prefixIdentifiers: true,
    })

    expect(ir.block.effect[0].operations).toMatchObject([
      {
        type: IRNodeTypes.SET_EVENT,
        key: {
          type: NodeTypes.SIMPLE_EXPRESSION,
          content: 'e',
          isStatic: false,
        },
        modifiers: {
          keys: ['left'],
          nonKeys: ['left'],
          options: [],
        },
      },
    ])

    expect(code).matchSnapshot()
  })

  test('should transform click.right', () => {
    const { code, ir } = compileWithVOn(`<div @click.right="test"/>`)
    expect(ir.block.operation).toMatchObject([
      {
        type: IRNodeTypes.SET_EVENT,
        key: {
          type: NodeTypes.SIMPLE_EXPRESSION,
          content: 'contextmenu',
          isStatic: true,
        },
        modifiers: { nonKeys: ['right'] },
        keyOverride: undefined,
      },
    ])

    expect(code).matchSnapshot()
    expect(code).contains('"contextmenu"')

    // dynamic
    const { code: code2, ir: ir2 } = compileWithVOn(
      `<div @[event].right="test"/>`,
    )
    expect(ir2.block.effect[0].operations).toMatchObject([
      {
        type: IRNodeTypes.SET_EVENT,
        key: {
          type: NodeTypes.SIMPLE_EXPRESSION,
          content: 'event',
          isStatic: false,
        },
        modifiers: { nonKeys: ['right'] },
        keyOverride: ['click', 'contextmenu'],
      },
    ])

    expect(code2).matchSnapshot()
    expect(code2).contains(
      '(_ctx.event) === "click" ? "contextmenu" : (_ctx.event)',
    )
  })

  test('should transform click.middle', () => {
    const { code, ir } = compileWithVOn(`<div @click.middle="test"/>`)
    expect(ir.block.operation).toMatchObject([
      {
        type: IRNodeTypes.SET_EVENT,
        key: {
          type: NodeTypes.SIMPLE_EXPRESSION,
          content: 'mouseup',
          isStatic: true,
        },
        modifiers: { nonKeys: ['middle'] },
        keyOverride: undefined,
      },
    ])

    expect(code).matchSnapshot()
    expect(code).contains('"mouseup"')

    // dynamic
    const { code: code2, ir: ir2 } = compileWithVOn(
      `<div @[event].middle="test"/>`,
    )

    expect(ir2.block.effect[0].operations).toMatchObject([
      {
        type: IRNodeTypes.SET_EVENT,
        key: {
          type: NodeTypes.SIMPLE_EXPRESSION,
          content: 'event',
          isStatic: false,
        },
        modifiers: { nonKeys: ['middle'] },
        keyOverride: ['click', 'mouseup'],
      },
    ])

    expect(code2).matchSnapshot()
    expect(code2).contains(
      '(_ctx.event) === "click" ? "mouseup" : (_ctx.event)',
    )
  })

  test('should prioritize right over middle for click event normalization', () => {
    const { code, ir } = compileWithVOn(
      `<div @click.middle.right="test"/><div @click.right.middle="test"/>`,
    )
    expect(ir.block.operation).toMatchObject([
      {
        type: IRNodeTypes.SET_EVENT,
        key: {
          type: NodeTypes.SIMPLE_EXPRESSION,
          content: 'contextmenu',
          isStatic: true,
        },
        modifiers: { nonKeys: ['middle', 'right'] },
        keyOverride: undefined,
      },
      {
        type: IRNodeTypes.SET_EVENT,
        key: {
          type: NodeTypes.SIMPLE_EXPRESSION,
          content: 'contextmenu',
          isStatic: true,
        },
        modifiers: { nonKeys: ['right', 'middle'] },
        keyOverride: undefined,
      },
    ])
    expect(code).toContain('_on(n0, "contextmenu"')
    expect(code).not.toContain('"mouseup"')

    const { code: code2, ir: ir2 } = compileWithVOn(
      `<div @[event].middle.right="test"/><div @[event].right.middle="test"/>`,
    )
    expect(ir2.block.effect.map(effect => effect.operations[0])).toMatchObject([
      {
        type: IRNodeTypes.SET_EVENT,
        key: {
          type: NodeTypes.SIMPLE_EXPRESSION,
          content: 'event',
          isStatic: false,
        },
        modifiers: { nonKeys: ['middle', 'right'] },
        keyOverride: ['click', 'contextmenu'],
      },
      {
        type: IRNodeTypes.SET_EVENT,
        key: {
          type: NodeTypes.SIMPLE_EXPRESSION,
          content: 'event',
          isStatic: false,
        },
        modifiers: { nonKeys: ['right', 'middle'] },
        keyOverride: ['click', 'contextmenu'],
      },
    ])
    expect(code2).toContain('=== "click" ? "contextmenu"')
    expect(code2).not.toContain('"mouseup"')
  })

  test('should not prefix member expression', () => {
    const { code } = compileWithVOn(`<div @click="foo.bar"/>`, {
      prefixIdentifiers: true,
    })

    expect(code).matchSnapshot()
    expect(code).contains(`_on(n0, "click", e => _ctx.foo.bar(e))`)
  })

  test('should use direct event listener by default', () => {
    const { code, ir, helpers } = compileWithVOn(`<div @click="test"/>`)

    expect(helpers).not.contains('delegate')
    expect(helpers).not.contains('delegateEvents')
    expect(code).contains('_on(n0, "click", e => _ctx.test(e))')
    expect(ir.block.operation).toMatchObject([
      {
        type: IRNodeTypes.SET_EVENT,
        delegate: false,
      },
    ])
  })

  test('should delegate event with .delegate modifier', () => {
    const { code, ir, helpers } = compileWithVOn(
      `<input @keyup.delegate="test"/>`,
    )

    expect(helpers).contains('delegateEvents')
    expect(helpers).contains('getEventOwner')
    expect(code).contains('_delegateEvents("keyup")')
    expect(code).contains('n0.$evtkeyup = e => _ctx.test(e)')
    expect(code).contains('n0.$evti = _evtOwner')
    expect(code).not.contains('withKeys')
    expect(ir.block.operation).toMatchObject([
      {
        type: IRNodeTypes.SET_EVENT,
        modifiers: { keys: [], nonKeys: [], options: [] },
        delegate: true,
      },
    ])
  })

  test('should share one event owner across simple delegated events', () => {
    const { code } = compileWithVOn(
      `<button @click.delegate="save" /><input @keyup.delegate="search" />`,
    )

    expect(code.match(/_getEventOwner\(\)/g)).toHaveLength(1)
    expect(code).contains('const _evtOwner = _getEventOwner()')
    expect(code).contains('n0.$evti = _evtOwner')
    expect(code).contains('n1.$evti = _evtOwner')
  })

  test('should warn and use a direct listener for unsupported delegated events', () => {
    const onWarn = vi.fn()
    const { code, ir, helpers } = compileWithVOn(
      `<div @scroll.delegate="test"/>`,
      { onWarn },
    )

    expect(onWarn).toHaveBeenCalledOnce()
    expect(onWarn.mock.calls[0][0].message).toContain(
      `.delegate modifier is not supported on the "scroll" event`,
    )
    expect(onWarn.mock.calls[0][0].loc.source).toBe('delegate')
    expect(helpers).not.contains('delegateEvents')
    expect(code).contains('_on(n0, "scroll", e => _ctx.test(e))')
    expect(ir.block.operation).toMatchObject([{ delegate: false }])
  })

  test('should warn and use a direct listener for dynamic delegated events', () => {
    const onWarn = vi.fn()
    const { code, ir, helpers } = compileWithVOn(
      `<div @[event].delegate="test"/>`,
      { onWarn },
    )

    expect(onWarn).toHaveBeenCalledOnce()
    expect(onWarn.mock.calls[0][0].message).toContain(
      `.delegate modifier requires a static event name`,
    )
    expect(onWarn.mock.calls[0][0].loc.source).toBe('delegate')
    expect(helpers).not.contains('delegateEvents')
    expect(code).contains('const _on_event = e => _ctx.test(e)')
    expect(code).contains('_onBinding(n0, _ctx.event, _on_event)')
    expect(ir.block.effect[0].operations).toMatchObject([{ delegate: false }])
  })

  test('should preserve direct fallback for ineligible delegated events', () => {
    const { code, ir, helpers } = compileWithVOn(
      `<div @click.delegate.capture="test"/><div @click.delegate.stop="test"/>`,
    )

    expect(helpers).not.contains('delegateEvents')
    expect(code).contains('_on(n0, "click", e => _ctx.test(e), {')
    expect(code).contains('capture: true')
    expect(code).contains(
      '_on(n1, "click", _withModifiers(e => _ctx.test(e), ["stop"]))',
    )
    expect(ir.block.operation).toMatchObject([
      { delegate: false },
      { delegate: false },
    ])
  })

  test('should let runtime event helpers create invokers', () => {
    const { code } = compileWithVOn(
      `<div @click.stop="test" /><div @click.delegate.foo="a" @click.delegate.bar="b" />`,
      {
        prefixIdentifiers: true,
      },
    )

    expect(code).contains(
      '_on(n0, "click", _withModifiers(e => _ctx.test(e), ["stop"]))',
    )
    expect(code).contains('_delegate(n1, "click", e => _ctx.a(e))')
    expect(code).contains('_delegate(n1, "click", e => _ctx.b(e))')
    expect(code).not.contains('_createInvoker')
  })

  test('should hide direct event invokers in modifier guards once', () => {
    const { code } = compileWithVOn(
      `<input @keyup.delegate.self.enter="test" />`,
      {
        prefixIdentifiers: true,
      },
    )

    expect(code).contains(
      'n0.$evtkeyup = _withKeys(_withModifiers(e => _ctx.test(e), ["self"]), ["enter"])',
    )
    expect(code).not.contains('_createInvoker(_withKeys')
    expect(code).not.contains('_withKeys(_createInvoker')
    expect(code).not.contains('_withModifiers(_createInvoker')
  })

  test('should avoid alias collisions between vapor and runtime guard helpers', () => {
    const { code } = compileWithVOn(
      `<input @keyup.delegate.enter="foo" /><input @[event].enter="bar" />`,
      {
        prefixIdentifiers: true,
      },
    )

    expect(code).contains('withVaporKeys as _withKeys')
    expect(code).contains('withKeys as _withKeys1')
    expect(code).contains(
      'n0.$evtkeyup = _withKeys(e => _ctx.foo(e), ["enter"])',
    )
    expect(code).contains(
      'const _on_event = _withKeys1(e => _ctx.bar(e), ["enter"])',
    )
    expect(code).contains('_onBinding(n1, _ctx.event, _on_event)')
  })

  test('should not delegate .stop when have multiple events of same name', () => {
    const { code, helpers } = compileWithVOn(
      `<div @click.delegate="test" @click.stop="test" />`,
    )
    expect(helpers).not.contains('delegate')
    expect(helpers).not.contains('delegateEvents')
    expect(code).toMatchSnapshot()
    expect(code).contains('_on(n0, "click", e => _ctx.test(e))')
    expect(code).contains(
      '_on(n0, "click", _withModifiers(e => _ctx.test(e), ["stop"]))',
    )
  })

  test('should not delegate normalized static event when sibling uses .stop', () => {
    const { code, helpers } = compileWithVOn(
      `<div @click.right.delegate="test" @contextmenu.stop="test" />`,
    )

    expect(helpers).not.contains('delegate')
    expect(helpers).not.contains('delegateEvents')
    expect(code).toMatchSnapshot()
    expect(code).contains(
      '_on(n0, "contextmenu", _withModifiers(e => _ctx.test(e), ["right"]))',
    )
    expect(code).contains(
      '_on(n0, "contextmenu", _withModifiers(e => _ctx.test(e), ["stop"]))',
    )
  })

  test('expression with type', () => {
    const { code } = compileWithVOn(
      `<div @click="foo[handleClick] as any"></div>`,
      {
        bindingMetadata: {
          handleClick: BindingTypes.SETUP_CONST,
        },
      },
    )
    expect(code).matchSnapshot()
    expect(code).include(
      '_on(n0, "click", e => (_ctx.foo[$setup.handleClick] as any)(e))',
    )
  })

  test('component event with special characters', () => {
    const { code } = compileWithVOn(
      `<Foo @update:model="() => {}" @update-model="() => {}" />`,
    )

    expect(code).matchSnapshot()
    expect(code).contains('const _on_update_model = () => {}')
    expect(code).contains('const _on_update_model1 = () => {}')
    expect(code).contains('"onUpdate:model": () => _on_update_model')
    expect(code).contains('onUpdateModel: () => _on_update_model1')
  })

  test('component event should camelize kebab-case', () => {
    const { code } = compileWithVOn(`<Comp @name-click="handleClick" />`)
    expect(code).matchSnapshot()
    expect(code).contains('onNameClick: () => _ctx.handleClick')
  })

  test('should warn and ignore .delegate on component events', () => {
    const onWarn = vi.fn()
    const { code, helpers } = compileWithVOn(
      `<Comp @click.delegate="handleClick" />`,
      { onWarn },
    )

    expect(onWarn).toHaveBeenCalledOnce()
    expect(onWarn.mock.calls[0][0].message).toContain(
      `.delegate modifier is only supported on native DOM elements`,
    )
    expect(onWarn.mock.calls[0][0].loc.source).toBe('delegate')
    expect(helpers).not.contains('delegateEvents')
    expect(code).not.contains('withKeys')
    expect(code).contains('onClick: () => _ctx.handleClick')
  })

  // #10754
  test('await in right side of setup let assignment (inline mode)', () => {
    const { code } = compileWithVOn(
      `<div @click="async () => { x = await bar() }"/>`,
      {
        inline: true,
        bindingMetadata: {
          x: BindingTypes.SETUP_LET,
          bar: BindingTypes.SETUP_CONST,
        },
      },
    )
    expect(code).contains(
      `async () => { _isRef(x) ? x.value = await bar() : x = await bar() }`,
    )
  })

  test.each([
    ['e => x = e', 'e => _isRef(x) ? x.value = e : x = e'],
    ['e => x += e', 'e => _isRef(x) ? x.value += e : x += e'],
    [
      '({ a }, [b]) => x = a + b',
      '({ a }, [b]) => _isRef(x) ? x.value = a + b : x = a + b',
    ],
    [
      '() => { let a = 1; x = a }',
      '() => { let a = 1; _isRef(x) ? x.value = a : x = a }',
    ],
    ['a => () => x = a', 'a => () => _isRef(x) ? x.value = a : x = a'],
    // shadowing a setup binding
    ['y => x = y', 'y => _isRef(x) ? x.value = y : x = y'],
    // a function on the right side has locals of its own
    [
      'a => x = b => a + b + y',
      'a => _isRef(x) ? x.value = b => a + b + _unref(y) : x = b => a + b + _unref(y)',
    ],
    // out of the scope again
    [
      '() => { (a => x = a); x = a }',
      '() => { (a => _isRef(x) ? x.value = a : x = a); _isRef(x) ? x.value = __props.a : x = __props.a }',
    ],
  ])(
    'locals in the right side of setup let assignment: %s',
    (handler, expected) => {
      const { code } = compileWithVOn(`<div @click="${handler}"/>`, {
        inline: true,
        bindingMetadata: {
          x: BindingTypes.SETUP_LET,
          y: BindingTypes.SETUP_MAYBE_REF,
        },
      })
      expect(code).contains(`_on(n0, "click", ${expected})`)
    },
  )

  test('dynamic arg bound to a constant', () => {
    const { code } = compileWithVOn(`<div @[event]="handler"/>`, {
      inline: true,
      bindingMetadata: {
        event: BindingTypes.LITERAL_CONST,
        handler: BindingTypes.SETUP_CONST,
      },
    })
    expect(code).contains('_on(n0, event, handler)')
    expect(code).not.contains('_onBinding')
  })
})
