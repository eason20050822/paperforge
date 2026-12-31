import { describe, it, expect } from 'vitest'
import { BodyIndex, fold, grams, blankFilters, matchesFilters, splitTerms } from '../src/fulltext'
import { SearchIndex, emptyNotes, type Paper } from '../src/model'
const block = (id: string, page: number, text: string, stamp = 'v1') => ({ id, page, text, stamp })
describe('PDF page index', () => {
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
  it('keeps partial and mixed terms searchable at scale', () => {
    const db = new BodyIndex()
    for (let page = 1; page <= 1250; page++)
      db.put(block('paper', page, '中文实体 LLM workflow ' + page))
    expect(db.query('实体 LLM "workflow 1249"').hits[0].page).toBe(1249)
    expect(db.query('low', undefined, 5).count).toBe(1250)
    expect(db.query('  ').count).toBe(0)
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
