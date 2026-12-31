import { test, expect, type Page, type Download } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'

const failures = new WeakMap<Page, string[]>()
test.beforeEach(async ({ page }) => {
  const errors: string[] = []
  failures.set(page, errors)
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text().slice(0, 400))
  })
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 400)))
  page.on('request', (r) => {
    if (
      /^https?:/.test(r.url()) &&
      (!r.url().startsWith('http://127.0.0.1:4193/') || r.method() !== 'GET')
    )
      errors.push('Unexpected network request ' + r.url())
  })
})
test.afterEach(async ({ page }) => {
  expect(failures.get(page)).toEqual([])
})

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const pdf = (page: Page, n = 1) =>
  page.locator('.paper-page[data-page="' + n + '"][data-rendered=yes]')
async function fileText(d: Download) {
  return readFile(await d.path(), 'utf8')
}
async function open(page: Page, url = '/') {
  await page.goto(url)
  await expect(pdf(page)).toBeVisible()
  await expect(page.locator('.rail .recent')).toHaveCount(6)
}
async function selectLine(page: Page, n: number, phrase: string) {
  const line = pdf(page, n).locator('.textLayer span').filter({ hasText: phrase }).first()
  await line.scrollIntoViewIfNeeded()
  const box = (await line.boundingBox())!
  await page.mouse.move(box.x + 1, box.y + box.height / 2)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width - 1, box.y + box.height / 2, { steps: 16 })
  await page.mouse.up()
  await page.getByRole('button', { name: /摘录到笔记/ }).click()
}

test('真实 PDF · 缩放、缩略图、书签、鼠标摘录和跨刷新跳转', async ({ page }) => {
  await open(page)
  const canvas = pdf(page).locator('canvas')
  const painted = await canvas.evaluate((c: HTMLCanvasElement) => {
    const data = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data
    return data.filter((v, i) => i % 4 === 0 && v < 160).length
  })
  expect(painted).toBeGreaterThan(2500)
  const w = (await canvas.boundingBox())!.width
  await button(page, '放大').click()
  await expect(page.locator('.scale')).toHaveText('110%')
  await expect.poll(async () => (await canvas.boundingBox())?.width || 0).toBeGreaterThan(w)
  await button(page, '适应页宽').click()
  await button(page, '目录与缩略图').click()
  await expect(page.locator('.thumb-page')).toHaveCount(4)
  await button(page, '目录').click()
  await button(page, 'Discussion and limitations').click()
  await expect(page.getByLabel('页码')).toHaveValue('4')
  await selectLine(page, 4, 'Which sources are independent')
  await expect(page.locator('.quotes article').first()).toContainText(
    'Which sources are independent',
  )
  await expect(page.locator('.quotes article').first()).toContainText('p.4')
  await page.reload()
  await expect(pdf(page, 4)).toBeVisible()
  await page.getByLabel('页码').fill('1')
  await page.getByLabel('页码').press('Enter')
  await expect(pdf(page)).toBeVisible()
  await page.keyboard.press('Control+k')
  await page.locator('.search-input input').fill('sources are independent')
  await expect(page.locator('.search-result mark').first()).toBeVisible()
  await page.keyboard.press('Enter')
  await expect(page.locator('.quotes mark').first()).toBeVisible()
  await expect(page.getByLabel('页码')).toHaveValue('4')
  await expect(pdf(page, 4).locator('.quote-highlight').first()).toBeInViewport()
})

