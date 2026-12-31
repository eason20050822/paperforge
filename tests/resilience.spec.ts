import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs'
import {
  button,
  enter,
  expect,
  exportJSON,
  findText,
  pdf,
  restoreJSON,
  test,
  type Page,
} from './workbench'

// Generate the fixture locally so it is a real, independently-produced PDF.
// A vector-only page exercises the no-text-layer case without invoking OCR.
async function chapters(p: Page) {
  const source = await p.context().newPage()
  try {
    const pages = Array.from({ length: 160 }, (_, i) =>
      i === 17
        ? '<section><svg width="300" height="120"><rect x="20" y="20" width="240" height="80" fill="#534db8"/></svg></section>'
        : '<section><h2>Analytic report ' +
          (i + 1) +
          '</h2>' +
          '<p>We compare experimental evidence across simulated corpora.</p>'.repeat(12) +
          (i === 148 ? '<p>Target excerpt in the final chapter.</p>' : '') +
          '</section>',
    )
    await source.setContent(
      '<title>Extended technical notes</title><style>section+section{break-before:page}section{padding:26px}</style>' +
        pages.join(''),
    )
    return await source.pdf({ format: 'A4', printBackground: true })
  } finally {
    await source.close()
  }
}

test('离线导入长篇 PDF，跳过图像页，索引与笔记在重开后可复用', async ({ page: p }) => {
  test.setTimeout(60000)
  await enter(p, true)
  await p
    .getByLabel('选择 PDF 文件')
    .setInputFiles({ name: 'extended.pdf', mimeType: 'application/pdf', buffer: await chapters(p) })
  await expect(p.locator('.paper-title')).toContainText('Extended technical notes')
  const note = p.getByLabel('研究问题', { exact: true })
  await note.fill('核对正文页码与证据')
  await findText(p, '"Target excerpt in the final chapter"')
  const progress = p.locator('.search-status')
  await expect(progress).toContainText('184 / 184')
  await expect(progress).toContainText('1 页无文本层')
  const row = p.locator('.body-results button[id^="hit"]')
  await expect(row).toHaveCount(1)
  await expect(row).toContainText('p.149')
  await row.click()
  await expect(pdf(p, 149).locator('.body-highlight').first()).toBeInViewport()
  await button(p, '关闭正文高亮').click()
  await p.reload()
  await expect(note).toHaveValue('核对正文页码与证据')
  await findText(p, 'experimental evidence')
  await expect(p.locator('.search-status [data-cached="184"]')).toBeVisible()
  await expect(p.locator('.body-results button[id^="hit"]')).toHaveCount(30)
  await button(p, '更多正文').click()
  await expect(p.locator('.body-results button[id^="hit"]')).toHaveCount(60)
  const late = p.locator('.body-results button[id^="hit"]').nth(43)
  const text = await late.textContent()
  await late.click()
  await button(p, '返回搜索结果').click()
  await expect(p.locator('.body-results .pointed')).toHaveText(text!)
  await expect(p.locator('.body-results .pointed')).toBeInViewport()
})

async function readPrint(p: Page, name: string) {
  const data = await p.pdf({
    preferCSSPageSize: true,
    printBackground: true,
    tagged: true,
    path: test.info().outputPath(name + '.pdf'),
  })
  const task = getDocument({ data: Uint8Array.from(data), verbosity: 0, useSystemFonts: true })
  const pages: string[] = []
  try {
    const doc = await task.promise
    for (let i = 1; i <= doc.numPages; i++) {
      const page = await doc.getPage(i)
      const { width, height } = page.getViewport({ scale: 1 })
      expect(Math.abs(width - 595)).toBeLessThan(2)
      expect(Math.abs(height - 842)).toBeLessThan(2)
      const content = await page.getTextContent()
      const text = content.items
        .map((x) => ('str' in x ? x.str : ''))
        .join('')
        // Chromium on Linux may map 文 to its compatibility form ⽂ (U+2F42).
        .normalize('NFKC')
        .replace(/\s/g, '')
      // Reject blank sheets carrying only the running footer.
      expect(text.replace(/\d+\/\d+$/, '').length, 'Empty page ' + i).toBeGreaterThan(0)
      pages.push(text)
    }
  } finally {
    await task.destroy()
  }
  const images = data.toString('latin1').match(/\/Subtype\s*\/Image/g)?.length || 0
  return { pages, images, text: pages.join('') }
}

