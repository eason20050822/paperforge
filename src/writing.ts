import { type Excerpt, type Paper } from './model'
import { excerptText } from './region'
import {
  styles,
  numeric,
  parenthetical,
  sortReferences,
  formatReference,
  type Catalog,
  type Reference,
  type Style,
} from './references'

export type Section = { id: string; title: string; text: string }
export type Writing = {
  title: string
  sections: Section[]
  selected: string[]
  verified: string[]
  style: Style
  updated: number
}
export function newSection(title = '新小节'): Section {
  return { id: crypto.randomUUID(), title, text: '' }
}
export function evidenceChanged(p: Paper, next: Paper) {
  const fields: (keyof Paper)[] = [
    'title',
    'authors',
    'year',
    'venue',
    'doi',
    'arxiv',
    'bibtex',
    'method',
    'limits',
    'pdfKey',
    'excerpts',
  ]
  return (
    fields.some((key) => p[key] !== next[key]) ||
    JSON.stringify(p.publication || {}) !== JSON.stringify(next.publication || {})
  )
}
export function startWriting(papers: Paper[], selected: Paper[]): Writing {
  return {
    title: '相关工作',
    sections: [newSection('研究现状')],
    selected: selected.map((p) => p.id),
    verified: papers.filter((p) => p.sample).map((p) => p.id),
    style: 'gb',
    updated: 0,
  }
}
export function validWriting(w: Writing) {
  const ids = (value: string[]) =>
    Array.isArray(value) &&
    value.every((v) => typeof v === 'string' && /^[\w-]+$/.test(v)) &&
    new Set(value).size === value.length
  return (
    !!w &&
    typeof w.title === 'string' &&
    typeof w.style === 'string' &&
    Object.hasOwn(styles, w.style) &&
    Number.isFinite(w.updated) &&
    ids(w.verified) &&
    ids(w.selected) &&
    Array.isArray(w.sections) &&
    w.sections.length > 0 &&
    w.sections.every((s) => !!s && typeof s.title === 'string' && typeof s.text === 'string') &&
    ids(w.sections.map((s) => s.id))
  )
}
export function evidenceText(r: Reference, source?: Excerpt | 'limits' | 'method') {
  const marker = '[@' + r.key
  if (!source) return marker + ']'
  if (typeof source === 'string')
    return r.p[source].trim().replace(/[。.]$/, '') + ' ' + marker + ']。'
  const excerpt = excerptText(source).trim()
  return (
    (source.region ? excerpt : '“' + excerpt + '”') + ' ' + marker + ', p. ' + source.page + ']'
  )
}
export const theme = (p: Paper) => p.topics?.[0] || p.tags[0] || '未分组'
export function groupsOf(papers: Paper[]) {
  const groups = new Map<string, Paper[]>()
  for (const paper of papers) {
    const name = theme(paper)
    if (!groups.has(name)) groups.set(name, [])
    groups.get(name)!.push(paper)
  }
  return groups
}
export function insertAt(text: string, value: string, start: number, end: number) {
  const insertedKey = value.match(/^\[@([^\],;\s]+)\]$/)?.[1]
  if (insertedKey) {
    // The diagnostics panel selects just the offending key. Preserve the
    // locator and neighbouring citations, including in a LaTeX command.
    const slot = tokenize(text).some((t) => t.slots.some((s) => s.start === start && s.end === end))
    if (slot)
      return {
        text: text.slice(0, start) + insertedKey + text.slice(end),
        cursor: start + insertedKey.length,
      }
  }
  const prior = text.slice(0, start)
  const spacer = prior && !/[\s（(]$/.test(prior) && !/^[，。；,.]/.test(value) ? ' ' : ''
  const left = prior + spacer + value
  return { text: left + text.slice(end), cursor: left.length }
}

