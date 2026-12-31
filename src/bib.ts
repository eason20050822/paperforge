export type Citation = {
  title: string
  authors: string
  year: string
  venue: string
  abstract: string
  doi: string
  arxiv: string
  bibtex: string
  tags: string[]
  source: string
}
export type BibRecord = Citation & {
  key: string
  entryType: string
  fields: Record<string, string>
  contributors: string[]
  legacy: { authors: string; title: string; venue: string }
}

export const normalize = (s: string) => s.normalize('NFKC').replace(/\s+/g, ' ').trim()
function legacyNames(s: string) {
  return s
    .split(/\s+and\s+/i)
    .map((a) => a.replace(/^([^,]+),\s*(.+)$/, '$2 $1'))
    .join(', ')
}
const plain = (s: string) => normalize(s.replace(/[{}]/g, '').replace(/\\([%&_$#])/g, '$1'))
const marks: Record<string, string> = {
  "'": '\u0301',
  '`': '\u0300',
  '^': '\u0302',
  '"': '\u0308',
  '~': '\u0303',
  '=': '\u0304',
  '.': '\u0307',
  u: '\u0306',
  v: '\u030c',
  H: '\u030b',
  c: '\u0327',
  k: '\u0328',
  r: '\u030a',
  d: '\u0323',
  b: '\u0331',
}
const letters: Record<string, string> = {
  ae: 'æ',
  AE: 'Æ',
  oe: 'œ',
  OE: 'Œ',
  aa: 'å',
  AA: 'Å',
  o: 'ø',
  O: 'Ø',
  ss: 'ß',
  l: 'ł',
  L: 'Ł',
  dh: 'ð',
  DH: 'Ð',
  th: 'þ',
  TH: 'Þ',
}
// Decode the small set of TeX letters used in bibliographies as plain Unicode.
// Unknown commands stay literal and are escaped by the export layer.
function bibText(raw: string) {
  if (!raw.includes('\\')) return plain(raw)
  return plain(
    raw
      .replace(
        /\\(['`^"~=.]|[uvHckrdb](?![a-zA-Z]))\s*(?:\{(\\[ij]|[a-zA-Z])\}|(\\[ij](?![a-zA-Z])|[a-zA-Z]))/g,
        (_, command: string, grouped: string, bare: string) =>
          (grouped || bare).replace('\\', '') + marks[command],
      )
      .replace(
        /\\(ae|AE|oe|OE|aa|AA|o|O|ss|l|L|dh|DH|th|TH)(?![a-zA-Z])(?:\{\})?/g,
        (_, key: string) => letters[key],
      ),
  )
}
const list = (s: string) => [
  ...new Set(
    s
      .split(/[,，;；、]/)
      .map(normalize)
      .filter(Boolean),
  ),
]
// Skip escaped delimiters. Quoted strings can themselves contain balanced braced groups.
function endOf(s: string, at: number) {
  const close = s[at] === '(' ? ')' : s[at] === '"' ? '"' : '}'
  let depth = 0,
    quoted = false
  for (let i = at + 1; i < s.length; i++) {
    const ch = s[i]
    if (ch === '\\') {
      i++
      continue
    }
    if (!depth && !quoted && ch === close) return i
    if (ch === '{') depth++
    else if (ch === '}') depth--
    else if (!depth && ch === '"' && close !== '"') quoted = !quoted
  }
  throw Error('BibTeX 括号或引号未闭合')
}
// In BibTeX a protected author can itself contain commas and the word "and".
// Preserve that boundary until after the top-level names have been separated.
function contributorsOf(raw: string) {
  const parts: string[] = []
  let depth = 0,
    start = 0
  for (const token of raw.matchAll(/\\.|[{}]|\s+and\s+/gi)) {
    if (token[0][0] === '\\') continue
    if (token[0] === '{') depth++
    else if (token[0] === '}') depth--
    else if (depth === 0) {
      parts.push(raw.slice(start, token.index))
      start = token.index + token[0].length
    }
  }
  parts.push(raw.slice(start))
  return parts
    .map((part) => {
      const s = part.trim()
      const literal = s[0] === '{' && endOf(s, 0) === s.length - 1
      const name = bibText(s)
      return literal && name ? '{' + name + '}' : name
    })
    .filter(Boolean)
}
function displayName(name: string) {
  if (name.startsWith('{')) return name.slice(1, -1)
  const [family, ...rest] = name.split(/\s*,\s*/)
  return [rest.pop(), family, ...rest].filter(Boolean).join(' ')
}
const venueOf = (f: Record<string, string>, arxiv: string) =>
  f.booktitle || f.journal || f.journaltitle || f.publisher || f.note || (arxiv ? 'arXiv' : '')
function fieldsOf(body: string, macros: Map<string, string>) {
  const fields: Record<string, string> = Object.create(null)
  let i = 0
  while (i < body.length) {
    const m = /^[\s,]*([a-z][\w:-]*)\s*=\s*/i.exec(body.slice(i))
    if (!m) {
      if (!body.slice(i).replace(/[\s,]/g, '')) break
      throw Error('无法解析字段 ' + body.slice(i, i + 20))
    }
    i += m[0].length
    let result = ''
    while (i < body.length) {
      while (/\s/.test(body[i])) i++
      if (body[i] === '{' || body[i] === '"') {
        const end = endOf(body, i)
        result += body.slice(i + 1, end)
        i = end + 1
      } else {
        const v = /^[^\s,#]+/.exec(body.slice(i))?.[0] || ''
        if (!v) throw Error('字段值缺失')
        result += macros.get(v.toLowerCase()) ?? v
        i += v.length
      }
      while (/\s/.test(body[i])) i++
      if (body[i] !== '#') break
      i++
    }
    fields[m[1].toLowerCase()] = result
  }
  return fields
}

export function parseBibliography(input: string) {
  const s = input.replace(/^\s*%.*$/gm, '')
  const head = /@([a-z]+)\s*([({])/gi
  const macros = new Map<string, string>()
  const definitions: string[] = []
  const records: BibRecord[] = []
  const errors: string[] = []
  let entry: RegExpExecArray | null
  while ((entry = head.exec(s))) {
    const type = entry[1].toLowerCase()
    if (type === 'comment' || type === 'preamble') {
      try {
        head.lastIndex = endOf(s, head.lastIndex - 1) + 1
      } catch {
        /* ignore comments */
      }
      continue
    }
    const start = entry.index
    try {
      const end = endOf(s, head.lastIndex - 1)
      const inner = s.slice(head.lastIndex, end)
      head.lastIndex = end + 1
      if (type === 'string') {
        definitions.push(s.slice(start, end + 1))
        for (const [k, v] of Object.entries(fieldsOf(inner, macros))) macros.set(k, v)
        continue
      }
      const comma = inner.indexOf(',')
      if (comma < 0) throw Error('缺少引用键或字段')
      const raw = fieldsOf(inner.slice(comma + 1), macros)
      const f = Object.fromEntries(Object.entries(raw).map(([k, v]) => [k, bibText(v)]))
      const contributors = contributorsOf(raw.author || '')
      if (!f.title) throw Error('缺少标题')
      const doi = (f.doi || '').replace(/^https?:\/\/(?:dx\.)?doi.org\//i, '')
      const arxiv = (f.eprint || doi.match(/^10\.48550\/arxiv\.(.+)$/i)?.[1] || '').replace(
        /^arxiv:\s*/i,
        '',
      )
      records.push({
        key: inner.slice(0, comma).trim(),
        entryType: type,
        fields: f,
        title: f.title,
        contributors,
        authors: contributors.map(displayName).join(', '),
        // Recognize, but never rewrite, old cards generated by v1/v2's parser.
        legacy: {
          authors: legacyNames(plain(raw.author || '')),
          title: plain(raw.title),
          venue: plain(venueOf(raw, arxiv)),
        },
        year: f.year || f.date?.slice(0, 4) || '',
        venue: venueOf(f, arxiv),
        abstract: f.abstract || '',
        doi,
        arxiv,
        tags: list(f.keywords || f.keyword || ''),
        bibtex: [...definitions, s.slice(start, end + 1).trim()].join('\n'),
        source: 'BibTeX',
      })
    } catch (err) {
      errors.push('第 ' + s.slice(0, start).split('\n').length + ' 行 · ' + (err as Error).message)
    }
  }
  if (!records.length && !errors.length) errors.push('未找到有效的 BibTeX 条目')
  return { records, errors }
}

export function parseBib(text: string) {
  const { records, errors } = parseBibliography(text)
  if (!records.length) throw Error(errors[0])
  const { title, authors, year, venue } = records[0]
  return { title, authors, year, venue }
}
export function citationBib(
  c: Citation,
  authors: string[],
  type: string,
  extra: Record<string, string> = {},
) {
  const key =
    ((authors[0] || 'paper').split(/\s+/).pop() || 'paper').replace(/[^a-z0-9]/gi, '') || 'paper'
  const ident = (c.arxiv || c.doi).replace(/[^a-z0-9]/gi, '').slice(-14)
  const fields: Record<string, string> = {
    title: c.title,
    author: authors.join(' and '),
    year: c.year,
    ...(type === 'article' || type === 'inproceedings'
      ? { [type === 'article' ? 'journal' : 'booktitle']: c.venue }
      : {}),
    doi: c.doi,
    ...extra,
  }
  const safe = (v: string) => v.replace(/[{}]/g, '').replace(/[&$%#_]/g, '\\$&')
  const lines = Object.entries(fields)
    .filter(([, v]) => !!v)
    .map(([k, v]) => {
      const escaped =
        k === 'author'
          ? authors
              .map((name) => (/\s+and\s+/i.test(name) ? '{' + safe(name) + '}' : safe(name)))
              .join(' and ')
          : safe(v)
      return '  ' + k + ' = {' + escaped + '}'
    })
  return '@' + type + '{' + key + c.year + ident + ',\n' + lines.join(',\n') + '\n}'
}
type Identity = { title: string; doi?: string; arxiv?: string }
export function duplicateRows(rows: Identity[], library: Identity[]) {
  const known = new Set<string>()
  const duplicates = new Set<number>()
  function register(p: Identity) {
    const labels = ['title:' + normalize(p.title).toLowerCase()]
    if (p.doi)
      labels.push(
        'doi:' +
          normalize(p.doi)
            .toLowerCase()
            .replace(/^https?:\/\/(?:dx\.)?doi\.org\//, ''),
      )
    if (p.arxiv)
      labels.push(
        'arxiv:' +
          normalize(p.arxiv)
            .toLowerCase()
            .replace(/^arxiv:\s*/, ''),
      )
    const seen = labels.some((key) => known.has(key))
    labels.forEach((key) => known.add(key))
    return seen
  }
  for (const paper of library) register(paper)
  rows.forEach((row, i) => {
    if (register(row)) duplicates.add(i)
  })
  return duplicates
}
