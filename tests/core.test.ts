import { describe, it, expect } from 'vitest'
import {
  SearchIndex,
  defaultColumns,
  emptyNotes,
  highlightParts,
  makeBib,
  move,
  order,
  parseBib,
  startOfWeek,
  type Paper,
} from '../src/model'
import { latex, markdown, mdCell, note, review, texCell, weekly } from '../src/export'
function paper(id: string, extra: Partial<Paper> = {}): Paper {
  return {
    id,
    title: 'Graph ' + id,
    authors: 'Jia He, Jie Li',
    year: '2025',
    venue: 'Test',
    status: '精读中',
    tags: ['图谱'],
    rating: 3,
    pages: 4,
    added: 1,
    updated: 2,
    size: 40,
    excerpts: [],
    firstPage: '',
    extra: {},
    ...emptyNotes,
    ...extra,
  }
}

describe('Markdown 和 LaTeX', () => {
  it('escapes Markdown literal pipes, slashes, inline syntax and line breaks', () => {
    expect(mdCell('A|B\r\n*X* \\ <x> & `')).toBe('A\\|B<br>\\*X\\* \\\\ &lt;x&gt; &amp; \\`')
  })
  it('keeps one physical row per paper and follows configured column order', () => {
    const md = markdown(
      [paper('1', { question: 'A\nB', data: 'a|b' })],
      [
        { key: 'data', label: '集|合' },
        { key: 'question', label: '问题' },
      ],
    )
    expect(md).toBe('| 论文 | 集\\|合 | 问题 |\n| --- | --- | --- |\n| Graph 1 | a\\|b | A<br>B |')
  })
  it('escapes TeX special characters once including literal backslash', () => {
    expect(texCell('50% A&B_#{$}\\~^\n|<>')).toBe(
      '50\\% A\\&B\\_\\#\\{\\$\\}\\textbackslash{}\\textasciitilde{}\\textasciicircum{}\\newline{} \\textbar{}\\textless{}\\textgreater{}',
    )
  })
  it('uses booktabs and a sized tabular with escaped headings and contents', () => {
    const s = latex(
      [paper('1', { title: 'A&B', method: 'F_1' })],
      [{ key: 'method', label: 'Top %' }],
    )
    expect(s).toContain('\\begin{tabular}')
    expect(s).toContain(
      '\\toprule\n论文 & Top \\% \\\\\n\\midrule\nA\\&B & F\\_1 \\\\\n\\bottomrule',
    )
    expect(s).toContain('\\end{tabular}')
  })
})
describe('BibTeX', () => {
  it('handles nested braces, quoted values, author normalization and numeric year', () => {
    expect(
      parseBib(
        '@inproceedings{demo,\n TITLE = {A {NLP} {Graph {Method}}}, author="Li, Ming and Aria Wu", booktitle={ABC}, year=2023}',
      ),
    ).toEqual({
      title: 'A NLP Graph Method',
      authors: 'Ming Li, Aria Wu',
      year: '2023',
      venue: 'ABC',
    })
  })
  it('reads a generated citation', () =>
    expect(parseBib(makeBib(paper('a')))).toMatchObject({
      authors: 'Jia He, Jie Li',
      title: 'Graph a',
      year: '2025',
    }))
  it('rejects broken entries', () => {
    for (const s of ['wrong', '@article{a,author={me}}', '@article{a,title={broken'])
      expect(() => parseBib(s)).toThrow()
  })
})
describe('全文索引', () => {
  const index = new SearchIndex()
  index.put(
    paper('1', {
      method: '多跳邻居',
      excerpts: [{ id: 'a', page: 4, color: '', text: 'Evidence + (A)' }],
    }),
  )
  index.put(paper('2', { limits: '样本偏差' }))
  it('queries title, tags, authors and note fields together', () => {
    expect(index.search('graph 图谱 jIA 偏差').map((x) => x.id)).toEqual(['2'])
    expect(index.search('多跳')[0].field).toBe('method')
  })
  it('finds excerpt anchors and escapes regex metacharacters in highlights', () => {
    expect(index.search('evidence')[0].field).toBe('excerpt-a')
    expect(highlightParts('A+(A)', '+ (A)')).toEqual(['A', '+', '', '(A)', ''])
    expect(index.search('  ')).toEqual([])
  })
  it('prioritizes a complete phrase over an incidental title substring', () => {
    const idx = new SearchIndex()
    idx.put(
      paper('d', {
        title: 'Evidence-aware',
        excerpts: [{ id: 'b', color: '', page: 4, text: 'Sources are independent' }],
      }),
    )
    expect(idx.search('sources are independent')[0].field).toBe('excerpt-b')
  })
  it('replaces stale content and removes deleted items', () => {
    const idx = new SearchIndex()
    idx.put(paper('x', { question: '旧词' }))
    idx.put(paper('x', { question: '新词' }))
    expect(idx.search('旧词')).toEqual([])
    expect(idx.search('新词')).toHaveLength(1)
    idx.delete('x')
    expect(idx.search('新词')).toEqual([])
  })
})
describe('矩阵与报告', () => {
  const ps = [
    paper('10', { rating: 4, year: '2022' }),
    paper('2', { year: '2021' }),
    paper('3', { year: '2022', rating: 1 }),
  ]
  it('sorts numerically, respects ties, and avoids mutating the source', () => {
    expect(order(ps, 'title', 1).map((x) => x.id)).toEqual(['2', '3', '10'])
    expect(order(ps, 'source', 1).map((x) => x.id)).toEqual(['2', '10', '3'])
    expect(order(ps, 'rating', -1).map((x) => x.rating)).toEqual([4, 3, 1])
    expect(ps[0].id).toBe('10')
  })
  it('moves columns within bounds without data loss', () => {
    expect(move(defaultColumns, 0, 1)[0].key).toBe('question')
    expect(move(defaultColumns, 0, -1)).toEqual(defaultColumns)
  })
  it('numbers references in order of first appearance', () => {
    const s = review(ps, 'year')
    expect(s.indexOf('## 2021')).toBeLessThan(s.indexOf('## 2022'))
    expect(s).toContain('[1] Jia He, Jie Li. Graph 2.')
    expect(s).toContain('[1][2][3]')
    expect(review(ps, 'tag')).toContain('## 图谱')
  })
  it('uses a Monday boundary and includes plans in a weekly report', () => {
    expect(new Date(startOfWeek(new Date(2025, 0, 5))).getDate()).toBe(30)
    expect(weekly(ps, '复核长尾样本')).toContain('## 下周计划\n\n复核长尾样本')
  })
  it('exports page numbers and flags fictional examples', () => {
    const s = note(
      paper('a', { sample: true, excerpts: [{ id: '1', color: '', text: 'quotation', page: 4 }] }),
    )
    expect(s).toContain('quotation  (p.4)')
    expect(s).toContain('请勿')
  })
})
