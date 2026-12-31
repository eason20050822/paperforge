import { test, expect, type Page } from '@playwright/test'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import { readFile } from 'node:fs/promises'
import { emptyNotes } from '../src/model'

const btn = (p: Page, name: string) => p.getByRole('button', { name, exact: true })
const offline = pathToFileURL(resolve('standalone/PaperForge.html')).href
const errors = new WeakMap<Page, string[]>()
const card =
  '@article{wang,title={Local KG example},year={2025},author={Wang, Lin},abstract={A locally stored abstract.},keywords={图谱,链接}}'
const second = '@article{li,title={Second KG example},year={2023},author={Kai Li},keywords={图谱}}'
test.beforeEach(async ({ page }) => {
  const list: string[] = []
  errors.set(page, list)
  page.on('console', (e) => {
    if (e.type() === 'error') list.push(e.text().slice(0, 200))
  })
  page.on('pageerror', (e) => list.push(e.message))
})
test.afterEach(({ page }) => {
  expect(errors.get(page)).toEqual([])
})
async function start(p: Page, url = '/') {
  await p.goto(url)
  await expect(p.locator('.paper-page[data-page="1"][data-rendered="yes"]')).toBeVisible()
}
async function backup(p: Page) {
  await btn(p, '设置与备份').click()
  const d = p.waitForEvent('download')
  await btn(p, '导出整库 JSON').click()
  return JSON.parse(await readFile(await (await d).path(), 'utf-8'))
}
async function restore(p: Page, obj: unknown) {
  p.once('dialog', (d) => d.accept())
  await p.locator('input[accept*="json"]').setInputFiles({
    name: 'v1.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(obj)),
  })
  await expect(p.locator('.library-table')).toBeVisible()
}

test('离线 .bib 批量建卡、去重、无附件备份和补原文', async ({ page, context }) => {
  const urls: string[] = []
  page.on('request', (r) => {
    if (/^https?:/.test(r.url())) urls.push(r.url())
  })
  await context.setOffline(true)
  await start(page, offline)
  await btn(page, '导入题录').click()
  await btn(page, 'DOI / arXiv').click()
  await page.getByLabel('DOI 或 arXiv 编号').fill('1706.03762')
  await btn(page, '查询题录').click()
  await expect(page.getByRole('alert')).toContainText('离线')
  await btn(page, 'BibTeX').click()
  await page.getByLabel('选择 BibTeX 文件').setInputFiles({
    name: 'case.bib',
    mimeType: 'text/plain',
    buffer: Buffer.from([card, second, card].join('\n')),
  })
  await expect(page.locator('.citation-results article')).toHaveCount(3)
  await btn(page, '导入 2 篇').click()
  await expect(page.locator('.paper-link')).toHaveCount(8)
  const b = await backup(page)
  expect(b.version).toBe(2)
  expect(b.entries[0].pdf).toBeNull()
  expect(b.entries[0].paper.abstract).toContain('locally stored')
  await restore(page, b)
  await page.locator('.paper-link').first().click()
  await expect(page.locator('.abstract-copy')).toContainText('locally stored')
  await btn(page, '编辑题录').first().click()
  await page.getByRole('textbox', { name: '摘要', exact: true }).fill('补录本地摘要')
  await btn(page, '保存题录').click()
  await expect(page.locator('.abstract-copy')).toHaveText('补录本地摘要')
  await page.getByLabel('核心方法', { exact: true }).fill('人工整理的算法')
  await page.getByLabel('关联 PDF 文件').setInputFiles('src/assets/trusted.pdf')
  await expect(page.locator('.paper-page[data-rendered=yes]').first()).toBeVisible()
  await page.reload()
  await expect(page.locator('.paper-title')).toHaveText('Local KG example')
  await expect(page.getByLabel('核心方法', { exact: true })).toHaveValue('人工整理的算法')
  expect(urls).toEqual([])
})

