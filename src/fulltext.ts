import type { Hit, Paper } from './model'

export type PageText = { id: string; page: number; stamp: string; text: string }
export type PageSource = Pick<PageText, 'id' | 'stamp'> & { pages: number }
export type Phrase = { offset: number; text: string }
export type BodyHit = Hit & { page: number; matches: Phrase[]; marks: Array<[number, number]> }
export type QueryResult = { hits: BodyHit[]; count: number }
export type BodyMessage =
  | { kind: 'retain'; docs: PageSource[] }
  | { kind: 'add'; pages: PageText[] }
  | { kind: 'query'; q: string; ids: string[]; limit: number }

// Some embedded fonts map a shared glyph to a radical (e.g. U+2F42), not
// the ordinary Han character. Keep all offsets, subscripts and punctuation.
export function normalizePdfHan(s: string) {
  return s.replace(/[\u2f00-\u2fd5\u2ed3]/g, (c) => (c === '\u2ed3' ? '长' : c.normalize('NFKC')))
}

export const splitTerms = (s: string) =>
  Array.from(
    new Set(
      (
        normalizePdfHan(s)
          .toLowerCase()
          .match(/"[^"]+"|“[^”]+”|[^\s"“”]+/gu) || []
      )
        .map((t) => t.replace(/^["“]|["”]$/gu, '').trim())
        .filter(Boolean),
    ),
  )

// Index the same PDF.js text stream the reader draws, ignoring span/line boundaries.
// Offsets refer to the compact form. Build UTF-16 source maps only for actual hits.
export function fold(text: string, offsets?: number[]) {
  let output = '',
    i = 0
  for (const c of text) {
    if (
      c === '-' &&
      text[i + 1] === '\n' &&
      /[a-z]/i.test(text[i - 1] || '') &&
      /^[a-z]/i.test(text.slice(i + 2, i + 8).trimStart())
    ) {
      i++
      continue
    }
    // Avoid creating a normalization and regular-expression result per ASCII or
    // unified Han character. Compatibility forms and ligatures take the slow path.
    const code = c.charCodeAt(0)
    if (code < 128 || (code >= 0x3400 && code <= 0x9fff)) {
      if (code !== 32 && (code < 9 || code > 13)) {
        output += code >= 65 && code <= 90 ? String.fromCharCode(code + 32) : c
        offsets?.push(i)
      }
      i++
      continue
    }
    const f = (c === '\u2ed3' ? '长' : c)
      .normalize('NFKC')
      .toLowerCase()
      .replace(/[\s\u00ad\u200b\ufeff]/gu, '')
    output += f
    if (offsets) for (let n = 0; n < f.length; n++) offsets.push(i)
    i += c.length
  }
  offsets?.push(text.length)
  return output
}

// Han unigrams/bigrams and Latin/alphanumeric trigrams support partial words,
// mixed Chinese/English input and phrases crossing a PDF line break.
export function grams(compact: string) {
  const out = new Set<string>()
  for (const [part] of compact.matchAll(/\p{Script=Han}+|(?:(?!\p{Script=Han})[\p{L}\p{N}])+/gu)) {
    const han = /\p{Script=Han}/u.test(part)
    if (han) for (const ch of part) out.add(ch)
    const k = han ? 2 : 3
    for (let i = 0; i <= part.length - k; i++) out.add(part.slice(i, i + k))
  }
  return out
}
export type SearchFilters = {
  from: string
  to: string
  tag: string
  status: string
  finished: string
}
export const blankFilters: SearchFilters = { from: '', to: '', tag: '', status: '', finished: '' }
export function matchesFilters(p: Paper, f: SearchFilters) {
  const year = Number(p.year.match(/\d{4}/)?.[0])
  return (
    (!f.from || year >= Number(f.from)) &&
    (!f.to || year <= Number(f.to)) &&
    (!f.tag || p.tags.includes(f.tag)) &&
    (!f.status || p.status === f.status) &&
    (!f.finished || (f.finished === 'yes') === (p.status === '已吃透'))
  )
}