export type Cite = { key: string; locator: string }
type Slot = { key: string; start: number; end: number }
export type Token = { start: number; end: number; raw: string; cites: Cite[]; slots: Slot[] }
// Keep original offsets for cursor navigation. Quoted examples in Markdown code are literal.
export function tokenize(text: string): Token[] {
  const tokens: Token[] = []
  const pattern =
    /(```|~~~)[\s\S]*?(?:\1|$)|`[^`\r\n]*`|(?<!\\)\[\s*(@[^\]\n]*)\]|(?<!\\)\\cite(?:t|p)?\s*(?:\[([^\]\n]*)\]\s*)?\{([^{}\n]*)\}/g
  for (const m of text.matchAll(pattern)) {
    if (m[1]) continue
    const cites: Cite[] = []
    const slots: Slot[] = []
    function append(part: string, offset: number, locator: string) {
      const key = part.trim()
      const start = offset + part.length - part.trimStart().length
      slots.push({ key, start, end: start + key.length })
      cites.push({ key, locator })
    }
    if (m[2] !== undefined) {
      let cursor = m.index + m[0].indexOf('@')
      for (const part of m[2].split(/;|,(?=\s*@)/)) {
        const content = part.replace(/^\s*@/, '')
        const [key, ...rest] = content.split(',')
        append(key, cursor + part.length - content.length, rest.join(',').trim())
        cursor += part.length + 1
      }
    } else if (m[4] !== undefined) {
      let cursor = m.index + m[0].length - 1 - m[4].length
      for (const key of m[4].split(',')) {
        append(key, cursor, m[3]?.trim() || '')
        cursor += key.length + 1
      }
    } else continue
    tokens.push({ start: m.index!, end: m.index! + m[0].length, raw: m[0], cites, slots })
  }
  return tokens
}
export function renameCitations(w: Writing, from: string, to: string) {
  const sections = w.sections.map((section) => {
    const slots = tokenize(section.text)
      .flatMap((t) => t.slots)
      .filter((s) => s.key === from)
    if (!slots.length) return section
    let text = '',
      cursor = 0
    for (const s of slots) {
      text += section.text.slice(cursor, s.start) + to
      cursor = s.end
    }
    return { ...section, text: text + section.text.slice(cursor) }
  })
  return { ...w, sections }
}
type Problem = '悬空引用' | '引用键重复'
export type Located = Token & { section: string; issues: (Cite & { why: Problem })[] }
export type ReferenceLine = {
  ref: Reference
  number: number
  suffix: string
  label: string
  spans: ReturnType<typeof formatReference>
}
function letters(n: number): string {
  return (n >= 26 ? letters(Math.floor(n / 26) - 1) : '') + String.fromCharCode(97 + (n % 26))
}
export function analyze(w: Writing, catalog: Catalog) {
  const used = new Map<string, Reference>()
  const usage = new Map<string, number>()
  const sections = w.sections.map((section) => {
    const tokens: Located[] = tokenize(section.text).map((token) => {
      const issues: Located['issues'] = []
      for (const item of token.cites) {
        const found = catalog.keys.get(item.key)
        if (found?.length === 1) {
          used.set(item.key, found[0])
          usage.set(item.key, (usage.get(item.key) || 0) + 1)
        } else issues.push({ ...item, why: found?.length ? '引用键重复' : '悬空引用' })
      }
      return { ...token, section: section.id, issues }
    })
    return { ...section, tokens }
  })
  const issues = sections.flatMap((s) => s.tokens.filter((t) => t.issues.length))
  const refs = sortReferences([...used.values()], w.style)
  const collisions = new Map<string, Reference[]>()
  if (!numeric(w.style))
    for (const ref of refs) {
      const label = parenthetical(ref, w.style)
      if (!collisions.has(label)) collisions.set(label, [])
      collisions.get(label)!.push(ref)
    }
  const lines: ReferenceLine[] = refs.map((ref, i) => {
    const same = collisions.get(parenthetical(ref, w.style))
    const suffix = same && same.length > 1 ? letters(same.indexOf(ref)) : ''
    const label = numeric(w.style) ? String(i + 1) : parenthetical(ref, w.style, suffix)
    return { ref, number: i + 1, suffix, label, spans: formatReference(ref, w.style, suffix) }
  })
  const byKey = new Map(lines.map((l) => [l.ref.key, l]))
  if (w.style === 'apa') {
    for (const section of sections)
      for (const token of section.tokens)
        token.cites.sort(
          (a, b) => (byKey.get(a.key)?.number ?? Infinity) - (byKey.get(b.key)?.number ?? Infinity),
        )
  }
  const usedIds = new Set(refs.map((r) => r.p.id))
  const selected = new Set(w.selected),
    verified = new Set(w.verified)
  const unused = w.selected.filter((id) => catalog.ids.has(id) && !usedIds.has(id))
  const unchecked = refs.filter((r) => !verified.has(r.p.id))
  const outside = refs.filter((r) => !selected.has(r.p.id))
  const incomplete = refs.filter((r) => !r.authors.length || !r.year || !hasSource(r))
  const repeated = new Set(
    [...catalog.keys].filter(([, list]) => list.length > 1).map(([key]) => key),
  )
  return {
    sections,
    lines,
    byKey,
    issues,
    unused,
    usage,
    unchecked,
    outside,
    incomplete,
    repeated,
    usedIds,
  }
}
export function hasSource(r: Reference) {
  if (r.kind === 'online' || r.kind === 'preprint') return !!(r.url || r.doi)
  if (['book', 'thesis', 'report', 'dataset'].includes(r.kind)) return !!(r.publisher || r.venue)
  return !!r.venue
}
export type Analysis = ReturnType<typeof analyze>
export function citationText(token: Token, a: Analysis, style: Style) {
  const items = token.cites.map(({ key, locator }) => {
    const row = a.byKey.get(key)
    const label = row ? row.label : '?' + (key || '空键')
    return { label, locator }
  })
  if (!numeric(style))
    return '(' + items.map((i) => [i.label, i.locator].filter(Boolean).join(', ')).join('; ') + ')'
  if (style === 'gb' && items.every((i) => !i.locator))
    return '[' + items.map((i) => i.label).join(', ') + ']'
  return items
    .map((i) => '[' + i.label + ']' + (i.locator ? ' (' + i.locator + ')' : ''))
    .join(', ')
}
export function renderBody(
  s: Analysis['sections'][number],
  literal: (v: string) => string,
  format: (t: Located) => string,
) {
  let out = '',
    offset = 0
  for (const token of s.tokens) {
    out += literal(s.text.slice(offset, token.start)) + format(token)
    offset = token.end
  }
  return out + literal(s.text.slice(offset))
}
