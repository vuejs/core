import type { RawSourceMap } from '@vue/compiler-core'

const VLQ_CHARS =
  'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'
const VLQ_DECODE = /*@__PURE__*/ (() => {
  const table = new Int8Array(128).fill(-1)
  for (let i = 0; i < VLQ_CHARS.length; i++) {
    table[VLQ_CHARS.charCodeAt(i)] = i
  }
  return table
})()

const SEGMENT_STRIDE = 5
let decodePos = 0

function encodeVLQ(value: number): string {
  let vlq = value < 0 ? (-value << 1) + 1 : value << 1
  if (vlq < 32) {
    return VLQ_CHARS[vlq]
  }
  let encoded = ''
  do {
    let digit = vlq & 31
    vlq >>>= 5
    if (vlq > 0) digit |= 32
    encoded += VLQ_CHARS[digit]
  } while (vlq > 0)
  return encoded
}

function readVLQ(mappings: string, len: number): number {
  let result = 0
  let shift = 0
  while (decodePos < len) {
    const code = mappings.charCodeAt(decodePos++)
    const digit = code < 128 ? VLQ_DECODE[code] : -1
    if (digit === -1) break
    result += (digit & 31) << shift
    if ((digit & 32) === 0) break
    shift += 5
  }
  return result & 1 ? -(result >>> 1) : result >>> 1
}

function isStepCAAC(mappings: string, pos: number, len: number): boolean {
  return (
    pos + 4 <= len &&
    mappings.charCodeAt(pos) === 67 &&
    mappings.charCodeAt(pos + 1) === 65 &&
    mappings.charCodeAt(pos + 2) === 65 &&
    mappings.charCodeAt(pos + 3) === 67 &&
    (pos + 4 === len ||
      mappings.charCodeAt(pos + 4) === 44 ||
      mappings.charCodeAt(pos + 4) === 59)
  )
}

function skipStepCAACRun(mappings: string, pos: number, len: number): number {
  let count = 0
  while (
    pos + 5 <= len &&
    mappings.charCodeAt(pos) === 44 &&
    isStepCAAC(mappings, pos + 1, len)
  ) {
    pos += 5
    count++
  }
  return count
}

interface DecodedMappings {
  segments: number[]
  lineStarts: number[]
}

/**
 * Decode VLQ `mappings` into flat `[genCol, srcIdx, origLine, origCol, nameIdx]`
 * tuples.
 * - `'mapped'` (default): skip unmapped 1-field segments.
 * - `'all'`: keep unmapped segments (with `srcIdx = -1`).
 * - `'collapsed'`: keep unmapped segments and collapse consecutive sorted
 *   segments on the same line sharing `(srcIdx, origLine, nameIdx)` (used for
 *   `oldMap` in `mapLines`); falls back to `'all'` if any line is unsorted or
 *   has duplicate columns.
 */
