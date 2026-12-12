import { DynamicFragment, SlotFragment } from '../../src/fragment'
import { DYNAMIC } from '../../src/fragmentFlags'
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
  })
})

describe('hydrateDynamicFragmentAnchor', () => {
  test('empty branch reuses SSR placeholder comment', () => {
    const host = document.createElement('div')
    const placeholder = document.createComment('')
    host.append(placeholder)

    const frag = new DynamicFragment(0, 'if', false, false)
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

    const frag = new DynamicFragment(0, 'if', false, false)
    hydrateWithCursor(target, () => hydrateDynamicFragmentAnchor(frag, true))

    expect(frag.anchor.nextSibling).toBe(target)
    expect(isClaimedAnchor(target)).toBe(true)
    expect(host.innerHTML).toBe('<!--if--><!--teleport anchor-->')
  })

  test('empty branch against non-empty SSR trims the range', () => {
    const host = document.createElement('div')
    const stale = document.createElement('span')
    const footer = document.createElement('footer')
    host.append(stale, footer)

    const frag = new DynamicFragment(0, 'if', false, false)
    hydrateWithCursor(stale, () => hydrateDynamicFragmentAnchor(frag, true))

    expect(frag.anchor.nextSibling).toBe(footer)
    expect(host.innerHTML).toBe('<!--if--><footer></footer>')
    expect(`Hydration children mismatch`).toHaveBeenWarned()
  })

  test('empty fragment with detached comment block node derives range from cursor', () => {
    const host = document.createElement('div')
    const stale = document.createElement('span')
    const footer = document.createElement('footer')
    host.append(stale, footer)

    const frag = new DynamicFragment(0, 'if', false, false)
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

    const frag = new DynamicFragment(0, 'if', false, false)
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
    hydrateWithCursor(comment, () => hydrateDynamicFragmentAnchor(frag, true))

    expect(frag.anchor.previousSibling).toBe(comment)
    expect(frag.anchor.nextSibling).toBe(footer)
    expect(frag.nodes).toEqual([])
  })

  test('non-empty keyed fragment leaves anchor lazy during hydration and materializes on update', () => {
    const host = document.createElement('div')
    const el = document.createElement('span')
    const footer = document.createElement('footer')
    host.append(el, footer)

    let frag!: DynamicFragment
    hydrateWithCursor(el, () => {
      frag = new DynamicFragment(0, 'keyed', false, false)
      frag.current = 'keyed'
      frag.nodes = el
      hydrateDynamicFragmentAnchor(frag, false)
    })

    expect(frag.anchor).toBeUndefined()
    expect(host.innerHTML).toBe('<span></span><footer></footer>')

    setIsHydratingEnabled(true)
    try {
      frag.update(undefined, 'empty')
    } finally {
      setIsHydratingEnabled(false)
    }
    expect(frag.anchor.nextSibling).toBe(footer)
    expect(host.innerHTML).toBe('<!--keyed--><footer></footer>')
  })

  test('a range whose close is missing does not take the close of a component in it', () => {
    const host = document.createElement('div')
    host.innerHTML = '<!--[--><a></a><!--[$--><b></b><i></i><!--]-->'
    const [open, a, , b, i, componentClose] = Array.from(host.childNodes)

    let frag!: DynamicFragment
    // the cursor has left the range
    hydrateWithCursor(host, () => {
      frag = new DynamicFragment(0, 'if', false, false)
      frag.hydrationStart = open as Comment
      frag.nodes = [a, [b, i]]
      hydrateDynamicFragmentAnchor(frag, false)
    })

    expect(frag.anchor).not.toBe(componentClose)
    expect(frag.anchor).toBeUndefined()
  })

  test('nested non-empty dynamic fragments avoid quadratic traversal', () => {
    const host = document.createElement('div')
    const leaf = document.createElement('span')
    host.append(leaf)

    const depth = 40
    let childNodesReads = 0
    let prev: DynamicFragment | Node = leaf

    hydrateWithCursor(leaf, () => {
      for (let i = 0; i < depth; i++) {
        const frag = new DynamicFragment(0, 'if', false, false)
        frag.nodes = prev
        hydrateDynamicFragmentAnchor(frag, false)
        expect(frag.anchor).toBeUndefined()
        if (i === 0) {
          const innerNodes = frag.nodes
          Object.defineProperty(frag, 'nodes', {
            get() {
              childNodesReads++
              return innerNodes
            },
          })
        }
        prev = frag
      }
    })

    // Enclosing fragments check the HYDRATED_ATTACHED bit in O(1) without
    // descending into inner fragment `.nodes`.
    expect(childNodesReads).toBe(0)
  })
})