test('笔记 · 自动保存、状态、评分、标签、索引、高亮定位、Markdown 和暗色模式', async ({ page }) => {
  await open(page)
  await page.getByLabel('研究问题', { exact: true }).fill('跨领域稀疏邻域验证 1337')
  await page.getByLabel('阅读状态', { exact: true }).selectOption('已吃透')
  await button(page, '5 星').click()
  await button(page, '添加标签').click()
  await page.getByLabel('自定义标签').fill('毕设复核')
  await page.keyboard.press('Enter')
  await button(page, '切换暗色模式').click()
  await page.reload()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  await expect(page.getByLabel('研究问题', { exact: true })).toHaveValue('跨领域稀疏邻域验证 1337')
  await expect(page.locator('.stars .lit')).toHaveCount(5)
  await expect(page.locator('.tags')).toContainText('毕设复核')
  await expect(page.getByLabel('阅读状态', { exact: true })).toHaveValue('已吃透')
  await button(page, '切换亮色模式').click()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light')
  await button(page, '对比矩阵').click()
  await expect(page.locator('.matrix-table')).toBeVisible()
  await page.keyboard.press('Control+k')
  await page.locator('.search-input input').fill('稀疏邻域')
  await page.locator('.search-result button').first().click()
  const field = page.getByLabel('研究问题', { exact: true })
  await expect(field).toBeFocused()
  expect(
    await field.evaluate((el: HTMLTextAreaElement) =>
      el.value.slice(el.selectionStart, el.selectionEnd),
    ),
  ).toBe('稀疏邻域')
  const d = page.waitForEvent('download')
  await button(page, '导出单篇 Markdown').click()
  expect(await fileText(await d)).toContain('跨领域稀疏邻域验证')
})

test('对比 · 多选、过滤、高亮、增删移列、复制并预览 Markdown / LaTeX', async ({
  page,
  context,
}) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await open(page)
  await button(page, '对比矩阵').click()
  await expect(page.locator('.table-shell tbody tr')).toHaveCount(3)
  await button(page, '选择文献').click()
  await page.locator('.pick-row').nth(3).click()
  await button(page, '确定（4）').click()
  await page.getByLabel('按状态筛选').selectOption('已吃透')
  await expect(page.locator('.table-shell tbody tr')).toHaveCount(2)
  await page.getByLabel('按状态筛选').selectOption('')
  await page.getByLabel('按标签筛选').selectOption('实体消歧')
  await expect(page.locator('.table-shell tbody tr')).toHaveCount(2)
  await page.getByPlaceholder('高亮关键词').fill('候选')
  await expect(page.locator('td mark').first()).toHaveText('候选')
  await button(page, '设置列').click()
  await button(page, '左移 研究问题').click()
  await button(page, '移除 主要局限').click()
  await page.getByPlaceholder('自定义列名').fill('复现成本')
  await button(page, '添加列').click()
  await button(page, '应用设置').click()
  await page.locator('.extra-edit').first().click()
  await page.getByLabel('复现成本', { exact: true }).fill('A|B & 50%')
  await page.getByLabel('复现成本', { exact: true }).blur()
  await button(page, '按年份 / 出处排序').click()
  await expect(page.locator('.table-shell tbody tr').first()).toContainText('TailLink')
  await button(page, '复制 Markdown').click()
  await expect
    .poll(() => page.evaluate(() => navigator.clipboard.readText()))
    .toContain('A\\|B &amp; 50%')
  const md = await page.evaluate(() => navigator.clipboard.readText())
  expect(md.split('\n')).toHaveLength(4)
  expect(md).toMatch(/^\| 论文 \| 研究问题 \| 年份/)
  expect(md).not.toContain('主要局限')
  await button(page, '复制 LaTeX').click()
  await expect
    .poll(() => page.evaluate(() => navigator.clipboard.readText()))
    .toContain('\\begin{tabular}')
  await button(page, '预览 LaTeX').click()
  await expect(page.getByLabel('表格代码')).toHaveValue(/A\\textbar\{\}B \\& 50\\%/)
  await button(page, '关闭').click()
  await page.reload()
  await expect(page.locator('.table-shell tbody')).toContainText('A|B & 50%')
})