function decodeMappings(
  mappings: string,
  mode: 'mapped' | 'all' | 'collapsed' = 'mapped',
  startPos = 0,
  initSrc = 0,
  initOrigLine = 0,
  initOrigCol = 0,
  initName = 0,
): DecodedMappings {
  const keepUnmapped = mode !== 'mapped'
  const collapse = mode === 'collapsed'
  const segments: number[] = []
  const lineStarts: number[] = [0]
  const len = mappings.length
  decodePos = startPos
  let genCol = 0
  let srcIdx = initSrc
  let origLine = initOrigLine
  let origCol = initOrigCol
  let nameIdx = initName
  let prevGenCol = -1
  let lineUnsorted = false
  // -2: none emitted on current line yet, -1: unmapped
  let lastSrc = -2
  let lastOrigLine = -2
  let lastName = -2

  while (decodePos < len) {
    let ch = mappings.charCodeAt(decodePos)
    if (ch === 59) {
      decodePos++
      const start = lineStarts[lineStarts.length - 1]
      const end = segments.length
      if (lineUnsorted && end - start > SEGMENT_STRIDE) {
        sortLineSegments(segments, start, end)
      }
      lineStarts.push(end)
      genCol = 0
      prevGenCol = -1
      lineUnsorted = false
      lastSrc = lastOrigLine = lastName = -2
      continue
    }
    if (ch === 44) {
      decodePos++
      if (isStepCAAC(mappings, decodePos, len)) {
        decodePos += 4
        genCol++
        origCol++
        if (
          collapse &&
          lastSrc === srcIdx &&
          lastOrigLine === origLine &&
          lastName === -1
        ) {
          const skipped = skipStepCAACRun(mappings, decodePos, len)
          decodePos += skipped * 5
          genCol += skipped
          origCol += skipped
        } else {
          segments.push(genCol, srcIdx, origLine, origCol, -1)
          lastSrc = srcIdx
          lastOrigLine = origLine
          lastName = -1
        }
        prevGenCol = genCol
        continue
      }
      if (decodePos >= len) break
      ch = mappings.charCodeAt(decodePos)
      if (ch === 59 || ch === 44) continue
    }

    genCol += readVLQ(mappings, len)
    if (genCol <= prevGenCol) {
      if (collapse) {
        return decodeMappings(
          mappings,
          'all',
          startPos,
          initSrc,
          initOrigLine,
          initOrigCol,
          initName,
        )
      }
      lineUnsorted = true
    }
    prevGenCol = genCol

    if (decodePos < len) {
      ch = mappings.charCodeAt(decodePos)
      if (ch !== 44 && ch !== 59) {
        srcIdx += readVLQ(mappings, len)
        if (decodePos >= len) break
        origLine += readVLQ(mappings, len)
        if (decodePos >= len) break
        origCol += readVLQ(mappings, len)

        let segName = -1
        if (decodePos < len) {
          ch = mappings.charCodeAt(decodePos)
          if (ch !== 44 && ch !== 59) {
            nameIdx += readVLQ(mappings, len)
            segName = nameIdx
          }
        }
        if (
          !collapse ||
          srcIdx !== lastSrc ||
          origLine !== lastOrigLine ||
          segName !== lastName
        ) {
          segments.push(genCol, srcIdx, origLine, origCol, segName)
          lastSrc = srcIdx
          lastOrigLine = origLine
          lastName = segName
        }
        continue
      }
    }
    if (keepUnmapped && (!collapse || lastSrc !== -1)) {
      segments.push(genCol, -1, -1, -1, -1)
      lastSrc = lastOrigLine = lastName = -1
    }
  }

  const start = lineStarts[lineStarts.length - 1]
  const end = segments.length
  if (lineUnsorted && end - start > SEGMENT_STRIDE) {
    sortLineSegments(segments, start, end)
  }
  lineStarts.push(end)
  return { segments, lineStarts }
}

interface PrefixScanResult {
  tailPos: number
  lastMappedPos: number
  lastMappedLine: number
  origLine: number
  origCol: number
}

function scanScriptPrefix(
  mappings: string,
  stopLine: number,
): PrefixScanResult | undefined {
  const len = mappings.length
  decodePos = 0
  let line = 0
  let genCol = 0
  let prevGenCol = -1
  let origLine = 0
  let origCol = 0
  let lastMappedPos = 0
  let lastMappedLine = 0

  while (decodePos < len && line < stopLine) {
    let ch = mappings.charCodeAt(decodePos)
    if (ch === 59) {
      decodePos++
      line++
      genCol = 0
      prevGenCol = -1
      continue
    }
    if (ch === 44) {
      decodePos++
      if (isStepCAAC(mappings, decodePos, len)) {
        decodePos += 4
        genCol++
        origCol++
        prevGenCol = genCol
        lastMappedPos = decodePos
        lastMappedLine = line
        continue
      }
      if (decodePos >= len) return
      ch = mappings.charCodeAt(decodePos)
    }

    if (ch >= 128 || VLQ_DECODE[ch] === -1) return
    genCol += readVLQ(mappings, len)
    if (genCol < prevGenCol) return

    if (decodePos >= len) return
    ch = mappings.charCodeAt(decodePos)
    if (ch === 44 || ch === 59) return

    if (ch >= 128 || VLQ_DECODE[ch] !== 0) return
    decodePos++

    if (decodePos >= len) return
    ch = mappings.charCodeAt(decodePos)
    if (ch >= 128 || VLQ_DECODE[ch] === -1) return
    const origLineDelta = readVLQ(mappings, len)

    if (decodePos >= len) return
    ch = mappings.charCodeAt(decodePos)
    if (ch >= 128 || VLQ_DECODE[ch] === -1) return
    const origColDelta = readVLQ(mappings, len)

    if (decodePos < len) {
      ch = mappings.charCodeAt(decodePos)
      if (ch !== 44 && ch !== 59) return
    }
    if (genCol === prevGenCol && origLineDelta === 0 && origColDelta === 0) {
      return
    }

    origLine += origLineDelta
    origCol += origColDelta
    prevGenCol = genCol
    lastMappedPos = decodePos
    lastMappedLine = line
  }

  return {
    tailPos: decodePos,
    lastMappedPos,
    lastMappedLine,
    origLine,
    origCol,
  }
}

