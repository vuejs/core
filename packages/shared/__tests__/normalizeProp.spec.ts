import {
  normalizeClass,
  normalizeProps,
  normalizeStyle,
  parseStringStyle,
  stringifyStyle,
} from '../src'

describe('normalizeClass', () => {
  test('handles undefined correctly', () => {
    expect(normalizeClass(undefined)).toEqual('')
  })

  test('handles string correctly', () => {
    expect(normalizeClass('foo')).toEqual('foo')
  })

  test('handles array correctly', () => {
    expect(normalizeClass(['foo', undefined, true, false, 'bar'])).toEqual(
      'foo bar',
    )
  })

  test('handles string containing spaces correctly', () => {
    expect(normalizeClass('foo1 ')).toEqual('foo1')
    expect(normalizeClass(['foo ', ' baz '])).toEqual('foo baz')
    expect(normalizeClass(['  ', 'foo'])).toEqual('foo')
    expect(normalizeClass({ ' foo ': true, ' bar ': true })).toEqual(
      'foo   bar',
    )
    expect(normalizeClass({ '  ': true, foo: true })).toEqual('foo')
  })

  test('handles empty array correctly', () => {
    expect(normalizeClass([])).toEqual('')
  })

  test('handles nested array correctly', () => {
    expect(normalizeClass(['foo', ['bar'], [['baz']]])).toEqual('foo bar baz')
  })

  test('handles object correctly', () => {
    expect(normalizeClass({ foo: true, bar: false, baz: true })).toEqual(
      'foo baz',
    )
  })

  test('handles empty object correctly', () => {
    expect(normalizeClass({})).toEqual('')
  })

  test('handles arrays and objects correctly', () => {
    expect(
      normalizeClass(['foo', ['bar'], { baz: true }, [{ qux: true }]]),
    ).toEqual('foo bar baz qux')
  })

  test('handles array of objects with falsy values', () => {
    expect(
      normalizeClass([
        { foo: false },
        { bar: 0 },
        { baz: -0 },
        { qux: '' },
        { quux: null },
        { corge: undefined },
        { grault: NaN },
      ]),
    ).toEqual('')
  })

  test('handles array of objects with truthy values', () => {
    expect(
      normalizeClass([
        { foo: true },
        { bar: 'not-empty' },
        { baz: 1 },
        { qux: {} },
        { quux: [] },
      ]),
    ).toEqual('foo bar baz qux quux')
  })

  // #6777
  test('parse multi-line inline style', () => {
    expect(
      parseStringStyle(`border: 1px solid transparent;
    background: linear-gradient(white, white) padding-box,
      repeating-linear-gradient(
        -45deg,
        #ccc 0,
        #ccc 0.5em,
        white 0,
        white 0.75em
      );`),
    ).toMatchInlineSnapshot(`
      {
        "background": "linear-gradient(white, white) padding-box,
            repeating-linear-gradient(
              -45deg,
              #ccc 0,
              #ccc 0.5em,
              white 0,
              white 0.75em
            )",
        "border": "1px solid transparent",
      }
    `)
  })
})