test('v1 备份可导入，v2 手动关系可还原', async ({ page }) => {
  await start(page)
  const old = await backup(page)
  old.version = 1
  old.entries[0].paper.limits = '旧版手写笔记'
  await restore(page, old)
  await btn(page, '关系图谱').click()
  await expect(page.locator('.graph-preview')).toContainText('旧版手写笔记')
  await btn(page, '添加关系').click()
  await btn(page, '改进').click()
  await btn(page, '保存关系').click()
  await expect(page.locator('.strand.manual text')).toHaveText('改进')
  const saved = await backup(page)
  expect(saved.entries[0].paper.edges).toEqual([{ target: 'domainkg', kind: '改进' }])
  await page.reload()
  await page.locator('.connection .icon').click()
  await expect(page.locator('.strand.manual')).toHaveCount(0)
  await restore(page, saved)
  await btn(page, '关系图谱').click()
  await expect(page.locator('.strand.manual text')).toHaveText('改进')
})

test('关系图谱 · 拖动、过滤、主题与数据集、预览和双击回读', async ({ page }) => {
  await start(page)
  await btn(page, '关系图谱').click()
  const node = page.locator('.vertex.paper').nth(1)
  await expect(page.locator('.vertex.paper')).toHaveCount(6)
  await expect(page.locator('.vertex.tags').first()).toBeVisible()
  await btn(page, '标签').click()
  await expect(page.locator('.vertex.tags')).toHaveCount(0)
  await btn(page, '按年份布局').click()
  await node.click()
  await expect(page.locator('.graph-preview h2')).toContainText('DomainKG')
  await expect(page.locator('.graph-preview')).toContainText('本体覆盖')
  await btn(page, '编辑主题与数据集').click()
  await page.getByLabel('数据集名称（多个用顿号分隔）').fill('ED-1K')
  await btn(page, '保存题录').click()
  await expect(page.locator('.vertex.datasets')).toContainText('ED-1K')
  const box = (await node.boundingBox())!
  const x = box.x + box.width / 2,
    y = box.y + box.height / 2
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + 22, y + 25, { steps: 8 })
  await page.mouse.up()
  await expect.poll(async () => (await node.boundingBox())!.x).toBeGreaterThan(box.x + 12)
  await node.dblclick()
  await expect(page.locator('.paper-title')).toContainText('DomainKG')
})

test('联网按编号查询 · Crossref、原生 Atom 和 DataCite，显式更新已有题录', async ({ page }) => {
  const calls: string[] = []
  const respond = (json: unknown) => ({
    status: 200,
    headers: { 'Access-Control-Allow-Origin': '*' },
    contentType: 'application/json',
    body: JSON.stringify(json),
  })
  await page.route('https://api.crossref.org/**', (r) => {
    calls.push(r.request().url())
    return r.fulfill(
      respond({
        message: {
          title: ['A DOI paper'],
          author: [{ family: 'Chen', given: 'Lin' }],
          abstract: '<jats:p>Full abstract</jats:p>',
          issued: { 'date-parts': [[2025]] },
          type: 'journal-article',
        },
      }),
    )
  })
  await page.route('https://export.arxiv.org/**', (r) => {
    calls.push(r.request().url())
    return r.fulfill({
      headers: { 'Access-Control-Allow-Origin': '*' },
      contentType: 'application/atom+xml',
      body: '<feed xmlns="http://www.w3.org/2005/Atom"><entry><id>https://arxiv.org/abs/1706.03762v1</id><published>2017-01-01</published><author><name>Example Author</name></author><title>Atom paper</title><summary>From arXiv</summary><category term="cs.CL"/></entry></feed>',
    })
  })
  await page.route('https://api.datacite.org/**', (r) => {
    calls.push(r.request().url())
    return r.fulfill(
      respond({
        data: {
          attributes: {
            titles: [{ title: 'Archive data' }],
            publicationYear: 2025,
            creators: [{ name: 'Test Author' }],
            descriptions: [{ descriptionType: 'Abstract', description: 'Registered text' }],
          },
        },
      }),
    )
  })
  await start(page)
  await btn(page, '更多论文操作').click()
  await btn(page, '补全题录').click()
  await page.getByLabel('DOI 或 arXiv 编号').fill('10.1038/demo')
  expect(calls).toHaveLength(0)
  await btn(page, '查询题录').click()
  await btn(page, '更新当前题录').click()
  await expect(page.locator('.paper-title')).toHaveText('A DOI paper')
  await expect(page.getByLabel('研究问题', { exact: true })).not.toHaveValue('')
  for (const [source, id, title] of [
    ['arXiv', '1706.03762', 'Atom paper'],
    ['DataCite', '2501.12000', 'Archive data'],
  ]) {
    await btn(page, '导入题录').click()
    await btn(page, 'DOI / arXiv').click()
    await page.getByLabel('DOI 或 arXiv 编号').fill(id)
    await page.getByLabel('arXiv 题录来源').selectOption(source)
    await btn(page, '查询题录').click()
    await btn(page, '导入 1 篇').click()
    await expect(page.locator('.paper-title')).toHaveText(title)
    await expect(page.getByLabel('BibTeX', { exact: true })).toHaveValue(
      /archivePrefix = \{arXiv\}/,
    )
  }
  expect(calls).toHaveLength(3)
})

