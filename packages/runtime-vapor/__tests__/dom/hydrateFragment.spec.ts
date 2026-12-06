import { DynamicFragment, SlotFragment } from '../../src/fragment'
import { DYNAMIC, IF, NATIVE_CHILDREN } from '../../src/fragmentFlags'
import {
  claimAnchor,
  hydrateNode,
  isClaimedAnchor,
  setIsHydratingEnabled,
} from '../../src/dom/hydration'
import {
  hydrateDynamicFragmentAnchor,
  withHydratingSlotBoundary,
} from '../../src/dom/hydrateFragment'

function hydrateWithCursor(cursor: Node, fn: () => void): void {
  setIsHydratingEnabled(true)
  try {
    hydrateNode(cursor, fn)
  } finally {
    setIsHydratingEnabled(false)
  }
}

describe('DynamicFragment flags', () => {
  test('constructor holds the DYNAMIC invariant', () => {
    expect(
      new DynamicFragment(0, undefined, false, false).__vf & DYNAMIC,
    ).toBeTruthy()
    expect(
      new DynamicFragment(IF, undefined, false, false).__vf & IF,
    ).toBeTruthy()
  })
})

describe('hydrateDynamicFragmentAnchor', () => {
  test('empty branch reuses SSR placeholder comment', () => {
    const host = document.createElement('div')
    const placeholder = document.createComment('')
    host.append(placeholder)

    const frag = new DynamicFragment(IF, 'if', false, false)
    hydrateWithCursor(placeholder, () =>
      hydrateDynamicFragmentAnchor(frag, true),
    )

    expect(frag.anchor).toBe(placeholder)
    expect(host.innerHTML).toBe('<!---->')
  })

  test('empty branch against teleport anchor creates before it and keeps it structural', () => {
    const host = document.createElement('div')
    const target = document.createComment('teleport anchor')
    host.append(target)

    const frag = new DynamicFragment(IF, 'if', false, false)
    hydrateWithCursor(target, () => hydrateDynamicFragmentAnchor(frag, true))

    expect(frag.anchor.nextSibling).toBe(target)
    expect(isClaimedAnchor(target)).toBe(true)
    expect(host.innerHTML).toBe('<!--if--><!--teleport anchor-->')
  })

  test('empty branch against non-empty SSR reuses a labeled sibling anchor', () => {
    const host = document.createElement('div')
    const stale = document.createElement('span')
    const anchor = document.createComment('if')
    host.append(stale, anchor)

    const frag = new DynamicFragment(IF, 'if', false, false)
    frag.nodes = stale
    hydrateWithCursor(stale, () => hydrateDynamicFragmentAnchor(frag, true))

    expect(frag.anchor).toBe(anchor)
    expect(frag.nodes).toEqual([])
    expect(host.innerHTML).toBe('<!--if-->')
    expect(`Hydration children mismatch`).toHaveBeenWarned()
  })

  test('empty branch against non-empty SSR without reusable anchor trims the range', () => {
    const host = document.createElement('div')
    const stale = document.createElement('span')
    const footer = document.createElement('footer')
    host.append(stale, footer)

    const frag = new DynamicFragment(IF, 'if', false, false)
    hydrateWithCursor(stale, () => hydrateDynamicFragmentAnchor(frag, true))

    expect(frag.anchor.nextSibling).toBe(footer)
    expect(host.innerHTML).toBe('<!--if--><footer></footer>')
    expect(`Hydration children mismatch`).toHaveBeenWarned()
  })

  test('empty dynamic-component reuses its attached SSR comment block node', () => {
    const host = document.createElement('div')
    const comment = document.createComment('')
    host.append(comment)

    const frag = new DynamicFragment(0, 'dynamic-component', false, false)
    frag.nodes = comment
    hydrateWithCursor(comment, () => hydrateDynamicFragmentAnchor(frag, false))

    expect(frag.anchor).toBe(comment)
    expect(frag.nodes).toEqual([])
    expect(host.innerHTML).toBe('<!---->')
  })

  test('empty fragment with detached comment block node derives range from cursor', () => {
    const host = document.createElement('div')
    const stale = document.createElement('span')
    const footer = document.createElement('footer')
    host.append(stale, footer)

    const frag = new DynamicFragment(IF, 'if', false, false)
    frag.nodes = document.createComment('')
    hydrateWithCursor(stale, () => hydrateDynamicFragmentAnchor(frag, false))

    expect(frag.anchor.nextSibling).toBe(footer)
    expect(frag.nodes).toEqual([])
    expect(host.innerHTML).toBe('<!--if--><footer></footer>')
    expect(`Hydration children mismatch`).toHaveBeenWarned()
  })

  test('empty slot reuses the boundary close anchor', () => {
    const host = document.createElement('div')
    const start = document.createComment('[')
    const end = document.createComment(']')
    host.append(start, end)

    const frag = new SlotFragment()
    hydrateWithCursor(start, () =>
      withHydratingSlotBoundary(() => hydrateDynamicFragmentAnchor(frag, true)),
    )

    expect(frag.anchor).toBe(end)
    expect(host.innerHTML).toBe('<!--[--><!--]-->')
  })

  test('empty slot creates after an already reused boundary close anchor', () => {
    const host = document.createElement('div')
    const start = document.createComment('[')
    const end = claimAnchor(document.createComment(']'))
    const footer = document.createElement('footer')
    host.append(start, end, footer)

    const frag = new SlotFragment()
    hydrateWithCursor(start, () =>
      withHydratingSlotBoundary(() => hydrateDynamicFragmentAnchor(frag, true)),
    )

    expect(frag.anchor).not.toBe(end)
    expect(frag.anchor.previousSibling).toBe(end)
    expect(frag.anchor.nextSibling).toBe(footer)
  })

  test('empty inner v-if at the slot range close creates before it', () => {
    const host = document.createElement('div')
    const start = document.createComment('[')
    const end = document.createComment(']')
    host.append(start, end)

    const frag = new DynamicFragment(IF, 'if', false, false)
    hydrateWithCursor(start, () =>
      withHydratingSlotBoundary(() => hydrateDynamicFragmentAnchor(frag, true)),
    )

    // the close stays the slot's own anchor
    expect(frag.anchor.nextSibling).toBe(end)
    expect(isClaimedAnchor(end)).toBe(false)
    expect(host.innerHTML).toBe('<!--[--><!--if--><!--]-->')
  })

  test('empty fragment creates after an already reused placeholder', () => {
    const host = document.createElement('div')
    const comment = claimAnchor(document.createComment(''))
    const footer = document.createElement('footer')
    host.append(comment, footer)

    const frag = new DynamicFragment(0, 'dynamic-component', false, false)
    frag.nodes = comment
    hydrateWithCursor(comment, () => hydrateDynamicFragmentAnchor(frag, false))

    expect(frag.anchor.previousSibling).toBe(comment)
    expect(frag.anchor.nextSibling).toBe(footer)
    expect(frag.nodes).toEqual([])
  })

  test('native-children fragment adopts its injected seed anchor', () => {
    const host = document.createElement('div')
    const seed = claimAnchor(document.createTextNode(''))
    host.append(seed)

    const frag = new DynamicFragment(NATIVE_CHILDREN, '', false, false)
    hydrateWithCursor(seed, () => hydrateDynamicFragmentAnchor(frag, true))

    expect(frag.anchor).toBe(seed)
    expect(host.childNodes.length).toBe(1)
  })

  test('empty native-children fragment trims the whole container tail', () => {
    const host = document.createElement('div')
    const first = document.createElement('span')
    const second = document.createElement('b')
    host.append(first, second)

    const frag = new DynamicFragment(NATIVE_CHILDREN, '', false, false)
    hydrateWithCursor(first, () => hydrateDynamicFragmentAnchor(frag, true))

    expect(frag.anchor.parentNode).toBe(host)
    expect(host.innerHTML).toBe('<!---->')
    expect(`Hydration children mismatch`).toHaveBeenWarned()
  })

  test('keyed fragment creates from its block boundary', () => {
    const host = document.createElement('div')
    const el = document.createElement('span')
    const footer = document.createElement('footer')
    host.append(el, footer)

    const frag = new DynamicFragment(0, 'keyed', false, false)
    frag.nodes = el
    hydrateWithCursor(el, () => hydrateDynamicFragmentAnchor(frag, false))

    expect(frag.anchor.previousSibling).toBe(el)
    expect(frag.anchor.nextSibling).toBe(footer)
  })

  test('a range whose close is missing does not take the close of a component in it', () => {
    const host = document.createElement('div')
    host.innerHTML = '<!--[--><a></a><!--[$--><b></b><i></i><!--]-->'
    const [open, a, , b, i, componentClose] = Array.from(host.childNodes)

    const frag = new DynamicFragment(IF, 'if', false, false)
    frag.hydrationClaim = { start: open as Comment }
    frag.nodes = [a, [b, i]]
    // the cursor has left the range
    hydrateWithCursor(host, () => hydrateDynamicFragmentAnchor(frag, false))

    expect(frag.anchor).not.toBe(componentClose)
    expect(frag.anchor.previousSibling).toBe(componentClose)
  })
})
