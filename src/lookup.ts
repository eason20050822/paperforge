import { citationBib, normalize, type Citation } from './bib'

export function identifier(raw: string) {
  const value = raw
    .trim()
    .replace(/^doi:\s*/i, '')
    .replace(/^https?:\/\/(?:dx\.)?doi\.org\//i, '')
  const arxiv = value
    .replace(
      /^(?:arxiv:\s*|10\.48550\/arxiv\.|https?:\/\/(?:www\.)?arxiv\.org\/(?:pdf|abs|html)\/)/i,
      '',
    )
    .replace(/\.pdf$/i, '')
  if (/^(?:\d{4}\.\d{4,5}|[a-z][a-z.-]*\/\d{7})(?:v[1-9]\d*)?$/i.test(arxiv))
    return { kind: 'arxiv', id: arxiv } as const
  if (/^10\.\d{4,9}\/[^\s?#]+$/i.test(value)) return { kind: 'doi', id: value } as const
  throw Error('请输入一个 DOI 或 arXiv 编号')
}
export type Source = 'Crossref' | 'arXiv' | 'DataCite'
const clean = (s: unknown) =>
  typeof s === 'string'
    ? normalize(
        s
          .replace(/<[^>]{1,500}>/g, ' ')
          .replace(/&amp;/gi, '&')
          .replace(/&lt;/g, '<')
          .replace(/&gt;/g, '>')
          .replace(/&quot;/g, '"')
          .replace(/&#39;/g, "'"),
      )
    : ''
type Person = {
  given?: string
  family?: string
  name?: string
  givenName?: string
  familyName?: string
}
function people(authors: Person[] = []) {
  return authors
    .map(
      (a) =>
        [a.given || a.givenName, a.family || a.familyName].filter(Boolean).join(' ') ||
        a.name ||
        '',
    )
    .map(clean)
    .filter(Boolean)
}
function citation(
  source: Source,
  id: string,
  title: string,
  authors: string[],
  year: string,
  abstract: string,
  venue: string,
  tags: string[],
  type: string,
  extra: Record<string, string> = {},
) {
  if (!title) throw Error('未找到可用的题录，请核对编号')
  const preprint = source !== 'Crossref'
  const c: Citation = {
    source,
    title,
    authors: authors.join(', '),
    year,
    venue,
    abstract,
    tags,
    doi: preprint ? '10.48550/arXiv.' + id.replace(/v\d+$/i, '') : id,
    arxiv: preprint ? id : '',
    bibtex: '',
  }
  c.bibtex = citationBib(
    c,
    authors,
    type,
    preprint
      ? {
          archivePrefix: 'arXiv',
          eprint: id,
          primaryClass: tags[0] || '',
          url: 'https://arxiv.org/abs/' + id,
        }
      : extra,
  )
  return c
}
export function parseAtom(xml: string, requested: string) {
  const root = new DOMParser().parseFromString(xml, 'application/xml')
  const entry = root.getElementsByTagNameNS('*', 'entry')[0]
  if (root.querySelector('parsererror') || !entry) throw Error('arXiv 没有匹配该编号的记录')
  const read = (key: string) => clean(entry.getElementsByTagNameNS('*', key)[0]?.textContent)
  const id = read('id').split('/abs/').pop() || requested
  if (
    id.toLowerCase().replace(/v\d+$/, '') !== requested.toLowerCase().replace(/v\d+$/, '') ||
    (/v\d+$/.test(requested) && id !== requested)
  )
    throw Error('arXiv 返回了不同的编号或版本')
  const authors = Array.from(entry.getElementsByTagNameNS('*', 'author'), (n) =>
    clean(n.getElementsByTagNameNS('*', 'name')[0]?.textContent),
  ).filter(Boolean)
  const tags = Array.from(entry.getElementsByTagNameNS('*', 'category'), (n) =>
    clean(n.getAttribute('term')),
  ).filter(Boolean)
  return citation(
    'arXiv',
    id,
    read('title'),
    authors,
    read('published').slice(0, 4),
    read('summary'),
    read('journal_ref') || 'arXiv',
    tags,
    'misc',
  )
}
export function lookupUrl(source: Source, id: string) {
  const escaped = encodeURIComponent(id)
  if (source === 'Crossref') return 'https://api.crossref.org/works/' + escaped
  if (source === 'arXiv') return 'https://export.arxiv.org/api/query?id_list=' + escaped
  return (
    'https://api.datacite.org/dois/10.48550/arXiv.' +
    escaped.replace(/v\d+$/i, '').replace(/%2F/gi, '/')
  )
}
export async function fetchCitation(raw: string, source: Source, signal?: AbortSignal) {
  const { kind, id } = identifier(raw)
  if ((kind === 'doi') !== (source === 'Crossref')) throw Error('编号与题录来源不匹配')
  if (typeof navigator !== 'undefined' && navigator.onLine === false)
    throw Error('当前离线。可以粘贴 BibTeX 或选择 .bib 文件。')
  const timeout = AbortSignal.timeout(14000)
  try {
    const r = await fetch(lookupUrl(source, id), {
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      redirect: 'error',
    })
    if (!r.ok)
      throw Error(
        r.status === 404
          ? '未找到这篇论文，请核对编号'
          : r.status === 429
            ? '查询过于频繁，请稍后再试'
            : '题录服务返回 HTTP ' + r.status,
      )
    if (source === 'arXiv') return parseAtom(await r.text(), id)
    const json = await r.json()
    if (source === 'Crossref') {
      const m = json?.message
      if (!m?.title?.[0]) throw Error('Crossref 未返回有效题录')
      const year = String(
        (m.issued || m.published || m['published-print'] || m['published-online'])?.[
          'date-parts'
        ]?.[0]?.[0] || '',
      )
      const kind =
        m.type === 'proceedings-article'
          ? 'inproceedings'
          : m.type === 'book'
            ? 'book'
            : m.type === 'journal-article'
              ? 'article'
              : 'misc'
      const tags = Array.isArray(m.subject) ? m.subject.map(clean).filter(Boolean) : []
      return citation(
        source,
        id,
        clean(m.title[0]),
        people(m.author),
        year,
        clean(m.abstract),
        clean(m['container-title']?.[0] || m.publisher),
        tags,
        kind,
        {
          volume: clean(m.volume),
          number: clean(m.issue),
          pages: clean(m.page).replace(/(\d)-(\d)/g, '$1--$2'),
          publisher: clean(m.publisher),
          url: clean(m.URL),
        },
      )
    }
    const a = json?.data?.attributes
    if (!a?.titles?.[0]?.title) throw Error('DataCite 未返回有效的 arXiv 题录')
    const version = id.match(/v(\d+)$/i)?.[1]
    if (version && String(a.version) !== version)
      throw Error('登记题录不对应指定版本，请改用 arXiv 原生接口或粘贴该版本的 BibTeX')
    const tags = (a.subjects || [])
      .filter((s: { subjectScheme?: string }) => s.subjectScheme === 'arXiv')
      .map(
        (s: { subject: string }) =>
          clean(s.subject).match(/\(([^()]+)\)$/)?.[1] || clean(s.subject),
      )
    const abstract = a.descriptions?.find(
      (v: { descriptionType: string }) => v.descriptionType === 'Abstract',
    )?.description
    return citation(
      source,
      id,
      clean(a.titles[0].title),
      people(a.creators),
      String(a.publicationYear || ''),
      clean(abstract),
      'arXiv',
      tags,
      'misc',
    )
  } catch (e) {
    if (signal?.aborted) throw Error('已取消查询')
    if (timeout.aborted) throw Error('查询超时，请稍后重试或粘贴 BibTeX')
    if (e instanceof TypeError || e instanceof SyntaxError)
      throw Error(
        source === 'arXiv'
          ? '浏览器无法读取 arXiv，可能受跨域限制。可切换到 DataCite 查询登记题录。'
          : '未能读取题录。请检查网络或改用本地 BibTeX。',
      )
    throw e
  }
}
