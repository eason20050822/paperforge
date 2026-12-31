import {
  test,
  expect,
  button,
  pdf,
  enter,
  restoreJSON,
  exportJSON,
  findText,
  type Page,
} from './workbench'
import { readFile } from 'node:fs/promises'
import { strFromU8, unzipSync } from 'fflate'
async function snip(page: Page, alt = false, reverse = false) {
  if (!alt) await button(page, '框选截图').click()
  const sheet = pdf(page)
  const box = (await sheet.boundingBox())!
  const a = { x: Math.round(box.x + box.width * 0.07), y: Math.round(box.y + box.height * 0.429) }
  const b = { x: Math.round(box.x + box.width * 0.93), y: Math.round(box.y + box.height * 0.605) }
  const [start, end] = reverse ? [b, a] : [a, b]
  if (alt) await page.keyboard.down('Alt')
  await page.mouse.move(start.x, start.y)
  await page.mouse.down()
  await page.mouse.move(end.x, end.y, { steps: 12 })
  await expect(page.locator('.snip-box')).toBeVisible()
  await page.mouse.up()
  if (alt) await page.keyboard.up('Alt')
  const image = page.locator('.figure-thumb img').first()
  await expect(image).toBeVisible()
  await expect(image).toHaveJSProperty('naturalWidth', (b.x - a.x) * 2)
  await expect(image).toHaveJSProperty('naturalHeight', (b.y - a.y) * 2)
  return image
}

