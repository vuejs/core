import { SourceMapConsumer, SourceMapGenerator } from 'source-map-js'
import type { RawSourceMap } from '@vue/compiler-core'
import { generateSourceMap, mapLines, mergeSourceMaps } from '../src/sourceMap'

function collectMappings(map: RawSourceMap) {
  const consumer = new SourceMapConsumer(map)
  const list: Array<{
    generatedLine: number
    generatedColumn: number
    originalLine: number | null
    originalColumn: number | null
    source: string | null
    name: string | null
  }> = []
  consumer.eachMapping(m => {
    list.push({
      generatedLine: m.generatedLine,
      generatedColumn: m.generatedColumn,
      originalLine: m.originalLine,
      originalColumn: m.originalColumn,
      source: m.source,
      name: m.name,
    })
  })
  return list
}

describe('sourceMap', () => {
  test('generateSourceMap handles offsets, CRLF, empty/comment lines, and Unicode whitespace', () => {
    const cases: Parameters<typeof generateSourceMap>[] = [
      ['a.vue', '<script>\nfoo\n</script>', '\nfoo\n', '', 0, 0],
      ['a\\b.vue', 'src', '  ab cd\n\n  ef', 'root\\dir', 3, 2],
      ['a.vue', '', '', '', 0, 0],
      ['a.vue', 'x', '//\n//  \n  \n\t', '', 5, 0],
      [
        'crlf.vue',
        'a\r\nb\r\nc',
        'const x = 1\r\n\r\n  return x\r\n',
        '',
        2,
        0,
      ],
      ['unicode.vue', 's', '\u00a0foo\u3000bar\t\tbaz', '', 1, 4],
      ['long.vue', 's', `  ${'a'.repeat(80)} b ${'c'.repeat(65)}`, '', 0, 2],
    ]
    for (const [
      filename,
      source,
      generated,
      sourceRoot,
      lineOffset,
      columnOffset,
    ] of cases) {
      const ref = new SourceMapGenerator({
        file: filename.replace(/\\/g, '/'),
        sourceRoot: sourceRoot.replace(/\\/g, '/'),
      }) as any
      ref.setSourceContent(filename, source)
      ref._sources.add(filename)
      generated.split(/\r?\n/g).forEach((line, index) => {
        if (!/^(?:\/\/)?\s*$/.test(line)) {
          for (let i = 0; i < line.length; i++) {
            if (!/\s/.test(line[i])) {
              ref._mappings.add({
                originalLine: index + 1 + lineOffset,
                originalColumn: i + columnOffset,
                generatedLine: index + 1,
                generatedColumn: i,
                source: filename,
                name: null,
              })
            }
          }
        }
      })
      expect(
        generateSourceMap(
          filename,
          source,
          generated,
          sourceRoot,
          lineOffset,
          columnOffset,
        ),
      ).toStrictEqual(ref.toJSON())
    }
  })

  test('mergeSourceMaps merges multiline maps, dot-segment sourceRoot, names, and skips unmapped segments', () => {
    const scriptMap: RawSourceMap = {
      version: 3 as unknown as string,
      file: 'Comp.vue',
      sourceRoot: '/root/nested/..',
      sources: ['./script.ts'],
      sourcesContent: ['const a = 1\nconst b = 2'],
      names: ['foo'],
      mappings: 'A,CAAA,CAACA;AACA,IAAM',
    }
    const templateMap: RawSourceMap = {
      version: 3 as unknown as string,
      sources: ['template.html'],
      sourcesContent: ['<div></div>'],
      names: ['bar'],
      mappings: 'EACA,CAACA;AAAA',
    }

    const actual = mergeSourceMaps(scriptMap, templateMap, 1)
    expect(actual.sources).toStrictEqual(['/root/script.ts', 'template.html'])
    expect(actual.sourcesContent).toStrictEqual([
      'const a = 1\nconst b = 2',
      '<div></div>',
    ])
    expect(actual.sourceRoot).toBe('/root/nested/..')
    expect(actual.file).toBe('Comp.vue')

    const ref = new SourceMapGenerator() as any
    for (const [map, offset] of [
      [scriptMap, 0],
      [templateMap, 1],
    ] as const) {
      const c = new SourceMapConsumer(map)
      c.eachMapping(m => {
        if (m.originalLine == null) return
        ref.addMapping({
          generated: {
            line: m.generatedLine + offset,
            column: m.generatedColumn,
          },
          original: { line: m.originalLine, column: m.originalColumn! },
          source: m.source,
          name: m.name,
        })
      })
    }
    ref._sourceRoot = scriptMap.sourceRoot
    expect(collectMappings(actual)).toStrictEqual(collectMappings(ref.toJSON()))

    const singleScript = generateSourceMap(
      'Comp.vue',
      'a\nb\nc\nd\ne',
      'const a = 1\nconst b = 2\n\n\nreturn a',
      '',
      1,
      0,
    )
    const singleTemplate = generateSourceMap(
      'Comp.vue',
      'a\nb\nc\nd\ne',
      '<div>{{ a }}</div>\n<span>{{ b }}</span>',
      '',
      3,
      2,
    )
    const mergedSingle = mergeSourceMaps(singleScript, singleTemplate, 2)
    const consumer = new SourceMapConsumer(mergedSingle)
    expect(consumer.originalPositionFor({ line: 1, column: 0 })).toMatchObject({
      line: 2,
      column: 0,
      source: 'Comp.vue',
    })
    expect(consumer.originalPositionFor({ line: 3, column: 0 })).toMatchObject({
      line: 4,
      column: 2,
      source: 'Comp.vue',
    })
    expect(consumer.originalPositionFor({ line: 5, column: 0 })).toMatchObject({
      line: 6,
      column: 0,
      source: 'Comp.vue',
    })
  })

  test('mapLines maps multiline positions and picks the first segment on duplicate columns', () => {
    const old = new SourceMapGenerator({ file: 'Comp.vue' }) as any
    old.addMapping({
      generated: { line: 1, column: 0 },
      original: { line: 1, column: 0 },
      source: 'Comp.vue',
    })
    old.addMapping({
      generated: { line: 1, column: 0 },
      original: { line: 2, column: 0 },
      source: 'Comp.vue',
    })
    old.addMapping({
      generated: { line: 2, column: 2 },
      original: { line: 5, column: 2 },
      source: 'Comp.vue',
    })
    old.setSourceContent('Comp.vue', 'a\nb\nc\nd\ne')
    const next = new SourceMapGenerator() as any
    next.addMapping({
      generated: { line: 1, column: 0 },
      original: { line: 1, column: 0 },
      source: 'template.html',
    })
    next.addMapping({
      generated: { line: 2, column: 4 },
      original: { line: 2, column: 6 },
      source: 'template.html',
    })

    const consumer = new SourceMapConsumer(
      mapLines(
        {
          ...old.toJSON(),
          mappings: 'AACA,AADA;EAIE',
        },
        next.toJSON(),
      ),
    )
    expect(consumer.originalPositionFor({ line: 1, column: 0 })).toMatchObject({
      line: 1,
      column: 0,
      source: 'Comp.vue',
    })
    expect(consumer.originalPositionFor({ line: 2, column: 4 })).toMatchObject({
      line: 5,
      column: 6,
      source: 'Comp.vue',
    })

    const unmappedDup = new SourceMapConsumer(
      mapLines(
        {
          version: 3 as unknown as string,
          sources: ['Comp.vue'],
          names: ['foo'],
          mappings: 'AAAA,A;AAAA,AAAAA',
        },
        {
          version: 3 as unknown as string,
          sources: ['template.html'],
          names: [],
          mappings: 'AAAA;AACA',
        },
      ),
    )
    expect(
      unmappedDup.originalPositionFor({ line: 1, column: 0 }),
    ).toMatchObject({
      line: 1,
      column: 0,
      source: 'Comp.vue',
      name: null,
    })
    expect(
      unmappedDup.originalPositionFor({ line: 2, column: 0 }),
    ).toMatchObject({
      line: 1,
      column: 0,
      source: 'Comp.vue',
      name: 'foo',
    })

    const protoRel = mapLines(
      {
        version: 3 as unknown as string,
        sources: ['//cdn.example/a/../Comp.vue'],
        names: [],
        mappings: 'AAAA',
      },
      {
        version: 3 as unknown as string,
        sources: ['template.html'],
        names: [],
        mappings: 'AAAA',
      },
    )
    expect(protoRel.sources).toStrictEqual(['//cdn.example/Comp.vue'])

    const absUnderRoot = mapLines(
      {
        version: 3 as unknown as string,
        sourceRoot: '/workspace/src/.',
        sources: ['/workspace/src/Comp.vue', '/other/Comp.vue'],
        names: [],
        mappings: 'AAAA',
      },
      {
        version: 3 as unknown as string,
        sources: ['template.html'],
        names: [],
        mappings: 'AAAA',
      },
    )
    expect(absUnderRoot.sources).toStrictEqual([
      '/workspace/src/Comp.vue',
      '/workspace/src/other/Comp.vue',
    ])

    for (const root of ['.', './', 'src/..']) {
      const dotRoot = mapLines(
        {
          version: 3 as unknown as string,
          sourceRoot: root,
          sources: ['Comp.vue'],
          names: [],
          mappings: 'AAAA',
        },
        {
          version: 3 as unknown as string,
          sources: ['template.html'],
          names: [],
          mappings: 'AAAA',
        },
      )
      expect(dotRoot.sources).toStrictEqual(['Comp.vue'])
    }

    const assertMapLinesMatchesRef = (
      oldMap: RawSourceMap,
      newMap: RawSourceMap,
    ) => {
      const oldConsumer = new SourceMapConsumer(oldMap)
      const newConsumer = new SourceMapConsumer(newMap)
      const ref = new SourceMapGenerator() as any
      newConsumer.eachMapping(m => {
        if (m.originalLine == null) return
        const orig = oldConsumer.originalPositionFor({
          line: m.originalLine,
          column: m.originalColumn!,
        })
        if (orig.source == null) return
        ref.addMapping({
          generated: { line: m.generatedLine, column: m.generatedColumn },
          original: { line: orig.line!, column: m.originalColumn! },
          source: orig.source,
          name: orig.name ?? undefined,
        })
      })
      expect(collectMappings(mapLines(oldMap, newMap))).toStrictEqual(
        collectMappings(ref.toJSON()),
      )
    }

    // Strictly sorted oldMap exercising collapsed decoding directly:
    // - line 1: named -> CAAC (clears name) -> CAAC -> unmapped -> CAAC (remaps) -> CAAC
    // - line 2: CAAC run -> source change -> CAAC run
    assertMapLinesMatchesRef(
      {
        version: 3 as unknown as string,
        sources: ['a.vue', 'b.vue'],
        names: ['foo'],
        mappings: 'AAAAA,CAAC,CAAC,E,CAAC,CAAC;AACA,CAAC,CCAA,CAAC',
      },
      {
        version: 3 as unknown as string,
        sources: ['tpl.html'],
        names: [],
        // queries oldMap line 1 cols 0..7 and line 2 cols 0..4
        mappings:
          'AAAA,CAAC,CAAC,CAAC,CAAC,CAAC,CAAC,CAAC;AACP,CAAC,CAAC,CAAC,CAAC',
      },
    )

    // Unsorted oldMap triggering fallback to full ('all') decoding:
    // line 2 has a sorted CAAC run followed by an out-of-order column with a
    // different origLine.
    assertMapLinesMatchesRef(
      {
        version: 3 as unknown as string,
        sources: ['a.vue'],
        names: [],
        mappings: 'AAAA,CAAC,CAAC,CAAC;AACA,CAAC,CAAC,CAAC,FACA',
      },
      {
        version: 3 as unknown as string,
        sources: ['tpl.html'],
        names: [],
        // queries oldMap line 1 cols 0..3 and line 2 cols 0..3
        mappings: 'AAAA,CAAC,CAAC,CAAC;AACH,CAAC,CAAC,CAAC',
      },
    )

    // Duplicate column after a collapsed CAAC run triggering fallback to full
    // ('all') decoding so tie-breaking selects the smaller origLine.
    assertMapLinesMatchesRef(
      {
        version: 3 as unknown as string,
        sources: ['a.vue'],
        names: [],
        mappings: 'AAIA,CAAC,CAAC,AAJA',
      },
      {
        version: 3 as unknown as string,
        sources: ['tpl.html'],
        names: [],
        // queries oldMap line 1 cols 0..3
        mappings: 'AAAA,CAAC,CAAC,CAAC',
      },
    )
  })
})
