import { describe, it, expect } from 'vitest'
import { unzipSync, strFromU8 } from 'fflate'
import { emptyNotes, validPublication, type Paper } from '../src/model'
import { citationBib, parseBibliography } from '../src/bib'
import {
  catalog,
  reference,
  formatReference,
  plain,
  authorLine,
  validKey,
  type Style,
} from '../src/references'
import {
  tokenize,
  analyze,
  startWriting,
  evidenceText,
  evidenceChanged,
  renameCitations,
  insertAt,
  groupsOf,
  validWriting,
  newSection,
  type Writing,
} from '../src/writing'
import {
  escapeText,
  projectZip,
  relatedLatex,
  relatedMarkdown,
  bibliography,
} from '../src/writingExport'

function card(bibtex: string, id = 'p'): Paper {
  const { title, authors, year, venue } = parseBibliography(bibtex).records[0]
  return {
    ...emptyNotes,
    id,
    title,
    authors,
    year,
    venue,
    bibtex,
    tags: [],
    status: '已吃透',
    rating: 5,
    firstPage: '',
    pages: 0,
    size: 0,
    added: 1,
    updated: 2,
    extra: {},
    excerpts: [],
  }
}
const journal = card(
  '@article{xu_2023,title={跨领域知识融合},author={徐一 and 金华 and 吴可 and 杨雪},journal={数据工程},year=2023,volume=16,number=3,pages={10--18},doi={https://doi.org/10.1234/lit.23}}',
  'cn',
)
const talk = card(
  '@inproceedings{smith:2024,title={Evidence and {AI}},author={Smith, Jean Anne and Peter Johnson},booktitle={Proceedings of Demo},year=2024,pages={45--58},publisher={Association},address={Tokyo}}',
  'en',
)
const testPaper = card('@article{unseen,title={Unused},year=2019}', 'unused')
const ps = [journal, talk, testPaper]
const cat = catalog(ps)
function section(text: string, style: Style = 'gb'): Writing {
  return {
    ...startWriting(ps, ps),
    style,
    verified: ['en', 'cn'],
    sections: [{ ...newSection('证据'), text }],
  }
}