type Block = PageText & { compact: string }
function excerpt(b: Block, matches: Phrase[]): BodyHit {
  const offsets: number[] = []
  fold(b.text, offsets)
  const first = matches[0]
  let left = Math.max(0, offsets[first.offset] - 50)
  if (left > 0) {
    const nearby = b.text.slice(left, offsets[first.offset])
    const sentence = nearby.search(/[。！？\n]|[.!?]\s/u)
    const word = nearby.search(/\s/u)
    if (sentence >= 0) left += sentence + 1
    else if (word >= 0 && word < 14) left += word
    while (left < offsets[first.offset] && /\s/.test(b.text[left])) left++
  }
  const end = Math.min(
    b.text.length,
    Math.max(left + 156, offsets[first.offset + first.text.length] + 34),
  )
  const snippet = (left ? '…' : '') + b.text.slice(left, end) + (end < b.text.length ? '…' : '')
  const marks: Array<[number, number]> = []
  let last = left
  for (const m of matches) {
    const at = offsets[m.offset],
      until = offsets[m.offset + m.text.length]
    if (at < last || at >= end) continue
    const shift = (left ? 1 : 0) - left
    marks.push([at + shift, Math.min(end, until) + shift])
    last = until
  }
  return {
    id: b.id,
    page: b.page,
    field: 'body',
    label: 'p.' + b.page,
    snippet,
    word: first.text,
    matches,
    marks,
  }
}

// Only the worker holds the inverted lists. The database keeps compact, rebuildable
// page records rather than a serialized copy of every posting.
export class BodyIndex {
  private pages = new Map<number, Block>()
  private keys = new Map<string, number>()
  private lists = new Map<string, number[]>()
  private next = 0
  get size() {
    return this.pages.size
  }
  private remove(n: number) {
    const b = this.pages.get(n)!
    for (const key of grams(b.compact)) {
      const list = this.lists.get(key)!
      const at = list.indexOf(n)
      if (at >= 0) list.splice(at, 1)
      if (!list.length) this.lists.delete(key)
    }
    this.pages.delete(n)
    this.keys.delete(b.id + ':' + b.page)
  }
  retain(docs: PageSource[]) {
    const wanted = new Map(docs.map((d) => [d.id, d]))
    const discarded: number[] = []
    for (const [n, b] of this.pages) {
      const doc = wanted.get(b.id)
      if (!doc || doc.stamp !== b.stamp || b.page > doc.pages) discarded.push(n)
    }
    if (!discarded.length) return
    if (discarded.length === this.pages.size) {
      this.pages.clear()
      this.keys.clear()
      this.lists.clear()
      this.next = 0
      return
    }
    if (discarded.length === 1) {
      this.remove(discarded[0])
      return
    }
    // Compact every posting once, instead of rebuilding all grams per deleted page.
    for (const n of discarded) {
      const b = this.pages.get(n)!
      this.pages.delete(n)
      this.keys.delete(b.id + ':' + b.page)
    }
    for (const [key, list] of this.lists) {
      let write = 0
      for (const n of list) if (this.pages.has(n)) list[write++] = n
      if (!write) this.lists.delete(key)
      else if (write < list.length / 2) this.lists.set(key, list.slice(0, write))
      else list.length = write
    }
  }
  put(page: PageText) {
    const key = page.id + ':' + page.page
    const old = this.keys.get(key)
    if (old !== undefined) this.remove(old)
    const text = normalizePdfHan(page.text)
    const compact = fold(text)
    if (!compact) return
    const n = this.next++
    this.pages.set(n, { ...page, text, compact })
    this.keys.set(key, n)
    for (const g of grams(compact)) {
      // grams() is already unique on each page. Append-only numeric arrays
      // avoid a separate hash table for every term in the library.
      const list = this.lists.get(g)
      if (list) list.push(n)
      else this.lists.set(g, [n])
    }
  }
  query(q: string, ids?: string[], limit = 100): QueryResult {
    const terms = splitTerms(q)
      .map((t) => fold(t))
      .filter(Boolean)
    if (!terms.length) return { hits: [], count: 0 }
    const phrase = terms.join('')
    const allowed = ids && new Set(ids)
    let candidates: number[] | undefined
    for (const term of terms)
      for (const token of grams(term)) {
        const group = this.lists.get(token)
        if (!group) return { hits: [], count: 0 }
        if (!candidates || group.length < candidates.length) candidates = group
      }
    const exact: Array<[Block, Phrase[]]> = [],
      partial: typeof exact = []
    let count = 0
    for (const num of candidates || this.pages.keys()) {
      const b = this.pages.get(num)!
      if (allowed && !allowed.has(b.id)) continue
      const at = b.compact.indexOf(phrase)
      if (at >= 0) {
        count++
        if (exact.length < limit) exact.push([b, [{ text: phrase, offset: at }]])
        continue
      }
      if (terms.length === 1) continue
      const matches = terms.map((text) => ({ text, offset: b.compact.indexOf(text) }))
      if (matches.some((m) => m.offset === -1)) continue
      count++
      if (partial.length < limit)
        partial.push([
          b,
          matches.sort((a, b) => a.offset - b.offset || b.text.length - a.text.length),
        ])
    }
    return { count, hits: [...exact, ...partial].slice(0, limit).map(([b, ms]) => excerpt(b, ms)) }
  }
}

