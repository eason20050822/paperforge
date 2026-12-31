import { parseBibliography, normalize } from './bib'
import { makeBib, type Paper } from './model'

export const styles = { gb: 'GB/T 7714-2015', ieee: 'IEEE', acl: 'ACL', apa: 'APA 7' }
export type Style = keyof typeof styles
export const numeric = (s: Style) => s === 'gb' || s === 'ieee'
export const validKey = (s: string) => /^[\p{L}\p{N}_.:+/-]+$/u.test(s) && s.length <= 180
type Author = { family: string; given: string; literal: boolean; suffix?: string }
const cjk = (s: string) => /\p{Script=Han}/u.test(s)
const person = (value: string): Author => {
  const full = normalize(value)
  if (
    /^\{.*\}$/.test(full) ||
    (!/[ ,]/.test(full) && cjk(full)) ||
    /\b(?:Association|Organization|Committee|Council|Consortium|University|Group|Institute|Team|Foundation|Collaboration|Laboratory|Research|Academy|Alliance)\b/i.test(
      full,
    )
  )
    return { family: full.replace(/[{}]/g, ''), given: '', literal: true }
  const [surname, ...rest] = full.split(/\s*,\s*/)
  if (rest.length)
    return { family: surname, given: rest.pop()!, suffix: rest.join(', '), literal: false }
  const parts = full.split(/\s+/)
  const family = parts.splice(-1)
  while (
    parts.length > 1 &&
    /^(de|la|del|du|van|von|den|der|di|da|dos|le|al)$/i.test(parts.at(-1)!)
  )
    family.unshift(parts.pop()!)
  return { family: family.join(' '), given: parts.join(' '), literal: false }
}
const initials = (a: Author, gb = false) =>
  a.given
    .split(/\s+/)
    .map((w) =>
      w
        .split('-')
        .map((part) => {
          const chars = part.match(/[\p{L}](?=\.|$)/gu)
          const first =
            chars?.length && /^(?:\p{L}\.){2,}$/u.test(part)
              ? chars
              : [part.match(/\p{L}/u)?.[0] || '']
          return first
            .filter(Boolean)
            .map((ch) => ch.toUpperCase() + (gb ? '' : '.'))
            .join(gb ? '' : ' ')
        })
        .join('-'),
    )
    .filter(Boolean)
    .join(' ')