test('导出 · A4 目录和表格、综述编号、本周选读与周报', async ({ page }, testInfo) => {
  await open(page)
  await button(page, '导出中心').click()
  await page.emulateMedia({ media: 'print' })
  await expect(page.locator('.print-root')).toBeVisible()
  await expect(page.locator('.print-root table')).toHaveCount(2)
  await expect(page.locator('.print-root .print-card').first()).toHaveCSS('break-inside', 'avoid')
  const print = await page.pdf({ path: testInfo.outputPath('合集.pdf'), preferCSSPageSize: true })
  expect(print.length).toBeGreaterThan(20000)
  await page.emulateMedia({ media: 'screen' })
  await button(page, '综述草稿').click()
  await page.getByLabel('分组依据').selectOption('year')
  const review = page.waitForEvent('download')
  await button(page, '下载 Markdown').click()
  const draft = await fileText(await review)
  expect(draft).toContain('[1][2][3]')
  expect(draft).toContain('## 参考文献')
  expect(draft.indexOf('## 2024')).toBeLessThan(draft.indexOf('## 2025'))
  await button(page, '组会周报').click()
  await button(page, '选中本周读完的文献').click()
  await page.getByLabel('下周计划').fill('验证第三组消融实验')
  const week = page.waitForEvent('download')
  await button(page, '下载 Markdown').click()
  expect(await fileText(await week)).toMatch(
    /本周文献进度[\s\S]*2 篇[\s\S]*核心结论[\s\S]*下周计划[\s\S]*第三组消融实验/,
  )
})

test('本地导入 · 批量读取 PDF、验证元数据、整库备份与原子恢复', async ({ page }) => {
  await open(page)
  await page
    .locator('input[accept*="pdf"]')
    .setInputFiles(['src/assets/trusted.pdf', 'src/assets/tailink.pdf'])
  await expect(page.locator('.table-shell tbody tr')).toHaveCount(8)
  const first = page.locator('.table-shell tbody tr').first()
  await expect(first).toContainText('Lin Chen')
  await expect(first).toContainText('4 页')
  await first.locator('.paper-link').click()
  await expect(pdf(page)).toBeVisible()
  await button(page, '更多论文操作').click()
  await button(page, '首页提取文本').click()
  await expect(page.locator('.front-text')).toContainText('Entity disambiguation')
  await button(page, '关闭').click()
  await page.getByLabel('研究问题', { exact: true }).fill('备份前的笔记')
  await button(page, '设置与备份').click()
  const backup = page.waitForEvent('download')
  await button(page, '导出整库 JSON').click()
  const json = await fileText(await backup)
  const parsed = JSON.parse(json)
  expect(parsed.entries).toHaveLength(8)
  expect(parsed.entries.every((e: { pdf: string }) => e.pdf.startsWith('JVBER'))).toBeTruthy()
  await page.getByLabel('研究问题', { exact: true }).fill('备份后的修改')
  await page.reload()
  await expect(page.getByLabel('研究问题', { exact: true })).toHaveValue('备份后的修改')
  parsed.entries[7].pdf = 'not-a-pdf'
  const restore = (s: string) =>
    page
      .locator('input[accept*="json"]')
      .setInputFiles({ name: 'test.json', mimeType: 'application/json', buffer: Buffer.from(s) })
  await restore(JSON.stringify(parsed))
  await button(page, '关闭提示').click()
  await page.reload()
  await expect(page.getByLabel('研究问题', { exact: true })).toHaveValue('备份后的修改')
  page.once('dialog', (dialog) => dialog.accept())
  await restore(json)
  await expect(page.locator('.table-shell tbody tr')).toHaveCount(8)
  await page.locator('.paper-link').first().click()
  await expect(page.getByLabel('研究问题', { exact: true })).toHaveValue('备份前的笔记')
  await expect(pdf(page)).toBeVisible()
})