function compareOptionalIndex(a: number, b: number): number {
  if (a === b) return 0
  if (a === -1) return 1
  if (b === -1) return -1
  return a - b
}

function compareSegments(
  a: number[],
  ai: number,
  b: number[],
  bi: number,
): number {
  let cmp = a[ai] - b[bi]
  if (cmp !== 0) return cmp
  cmp = compareOptionalIndex(a[ai + 1], b[bi + 1])
  if (cmp !== 0) return cmp
  cmp = a[ai + 2] - b[bi + 2]
  if (cmp !== 0) return cmp
  cmp = a[ai + 3] - b[bi + 3]
  if (cmp !== 0) return cmp
  return compareOptionalIndex(a[ai + 4], b[bi + 4])
}

function sortLineSegments(segments: number[], start: number, end: number) {
  const count = (end - start) / SEGMENT_STRIDE
  const order = new Array<number>(count)
  for (let i = 0; i < count; i++) {
    order[i] = start + i * SEGMENT_STRIDE
  }
  order.sort((ai, bi) => compareSegments(segments, ai, segments, bi))
  const copy = segments.slice(start, end)
  for (let i = 0; i < count; i++) {
    const src = order[i] - start
    const dst = start + i * SEGMENT_STRIDE
    segments[dst] = copy[src]
    segments[dst + 1] = copy[src + 1]
    segments[dst + 2] = copy[src + 2]
    segments[dst + 3] = copy[src + 3]
    segments[dst + 4] = copy[src + 4]
  }
}

const urlProtoRE = /^((?:[\w+.-]+:)?\/\/[^/]*)(.*)$/

function normalizeSourcePath(path: string): string {
  if (
    !path.includes('./') &&
    !path.includes('//') &&
    !path.endsWith('/.') &&
    !path.endsWith('/..') &&
    path !== '.' &&
    path !== '..'
  ) {
    return path
  }
  let prefix = ''
  let rest = path
  const protoMatch = urlProtoRE.exec(path)
  if (protoMatch) {
    prefix = protoMatch[1]
    rest = protoMatch[2]
  } else if (rest.startsWith('/')) {
    prefix = '/'
    rest = rest.slice(1)
  }
  const parts = rest.split('/')
  const stack: string[] = []
  for (let i = 0; i < parts.length; i++) {
    const part = parts[i]
    if (!part || part === '.') continue
    if (part === '..') {
      if (stack.length > 0 && stack[stack.length - 1] !== '..') {
        stack.pop()
      } else if (!prefix) {
        stack.push('..')
      }
    } else {
      stack.push(part)
    }
  }
  const normalized = stack.join('/')
  return protoMatch
    ? `${prefix}/${normalized}`
    : prefix + normalized || (path ? '.' : '')
}