test('12 篇 A4 合集与长综述打印后回读，保留图表、末行、对照记录和参考文献', async ({ page: p }) => {
  test.setTimeout(90000)
  await enter(p, true)
  const b = await exportJSON(p)
  b.entries.push(...structuredClone(b.entries))
  const all: string[] = []
  for (const [i, entry] of b.entries.entries()) {
    const paper = entry.paper
    if (i >= 6) {
      paper.id = 'test-' + i
      paper.title = 'Extended ' + i + ' / ' + paper.title
      paper.bibtex = paper.bibtex.replace(/\{demo\w+,/, '{trial' + i + ',')
      paper.added -= 2000000
    }
    all.push(paper.id)
    paper.question = 'Q' + i + 'BEG ' + paper.question + ' Q' + i + 'END'
    if (i === 0) {
      paper.method = '测量标准和分析方法。'.repeat(350) + 'METHODEND'
      paper.title = '跨领域知识图谱和实体校准策略'.repeat(16) + ' TITLEEND'
      paper.edges = [
        {
          target: 'domainkg',
          kind: '改进',
          notes: [
            {
              id: 'n-1',
              note: 'BEGINPAIR ' + ('对照信息分析。'.repeat(50) + '\n').repeat(12) + ' ENDPAIR',
              at: 1234,
              sourcePage: 1,
              targetPage: 2,
            },
          ],
        },
      ]
    }
    if (i === 5) {
      paper.data =
        Array.from({ length: 84 }, (_, k) => '数据集、基线和指标 ' + k).join('\n') + ' LASTROW'
      paper.innovation = 'ABCDEFGHIJ'.repeat(200) + 'UNBROKENEND'
      paper.excerpts[0].region.memo += '统计口径、拒答率与误差。'.repeat(99) + ' FIGEND'
    }
  }
  b.version = 3
  b.preferences.selection = all
  await restoreJSON(p, b)
  await button(p, '导出中心').click()
  await expect(p.locator('.print-figure img')).toHaveCount(6)
  await p
    .locator('.print-figure img')
    .evaluateAll((imgs) => Promise.all(imgs.map((img) => (img as HTMLImageElement).decode())))
  const notes = await readPrint(p, 'collection')
  expect(notes.images).toBeGreaterThanOrEqual(6)
  expect(notes.pages.length).toBeGreaterThan(15)
  for (const key of [
    'TITLEEND',
    'METHODEND',
    'BEGINPAIR',
    'ENDPAIR',
    'LASTROW',
    'UNBROKENEND',
    'FIGEND',
    ...all.map((_, i) => 'Q' + i + 'END'),
  ])
    expect(notes.text.includes(key), key).toBeTruthy()
  await button(p, '相关工作').click()
  await p
    .getByLabel('小节正文 1')
    .fill(
      'CASESTART 控制变量与评测协议。 [@demotrusted; @demotailink]\n\n'.repeat(115) +
        'ENDOFWRITING',
    )
  await p.getByLabel('引用格式').selectOption('apa')
  const draft = await readPrint(p, 'writing')
  expect(draft.pages.length).toBeGreaterThan(1)
  expect(draft.text.split('CASESTART')).toHaveLength(116)
  for (const key of ['ENDOFWRITING', '参考文献', 'Chen', 'Wu'])
    expect(draft.text.includes(key), key).toBeTruthy()
  const end = draft.text.indexOf('ENDOFWRITING')
  const refs = draft.text.lastIndexOf('参考文献')
  expect(refs).toBeGreaterThan(end)
  expect(draft.text.slice(refs)).toMatch(/Chen.*Wu/)
})