describe('normalizeStyle', () => {
  test.each([
    `"a/*b*/c"`,
    `'a/*b*/c'`,
    String.raw`"a\"/*b*/c"`,
    String.raw`'a\'/*b*/c'`,
    String.raw`"a\\"`,
    String.raw`\/*b*/`,
    '"a\\\n/*b*/c"',
  ])('preserves comment-like text in style values: %s', value => {
    expect(
      normalizeStyle([`--label: ${value}; /* 'ignored' */ color: red`]),
    ).toEqual({ '--label': value, color: 'red' })
  })

  test('removes comments containing quotes and declarations', () => {
    expect(
      normalizeStyle([
        `/* " */ color: /* ' */ red; /* --label: "ignored";\n */ margin: 0`,
      ]),
    ).toEqual({ color: 'red', margin: '0' })
  })

  test('handles string correctly', () => {
    expect(normalizeStyle('foo')).toEqual('foo')
  })

  test('handles array correctly', () => {
    const style: any = normalizeStyle([
      `border: 1px solid transparent;
    background: linear-gradient(white, white) padding-box,
      repeating-linear-gradient(
        -45deg,
        #ccc 0,
        #ccc 0.5em,
        white 0,
        white 0.75em
      );`,
    ])

    expect(style.border).toEqual('1px solid transparent')

    expect(style.background).toEqual(`linear-gradient(white, white) padding-box,
      repeating-linear-gradient(
        -45deg,
        #ccc 0,
        #ccc 0.5em,
        white 0,
        white 0.75em
      )`)
  })

  test('handles object correctly', () => {
    const styleObj = {
      border: '1px solid transparent',
      background: `linear-gradient(white, white) padding-box,
      repeating-linear-gradient(
        -45deg,
        #ccc 0,
        #ccc 0.5em,
        white 0,
        white 0.75em
      )`,
    }
    const style: any = normalizeStyle(styleObj)
    expect(style.border).toEqual(styleObj.border)
    expect(style.background).toEqual(styleObj.background)
  })

  test('handles parseStringStyle edge cases and falsy array entries', () => {
    expect(
      parseStringStyle(
        'color: red; invalid; empty:; background: url(data:image/png;base64,abc); --url: https://example.com',
      ),
    ).toEqual({
      color: 'red',
      background: 'url(data:image/png;base64,abc)',
      '--url': 'https://example.com',
    })
    expect(
      normalizeStyle(['', null, undefined, false, 'color: red', { margin: 0 }]),
    ).toEqual({
      color: 'red',
      margin: 0,
    })
  })

  // #16964
  test('skips empty style values regardless of trailing whitespace', () => {
    expect(parseStringStyle('color:')).toEqual({})
    expect(parseStringStyle('color: ')).toEqual({})
    expect(parseStringStyle('color:\t')).toEqual({})
    expect(parseStringStyle('color:; font-size: 12px')).toEqual({
      'font-size': '12px',
    })
    expect(parseStringStyle('color: ; font-size: 12px')).toEqual({
      'font-size': '12px',
    })
    expect(parseStringStyle('color: /* dropped */ ')).toEqual({})
  })

  test('empty style value does not override an earlier declaration', () => {
    expect(parseStringStyle('color:red;color:')).toEqual({ color: 'red' })
    expect(parseStringStyle('color:red;color: ')).toEqual({ color: 'red' })
    expect(normalizeStyle([{ color: 'red' }, 'color: '])).toEqual({
      color: 'red',
    })
    expect(normalizeStyle([{ color: 'red' }, 'color:'])).toEqual({
      color: 'red',
    })
  })

  test('empty custom property values follow the same whitespace rule', () => {
    // `--mode:` was already skipped because the colon was the last character.
    // `--mode: ` should match that, rather than store an empty value.
    expect(parseStringStyle('--mode:')).toEqual({})
    expect(parseStringStyle('--mode: ')).toEqual({})
    expect(parseStringStyle('--mode: dark; --mode:')).toEqual({
      '--mode': 'dark',
    })
    expect(parseStringStyle('--mode: dark; --mode: ')).toEqual({
      '--mode': 'dark',
    })
    expect(normalizeStyle([{ '--mode': 'dark' }, '--mode: '])).toEqual({
      '--mode': 'dark',
    })
    expect(parseStringStyle('--mode: dark')).toEqual({ '--mode': 'dark' })
    expect(parseStringStyle('--mode: 0')).toEqual({ '--mode': '0' })
  })
})

describe('stringifyStyle', () => {
  test('should return empty string for undefined', () => {
    expect(stringifyStyle(undefined)).toBe('')
    expect(stringifyStyle('')).toBe('')
    expect(stringifyStyle('color: blue;')).toBe('color: blue;')
  })

  test('should return valid CSS string for normalized style object', () => {
    const style = {
      color: 'blue',
      fontSize: '14px',
      backgroundColor: 'white',
      opacity: 0.8,
      margin: 0,
      '--custom-color': 'red',
    }

    expect(stringifyStyle(style)).toBe(
      'color:blue;font-size:14px;background-color:white;opacity:0.8;margin:0;--custom-color:red;',
    )
  })

  test('should ignore non-string or non-number values in style object', () => {
    const style: any = {
      color: 'blue',
      fontSize: '14px',
      lineHeight: true,
      padding: null,
      margin: undefined,
    }

    const expected = 'color:blue;font-size:14px;'
    expect(stringifyStyle(style)).toBe(expected)
  })

  test('should keep the leading dash for vendor-prefixed keys', () => {
    const style = {
      WebkitLineClamp: 2,
      webkitBoxOrient: 'vertical',
      MozAppearance: 'none',
      msTransform: 'none',
      '-webkit-transition': 'none',
      '--webkit-x': 1,
    }

    expect(stringifyStyle(style)).toBe(
      '-webkit-line-clamp:2;-webkit-box-orient:vertical;-moz-appearance:none;-ms-transform:none;-webkit-transition:none;--webkit-x:1;',
    )
  })
})

describe('normalizeProps', () => {
  test('should return null when props is null', () => {
    const props = null
    const result = normalizeProps(props)
    expect(result).toBeNull()
  })

  test('should normalize class prop when it is an array', () => {
    const props = {
      class: ['class1', 'class2'],
    }
    const result = normalizeProps(props)
    expect(result).toEqual({
      class: 'class1 class2',
    })
  })

  test('should normalize class prop when it is an object', () => {
    const props = {
      class: {
        class1: true,
        class2: false,
        class3: true,
      },
    }
    const result = normalizeProps(props)
    expect(result).toEqual({
      class: 'class1 class3',
    })
  })

  test('should normalize style prop', () => {
    const props = {
      style: ['color: blue', 'font-size: 14px'],
    }
    const result = normalizeProps(props)
    expect(result).toEqual({
      style: {
        color: 'blue',
        'font-size': '14px',
      },
    })
  })
})