test('375px · 论文与笔记切换、移动端导航和横向滚动', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 })
  await open(page)
  await expect(button(page, '导入 PDF')).toBeInViewport()
  await expect(pdf(page)).toBeInViewport()
  await button(page, '笔记与摘录').click()
  await expect(page.getByLabel('研究问题', { exact: true })).toBeInViewport()
  await button(page, '论文原文').click()
  await button(page, '打开导航').click()
  await button(page, '对比矩阵').click()
  expect(
    await page.locator('.matrix-table').evaluate((e) => e.scrollWidth > e.clientWidth),
  ).toBeTruthy()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(375)
  await expect(button(page, '复制 LaTeX')).toBeInViewport()
})

test('双击版 · 完全断网启动、选文、持久化和无外部请求', async ({ context, page }) => {
  const network: string[] = []
  page.on('request', (r) => {
    if (/^https?:/.test(r.url())) network.push(r.url())
  })
  await context.setOffline(true)
  await open(page, pathToFileURL(resolve('standalone/PaperForge.html')).href)
  expect(page.workers().some((w) => w.url().startsWith('blob:'))).toBeTruthy()
  await selectLine(page, 1, 'Entity disambiguation is a fundamental task')
  await expect(page.locator('.quotes article').first()).toContainText('fundamental task')
  await page.reload()
  await expect(pdf(page)).toBeVisible()
  await page.locator('.note-tabs button').nth(1).click()
  await expect(page.locator('.quotes article')).toHaveCount(3)
  expect(network).toEqual([])
})
test('网页缓存 · 首次加载后断网重新进入', async ({ page, context }) => {
  await open(page)
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready
  })
  await context.setOffline(true)
  await page.reload()
  await expect(pdf(page)).toBeVisible()
  await button(page, '下一页').click()
  await expect(page.getByLabel('页码')).toHaveValue('2')
})

test('中文 PDF · 拖放、真实选区、网页到全新离线环境的原件迁移', async ({ page, browser }) => {
  await open(page)
  const bytes = await readFile('tests/fixtures/cjk.pdf')
  const drag = await page.evaluateHandle(
    (data) => {
      const dt = new DataTransfer()
      dt.items.add(new File([new Uint8Array(data)], 'sample.pdf', { type: 'application/pdf' }))
      return dt
    },
    [...bytes],
  )
  await page.locator('.app').dispatchEvent('dragover', { dataTransfer: drag })
  await expect(page.locator('.dropzone')).toBeVisible()
  await page.locator('.app').dispatchEvent('drop', { dataTransfer: drag })
  await expect(page.locator('.paper-title')).toHaveText('中文文献抽取测试')
  await expect(page.locator('.byline')).toContainText('测试作者')
  await selectLine(page, 1, '图谱来源与可信证据')
  await expect(page.locator('.quotes article')).toContainText('可信证据')
  const id = page.url().split('/').pop()!
  await button(page, '设置与备份').click()
  const backup = page.waitForEvent('download')
  await button(page, '导出整库 JSON').click()
  const path = await (await backup).path()
  const dest = await browser.newContext({ offline: true, locale: 'zh-CN' })
  try {
    const p = await dest.newPage()
    p.on('pageerror', (e) => failures.get(page)!.push(e.message))
    p.on('console', (m) => {
      if (m.type() === 'error') failures.get(page)!.push(m.text())
    })
    await open(p, pathToFileURL(resolve('standalone/PaperForge.html')).href)
    p.once('dialog', (d) => d.accept())
    await p.locator('input[accept*="json"]').setInputFiles(path)
    await expect(p.locator('.library-table tbody tr')).toHaveCount(7)
    await p.locator('.paper-link').filter({ hasText: '中文文献抽取测试' }).click()
    await expect(p).toHaveURL(new RegExp(id + '$'))
    await expect(pdf(p)).toBeVisible()
    await p.locator('.note-tabs button').nth(1).click()
    await expect(p.locator('.quotes article')).toContainText('可信证据')
    const original = p.waitForEvent('download')
    await button(p, '下载原 PDF').click()
    expect((await readFile(await (await original).path())).equals(bytes)).toBe(true)
  } finally {
    await dest.close()
  }
})
