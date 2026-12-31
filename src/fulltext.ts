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

export const splitTerms = (s: string) =>
  Array.from(
    new Set(
      (s.toLowerCase().match(/"[^"]+"|“[^”]+”|[^\s"“”]+/gu) || [])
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
    const f = c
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
  private lists = new Map<string, Set<number>>()
  private next = 0
  get size() {
    return this.pages.size
  }
  private remove(n: number) {
    const b = this.pages.get(n)!
    for (const key of grams(b.compact)) {
      const list = this.lists.get(key)!
      list.delete(n)
      if (!list.size) this.lists.delete(key)
    }
    this.pages.delete(n)
    this.keys.delete(b.id + ':' + b.page)
  }
  retain(docs: PageSource[]) {
    const wanted = new Map(docs.map((d) => [d.id, d]))
    for (const [n, b] of this.pages) {
      const doc = wanted.get(b.id)
      if (!doc || doc.stamp !== b.stamp || b.page > doc.pages) this.remove(n)
    }
  }
  put(page: PageText) {
    const key = page.id + ':' + page.page
    const old = this.keys.get(key)
    if (old !== undefined) this.remove(old)
    const compact = fold(page.text)
    if (!compact) return
    const n = this.next++
    this.pages.set(n, { ...page, compact })
    this.keys.set(key, n)
    for (const g of grams(compact)) {
      let list = this.lists.get(g)
      if (!list) this.lists.set(g, (list = new Set()))
      list.add(n)
    }
  }
  query(q: string, ids?: string[], limit = 100): QueryResult {
    const terms = splitTerms(q)
      .map((t) => fold(t))
      .filter(Boolean)
    if (!terms.length) return { hits: [], count: 0 }
    const phrase = terms.join('')
    const allowed = ids && new Set(ids)
    let candidates: Set<number> | undefined
    for (const term of terms)
      for (const token of grams(term)) {
        const group = this.lists.get(token)
        if (!group) return { hits: [], count: 0 }
        if (!candidates || group.size < candidates.size) candidates = group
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
