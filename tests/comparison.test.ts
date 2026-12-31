import { describe, it, expect } from 'vitest'
import { emptyNotes, SearchIndex, type Paper } from '../src/model'
import { note } from '../src/export'
import {
  appendComparison,
  canCompare,
  changeComparison,
  comparePath,
  documentedPairs,
  linkedPage,
  pairHistory,
} from '../src/comparison'
import { aggregate, gapMarkdown, profile } from '../src/gaps'

function sample(id: string, fields: Partial<Paper> = {}): Paper {
  return {
    ...emptyNotes,
    id,
    title: id,
    authors: '',
    year: '',
    venue: '',
    tags: [],
    status: '精读中',
    rating: 0,
    excerpts: [],
    pages: 8,
    size: 5,
    firstPage: '',
    extra: {},
    added: 0,
    updated: 0,
    ...fields,
  }
}
describe('双篇对照', () => {
  const a = sample('one'),
    b = sample('two')
  const first = { id: 'first', note: '  候选召回策略不同 ', at: 2, sourcePage: 5, targetPage: 3 }
  it('只允许两份独立原文，按阅读进度联动不同篇幅的 PDF', () => {
    expect(canCompare([a, b])).toBe(true)
    expect(canCompare([a, a])).toBe(false)
    expect(canCompare([a, sample('bib', { pages: 0 })])).toBe(false)
    expect(linkedPage(4, 7, 13)).toBe(7)
    expect(linkedPage(33, 33, 81)).toBe(81)
    expect(linkedPage(1, 1, 45)).toBe(1)
    expect(linkedPage(55, 20, 7)).toBe(7)
    expect(comparePath(a, b, 'record')).toBe('/split/one/two/record')
    expect(() => appendComparison(a, a, '改进', first)).toThrow()
  })
  it('交换顺序写差异复用已有无向边，承接和改进区分方向', () => {
    const owner = { ...a, edges: appendComparison(a, b, '对比', first).edges }
    const next = appendComparison(b, owner, '对比', { ...first, id: 'second', at: 3 })
    expect(next.owner.id).toBe('one')
    expect(next.edges).toHaveLength(1)
    expect(next.edges[0].notes?.[0]).toMatchObject({ sourcePage: 3, targetPage: 5 })
    const directed = appendComparison(b, owner, '承接', { ...first, id: 'third', at: 4 })
    expect(directed.owner.id).toBe('two')
    const history = pairHistory({ ...b, edges: directed.edges }, { ...a, edges: next.edges })
    expect(history.map((row) => row.n.id)).toEqual(['third', 'second', 'first'])
  })
  it('两篇均带原始页码和方向导出，合集仅包含两端都选中的记录', () => {
    const owner = { ...a, edges: appendComparison(a, b, '改进', first).edges }
    const ps = [owner, b, sample('three')]
    expect(documentedPairs(ps)).toHaveLength(1)
    expect(documentedPairs([owner, ps[2]])).toHaveLength(0)
    for (const paper of [owner, b]) {
      const md = note(paper, new Map(), ps)
      expect(md).toContain('改进 · one (p.5) → two (p.3)')
      expect(md).toContain(first.note.trim())
    }
    expect(note(ps[2], new Map(), ps)).not.toContain('双篇对照')
  })
  it('对照记录支持全文搜索、修订和只删除记录', () => {
    const owner = { ...a, edges: appendComparison(a, b, '改进', first).edges }
    const idx = new SearchIndex()
    idx.put(owner)
    expect(idx.search('候选召回')[0]).toMatchObject({ field: 'pair-two/first' })
    owner.edges = changeComparison(owner, 'first', '增加消融')
    expect(pairHistory(owner, b)[0].n.note).toBe('增加消融')
    expect(changeComparison(owner, 'first', null)).toEqual([
      { kind: '改进', target: 'two', notes: [] },
    ])
  })
})
describe('研究空白', () => {
  const a = sample('a', {
    method: '用图神经网络编码，再做对比学习。',
    data: '使用 Tail-500 数据集。基线 BERT',
    metrics: 'F1 为 0.8，MRR 为 0.7',
    tags: ['长尾', '图表示'],
    limits: '长尾实体数据稀疏、推理成本偏高。',
  })
  const b = sample('b', {
    methods: ['图神经网络', '图神经网络'],
    datasets: ['TAIL_500', 'tail-500'],
    dimensions: ['准确率'],
    tags: ['图表示'],
  })
  const c = sample('c', { method: '基于检索和置信度校准', datasets: ['ED|2K'], metrics: 'ECE' })
  it('从中英文卡片归类，手工类别覆盖自动推断', () => {
    expect(profile(a)).toMatchObject({
      methods: ['图神经网络', '对比学习'],
      dimensions: ['F1', 'MRR'],
      limitations: ['长尾与稀疏', '计算成本'],
    })
    expect(profile({ ...a, methods: ['GAT'], datasets: ['样本库'] })).toMatchObject({
      methods: ['GAT'],
      datasets: ['样本库'],
    })
    expect(
      profile(
        sample('en', {
          method: 'prompt tuning with contrastive learning',
          metrics: 'accuracy and BLEU',
        }),
      ),
    ).toMatchObject({ methods: ['对比学习', '提示学习'], dimensions: ['准确率', 'BLEU'] })
  })
  it('规范化标签并按文献去重，未知信息单独计数', () => {
    const g = aggregate([a, b, a, c, sample('d')], 'datasets')
    expect(g.items).toHaveLength(4)
    expect(g.missing.map((p) => p.paper.id)).toEqual(['d'])
    expect(g.cell('图神经网络', 'tail500').map((i) => i.paper.id)).toEqual(['a', 'b'])
    expect(g.cell('证据检索', 'tail500')).toHaveLength(0)
    expect(g.total).toBe(8)
    expect(g.count).toBe(4)
    expect(gapMarkdown(g, 'datasets')).toContain('ED\\|2K')
  })
  it('保留坐标轴，按评测维度切片，切换场景与局限主题', () => {
    const g = aggregate([a, b, c], 'datasets', 'f1')
    expect(g.total).toBe(8)
    expect(g.cell('图神经网络', 'tail500')).toHaveLength(1)
    expect(g.subset).toHaveLength(1)
    expect(aggregate([a, b], 'scenes').cell('图神经网络', '图表示')).toHaveLength(2)
    expect(aggregate([a, b], 'limitations').cell('对比学习', '计算成本')).toHaveLength(1)
    expect(aggregate([a, b], 'dimensions').cell('图神经网络', '准确率')).toHaveLength(1)
  })
})
