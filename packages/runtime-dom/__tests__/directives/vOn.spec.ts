import { patchEvent } from '../../src/modules/events'
import { withKeys, withModifiers } from '@vue/runtime-dom'

function triggerEvent(
  target: Element,
  event: string,
  process?: (e: any) => any,
) {
  const e = new Event(event, {
    bubbles: true,
    cancelable: true,
  })
  if (event === 'click') {
    ;(e as any).button = 0
  }
  if (process) process(e)
  target.dispatchEvent(e)
  return e
}

describe('runtime-dom: v-on directive', () => {
  test('it should support "stop" and "prevent"', () => {
    const parent = document.createElement('div')
    const child = document.createElement('input')
    parent.appendChild(child)
    const childNextValue = withModifiers(vi.fn(), ['prevent', 'stop'])
    patchEvent(child, 'onClick', null, childNextValue, null)
    const parentNextValue = vi.fn()
    patchEvent(parent, 'onClick', null, parentNextValue, null)
    expect(triggerEvent(child, 'click').defaultPrevented).toBe(true)
    expect(parentNextValue).not.toBeCalled()
  })

  test('it should support "self"', () => {
    const parent = document.createElement('div')
    const child = document.createElement('input')
    parent.appendChild(child)
    const fn = vi.fn()
    const handler = withModifiers(fn, ['self'])
    patchEvent(parent, 'onClick', null, handler, null)
    triggerEvent(child, 'click')
    expect(fn).not.toBeCalled()
  })

  test('it should support key modifiers and system modifiers', () => {
    const keyNames = ['ctrl', 'shift', 'meta', 'alt'] as const

    keyNames.forEach(keyName => {
      const el = document.createElement('div')
      const fn = vi.fn()
      // <div @keyup[keyName].esc="test"/>
      const nextValue = withKeys(withModifiers(fn, [keyName]), [
        'esc',
        'arrow-left',
      ])
      patchEvent(el, 'onKeyup', null, nextValue, null)

      triggerEvent(el, 'keyup', e => (e.key = 'a'))
      expect(fn).not.toBeCalled()

      triggerEvent(el, 'keyup', e => {
        e[`${keyName}Key`] = false
        e.key = 'esc'
      })
      expect(fn).not.toBeCalled()

      triggerEvent(el, 'keyup', e => {
        e[`${keyName}Key`] = true
        e.key = 'Escape'
      })
      expect(fn).toBeCalledTimes(1)

      triggerEvent(el, 'keyup', e => {
        e[`${keyName}Key`] = true
        e.key = 'ArrowLeft'
      })
      expect(fn).toBeCalledTimes(2)
    })
  })

  test('it should support "exact" modifier', () => {
    const el = document.createElement('div')
    // Case 1: <div @keyup.exact="test"/>
    const fn1 = vi.fn()
    const next1 = withModifiers(fn1, ['exact'])
    patchEvent(el, 'onKeyup', null, next1, null)
    triggerEvent(el, 'keyup')
    expect(fn1.mock.calls.length).toBe(1)
    triggerEvent(el, 'keyup', e => (e.ctrlKey = true))
    expect(fn1.mock.calls.length).toBe(1)
    // Case 2: <div @keyup.ctrl.a.exact="test"/>
    const fn2 = vi.fn()
    const next2 = withKeys(withModifiers(fn2, ['ctrl', 'exact']), ['a'])
    patchEvent(el, 'onKeyup', null, next2, null)
    triggerEvent(el, 'keyup', e => (e.key = 'a'))
    expect(fn2).not.toBeCalled()
    triggerEvent(el, 'keyup', e => {
      e.key = 'a'
      e.ctrlKey = true
    })
    expect(fn2.mock.calls.length).toBe(1)
    triggerEvent(el, 'keyup', e => {
      // should not trigger if has other system modifiers
      e.key = 'a'
      e.ctrlKey = true
      e.altKey = true
    })
    expect(fn2.mock.calls.length).toBe(1)
  })

  it('should support mouse modifiers', () => {
    const buttons = ['left', 'middle', 'right'] as const
    const buttonCodes = { left: 0, middle: 1, right: 2 }
    buttons.forEach(button => {
      const el = document.createElement('div')
      const fn = vi.fn()
      const handler = withModifiers(fn, [button])
      patchEvent(el, 'onMousedown', null, handler, null)
      buttons
        .filter(b => b !== button)
        .forEach(button => {
          triggerEvent(el, 'mousedown', e => (e.button = buttonCodes[button]))
        })
      expect(fn).not.toBeCalled()
      triggerEvent(el, 'mousedown', e => (e.button = buttonCodes[button]))
      expect(fn).toBeCalled()
    })
  })

  // #16182
  it('should support left/right modifiers on mouse events with dynamic event names', () => {
    const cases = [
      { modifier: 'left', button: 0, otherButton: 2, key: 'ArrowLeft' },
      { modifier: 'right', button: 2, otherButton: 0, key: 'ArrowRight' },
    ] as const

    cases.forEach(({ modifier, button, otherButton, key }) => {
      const el = document.createElement('button')
      const fn = vi.fn()
      // <button @[evt].left="fn"/> gets both wrappers
      const handler = withKeys(withModifiers(fn, [modifier]), [modifier])
      patchEvent(el, 'onMousedown', null, handler, null)
      patchEvent(el, 'onKeydown', null, handler, null)

      triggerEvent(el, 'mousedown', e => (e.button = otherButton))
      expect(fn).not.toBeCalled()

      triggerEvent(el, 'mousedown', e => (e.button = button))
      expect(fn).toBeCalledTimes(1)

      triggerEvent(el, 'keydown', e => (e.key = key))
      expect(fn).toBeCalledTimes(2)

      triggerEvent(el, 'keydown', e => (e.key = 'a'))
      expect(fn).toBeCalledTimes(2)
    })
  })

  it('should ignore keyboard events without a key with left/right modifiers', () => {
    const el = document.createElement('input')
    const fn = vi.fn()
    // <input @keydown.left="fn"/>
    patchEvent(el, 'onKeydown', null, withKeys(fn, ['left']), null)
    patchEvent(el, 'onKeyup', null, withKeys(fn, ['right']), null)

    // e.g. dispatched by browser autofill
    el.dispatchEvent(new Event('keydown'))
    el.dispatchEvent(new Event('keyup'))
    expect(fn).not.toBeCalled()

    el.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft' }))
    el.dispatchEvent(new KeyboardEvent('keyup', { key: 'ArrowRight' }))
    expect(fn).toBeCalledTimes(2)
  })

  it('should handle multiple arguments when using modifiers', () => {
    const el = document.createElement('div')
    const fn = vi.fn()
    const handler = withModifiers(fn, ['ctrl'])
    const event = triggerEvent(el, 'click', e => (e.ctrlKey = true))
    handler(event, 'value', true)
    expect(fn).toBeCalledWith(event, 'value', true)
  })

  it('withKeys cache wrapped listener separately for different modifiers', () => {
    const el1 = document.createElement('button')
    const el2 = document.createElement('button')
    const fn = vi.fn()
    const handler1 = withKeys(fn, ['a'])
    const handler2 = withKeys(fn, ['b'])
    expect(handler1 === handler2).toBe(false)
    expect(withKeys(fn, ['a'])).toBe(handler1)
    patchEvent(el1, 'onKeyup', null, handler1, null)
    patchEvent(el2, 'onKeyup', null, handler2, null)
    triggerEvent(el1, 'keyup', e => (e.key = 'a'))
    triggerEvent(el2, 'keyup', e => (e.key = 'b'))
    expect(fn).toBeCalledTimes(2)
  })

  it('withModifiers cache wrapped listener separately for different modifiers', () => {
    const el1 = document.createElement('button')
    const el2 = document.createElement('button')
    const fn = vi.fn()
    const handler1 = withModifiers(fn, ['ctrl'])
    const handler2 = withModifiers(fn, ['shift'])
    expect(handler1 === handler2).toBe(false)
    patchEvent(el1, 'onClick', null, handler1, null)
    patchEvent(el2, 'onClick', null, handler2, null)
    triggerEvent(el1, 'click', e => (e.ctrlKey = true))
    triggerEvent(el2, 'click', e => (e.shiftKey = true))
    expect(fn).toBeCalledTimes(2)
  })

  it('withModifiers should handle null or undefined handler', () => {
    expect(() => {
      const handler1 = withModifiers(null as any, ['ctrl'])
      expect(handler1).toBe(null)
    }).not.toThrow()

    expect(() => {
      const handler2 = withModifiers(undefined as any, ['shift'])
      expect(handler2).toBe(undefined)
    }).not.toThrow()
  })

  it('should support mixed mouse and key modifiers on dynamic event names', () => {
    const el = document.createElement('button')
    const fn = vi.fn()
    // <button @[evt].left.enter="fn"/>
    const handler = withKeys(withModifiers(fn, ['left']), ['left', 'enter'])
    patchEvent(el, 'onMousedown', null, handler, null)
    patchEvent(el, 'onKeydown', null, handler, null)

    el.dispatchEvent(new MouseEvent('mousedown', { button: 2 }))
    expect(fn).not.toBeCalled()

    el.dispatchEvent(new MouseEvent('mousedown', { button: 0 }))
    expect(fn).toBeCalledTimes(1)

    el.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft' }))
    expect(fn).toBeCalledTimes(2)

    el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }))
    expect(fn).toBeCalledTimes(3)

    el.dispatchEvent(new KeyboardEvent('keydown', { key: 'a' }))
    expect(fn).toBeCalledTimes(3)
  })

  it('should reject mouse events with only key modifiers on dynamic event names', () => {
    const el = document.createElement('button')
    const fn = vi.fn()
    // <button @[evt].enter="fn"/>
    const handler = withKeys(fn, ['enter'])
    patchEvent(el, 'onClick', null, handler, null)
    patchEvent(el, 'onKeydown', null, handler, null)

    el.dispatchEvent(new MouseEvent('click'))
    el.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft' }))
    expect(fn).not.toBeCalled()

    el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }))
    expect(fn).toBeCalledTimes(1)
  })
})