test('提取只发指定页面，七栏逐项采用、还原及保护后续手改', async ({ page }) => {
  const posts: {
    messages: { role: string; content: string }[]
    response_format: { json_schema: { strict: boolean } }
  }[] = []
  const note = '手工记录，不能上传'
  const credential = 'mock-key-for-transport'
  const values = { ...emptyNotes, question: '草稿研究问题', method: '草稿方法' }
  await page.route('https://model.example.test/v1/chat/completions', async (r) => {
    posts.push(r.request().postDataJSON())
    expect(r.request().headers().authorization).toBe('Bearer ' + credential)
    await r.fulfill({
      headers: { 'Access-Control-Allow-Origin': '*' },
      json: { choices: [{ message: { content: JSON.stringify(values) } }] },
    })
  })
  await start(page)
  await expect(btn(page, 'AI 提取首稿')).toHaveCount(0)
  const question = page.getByLabel('研究问题', { exact: true })
  await question.fill(note)
  await btn(page, '设置与备份').click()
  const toggle = page.getByRole('switch')
  await expect(toggle).not.toBeChecked()
  await toggle.check()
  await page.getByLabel('服务类型').selectOption('compatible')
  await page.getByLabel('服务端点').fill('https://model.example.test/v1')
  await page.getByLabel('模型名称').fill('test-model')
  await page.getByLabel('API 密钥（可选）').fill(credential)
  await page.getByLabel('读取范围').selectOption('1')
  await btn(page, '保存模型设置').click()
  await expect(btn(page, 'AI 提取首稿')).toBeVisible()
  expect(posts).toHaveLength(0)
  await btn(page, 'AI 提取首稿').click()
  await expect(page.locator('.assist-bar')).toContainText('AI 草稿·待核对')
  expect(posts).toHaveLength(1)
  expect(posts[0].messages[1].content).toContain('Entity disambiguation')
  expect(JSON.stringify(posts[0])).not.toContain(note)
  expect(posts[0].messages[1].content).not.toContain('Worked example')
  expect(posts[0].response_format.json_schema.strict).toBe(true)
  await expect(page.locator('.suggestion')).toHaveCount(7)
  await expect(question).toHaveValue(note)
  await btn(page, '采纳研究问题').click()
  await expect(question).toHaveValue(values.question)
  const saved = await backup(page)
  expect(JSON.stringify(saved)).not.toContain(credential)
  expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain(credential)
  expect(saved.entries[0].paper.draft.originals.question).toEqual(note)
  await page.reload()
  await btn(page, '还原研究问题').click()
  await expect(question).toHaveValue(note)
  await btn(page, '采纳核心方法').click()
  await page.getByLabel('核心方法', { exact: true }).fill('修改草稿')
  await expect(btn(page, '还原核心方法')).toHaveCount(0)
  page.once('dialog', (d) => d.accept())
  await btn(page, '结束核对').click()
  await expect(page.locator('.suggestion')).toHaveCount(0)
  await expect(page.getByLabel('核心方法', { exact: true })).toHaveValue('修改草稿')
  expect(posts).toHaveLength(1)
})

