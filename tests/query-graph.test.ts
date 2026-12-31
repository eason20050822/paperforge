import { afterEach, describe, expect, it, vi } from 'vitest'
import { parseBibliography, parseBib, duplicateRows } from '../src/bib'
import { fetchCitation, identifier } from '../src/lookup'
import { arrange, buildGraph, concepts, splitConcepts, type Facet } from '../src/graph'
import { emptyNotes, type Paper } from '../src/model'
const bib = `% @article{ignore,title={no}}
@string{venue = "Proceedings of "}
@article{li,title={Trust in {Graph {Models}}},author="Li, Shu and Yan Zhang",
year=2023, journal=venue # "Graph Studies", abstract={Tags, URLs and a name@example.org}, keywords={NLP;语义;NLP},doi={10.1000/abc}}
@inproceedings(second, title="Another {Test}",year=2024,booktitle={Demo})
@article{broken, author={Smith}}
`
describe('批量建卡', () => {
  it('scans balanced entries, comments and string constants, keeping recoverable entries', () => {
    const { records, errors } = parseBibliography(bib)
    expect(records).toHaveLength(2)
    expect(errors).toHaveLength(1)
    expect(records[0]).toMatchObject({
      title: 'Trust in Graph Models',
      tags: ['NLP', '语义'],
      venue: 'Proceedings of Graph Studies',
      authors: 'Shu Li, Yan Zhang',
      doi: '10.1000/abc',
    })
    expect(records[1].title).toBe('Another Test')
    expect(records[0].abstract).toContain('name@example.org')
    expect(duplicateRows(records, [{ doi: '10.1000/ABC', title: 'xyz' }])).toEqual(new Set([0]))
    expect(duplicateRows(records, [{ title: ' TRUST IN GRAPH models ' }])).toEqual(new Set([0]))
  })
  it('detects repeated identifiers across the library and large batches', () => {
    const ids = Array.from({ length: 3000 }, (_, i) => ({
      title: 'Paper ' + i,
      doi: '10.1000/' + i,
    }))
    expect(
      duplicateRows(
        [...ids, ids[123], { title: 'Revised', arxiv: '1706.03762' }],
        [
          { title: 'First', doi: 'https://doi.org/10.1000/0' },
          { title: 'Preprint', arxiv: 'arXiv:1706.03762' },
        ],
      ),
    ).toEqual(new Set([0, 3000, 3001]))
  })
  it('isolates an unfinished entry before a valid one', () => {
    const { records, errors } = parseBibliography(
      '@article{broken,title={bad\n@misc{ok,title={ok}}',
    )
    expect(records[0].title).toBe('ok')
    expect(errors[0]).toContain('未闭合')
  })
  it.each([
    ['doi:10.1038/abc', 'doi', '10.1038/abc'],
    ['https://doi.org/10.1234/ABC', 'doi', '10.1234/ABC'],
    ['https://arxiv.org/pdf/1706.03762v2.pdf', 'arxiv', '1706.03762v2'],
    ['hep-th/9901001', 'arxiv', 'hep-th/9901001'],
    ['arXiv: 2501.12345', 'arxiv', '2501.12345'],
    ['10.48550/arXiv.1706.03762', 'arxiv', '1706.03762'],
  ])('normalizes %s', (value, kind, id) => expect(identifier(value)).toEqual({ kind, id }))
})
describe('公开题录', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })
  it('rejects malformed identifiers without contacting a server', async () => {
    const f = vi.spyOn(globalThis, 'fetch')
    await expect(fetchCitation('https://unknown.example/abc', 'Crossref')).rejects.toThrow('请输入')
    expect(f).not.toHaveBeenCalled()
  })
  it('strips markup from Crossref fields and generates parseable BibTeX', async () => {
    const response = {
      message: {
        title: ['Networks & <i>Graphs</i>'],
        author: [{ given: 'John', family: 'Li' }, { name: 'Working Group' }],
        issued: { 'date-parts': [[2025]] },
        abstract: '<jats:p>Paper &amp; method</jats:p>',
        type: 'journal-article',
        'container-title': ['Journal'],
      },
    }
    const f = vi.spyOn(globalThis, 'fetch').mockResolvedValue(Response.json(response))
    const c = await fetchCitation('10.1038/abc', 'Crossref')
    expect(f).toHaveBeenCalledExactlyOnceWith(
      'https://api.crossref.org/works/10.1038%2Fabc',
      expect.objectContaining({ credentials: 'omit', redirect: 'error' }),
    )
    expect(c).toMatchObject({
      title: 'Networks & Graphs',
      year: '2025',
      authors: 'John Li, Working Group',
      abstract: 'Paper & method',
    })
    expect(c.bibtex).toContain('@article')
    expect(parseBib(c.bibtex).title).toBe(c.title)
  })
  it('reads arXiv DOI registrations and never substitutes a different requested version', async () => {
    const json = {
      data: {
        attributes: {
          titles: [{ title: 'Evaluation study' }],
          publicationYear: 2017,
          creators: [{ givenName: 'E', familyName: 'Xu' }],
          descriptions: [{ descriptionType: 'Abstract', description: 'From registry' }],
          version: '3',
        },
      },
    }
    vi.spyOn(globalThis, 'fetch').mockImplementation(async () => Response.json(json))
    const c = await fetchCitation('1706.03762', 'DataCite')
    expect(c).toMatchObject({ authors: 'E Xu', year: '2017', abstract: 'From registry' })
    expect(c.bibtex).toContain('eprint = {1706.03762}')
    await expect(fetchCitation('1706.03762v1', 'DataCite')).rejects.toThrow('指定版本')
  })
  it('handles offline and missing responses', async () => {
    vi.spyOn(globalThis, 'fetch')
      .mockRejectedValueOnce(new TypeError())
      .mockResolvedValueOnce(new Response(null, { status: 404 }))
    await expect(fetchCitation('1706.03762', 'arXiv')).rejects.toThrow('跨域')
    await expect(fetchCitation('10.1038/abc', 'Crossref')).rejects.toThrow('未找到')
  })
})
describe('概念与文献关系', () => {
  const all: Facet[] = ['tags', 'datasets', 'topics', 'manual']
  const papers = ['a', 'b', 'c'].map(
    (id, i) =>
      ({
        ...emptyNotes,
        id,
        title: i === 2 ? 'Unrelated' : 'Entity Linking',
        year: '202' + (i + 1),
        tags: i === 2 ? [] : ['KG', 'kg'],
        data: i === 0 ? '在 WN18RR 和 SQuAD 上验证' : i === 1 ? 'WN18RR 数据集' : '',
        edges:
          i === 0
            ? [
                { kind: '改进', target: 'b' },
                { kind: '承接', target: 'removed' },
              ]
            : [],
      }) as Paper,
  )
  it('groups shared concepts once and keeps isolated papers', () => {
    const { nodes, links } = buildGraph(papers, all)
    expect(nodes.filter((n) => n.paper)).toHaveLength(3)
    expect(nodes.filter((n) => !n.paper).map((n) => n.label)).toEqual(['KG', 'WN18RR', '实体链接'])
    expect(links.filter((e) => e.kind === 'manual')).toHaveLength(1)
    expect(links.find((e) => e.label === '改进')?.target.id).toBe('b')
  })
  it('supports manual annotations, filtering and reproducible coordinates', () => {
    expect(splitConcepts('数据集1、数据集1, 数据集2')).toEqual(['数据集1', '数据集2'])
    expect(concepts({ ...papers[0], topics: ['视觉'], datasets: ['手动数据'] }).datasets).toEqual([
      '手动数据',
    ])
    const g = buildGraph(papers, ['manual'])
    expect(g.links).toHaveLength(1)
    arrange(g.nodes, g.links, true)
    expect(g.nodes.every((n) => Number.isFinite(n.x) && Number.isFinite(n.y))).toBe(true)
    expect(g.nodes[0].x!).toBeLessThan(g.nodes[2].x!)
  })
})