describe('离线参考文献格式化', () => {
  it('机构内的 and、逗号和嵌套花括号不拆作者，导出后仍能还原', () => {
    const p = card(String.raw`@string{team = "{Centre for {Language} and Vision, East}"}
      @techreport{team25, title={Models}, author=team # " and Li, Qian", institution={Lab}, year=2025}`)
    expect(p.authors).toBe('Centre for Language and Vision, East, Qian Li')
    const r = reference(p)
    expect(r.authors).toHaveLength(2)
    expect(authorLine(r, 'gb')).toBe('Centre for Language and Vision, East, LI Q')
    expect(authorLine(r, 'ieee')).toBe('Centre for Language and Vision, East and Q. Li')
    const w = section('[@team25]')
    const bib = bibliography(analyze(w, catalog([p])))
    expect(bib).toContain('author = {{Centre for Language and Vision, East} and Li, Qian}')
    expect(reference(card(bib)).authors).toEqual(r.authors)
    const publisher = card('@techreport{a,title={Title},author={{Example Office}},year=2024}')
    expect(plain(formatReference(reference(publisher), 'apa'))).toContain('Example Office. (2024).')
  })
  it('附加符、受保护字母和复姓后缀生成可读 Unicode，不执行任意 TeX 指令', () => {
    const p =
      card(String.raw`@article{corpus, title={R{\'e}sum\'{e} of {BERT}},journal={Z{\"u}rich},
      author={M{\"u}ller, Anna and Garc{\'\i}a, Carlo and Dvo{\v r}{\'a}k, Petr and de la Cruz, Jr., Jo{\~a}o}}`)
    const r = reference(p)
    expect(p.title).toBe('Résumé of BERT')
    expect(p.venue).toBe('Zürich')
    expect(p.authors).toBe('Anna Müller, Carlo García, Petr Dvořák, João de la Cruz Jr.')
    expect(authorLine(r, 'gb')).toBe('MÜLLER A, GARCÍA C, DVOŘÁK P, et al.')
    expect(authorLine(r, 'ieee')).toBe('A. Müller, C. García, P. Dvořák, and J. de la Cruz Jr.')
    expect(authorLine(r, 'apa')).toContain('de la Cruz, J., Jr.')
    const w = section('[@corpus]')
    expect(bibliography(analyze(w, catalog([p])))).toContain('and de la Cruz, Jr., João')
    const q = card(
      String.raw`@book{q, title={\input{ignore} and \url{a}},author={S{\o}ren M{\aa}l and Zo\"{e} Fa\c{c}on and {\L}ukasz Wi\'sniewski}}`,
    )
    expect(q.authors).toBe('Søren Mål, Zoë Façon, Łukasz Wiśniewski')
    expect(relatedLatex(section('[@q]'), analyze(section('[@q]'), catalog([q])))).not.toContain(
      '\\input{',
    )
  })
  it('从旧卡片的原始 BibTeX 恢复姓名和标题，保留用户后续手填的值', () => {
    const p = card(
      String.raw`@article{a,title={R{\'e}sultats}, author={{Centre for Language and Vision} and M{\"u}ller, Anna},journal={Z{\"u}rich}}`,
    )
    const old = {
      ...p,
      authors: String.raw`Centre for Language, Vision, Anna M\"uller`,
      title: String.raw`R\'esultats`,
      venue: String.raw`Z\"urich`,
    }
    expect(reference(old)).toMatchObject({
      title: 'Résultats',
      venue: 'Zürich',
      authors: reference(p).authors,
    })
    expect(old.authors).toContain('Language, Vision')
    const fixed = reference({ ...old, title: '本地修订', authors: '李冰, 刘洋', venue: '示例刊' })
    expect(fixed.title).toBe('本地修订')
    expect(fixed.venue).toBe('示例刊')
    expect(authorLine(fixed, 'gb')).toBe('李冰, 刘洋')
  })
  it('在线题录合成的机构名可安全往返，标点与姓名一致', () => {
    const entry = parseBibliography('@article{a,title={Test},year=2025}').records[0]
    const bib = citationBib(entry, ['Arts & Language and Vision', 'Ada Xu'], 'article')
    const r = reference(card(bib))
    expect(r.authors.map((a) => a.family)).toEqual(['Arts & Language and Vision', 'Xu'])
    expect(bib).toContain('author = {{Arts \\& Language and Vision} and Ada Xu}')
  })
  it('手工补录出版项目与类型会更新预览和 BibTeX，保留原始数据', () => {
    const p = card('@misc{manual,title={论文},year=2024,author={白雪}}')
    const source = p.bibtex
    p.publication = { type: 'mastersthesis', address: '南京', publisher: '示例大学' }
    const w = section('[@manual]')
    const a = analyze(w, catalog([p]))
    expect(a.incomplete).toHaveLength(0)
    expect(plain(a.lines[0].spans)).toContain('论文[D]. 南京: 示例大学, 2024.')
    expect(relatedMarkdown(w, a)).toContain('论文\\[D\\]. 南京: 示例大学, 2024.')
    expect(bibliography(a)).toContain('@mastersthesis{manual')
    expect(bibliography(a)).toContain('school = {示例大学}')
    expect(p.bibtex).toBe(source)
    expect(validPublication(p.publication)).toBe(true)
    for (const invalid of [
      null,
      [],
      { type: 'article{foo' },
      { issue: 5 },
      { url: 5 },
      { constructor: 'x' },
    ])
      expect(validPublication(invalid)).toBe(false)
  })
  it('题录、摘录和证据变化必须重新核对，单独改键、评分和标签无需复核', () => {
    for (const changes of [
      { method: '新方法' },
      { pdfKey: 'new' },
      { limits: '待验证' },
      { excerpts: [] },
      { year: '2020' },
      { publication: { volume: '11' } },
    ])
      expect(evidenceChanged(journal, { ...journal, ...changes })).toBe(true)
    for (const changes of [{ citekey: 'new' }, { rating: 1 }, { tags: ['a'] }])
      expect(evidenceChanged(journal, { ...journal, ...changes })).toBe(false)
  })
  it('解析宏、引文键、卷期、页码和 DOI，国标中文四人只列三位', () => {
    expect(plain(formatReference(reference(journal), 'gb'))).toBe(
      '徐一, 金华, 吴可, 等. 跨领域知识融合[J]. 数据工程, 2023, 16(3): 10-18. DOI: 10.1234/lit.23.',
    )
    const record = reference({
      ...journal,
      bibtex: '@string{pg="203--208"}\n@article{xy,title="test",pages=pg}',
    })
    expect(record).toMatchObject({ key: 'xy', pages: '203–208', title: journal.title })
  })
  it('区分论文集、专著、学位、报告、网络和预印本', () => {
    expect(plain(formatReference(reference(talk), 'gb'))).toBe(
      'SMITH J A, JOHNSON P. Evidence and AI[C]//Proceedings of Demo. Tokyo: Association, 2024: 45-58.',
    )
    for (const [kind, code] of [
      ['book', 'M'],
      ['phdthesis', 'D'],
      ['techreport', 'R'],
      ['incollection', 'M'],
      ['patent', 'P'],
    ]) {
      expect(
        plain(
          formatReference(reference(card('@' + kind + '{item,title={Topic},year=2025}')), 'gb'),
        ),
      ).toContain('[' + code + ']')
    }
    const site = reference(
      card('@online{w,title={网页},url={https://example.com/},urldate={2024-03-01},year=2023}'),
    )
    expect(plain(formatReference(site, 'gb'))).toContain(
      '[EB/OL]. 2023[2024-03-01]. https://example.com/',
    )
    const preprint = reference(card('@misc{a,title={Draft},eprint={2401.12345},year=2024}'))
    expect(plain(formatReference(preprint, 'gb'))).toContain('arXiv:2401.12345')
  })
  it('IEEE 缩写名，ACL 保留作者全名，APA 保留倒置姓氏和斜体', () => {
    const r = reference(talk)
    expect(plain(formatReference(r, 'ieee'))).toBe(
      'J. A. Smith and P. Johnson, “Evidence and AI,” in Proceedings of Demo, Tokyo: Association, 2024, pp. 45–58.',
    )
    expect(plain(formatReference(r, 'acl'))).toBe(
      'Jean Anne Smith and Peter Johnson. 2024. Evidence and AI. In Proceedings of Demo, pages 45–58, Tokyo. Association.',
    )
    expect(plain(formatReference(r, 'apa'))).toBe(
      'Smith, J. A., & Johnson, P. (2024). Evidence and AI. In Proceedings of Demo (pp. 45–58). Association.',
    )
    expect(
      formatReference(reference(journal), 'apa')
        .filter((v) => v.italic)
        .map((v) => v.text),
    ).toEqual(['数据工程, 16'])
  })
  it('长作者列表按各自样式截断，多词姓氏与连字符名保留', () => {
    const r = reference(
      card(
        '@article{a,title={x},author={Jean-Paul van der Lee and ' +
          Array.from({ length: 20 }, (_, i) => 'Yu Chen' + i).join(' and ') +
          '}}',
      ),
    )
    expect(authorLine(r, 'ieee')).toBe('J.-P. van der Lee et al.')
    expect(authorLine(r, 'apa')).toContain('… Chen19, Y.')
    expect(authorLine(r, 'gb')).toBe('VAN DER LEE J-P, CHEN0 Y, CHEN1 Y, et al.')
  })
  it('采用题录修订值，引用键拒绝空白、控制符和注入字符', () => {
    expect(reference({ ...journal, citekey: '李_2023', year: '2025' })).toMatchObject({
      year: '2025',
      key: '李_2023',
    })
    for (const key of ['', 'bad key', 'abc,22', '@other', '%test', 'x}\\input{a}'])
      expect(validKey(key)).toBe(false)
  })
})
describe('写作台 · 解析、核对与导出', () => {
  it('排版时将页码与引用保持在一起，不改写 Markdown 和编辑内容', () => {
    const text = '首条 [@xu_2023, p. 4]。另一条 \\cite[pp. 45–46]{smith:2024}。'
    for (const style of ['gb', 'ieee', 'acl', 'apa'] as const) {
      const w = section(text, style)
      const a = analyze(w, cat)
      const latex = relatedLatex(w, a)
      expect(latex).toContain(
        style === 'gb' || style === 'ieee' ? '\\cite{xu_2023}~(p.~4)' : ',~p.~4',
      )
      expect(latex).toContain('pp.~45–46')
      expect(relatedMarkdown(w, a)).toContain('pp. 45–46')
      expect(w.sections[0].text).toEqual(text)
    }
  })
  it('精准修复组合引用，只替换失败键，保留页码、代码和引用语法', () => {
    const s = '补充😀[ @cn, p. 4; @ old , pp. 9–13, @en]。\\cite[p. 7]{ cn, old, en }。\\cite{}'
    const tokens = tokenize(s)
    expect(tokens).toHaveLength(3)
    for (const t of tokens)
      for (const { key, start, end } of t.slots) expect(s.slice(start, end)).toBe(key)
    const slot = tokens[0].slots[1]
    expect(insertAt(s, '[@new]', slot.start, slot.end).text).toBe(s.replace(' old ', ' new '))
    const last = tokens[2].slots[0]
    expect(insertAt(s, '[@new]', last.start, last.end).text).toBe(s.replace('cite{}', 'cite{new}'))
  })
  it('改键仅处理真实引用，全节更新且不改写正文、前缀、代码或转义', () => {
    const w = section('old [@old, p. 6; @old2] \\cite[附注 old]{old, newkey} `[@old]` \\[@old]')
    w.sections.push({ ...newSection('old'), text: '\\cite{ old } [@old; @old]' })
    const changed = renameCitations(w, 'old', 'rev:新')
    expect(changed.sections[0].text).toBe(
      'old [@rev:新, p. 6; @old2] \\cite[附注 old]{rev:新, newkey} `[@old]` \\[@old]',
    )
    expect(changed.sections[1].text).toBe('\\cite{ rev:新 } [@rev:新; @rev:新]')
    expect(changed.sections[1].title).toBe('old')
    expect(w.sections[0].text).not.toContain('rev:新')
  })
  it('保留引用偏移，可定位两种语法、组引及页码，忽略代码和转义', () => {
    const text =
      '中文😀[@xu_2023, p. 4; @smith:2024]；\\cite[p. 3]{a,b}。`[@ignore]`\n```\n\\cite{example}\n```\n\\[@escaped]'
    const items = tokenize(text)
    expect(items).toHaveLength(2)
    expect(items[0].cites).toEqual([
      { key: 'xu_2023', locator: 'p. 4' },
      { key: 'smith:2024', locator: '' },
    ])
    expect(items[1].cites).toEqual([
      { key: 'a', locator: 'p. 3' },
      { key: 'b', locator: 'p. 3' },
    ])
    for (const i of items) expect(text.slice(i.start, i.end)).toBe(i.raw)
  })
  it('按首次出现顺序编号，重排后自动更新，重复引用不重复列入', () => {
    const w = section('a [@smith:2024] \\cite{xu_2023,smith:2024} [@smith:2024]')
    const a = analyze(w, cat)
    expect(a.lines.map((l) => l.ref.key)).toEqual(['smith:2024', 'xu_2023'])
    expect(relatedMarkdown(w, a)).toContain('a [1] [2, 1] [1]')
    expect(a.unused).toEqual(['unused'])
    w.sections.unshift({ ...newSection('前言'), text: '[@xu_2023]' })
    expect(analyze(w, cat).lines[0].ref.p.id).toBe('cn')
  })
  it('引用冲突不猜测，悬空时仍可导出草稿，阻止创建错误压缩包', () => {
    const w = section('[@missing] [@xu_2023] \\cite{}')
    const a = analyze(w, catalog([...ps, { ...talk, id: 'other', citekey: 'xu_2023' }]))
    expect(a.issues.map((t) => t.issues[0].why)).toEqual(['悬空引用', '引用键重复', '悬空引用'])
    expect(a.lines).toHaveLength(0)
    expect(relatedMarkdown(w, a)).toContain('[?missing]')
    expect(() => projectZip(w, a)).toThrow('引用键')
  })
  it('已入库但未选中、未核对或字段不足的论文分别提醒', () => {
    const w = { ...section('[@unseen] [@xu_2023]'), selected: ['cn'] }
    const a = analyze(w, cat)
    expect(a.issues).toHaveLength(0)
    for (const rows of [a.outside, a.incomplete, a.unchecked])
      expect(rows.map((v) => v.key)).toEqual(['unseen'])
    expect(a.lines).toHaveLength(2)
  })
  it('作者年份制按作者与标题排序，同年增加字母区分', () => {
    const ref = { ...talk, citekey: 'first', id: 'v1', title: 'A Variant' }
    const w = section('[@smith:2024; @first]', 'apa')
    const a = analyze(w, catalog([...ps, ref]))
    expect(a.lines.map((row) => row.ref.key)).toEqual(['first', 'smith:2024'])
    expect(relatedMarkdown(w, a)).toContain('(Smith & Johnson, 2024a; Smith & Johnson, 2024b)')
    expect(a.sections[0].text).toBe('[@smith:2024; @first]')
    expect(relatedLatex(w, a)).toContain('\\hypertarget{ref.1}')
  })
  it('按主题分组，插入证据保留页码、光标和手工正文', () => {
    const r = reference({ ...journal, limits: '仅测中文。' })
    expect(evidenceText(r, 'limits')).toBe('仅测中文 [@xu_2023]。')
    const evidence = evidenceText(r, { id: 'q', color: '', text: '片段', page: 12 })
    expect(evidence).toBe('“片段” [@xu_2023, p. 12]')
    const out = insertAt('左稿。', evidence, 1, 2)
    expect(out.text).toBe('左 ' + evidence + '。')
    expect(out.text.slice(out.cursor)).toBe('。')
    expect([
      ...groupsOf([
        { ...journal, tags: ['科研'] },
        { ...talk, topics: ['科研'] },
      ]).keys(),
    ]).toEqual(['科研'])
  })
  it('写作稿结构与重复 ID 验证，不接受空章节列表', () => {
    const w = section('示例')
    expect(validWriting(w)).toBe(true)
    expect(validWriting({ ...w, sections: [] })).toBe(false)
    expect(validWriting({ ...w, sections: [...w.sections, ...w.sections] })).toBe(false)
    expect(validWriting({ ...w, style: 'fake' as Style })).toBe(false)
    expect(validWriting({ ...w, verified: ['bad/'] })).toBe(false)
  })
  it('XeLaTeX 转义特殊字符和数学符号，附带 BibTeX 可再次解析', async () => {
    expect(escapeText('κ & α ≤ 5%')).toBe(
      '\\ensuremath{\\kappa} \\& \\ensuremath{\\alpha} \\ensuremath{\\leq} 5\\%',
    )
    const w = section('A_B & 中文 {x} \\input{not-a-file} [@xu_2023] \\cite{smith:2024}')
    const a = analyze(w, cat)
    const archive = unzipSync(new Uint8Array(await projectZip(w, a).arrayBuffer()))
    const tex = strFromU8(archive['related_work.tex'])
    expect(tex).toContain('A\\_B \\& 中文 \\{x\\}')
    expect(tex).not.toContain('\\input{')
    expect(tex).toContain('\\bibitem{xu_2023}')
    expect(tex).toContain('\\cite{smith:2024}')
    const bib = strFromU8(archive['references.bib'])
    expect(bib).toEqual(bibliography(a))
    const { records, errors } = parseBibliography(bib)
    expect(errors).toEqual([])
    expect(records.map((v) => v.key)).toEqual(['xu_2023', 'smith:2024'])
    expect(records[1].fields.pages).toBe('45--58')
    expect(records[0].authors).toBe(journal.authors)
  })
})