test('双页右侧真实框选与四色筛选，适应页宽后定位', async ({ page }) => {
  await start(page, offline)
  const first = page.locator('.paper-page[data-page="1"]')
  const second = page.locator('.paper-page[data-page="2"]')
  const fullWidth = (await first.boundingBox())!.width
  await btn(page, '双页阅读').click()
  await expect(second).toHaveAttribute('data-rendered', 'yes')
  await expect
    .poll(async () => (await second.boundingBox())!.x)
    .toBeGreaterThan((await first.boundingBox())!.x + 100)
  expect((await first.boundingBox())!.y).toBeCloseTo((await second.boundingBox())!.y, 0)
  const line = second
    .locator('.textLayer span')
    .filter({ hasText: 'Represent each observation' })
    .first()
  await line.scrollIntoViewIfNeeded()
  const b = (await line.boundingBox())!
  await page.mouse.move(b.x + 1, b.y + b.height / 2)
  await page.mouse.down()
  await page.mouse.move(b.x + b.width - 1, b.y + b.height / 2, { steps: 18 })
  await page.mouse.up()
  await expect(page.locator('.quick-colors button')).toHaveCount(4)
  await btn(page, '选用粉色').click()
  await page.getByRole('button', { name: /摘录到笔记/ }).click()
  await expect(second.locator('.quote-highlight').first()).toBeVisible()
  await btn(page, '筛选粉色摘录').click()
  await expect(page.locator('.quotes article')).toHaveCount(1)
  await expect(page.locator('.quotes article')).toContainText('p.2')
  await expect(page.locator('.quotes article')).toContainText('Represent each observation')
  await btn(page, '筛选绿色摘录').click()
  await expect(page.locator('.quotes article')).toContainText('p.3')
  await btn(page, '筛选蓝色摘录').click()
  await expect(page.locator('.quotes article')).toHaveCount(0)
  await btn(page, '筛选黄色摘录').click()
  await expect(page.locator('.quotes article').first()).toContainText('p.1')
  await btn(page, '适应页宽').click()
  await expect(btn(page, '双页阅读')).toBeVisible()
  await expect.poll(async () => (await first.boundingBox())!.width).toBeCloseTo(fullWidth, 0)
  await page.reload()
  await page.getByRole('button', { name: /原文摘录/ }).click()
  await btn(page, '筛选粉色摘录').click()
  await expect(page.locator('.quotes article')).toContainText('p.2')
})

test('A4 封面、独立目录与文献和对比表的锚点', async ({ page }) => {
  await start(page)
  await btn(page, '导出中心').click()
  await page.emulateMedia({ media: 'print' })
  await expect(page.locator('.title-sheet h1')).toHaveText('文献精读合集')
  await expect(page.locator('.folio-footer')).toContainText('03篇文献')
  const links = page.locator('.print-contents a')
  await expect(links).toHaveCount(4)
  expect(
    await links.evaluateAll((items) =>
      items.every((x) => document.getElementById(x.getAttribute('href')!.slice(1))),
    ),
  ).toBe(true)
  expect((await page.pdf({ preferCSSPageSize: true })).length).toBeGreaterThan(20000)
})

test('375px 离线版 · 题录、图谱和预览均在屏内', async ({ page, context }) => {
  await page.setViewportSize({ width: 375, height: 812 })
  await context.setOffline(true)
  await start(page, offline)
  await btn(page, '导入题录').click()
  await btn(page, 'DOI / arXiv').click()
  await expect(btn(page, '查询题录')).toBeInViewport()
  await btn(page, '取消').click()
  await btn(page, '打开导航').click()
  await btn(page, '关系图谱').click()
  await expect(page.locator('.vertex.paper')).toHaveCount(6)
  await expect(page.locator('.graph-preview h2')).toBeInViewport()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(375)
})