test('框选 PNG · 保存、放大、原页锚点、内嵌 Markdown、资源包和 A4', async ({ page }, info) => {
  await enter(page)
  const image = await snip(page)
  const pixels = await image.evaluate((img: HTMLImageElement) => {
    const canvas = document.createElement('canvas')
    canvas.width = img.naturalWidth
    canvas.height = img.naturalHeight
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(img, 0, 0)
    const p = ctx.getImageData(0, 0, canvas.width, canvas.height).data
    let violet = 0,
      green = 0
    for (let i = 0; i < p.length; i += 4) {
      if (p[i + 2] - p[i] > 80) violet++
      if (p[i + 1] - p[i] > 80) green++
    }
    return [violet, green]
  })
  expect(pixels.every((n) => n > 400)).toBe(true)
  await page.getByLabel('截图说明', { exact: true }).first().fill('证据图与候选实体')
  await page.getByLabel('截图类型').first().selectOption('公式')
  await page.getByLabel('公式或手动备注').first().fill('P(e|x) = 0.86')
  await button(page, '截图标为蓝色').click()
  await button(page, '完成').click()
  await button(page, '筛选蓝色摘录').click()
  await expect(page.locator('.quotes article')).toHaveCount(1)
  await button(page, '放大截图 p.1').click()
  await expect(page.locator('.figure-modal img')).toBeVisible()
  await button(page, '原始尺寸').click()
  await expect(button(page, '适应窗口')).toBeVisible()
  const png = page.waitForEvent('download')
  await button(page, '下载 PNG').click()
  const data = await readFile(await (await png).path())
  expect(data.subarray(1, 4).toString()).toBe('PNG')
  await button(page, '回到原页').click()
  await expect(sheetAnchor(page)).toBeInViewport()
  const wide = (await sheetAnchor(page).boundingBox())!.width
  await button(page, '放大').click()
  await expect
    .poll(async () => (await sheetAnchor(page).boundingBox())?.width || 0)
    .toBeGreaterThan(wide)
  const md = page.waitForEvent('download')
  await button(page, '导出单篇 Markdown').click()
  const content = await readFile(await (await md).path(), 'utf8')
  expect(content).toContain('data:image/png;base64,' + data.toString('base64'))
  expect(content).toContain('P(e|x) = 0.86')
  await button(page, '更多论文操作').click()
  const zip = page.waitForEvent('download')
  await button(page, '笔记与图片 ZIP').click()
  const bundle = unzipSync(await readFile(await (await zip).path()))
  expect(strFromU8(bundle['notes.md'])).toContain('(images/figure-1-p1.png)')
  expect(Buffer.from(bundle['images/figure-1-p1.png']).equals(data)).toBeTruthy()
  await button(page, '导出中心').click()
  await page.emulateMedia({ media: 'print' })
  const fig = page.locator('#item-trusted .print-figure')
  await expect(fig).toHaveCSS('break-inside', 'avoid')
  await expect(fig.locator('img')).toBeVisible()
  await expect(fig).toContainText('公式 · p.1')
  const print = await page.pdf({ preferCSSPageSize: true, path: info.outputPath('figures.pdf') })
  expect(print.includes(Buffer.from('/Subtype /Image'))).toBeTruthy()
})
const sheetAnchor = (p: Page) => p.locator('.region-anchor').first()
test('离线反向 Alt 框选、刷新、整库恢复与坏图回滚', async ({ page }) => {
  await enter(page, true)
  await button(page, '切换暗色模式').click()
  await snip(page, true, true)
  await page.getByLabel('截图说明', { exact: true }).first().fill('单文件中的图表')
  await page.getByLabel('公式或手动备注').first().fill('L = ε + λ')
  await button(page, '完成').click()
  await page.reload()
  await expect(sheetAnchor(page)).toBeVisible()
  await findText(page, '单文件中的图表')
  await page.locator('.meta-results button').first().click()
  await expect(page.locator('.figure-thumb img').first()).toBeVisible()
  await expect(page.locator('.region-card mark').first()).toContainText('单文件中的图表')
  const backup = await exportJSON(page)
  expect(backup.version).toBe(3)
  const region = backup.entries[0].paper.excerpts[0].region
  expect(region.png).toMatch(/^data:image\/png;base64,iVBOR/)
  expect(region.bbox[0]).toBeCloseTo(0.07, 2)
  expect(region.bbox[1]).toBeCloseTo(0.429, 2)
  expect(region.memo).toBe('L = ε + λ')
  const invalid = structuredClone(backup)
  invalid.entries[0].paper.excerpts[0].region.png = 'data:image/png;base64,AAAA'
  invalid.entries[0].paper.title = 'should not import'
  await page
    .getByLabel('选择 JSON 备份')
    .setInputFiles({
      name: 'broken.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(invalid)),
    })
  await expect(page.getByRole('dialog')).toContainText('无法恢复')
  await button(page, '关闭').click()
  await expect(page.locator('.paper-title')).toContainText('TrustED')
  page.once('dialog', (d) => d.accept())
  await button(page, '删除摘录').first().click()
  await expect(sheetAnchor(page)).toHaveCount(0)
  await restoreJSON(page, backup)
  await page.locator('.paper-link').first().click()
  await expect(sheetAnchor(page)).toBeInViewport()
  await page.getByRole('button', { name: /原文摘录/ }).click()
  await expect(page.locator('.figure-thumb img').first()).toHaveJSProperty(
    'naturalWidth',
    region.width,
  )
  await expect(page.locator('.figure-memo').first()).toHaveText(region.memo)
  expect((await exportJSON(page)).entries[0].paper.excerpts[0].region.png).toBe(region.png)
})
test('手机端框选、取消和图文切换', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 })
  await enter(page, true)
  await expect(button(page, '框选截图')).toBeInViewport()
  await button(page, '框选截图').click()
  await page.keyboard.press('Escape')
  await expect(button(page, '框选截图')).toHaveAttribute('aria-pressed', 'false')
  await snip(page)
  await expect(button(page, '笔记与摘录')).toHaveClass(/chosen/)
  await page.getByLabel('截图说明', { exact: true }).fill('移动端图表')
  await button(page, '完成').click()
  await button(page, '放大截图 p.1').click()
  await button(page, '回到原页').click()
  await expect(sheetAnchor(page)).toBeInViewport()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(375)
})
