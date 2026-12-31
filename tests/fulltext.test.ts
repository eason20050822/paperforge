import { describe, it, expect } from 'vitest'
import {
  occurrences,
  matchWindow,
  BodyIndex,
  fold,
  grams,
  blankFilters,
  matchesFilters,
  splitTerms,
  normalizePdfHan,
} from '../src/fulltext'
import { SearchIndex, emptyNotes, type Paper } from '../src/model'
const block = (id: string, page: number, text: string, stamp = 'v1') => ({ id, page, text, stamp })
describe('PDF page index', () => {
  it('restores Han glyphs printed as radical characters without changing offsets, formulae or punctuation', () => {
    const raw = '参考⽂献。⻓尾实体对⽐，H₂O 与 x²。'
    const normal = '参考文献。长尾实体对比，H₂O 与 x²。'
    expect(normalizePdfHan(raw)).toBe(normal)
    expect(normal.length).toBe(raw.length)
    const db = new BodyIndex()
    db.put(block('linux', 1, raw))
    expect(db.query('参考文献').count).toBe(1)
    const hit = db.query('长尾实体对比').hits[0]
    expect(hit.snippet).toContain('长尾实体对比')
    expect(matchWindow(raw, hit.matches[0])).toMatchObject({
      begin: 5,
      end: 11,
      sentence: '长尾实体对比，H₂O 与 x²。',
    })
  })
  it('maps Han text, ligatures, fullwidth numbers and broken words back to original spans', () => {
    const offsets: number[] = []
    const raw = '实体 \n 链接: ﬁne-tune ２０２５ / evalua-\n tion'
    const s = fold(raw, offsets)
    expect(s).toBe('实体链接:fine-tune2025/evaluation')
    expect(offsets).toHaveLength(s.length + 1)
    expect(raw.slice(offsets[s.indexOf('evaluation')], offsets.at(-1))).toBe('evalua-\n tion')
    expect(grams(fold('GPT知识图谱LM123'))).toEqual(
      new Set(['gpt', '知', '识', '图', '谱', '知识', '识图', '图谱', 'lm1', 'm12', '123']),
    )
  })
  it('distinguishes a phrase from independent mixed terms and returns marked context', () => {
    const db = new BodyIndex()
    db.put(block('a', 2, 'Large systems apply a language model to 人物识别。'))
    db.put(block('b', 3, 'A large\nlanguage   model 人物识别'))
    db.put(block('b', 4, ' No related text.'))
    db.put(block('c', 1, '  '))
    expect(db.size).toBe(3)
    expect(splitTerms(' “language model” 人物  人物 ')).toEqual(['language model', '人物'])
    const r = db.query('Large language model 人物')
    expect(r.hits.map((h) => [h.id, h.page])).toEqual([
      ['b', 3],
      ['a', 2],
    ])
    expect(db.query('"large language model"').hits).toHaveLength(1)
    expect(db.query('语言')).toEqual({ count: 0, hits: [] })
    expect(db.query('物', ['b']).count).toBe(1)
    expect(db.query('人物', []).count).toBe(0)
    const h = db.query('model 人物', undefined, 1)
    expect(h.count).toBe(2)
    expect(h.hits).toHaveLength(1)
    const { snippet, marks } = r.hits[0]
    expect(snippet.slice(...marks[0]).trim()).toBe('large\nlanguage   model 人物')
  })
  it('removes pages after overwrite, deletion, PDF replacement or shrinking', () => {
    const db = new BodyIndex()
    db.put(block('x', 1, 'A Graph'))
    db.put(block('x', 1, 'Semantic match'))
    db.put(block('x', 2, 'A hidden chapter'))
    db.put(block('y', 1, '中文内容'))
    expect(db.query('graph').count).toBe(0)
    db.retain([{ id: 'x', stamp: 'v1', pages: 1 }])
    expect(db.size).toBe(1)
    expect(db.query('semantic').count).toBe(1)
    db.retain([{ id: 'x', stamp: 'v2', pages: 1 }])
    expect(db.size).toBe(0)
    expect(db.query('semantic').count).toBe(0)
  })
  it('compacts shared postings, replaces the PDF and keeps only new pages after a rebuild', () => {
    const db = new BodyIndex()
    for (let n = 1; n <= 12; n++) {
      db.put(block('x', n, 'common indexing 旧版详述'))
      db.put(block('y', n, 'common indexing 保留'))
    }
    db.retain([
      { id: 'x', stamp: 'v2', pages: 1 },
      { id: 'y', stamp: 'v1', pages: 4 },
    ])
    expect(db.query('common').count).toBe(4)
    expect(db.query('旧版').hits).toEqual([])
    db.put(block('x', 1, 'common indexing 新版', 'v2'))
    db.put(block('y', 4, ''))
    expect(db.query('common indexing 新版').hits.map((h) => h.id)).toEqual(['x'])
    expect(db.query('common').count).toBe(4)
    db.retain([])
    db.put(block('y', 4, 'common rebuilt'))
    expect(db.query('common').count).toBe(1)
    expect(db.query('indexing').count).toBe(0)
  })
  it('keeps partial and mixed terms searchable at scale', () => {
    const db = new BodyIndex()
    for (let page = 1; page <= 1250; page++)
      db.put(block('paper', page, '中文实体 LLM workflow ' + page))
    expect(db.query('实体 LLM "workflow 1249"').hits[0].page).toBe(1249)
    expect(db.query('low', undefined, 5).count).toBe(1250)
    expect(db.query('  ').count).toBe(0)
  })
  it('preserves English boundaries without breaking Chinese or hyphenated line wraps', () => {
    const db = new BodyIndex()
    db.put(block('artifacts', 1, 'Training still misses an average of 1,000. A paragraph follows.'))
    const text = '当前 LLM 模型仍须处理长\n尾实体。This evalua-\n  tion reports micro F1 and RAG.'
    db.put(block('paper', 2, text))
    for (const query of [
      '"RAG"',
      '“LLM”',
      'LLM',
      'F1',
      '"F1"',
      '“evaluation”',
      '"长尾实体"',
      '"LLM模型"',
      'F1 "长尾"',
    ]) {
      expect(
        db.query(query).hits.map((h) => h.id),
        query,
      ).toEqual(['paper'])
    }
    expect(db.query('“AI”').count).toBe(0)
    expect(db.query('rag').count).toBe(2)
    expect(db.query('ai').count).toBe(1)
    const h = db.query('"evaluation"').hits[0]
    expect(matchWindow(text, h.matches[0])?.sentence).toBe(
      'This evaluation reports micro F1 and RAG.',
    )
  })
  it('distinguishes a quoted phrase from a compound, even at the edge of a bitset word', () => {
    const db = new BodyIndex()
    for (const n of [30, 31, 32, 63, 64, 95]) {
      const raw =
        'a'.repeat(n) + ' languageModel language modeling. Language\nmodel. Model building.'
      db.put(block('x', n, raw))
    }
    const result = db.query('"language model"')
    expect(result.count).toBe(6)
    for (const hit of result.hits) {
      expect(hit.snippet.slice(...hit.marks[0]).trim()).toBe('Language\nmodel')
    }
    expect(db.query('languageModel').count).toBe(6)
    expect(db.query('"model build"').count).toBe(0)
    expect(db.query('model build').count).toBe(6)
  })
  it('uses the same boundary rule on the results list and the next-match control', () => {
    const db = new BodyIndex()
    const raw = 'Training. 本地AI有效。Training. AI works. AIs. AI.'
    db.put(block('r', 1, raw))
    const hit = db.query('“AI”').hits[0]
    const matches = occurrences(raw, hit.matches)
    expect(hit.matches[0].offset).toBe(matches[0].offset)
    expect(matches.map((m) => matchWindow(raw, m)?.sentence)).toEqual([
      '本地AI有效。',
      'AI works.',
      'AI.',
    ])
    expect(occurrences(raw, db.query('ai').hits[0].matches)).toHaveLength(6)
    expect(matchWindow('Training. AI follows.', hit.matches[0])?.sentence).toBe('AI follows.')
  })
  it('joins soft hyphens at PDF line wraps without merging separate words', () => {
    for (const breakAt of ['-\n', '\u2010\n ', '\u00ad\n', '-\r\n', '\u00ad']) {
      const db = new BodyIndex()
      const raw = 'Data. Evalua' + breakAt + 'tion begins.'
      db.put(block('y', 1, raw))
      const h = db.query('"evaluation"').hits[0]
      expect(matchWindow(raw, h.matches[0])?.sentence).toBe('Evaluation begins.')
    }
  })
  it('honours date bounds, status, finished flag, tag, and excerpt scope', () => {
    const p = {
      ...emptyNotes,
      id: 'x',
      title: 'title only',
      tags: ['实体'],
      year: '2025',
      extra: {},
      status: '已吃透',
      excerpts: [
        { id: 'a', text: '两 跳' },
        { id: 'b', text: '两多跳' },
      ],
    } as Paper
    const f = {
      ...blankFilters,
      tag: '实体',
      from: '2024',
      to: '2025',
      status: '已吃透',
      finished: 'yes',
    }
    expect(matchesFilters(p, f)).toBe(true)
    for (const part of [
      { from: '2026' },
      { to: '2024' },
      { tag: '语义' },
      { status: '未读' },
      { finished: 'no' },
    ]) {
      expect(matchesFilters(p, { ...f, ...part })).toBe(false)
    }
    expect(matchesFilters({ ...p, year: '' }, f)).toBe(false)
    const notes = new SearchIndex()
    notes.put(p)
    expect(notes.search('title', true)).toEqual([])
    expect(notes.search('两 跳', true)).toHaveLength(2)
    expect(notes.search('"两 跳"', true)[0].field).toBe('excerpt-a')
  })
})

describe('正文原句定位', () => {
  it('按文中位置展开同页命中，去掉重复词且跳过空串', () => {
    const s = '图 1。Graph 图 2。GRAPH。'
    const items = occurrences(
      s,
      ['graph', '图', 'graph', ''].map((text) => ({ offset: 0, text })),
    )
    expect(items.map((m) => m.text)).toEqual(['图', 'graph', '图', 'graph'])
    expect(matchWindow(s, items[1])?.sentence).toBe('Graph 图 2。')
    expect(matchWindow(s, items[3])?.sentence).toBe('GRAPH。')
  })
  it('中英文句界、连字符断行、小数、引文缩写和超长块', () => {
    const s =
      '上一句。模型分\n数为0.81，参照图2。See Fig. 1 for the evalua-\ntion results. A control follows.'
    function window(text: string) {
      return matchWindow(s, { offset: 0, text })
    }
    expect(window('0.81')?.sentence).toBe('模型分数为0.81，参照图2。')
    expect(window('evaluation')?.sentence).toBe('See Fig. 1 for the evaluation results.')
    expect(window('none')).toBeUndefined()
    expect(matchWindow('a'.repeat(1500), { offset: 900, text: 'a' })?.sentence.length).toBeLessThan(
      700,
    )
  })
})
