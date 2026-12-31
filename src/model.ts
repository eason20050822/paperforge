import { splitTerms, type Phrase } from './fulltext'
import { excerptText, type Region } from './region'
export const statuses = ['未读', '精读中', '已吃透'] as const
export const fields = {
  question: '研究问题',
  method: '核心方法',
  data: '数据集与基线',
  metrics: '核心实验指标',
  innovation: '创新点',
  limits: '局限与启发',
  bibtex: 'BibTeX',
}
export type Field = keyof typeof fields
export const keys = Object.keys(fields) as Field[]
export type Notes = Record<Field, string>
export type Status = (typeof statuses)[number]
export interface Excerpt {
  id: string
  page: number
  text: string
  color: string
  rects?: number[][]
  region?: Region
}
export const relations = ['承接', '对比', '改进'] as const
export type Relation = (typeof relations)[number]
export type ComparisonNote = {
  id: string
  note: string
  sourcePage: number
  targetPage: number
  at: number
}
export type PaperEdge = { target: string; kind: Relation; notes?: ComparisonNote[] }
export type Draft = { values: Notes; originals: Partial<Notes>; model: string; pages: number }
export const publicationTypes = {
  article: '期刊文章',
  inproceedings: '会议论文',
  book: '专著',
  incollection: '专著章节',
  mastersthesis: '硕士论文',
  phdthesis: '博士论文',
  techreport: '报告',
  online: '网络资源',
  dataset: '数据集',
  misc: '其他',
}
export const publicationFields = {
  volume: '卷号',
  number: '期号',
  pages: '起止页码',
  address: '出版地',
  publisher: '出版者或授予单位',
  url: '资料网址',
  urldate: '引用日期',
}
export type Publication = { type?: keyof typeof publicationTypes } & Partial<
  Record<keyof typeof publicationFields, string>
>
export function validPublication(value: unknown) {
  return (
    !!value &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    Object.entries(value).every(
      ([name, content]) =>
        typeof content === 'string' &&
        !!content.trim() &&
        (name === 'type'
          ? Object.hasOwn(publicationTypes, content)
          : Object.hasOwn(publicationFields, name)),
    )
  )
}
export interface Paper extends Notes {
  pdfKey?: string
  citekey?: string
  publication?: Publication
  abstract?: string
  doi?: string
  arxiv?: string
  topics?: string[]
  methods?: string[]
  dimensions?: string[]
  datasets?: string[]
  edges?: PaperEdge[]
  draft?: Draft
  id: string
  title: string
  authors: string
  venue: string
  year: string
  tags: string[]
  status: Status
  rating: number
  excerpts: Excerpt[]
  firstPage: string
  pages: number
  size: number
  added: number
  updated: number
  finished?: number
  sample?: boolean
  lessonId?: string
  extra: Record<string, string>
}
export const emptyNotes: Notes = {
  question: '',
  method: '',
  data: '',
  metrics: '',
  innovation: '',
  limits: '',
  bibtex: '',
}
export function makeBib(p: Pick<Paper, 'title' | 'authors' | 'year' | 'venue' | 'id' | 'sample'>) {
  const clean = (s: string) => s.replace(/[{}]/g, '')
  const key = p.id.replace(/[^a-z0-9]/gi, '').slice(0, 10)
  return [
    '@misc{' + (p.sample ? 'demo' : 'paper') + key + ',',
    '  title = {' + clean(p.title) + '},',
    '  author = {' + clean(p.authors).replace(/,\s*/g, ' and ') + '},',
    '  year = {' + clean(p.year) + '},',
    '  note = {' + (p.sample ? '教学示例，模拟数据，请勿引用' : clean(p.venue)) + '}',
    '}',
  ].join('\n')
}

export { parseBib } from './bib'