const fullName = (a: Author) => [a.given, a.family, a.suffix].filter(Boolean).join(' ')
const list = (names: string[], conjunction: string, oxford = true) => {
  if (names.length < 2) return names.join('')
  const last = names.at(-1)
  const comma = oxford && names.length > 2 ? ',' : ''
  return names.slice(0, -1).join(', ') + comma + ' ' + conjunction + ' ' + last
}
const join = (parts: string[], sep = ', ') => parts.filter(Boolean).join(sep)
const end = (s: string) => (!s || /[.!?。！？]$/.test(s) ? s : s + '.')
const bookTypes = ['book', 'collection', 'proceedings', 'manual']
const degreeTypes = ['phdthesis', 'mastersthesis', 'thesis']
const confTypes = ['inproceedings', 'conference']
const chapterTypes = ['inbook', 'incollection']
function genre(type: string, preprint: boolean, online: boolean): keyof typeof code {
  if (preprint) return 'preprint'
  if (confTypes.includes(type)) return 'conference'
  if (chapterTypes.includes(type)) return 'chapter'
  if (type === 'article' || type === 'periodical') return 'article'
  if (bookTypes.includes(type)) return 'book'
  if (degreeTypes.includes(type)) return 'thesis'
  if (type === 'techreport' || type === 'report') return 'report'
  if (type === 'dataset') return 'dataset'
  if (type === 'patent') return 'patent'
  return online || type === 'online' || type === 'electronic' ? 'online' : 'other'
}
export function reference(p: Paper) {
  const record = parseBibliography(p.bibtex || '').records[0]
  const { type: override, ...changes } = p.publication || {}
  const fields: Record<string, string> = { ...record?.fields, ...changes }
  const key =
    [p.citekey, record?.key].find((k): k is string => !!k && validKey(k)) ||
    parseBibliography(makeBib(p)).records[0]?.key ||
    'paper' + p.id
  const type = override || record?.entryType || 'misc'
  const title = normalize(
    record && p.title === record.legacy.title ? record.title : p.title || fields.title || '',
  )
  const authorNames = normalize(p.authors || record?.authors || '')
  const parts =
    record && (authorNames === record.authors || authorNames === record.legacy.authors)
      ? record.contributors
      : authorNames.split(/\s+and\s+|[,，;；、]/i)
  const authors = parts
    .map((v) => v.trim())
    .filter(Boolean)
    .map(person)
  const doi = (p.doi || record?.doi || '')
    .trim()
    .replace(/^(?:doi:\s*|https?:\/\/(?:dx\.)?doi\.org\/)/i, '')
  const arxiv = p.arxiv || record?.arxiv || ''
  const year = normalize(p.year || record?.year || '')
  const volume = fields.volume || '',
    issue = fields.number || fields.issue || ''
  const pages = (fields.pages || fields.eid || fields.articleno || '').replace(
    /\s*(?:-+|[–—])\s*/g,
    '–',
  )
  const venue = normalize(
    record && p.venue === record.legacy.venue ? record.venue : p.venue || record?.venue || '',
  )
  const publisher =
    fields.publisher || fields.school || fields.institution || fields.organization || ''
  const address = fields.address || fields.location || ''
  const url = fields.url || (arxiv ? 'https://arxiv.org/abs/' + arxiv : '')
  const kind = genre(
    type,
    !override &&
      !!arxiv &&
      (!['article', 'inproceedings', 'conference'].includes(type) ||
        /^(?:arxiv|preprint)/i.test(venue)),
    !!url,
  )
  const authorsSort = authors.map((n) => join([n.family, n.given, n.suffix || ''], ' ')).join(', ')
  const authorYear =
    authors.length === 1
      ? authors[0].family
      : authors.length === 2
        ? authors.map((a) => a.family).join(' and ')
        : authors.length
          ? authors[0].family + ' et al.'
          : title
  return {
    p,
    key,
    fields,
    title,
    year,
    type,
    kind,
    authors,
    authorsSort,
    authorYear,
    venue,
    volume,
    issue,
    pages,
    publisher,
    address,
    doi,
    arxiv,
    url,
  }
}
export type Reference = ReturnType<typeof reference>
export function catalog(papers: Paper[]) {
  const ids = new Map<string, Reference>()
  const keys = new Map<string, Reference[]>()
  for (const p of papers) {
    const r = reference(p)
    ids.set(p.id, r)
    if (!keys.has(r.key)) keys.set(r.key, [])
    keys.get(r.key)!.push(r)
  }
  return { ids, keys }
}
export type Catalog = ReturnType<typeof catalog>
export function authorLine(r: Reference, style: Style) {
  const authors = r.authors
  if (!authors.length) return ''
  switch (style) {
    case 'gb': {
      const names = authors
        .slice(0, 3)
        .map((a) =>
          a.literal
            ? a.family
            : join([a.family.toUpperCase(), initials(a, true), a.suffix || ''], ' '),
        )
      if (authors.length > 3) names.push(cjk(names[0]) ? '等' : 'et al.')
      return names.join(', ')
    }
    case 'ieee': {
      const names = authors.map((a) => join([initials(a), a.family, a.suffix || ''], ' '))
      return names.length > 6 ? names[0] + ' et al.' : list(names, 'and')
    }
    case 'acl':
      return list(authors.map(fullName), 'and')
    case 'apa': {
      const names = authors.map((a) => join([a.family, initials(a), a.suffix || '']))
      if (names.length > 20) return names.slice(0, 19).join(', ') + ', … ' + names.at(-1)
      return names.length === 2 ? names.join(', & ') : list(names, '&')
    }
  }
}
export function parenthetical(r: Reference, s: Style, suffix = '') {
  const last =
    s === 'apa' && r.authors.length === 2
      ? r.authors.map((a) => a.family).join(' & ')
      : r.authorYear
  return last + ', ' + (r.year || 'n.d.') + suffix
}
const code = {
  conference: 'C',
  article: 'J',
  chapter: 'M',
  book: 'M',
  thesis: 'D',
  report: 'R',
  dataset: 'DS',
  patent: 'P',
  preprint: 'EB',
  online: 'EB',
  other: 'Z',
}
export type Span = { text: string; italic?: boolean }
export function formatReference(r: Reference, style: Style, suffix = ''): Span[] {
  const { kind, title, venue, year, volume, issue, pages, doi, arxiv, url, fields } = r
  const author = authorLine(r, style)
  const isIn = kind === 'conference' || kind === 'chapter'
  const isOnline = kind === 'preprint' || kind === 'online'
  const book = kind === 'book'
  const article = kind === 'article'
  const place = join(
    [r.address, r.publisher || (kind === 'thesis' || kind === 'report' || book ? venue : '')],
    ': ',
  )
  const journal = volume + (issue ? '(' + issue + ')' : '')
  const access = fields.urldate || fields.accessdate
  const pageRange = pages ? (/[–,]/.test(pages) ? 'pp. ' : 'p. ') + pages : ''
  const doiUrl = doi ? 'https://doi.org/' + doi : url
  const out: Span[] = []
  const add = (text: string, italic = false) => {
    if (text) out.push({ text, italic })
  }
  const finish = () => {
    if (out.length && !/[.?!。！？]$/.test(out.at(-1)!.text)) add('.')
  }
  const tail = (content: string) => {
    if (content) add(' ' + content)
  }
  const pubDate = (year || 'n.d.') + suffix
  const resource = kind === 'preprint' && arxiv ? 'arXiv:' + arxiv : venue
  if (style === 'gb') {
    if (author) add(end(author) + ' ')
    const id = r.type === 'proceedings' ? 'C' : code[kind]
    const online = isOnline || !!(url && access)
    add(title + '[' + id + (online ? '/OL' : '') + ']')
    if (isIn) {
      const inName = join([fields.editor || '', venue], '. ')
      if (inName) add('//' + inName)
    }
    let rest = article
      ? join([venue, year, journal])
      : isOnline
        ? join([resource, year])
        : join([place || (!isIn ? venue : ''), year])
    if (pages) rest += (rest ? ': ' : '') + pages.replace(/–/g, '-')
    if (rest) add('. ' + rest)
    if (online && access) add('[' + access + ']')
    finish()
    if (online && url) tail(end(url))
    if (doi) tail(end('DOI: ' + doi))
  } else if (style === 'ieee') {
    if (author) add(author + ', ')
    if (book) {
      add(title, true)
      finish()
      tail(join([place, year, doi ? 'doi: ' + doi : '']))
    } else {
      const inName = article || isIn || isOnline ? resource : ''
      const more = join([
        article && volume ? 'vol. ' + volume : '',
        issue ? 'no. ' + issue : '',
        article ? pageRange : place,
        year,
        !article ? pageRange : '',
        doi ? 'doi: ' + doi : '',
      ])
      add('“' + title + (more || inName ? ',' : '.') + '”')
      if (inName) {
        add(isIn ? ' in ' : ' ')
        add(inName, true)
      }
      if (more) add((inName ? ', ' : ' ') + more)
    }
    finish()
    if (url && !doi) tail('[Online]. Available: ' + url)
  } else if (style === 'acl') {
    if (author) add(end(author) + ' ')
    add(end(pubDate) + ' ')
    add(end(title), book)
    if (article || isIn) {
      add(isIn ? ' In ' : ' ')
      add(venue, true)
      const details = article
        ? join([journal, pages], ':')
        : join([pages ? 'pages ' + pages : '', r.address])
      if (details) add((venue ? ', ' : '') + details)
      finish()
      if (!article && r.publisher) tail(end(r.publisher))
    } else tail(end(isOnline ? resource : place || venue))
    if (doiUrl) tail(doiUrl)
  } else {
    if (author) add(end(author) + ' ')
    add('(' + pubDate + '). ')
    add(end(title), book || kind === 'thesis' || isOnline)
    if (article) {
      if (venue || journal) add(' ')
      add(join([venue, volume]), true)
      if (issue) add('(' + issue + ')')
      if (pages) add((venue || journal ? ', ' : ' ') + pages)
    } else if (isIn) {
      if (venue) {
        add(' In ')
        add(venue, true)
      }
      if (pageRange) tail('(' + pageRange + ')')
      finish()
      if (r.publisher) tail(r.publisher)
    } else if (kind === 'thesis')
      tail(
        '[' +
          join([
            r.type === 'mastersthesis' ? 'Master’s thesis' : 'Doctoral dissertation',
            r.publisher || venue,
          ]) +
          ']',
      )
    else tail(isOnline ? (arxiv ? 'arXiv' : venue) : r.publisher || venue)
    finish()
    if (doiUrl) tail(doiUrl)
  }
  if (r.p.sample) add(' 〔教学示例〕')
  return out
}
export const plain = (spans: Span[]) => spans.map((f) => f.text).join('')
export function sortReferences(refs: Reference[], style: Style) {
  if (numeric(style)) return refs
  const compare = new Intl.Collator('en', { sensitivity: 'base', numeric: true })
  return [...refs].sort(
    (a, b) =>
      compare.compare(a.authorsSort || a.title, b.authorsSort || b.title) ||
      compare.compare(a.year, b.year) ||
      compare.compare(a.title, b.title) ||
      compare.compare(a.key, b.key),
  )
}
export function bibAuthors(r: Reference, escape: (s: string) => string = (s) => s) {
  return r.authors
    .map((a) =>
      a.literal ? '{' + escape(a.family) + '}' : escape(join([a.family, a.suffix || '', a.given])),
    )
    .join(' and ')
}