// Expand a single result page in the reader, not every candidate page in the worker.
// Keep the original compact offsets so a rect can span several PDF.js text runs.
export function occurrences(raw: string, hits: Phrase[]) {
  const text = fold(raw)
  const found: Phrase[] = []
  for (const term of new Set(hits.map((h) => h.text))) {
    if (!term) continue
    let at = text.indexOf(term)
    while (at !== -1) {
      found.push({ offset: at, text: term })
      at = text.indexOf(term, at + term.length)
    }
  }
  found.sort((a, b) => a.offset - b.offset || b.text.length - a.text.length)
  return found.filter((m, i) => !i || m.offset !== found[i - 1].offset)
}
export function matchWindow(raw: string, hit: Phrase) {
  const offsets: number[] = []
  const compact = fold(raw, offsets)
  const offset = compact.startsWith(hit.text, hit.offset) ? hit.offset : compact.indexOf(hit.text)
  if (!hit.text || offset < 0 || offset >= compact.length) return
  const begin = offsets[offset]
  const tail = offsets[offset + hit.text.length - 1]
  const end = tail + (raw.codePointAt(tail)! > 0xffff ? 2 : 1)
  // Treat hard stops as sentence boundaries but keep line-wrapped prose, decimals
  // and common citation abbreviations together. Avoid selecting an entire table.
  const stops = /[。！？!?][”’"」』)]*|[.][”’")\]]*(?=\s|$)|\n[ \t]*\n/g
  const isAbbrev = (s: string, index: number) =>
    /(?:\b(?:e\.g|i\.e|figs?|eqs?|tab|dr|mr|mrs|vs|al|no|[A-Z]))$/i.test(
      s.slice(Math.max(0, index - 8), index),
    )
  const floor = Math.max(0, begin - 320)
  const prefix = raw.slice(floor, begin + 1)
  let start = floor
  for (const m of prefix.matchAll(stops)) {
    if (m.index >= begin - floor) break
    if (m[0][0] === '.' && isAbbrev(prefix, m.index)) continue
    start = floor + m.index + m[0].length
  }
  const left = raw.slice(start, begin)
  for (const m of left.matchAll(
    /(?:^|\n)(?:[A-Z0-9][A-Z\d ./_-]{2,}|(?:\d+(?:\.\d+)*[ \t]+)[A-Z][^.!?。！？\n]{0,52}|Abstract|Introduction|References)\n/g,
  )) {
    if (!m.index || /^\s*\d/.test(m[0])) start = begin - left.length + m.index + m[0].length
  }
  const lastStop = raw.slice(begin, end).match(/[。！？.!?][”’"」』)\]]*$/)
  let until = end
  if (!lastStop) {
    const window = raw.slice(end, end + 320)
    until = end + window.length
    for (const m of window.matchAll(stops)) {
      if (m[0][0] === '.' && isAbbrev(raw, end + m.index)) continue
      until = end + m.index + m[0].length
      break
    }
  }
  while (start < begin && /\s/.test(raw[start])) start++
  while (until > end && /\s/.test(raw[until - 1])) until--
  const sentence = raw
    .slice(start, until)
    .replace(/([A-Za-z])-\n\s*(?=[a-z])/g, '$1')
    .replace(/(\p{Script=Han})\s+(?=\p{Script=Han})/gu, '$1')
    .replace(/\s+/gu, ' ')
    .trim()
  return { begin, end, start, until, sentence: normalizePdfHan(sentence) }
}