export const columns: Record<string, string> = {
  source: '年份 / 出处',
  question: fields.question,
  method: fields.method,
  data: '数据集',
  metrics: '关键指标',
  limits: '主要局限',
  innovation: fields.innovation,
  authors: '作者',
  tags: '标签',
  status: '阅读状态',
  rating: '评分',
  excerpts: '原文摘录',
  bibtex: 'BibTeX',
  abstract: '摘要',
  doi: 'DOI',
  arxiv: 'arXiv',
  topics: '研究主题',
  datasets: '数据集名称',
  methods: '方法类别',
  dimensions: '评测维度',
  citekey: '引用键',
}
export const defaults = Object.keys(columns).slice(0, 6)
export type Column = { key: string; label: string }
export const defaultColumns: Column[] = defaults.map((key) => ({ key, label: columns[key] }))
export function value(p: Paper, key: string): string {
  switch (key) {
    case 'source':
      return [p.year, p.venue].filter(Boolean).join(' · ')
    case 'tags':
      return p.tags.join('、')
    case 'rating':
      return p.rating ? p.rating + '/5' : ''
    case 'excerpts':
      return p.excerpts.map((e) => 'p.' + e.page + ' ' + excerptText(e)).join('\n')
    default:
      return key.startsWith('extra-') ? p.extra[key] || '' : String(p[key as keyof Paper] ?? '')
  }
}
const collator = new Intl.Collator('zh-CN', { numeric: true, sensitivity: 'base' })
export function order(papers: Paper[], key: string, dir: 1 | -1) {
  return [...papers].sort((a, b) => {
    const x = value(a, key),
      y = value(b, key)
    if (!x || !y) return Number(!x) - Number(!y)
    if (key === 'status') return (statuses.indexOf(a.status) - statuses.indexOf(b.status)) * dir
    return collator.compare(x, y) * dir
  })
}
export function move<T>(list: T[], index: number, delta: number) {
  const copy = [...list]
  if (index + delta < 0 || index + delta >= copy.length || index < 0 || index >= copy.length)
    return copy
  copy.splice(index + delta, 0, ...copy.splice(index, 1))
  return copy
}
export function startOfWeek(date = new Date()) {
  const d = new Date(date)
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7))
  d.setHours(0, 0, 0, 0)
  return d.getTime()
}
export const dateText = (t: number) => new Date(t).toLocaleDateString('sv-SE')
export const sizeText = (s: number) =>
  s > 1048576 ? (s / 1048576).toFixed(1) + ' MB' : (s / 1024).toFixed(1) + ' KB'
export const colors = ['#ffe175', '#89e3bd', '#a7cafa', '#fab3cc']
export function withStatus(status: Status): Partial<Paper> {
  return { status, finished: status === '已吃透' ? Date.now() : undefined }
}

export type Hit = {
  id: string
  field: string
  label: string
  snippet: string
  word: string
  page?: number
  matches?: Phrase[]
}
export const terms = splitTerms
export function highlightParts(s: string, q: string) {
  const words = terms(q).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
  return words.length ? s.split(new RegExp('(' + words.join('|') + ')', 'ig')) : [s]
}
const searchable = [
  'title',
  'authors',
  'tags',
  'source',
  'status',
  'abstract',
  'doi',
  'arxiv',
  'topics',
  'datasets',
  'methods',
  'dimensions',
  'citekey',
  ...keys,
]
export class SearchIndex {
  private records = new Map<
    string,
    { full: string; items: { key: string; text: string; lower: string }[] }
  >()
  put(p: Paper) {
    const pairs = searchable
      .map((k) => [k, value(p, k)])
      .concat(
        p.excerpts.map((e) => ['excerpt-' + e.id, excerptText(e)]),
        (p.edges || []).flatMap((edge) =>
          (edge.notes || []).map((note) => ['pair-' + edge.target + '/' + note.id, note.note]),
        ),
        Object.entries(p.extra),
      )
    const items = pairs.map(([key, text]) => ({ key, text, lower: text.toLowerCase() }))
    this.records.set(p.id, { items, full: items.map((x) => x.lower).join('\n') })
  }
  delete(id: string) {
    this.records.delete(id)
  }
  search(query: string, excerptsOnly = false): Hit[] {
    const words = terms(query)
    if (!words.length) return []
    const result: Hit[] = []
    for (const [id, doc] of this.records) {
      if (!words.every((w) => doc.full.includes(w))) continue
      const phrase = words.join(' ')
      if (excerptsOnly) {
        for (const item of doc.items) {
          if (!item.key.startsWith('excerpt-') || !words.every((w) => item.lower.includes(w)))
            continue
          const word = item.lower.includes(phrase) ? phrase : words[0]
          const start = Math.max(0, item.lower.indexOf(word) - 32)
          result.push({
            id,
            field: item.key,
            word,
            label: '原文摘录',
            snippet: (start ? '…' : '') + item.text.slice(start, start + 116),
          })
        }
        continue
      }
      let item = doc.items[0],
        best = 0
      for (const field of doc.items) {
        if (field.lower.includes(phrase)) {
          item = field
          break
        }
        const score = words.filter((w) => field.lower.includes(w)).length
        if (score > best) {
          item = field
          best = score
        }
      }
      const word = item.lower.includes(phrase) ? phrase : words.find((w) => item.lower.includes(w))!
      const start = Math.max(0, item.lower.indexOf(word) - 32)
      result.push({
        id,
        field: item.key,
        label:
          item.key === 'title'
            ? '标题'
            : item.key.startsWith('excerpt-')
              ? '原文摘录'
              : item.key.startsWith('pair-')
                ? '双篇对照'
                : columns[item.key] || '自定义列',
        snippet: (start ? '…' : '') + item.text.slice(start, start + 116),
        word,
      })
    }
    return result
  }
}
