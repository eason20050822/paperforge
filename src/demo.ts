import examples from './examples.json'
import { colors, makeBib, type Paper, type Status } from './model'
import { exampleBlob, openPDF, readPage } from './pdf'
import { captureRegion, type BBox, type Region } from './region'

const crops: Record<
  string,
  { page: number; bbox: BBox; kind: Region['kind']; caption: string; memo: string }
> = {
  domainkg: {
    page: 1,
    bbox: [0.065, 0.403, 0.87, 0.215],
    kind: '图示',
    caption: '图 1 · 三元组的来源追踪',
    memo: '保留出处和原句，便于回查并校验类型约束。',
  },
  evalscope: {
    page: 3,
    bbox: [0.065, 0.255, 0.87, 0.286],
    kind: '表格',
    caption: '表 1 · 评测粒度对一致性的影响',
    memo: '断言级判断的 κ 为 0.81，整段判别为 0.73。',
  },
  calibrag: {
    page: 2,
    bbox: [0.065, 0.422, 0.87, 0.104],
    kind: '公式',
    caption: '固定覆盖率下的选择性风险',
    memo: 'R = N_{wrong, accepted} / N_{accepted}，拒答的问题不进入分母。',
  },
}
export function missingExamples(ps: Paper[]) {
  const active = new Set(ps.filter((p) => p.sample).map((p) => p.lessonId))
  return examples.filter((x) => !active.has(x.id))
}
export function examplesForSearch(papers: Paper[]) {
  const active = new Set(papers.filter((p) => p.sample).map((p) => p.lessonId))
  return examples.filter((x) => active.has(x.id)).map((x) => x.lesson.probe)
}
export async function demoRecords(papers: Paper[]) {
  const used = new Set(papers.map((p) => p.id))
  const records: { p: Paper; pdf: Blob }[] = []
  for (const x of missingExamples(papers)) {
    const {
      title,
      authors,
      year,
      venue,
      tags,
      rating,
      question,
      method,
      data,
      metrics,
      innovation,
      limits,
      lesson,
    } = x
    const pdf = exampleBlob(x.id)
    const id = !used.has(x.id) ? x.id : !used.has('v3-' + x.id) ? 'v3-' + x.id : crypto.randomUUID()
    const added = Date.now() - records.length * 60000
    const p: Paper = {
      id,
      title,
      authors,
      year,
      venue: id === x.id ? venue : venue + ' · v3',
      tags,
      rating,
      question,
      method,
      data,
      metrics,
      innovation,
      limits,
      abstract: [x.abstract, x.quote, x.closing].join(' '),
      datasets: [lesson.dataset],
      topics: [lesson.subject],
      status: x.status as Status,
      added,
      updated: added,
      sample: true,
      lessonId: x.id,
      extra: {},
      size: pdf.size,
      pages: 4,
      firstPage: '',
      bibtex: '',
      finished: x.status === '已吃透' ? Date.now() : undefined,
      excerpts: [
        { id: 'a', color: colors[0], page: 1, text: x.quote },
        { id: 'b', color: colors[1], page: 3, text: x.finding },
      ],
    }
    p.bibtex = makeBib(p)
      .replace('@misc{', '@techreport{')
      .replace('  note =', '  institution = {' + p.venue + '},\n  note =')
    const t = openPDF(await pdf.arrayBuffer())
    try {
      const doc = await t.promise
      p.pages = doc.numPages
      p.firstPage = await readPage(doc, 1)
      const crop = crops[x.id]
      if (crop) {
        const { page, kind, bbox, caption, memo } = crop
        const region = await captureRegion(doc, page, bbox, { width: 816, height: 1056 })
        p.excerpts.unshift({
          id: 'fig-' + x.id,
          color: colors[2],
          page,
          text: caption,
          region: { ...region, kind, memo, example: true },
        })
      }
    } finally {
      await t.destroy()
    }
    records.push({ p, pdf })
  }
  return records
}