function relativeSource(root: string, path: string): string {
  let trimmed = root.replace(/\/$/, '')
  let level = 0
  while (!path.startsWith(`${trimmed}/`)) {
    const index = trimmed.lastIndexOf('/')
    if (index < 0) return path
    trimmed = trimmed.slice(0, index)
    if (/^(?:[^/]+:\/)?\/*$/.test(trimmed)) return path
    level++
  }
  return `${'../'.repeat(level)}${path.slice(trimmed.length + 1)}`
}

function resolveSourcePath(root: string | undefined, source: string): string {
  const normSource = normalizeSourcePath(source)
  if (!root || urlProtoRE.test(normSource)) {
    return normSource
  }
  const normRoot = normalizeSourcePath(root)
  const s =
    normRoot.startsWith('/') && normSource.startsWith('/')
      ? relativeSource(normRoot, normSource)
      : normSource
  const joined =
    normRoot.endsWith('/') || s.startsWith('/')
      ? normRoot + s
      : `${normRoot}/${s}`
  return normalizeSourcePath(joined)
}

function isWhitespaceChar(line: string, i: number): boolean {
  const c = line.charCodeAt(i)
  if (c === 32 || (c >= 9 && c <= 13)) return true
  return c >= 160 && /\s/.test(line[i])
}

function isEmptyOrCommentLine(line: string): boolean {
  let i = 0
  const len = line.length
  if (len >= 2 && line.charCodeAt(0) === 47 && line.charCodeAt(1) === 47) {
    i = 2
  }
  for (; i < len; i++) {
    if (!isWhitespaceChar(line, i)) return false
  }
  return true
}

function createMappingsEncoder(
  initialMappings = '',
  initGenLine = 0,
  initOrigLine = 0,
  initOrigCol = 0,
) {
  let mappings = initialMappings
  let prevGenLine = initGenLine
  let prevGenCol = 0
  let prevSrc = 0
  let prevOrigLine = initOrigLine
  let prevOrigCol = initOrigCol
  let prevName = 0

  let lastEmittedLine = -1
  let lastGenCol = -1
  let lastSrc = -1
  let lastOrigLine = -1
  let lastOrigCol = -1
  let lastName = -1

  return {
    emit(
      line: number,
      genCol: number,
      srcIdx: number,
      origLine: number,
      origCol: number,
      nameIdx: number,
    ) {
      if (
        line === lastEmittedLine &&
        genCol === lastGenCol &&
        srcIdx === lastSrc &&
        origLine === lastOrigLine &&
        origCol === lastOrigCol &&
        nameIdx === lastName
      ) {
        return
      }
      if (line !== prevGenLine) {
        const lineDelta = line - prevGenLine
        mappings += lineDelta === 1 ? ';' : ';'.repeat(lineDelta)
        prevGenLine = line
        prevGenCol = 0
      } else if (lastEmittedLine === line) {
        mappings += ','
      }

      const dGenCol = genCol - prevGenCol
      const dSrc = srcIdx - prevSrc
      const dOrigLine = origLine - prevOrigLine
      const dOrigCol = origCol - prevOrigCol
      if (
        dGenCol === 1 &&
        dSrc === 0 &&
        dOrigLine === 0 &&
        dOrigCol === 1 &&
        nameIdx === -1
      ) {
        mappings += 'CAAC'
      } else {
        mappings +=
          encodeVLQ(dGenCol) +
          encodeVLQ(dSrc) +
          encodeVLQ(dOrigLine) +
          encodeVLQ(dOrigCol)
        if (nameIdx !== -1) {
          mappings += encodeVLQ(nameIdx - prevName)
          prevName = nameIdx
        }
      }

      prevGenCol = genCol
      prevSrc = srcIdx
      prevOrigLine = origLine
      prevOrigCol = origCol

      lastEmittedLine = line
      lastGenCol = genCol
      lastSrc = srcIdx
      lastOrigLine = origLine
      lastOrigCol = origCol
      lastName = nameIdx
    },
    toString() {
      return mappings
    },
  }
}

const splitRE = /\r?\n/g
const MAX_CACHED_CAAC = 64
const CAAC_TABLE = /*@__PURE__*/ (() => {
  const table: string[] = ['']
  for (let i = 1; i <= MAX_CACHED_CAAC; i++) {
    table.push(',CAAC'.repeat(i))
  }
  return table
})()

function repeatCAAC(count: number): string {
  return count <= MAX_CACHED_CAAC ? CAAC_TABLE[count] : ',CAAC'.repeat(count)
}

export function generateSourceMap(
  filename: string,
  source: string,
  generated: string,
  sourceRoot: string,
  lineOffset: number,
  columnOffset: number,
): RawSourceMap {
  const lines = generated.split(splitRE)
  const lineMappings: string[] = []
  let prevGenLine = 0
  let prevOrigLine = 0
  let prevOrigCol = 0

  for (let index = 0; index < lines.length; index++) {
    const line = lines[index]
    if (isEmptyOrCommentLine(line)) continue

    let lineMap = ''
    const lineDelta = index - prevGenLine
    if (lineDelta > 0) {
      lineMap = ';'.repeat(lineDelta)
      prevGenLine = index
    }

    const origLine = index + lineOffset
    let prevGenCol = 0
    let firstOnLine = true
    let i = 0

    while (i < line.length) {
      if (isWhitespaceChar(line, i)) {
        i++
        continue
      }
      const start = i++
      while (i < line.length && !isWhitespaceChar(line, i)) i++
      const run = i - start - 1
      const suffix = repeatCAAC(run)

      if (firstOnLine) {
        const origCol = start + columnOffset
        lineMap +=
          encodeVLQ(start) +
          'A' +
          encodeVLQ(origLine - prevOrigLine) +
          encodeVLQ(origCol - prevOrigCol) +
          suffix
        prevOrigLine = origLine
        prevOrigCol = origCol + run
        firstOnLine = false
      } else {
        const delta = start - prevGenCol
        const d = encodeVLQ(delta)
        lineMap += ',' + d + 'AA' + d + suffix
        prevOrigCol += delta + run
      }
      prevGenCol = i - 1
    }
    lineMappings.push(lineMap)
  }

  return {
    version: 3 as unknown as string,
    sources: [filename],
    names: [],
    mappings: lineMappings.join(''),
    file: filename.replace(/\\/g, '/'),
    sourceRoot: sourceRoot.replace(/\\/g, '/'),
    sourcesContent: [source],
  }
}

export function mergeSourceMaps(
  scriptMap: RawSourceMap,
  templateMap: RawSourceMap,
  templateLineOffset: number,
): RawSourceMap {
  const sources: string[] = []
  const sourceIndexMap = new Map<string, number>()
  const contentMap = new Map<string, string>()

  const addSources = (map: RawSourceMap): number[] => {
    const remap = new Array<number>(map.sources.length)
    for (let i = 0; i < map.sources.length; i++) {
      const resolved = resolveSourcePath(map.sourceRoot, map.sources[i])
      let idx = sourceIndexMap.get(resolved)
      if (idx === undefined) {
        idx = sources.length
        sources.push(resolved)
        sourceIndexMap.set(resolved, idx)
      }
      remap[i] = idx
      const content = map.sourcesContent?.[i]
      if (content != null) {
        contentMap.set(resolved, content)
      }
    }
    return remap
  }

  const scriptSrcRemap = addSources(scriptMap)
  const templateSrcRemap = addSources(templateMap)

  const scriptNames = scriptMap.names || []
  const templateNames = templateMap.names || []
  const names: string[] = []
  const nameIndexMap = new Map<string, number>()
  const internName = (name: string): number => {
    let idx = nameIndexMap.get(name)
    if (idx === undefined) {
      idx = names.length
      names.push(name)
      nameIndexMap.set(name, idx)
    }
    return idx
  }

  const prefix =
    sources.length === 1 &&
    scriptNames.length === 0 &&
    templateNames.length === 0 &&
    templateLineOffset > 0
      ? scanScriptPrefix(scriptMap.mappings, templateLineOffset)
      : undefined

  let startLine = 0
  let scriptDecoded: DecodedMappings
  const encoder = prefix
    ? createMappingsEncoder(
        scriptMap.mappings.slice(0, prefix.lastMappedPos),
        prefix.lastMappedLine,
        prefix.origLine,
        prefix.origCol,
      )
    : createMappingsEncoder()

  if (prefix) {
    startLine = templateLineOffset
    scriptDecoded =
      prefix.tailPos < scriptMap.mappings.length
        ? decodeMappings(
            scriptMap.mappings,
            'mapped',
            prefix.tailPos,
            0,
            prefix.origLine,
            prefix.origCol,
            0,
          )
        : { segments: [], lineStarts: [0] }
  } else {
    scriptDecoded = decodeMappings(scriptMap.mappings)
  }

  const templateDecoded = decodeMappings(templateMap.mappings)

  const sSegs = scriptDecoded.segments
  const sStarts = scriptDecoded.lineStarts
  const sLineCount = sStarts.length - 1
  const tSegs = templateDecoded.segments
  const tStarts = templateDecoded.lineStarts
  const tLineCount = tStarts.length - 1
  const maxLine = Math.max(
    startLine + sLineCount,
    templateLineOffset + tLineCount,
  )

  const emitFrom = (
    line: number,
    segs: number[],
    idx: number,
    srcRemap: number[],
    rawNames: string[],
  ) => {
    const rawName = segs[idx + 4]
    encoder.emit(
      line,
      segs[idx],
      srcRemap[segs[idx + 1]],
      segs[idx + 2],
      segs[idx + 3],
      rawName !== -1 ? internName(rawNames[rawName]) : -1,
    )
  }

  for (let line = startLine; line < maxLine; line++) {
    const sLine = line - startLine
    const sStart = sLine < sLineCount ? sStarts[sLine] : 0
    const sEnd = sLine < sLineCount ? sStarts[sLine + 1] : 0
    const tLine = line - templateLineOffset
    const tStart = tLine >= 0 && tLine < tLineCount ? tStarts[tLine] : 0
    const tEnd = tLine >= 0 && tLine < tLineCount ? tStarts[tLine + 1] : 0

    if (sStart === sEnd && tStart === tEnd) continue

    let si = sStart
    let ti = tStart
    while (si < sEnd && ti < tEnd) {
      if (sSegs[si] <= tSegs[ti]) {
        emitFrom(line, sSegs, si, scriptSrcRemap, scriptNames)
        si += SEGMENT_STRIDE
      } else {
        emitFrom(line, tSegs, ti, templateSrcRemap, templateNames)
        ti += SEGMENT_STRIDE
      }
    }
    while (si < sEnd) {
      emitFrom(line, sSegs, si, scriptSrcRemap, scriptNames)
      si += SEGMENT_STRIDE
    }
    while (ti < tEnd) {
      emitFrom(line, tSegs, ti, templateSrcRemap, templateNames)
      ti += SEGMENT_STRIDE
    }
  }

  const res: RawSourceMap = {
    version: 3 as unknown as string,
    sources,
    names,
    mappings: encoder.toString(),
  }
  if (scriptMap.file != null) {
    res.file = scriptMap.file
  }
  if (scriptMap.sourceRoot != null) {
    res.sourceRoot = scriptMap.sourceRoot
  }
  if (contentMap.size > 0) {
    res.sourcesContent = sources.map(s => contentMap.get(s) ?? (null as any))
  }
  return res
}

export function mapLines(
  oldMap: RawSourceMap,
  newMap: RawSourceMap,
): RawSourceMap {
  if (!oldMap) return newMap
  if (!newMap) return oldMap

  const oldDecoded = decodeMappings(oldMap.mappings, 'collapsed')
  const newDecoded = decodeMappings(newMap.mappings)

  const oSegs = oldDecoded.segments
  const oStarts = oldDecoded.lineStarts
  const oLineCount = oStarts.length - 1
  const nSegs = newDecoded.segments
  const nStarts = newDecoded.lineStarts
  const nLineCount = nStarts.length - 1

  const oldSources = oldMap.sources.map(s =>
    resolveSourcePath(oldMap.sourceRoot, s),
  )
  const oldNames = oldMap.names || []

  const names: string[] = []
  const nameIndexMap = new Map<string, number>()
  const internName = (name: string): number => {
    let idx = nameIndexMap.get(name)
    if (idx === undefined) {
      idx = names.length
      names.push(name)
      nameIndexMap.set(name, idx)
    }
    return idx
  }

  const encoder = createMappingsEncoder()

  for (let line = 0; line < nLineCount; line++) {
    const start = nStarts[line]
    const end = nStarts[line + 1]
    for (let i = start; i < end; i += SEGMENT_STRIDE) {
      const genCol = nSegs[i]
      const origLine = nSegs[i + 2]
      const origCol = nSegs[i + 3]

      if (origLine < 0 || origLine >= oLineCount) continue
      const oStart = oStarts[origLine]
      const oEnd = oStarts[origLine + 1]
      if (oStart === oEnd) continue

      let lo = 0
      let hi = (oEnd - oStart) / SEGMENT_STRIDE - 1
      let found = -1
      while (lo <= hi) {
        const mid = (lo + hi) >>> 1
        const col = oSegs[oStart + mid * SEGMENT_STRIDE]
        if (col <= origCol) {
          found = mid
          lo = mid + 1
        } else {
          hi = mid - 1
        }
      }
      if (found === -1) continue
      const foundCol = oSegs[oStart + found * SEGMENT_STRIDE]
      while (
        found > 0 &&
        oSegs[oStart + (found - 1) * SEGMENT_STRIDE] === foundCol
      ) {
        found--
      }

      const oi = oStart + found * SEGMENT_STRIDE
      const srcIdx = oSegs[oi + 1]
      if (srcIdx === -1) continue

      const rawName = oSegs[oi + 4]
      encoder.emit(
        line,
        genCol,
        srcIdx,
        oSegs[oi + 2],
        origCol,
        rawName !== -1 ? internName(oldNames[rawName]) : -1,
      )
    }
  }

  const res: RawSourceMap = {
    version: 3 as unknown as string,
    sources: oldSources,
    names,
    mappings: encoder.toString(),
  }
  if (oldMap.file != null) {
    res.file = oldMap.file
  }
  if (oldMap.sourceRoot != null) {
    res.sourceRoot = oldMap.sourceRoot
  }
  if (oldMap.sourcesContent && oldMap.sourcesContent.some(c => c != null)) {
    res.sourcesContent = oldMap.sources.map(
      (_, idx) => oldMap.sourcesContent![idx] ?? (null as any),
    )
  }
  return res
}
