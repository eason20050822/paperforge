import { chromium } from 'playwright'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import { mkdir } from 'node:fs/promises'
import { strict as assert } from 'node:assert'
const browser = await chromium.launch()
const out = process.env.PAPERFORGE_SCREENSHOTS || 'docs/assets'
try {
  const context = await browser.newContext({
    locale: 'zh-CN',
    viewport: { width: 1504, height: 960 },
    deviceScaleFactor: out === 'docs/assets' ? 2 : 0.75,
    offline: true,
  })
  const page = await context.newPage()
  const errors = []
  context.on('request', (req) => {
    if (/^https?:/.test(req.url())) errors.push(req.url())
  })
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (e) => {
    if (e.type() === 'error') errors.push(e.text().slice(0, 160))
  })
  page.setDefaultTimeout(12000)
  const choose = (name) => page.getByRole('button', { name, exact: true }).click()
  const shot = async (file, drag = false) => {
    if (!drag) await page.mouse.move(0, 0)
    await page.locator('.toast').waitFor({ state: 'hidden' })
    await page.evaluate(async () => {
      await document.fonts.ready
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
    })
    await page.screenshot({ path: out + '/' + file + '.png', animations: 'disabled' })
    console.log('Captured ' + file)
  }
  await mkdir(out, { recursive: true })
  await page.goto(pathToFileURL(resolve('standalone/PaperForge.html')).href)
  const first = page.locator('.paper-page[data-page="1"][data-rendered=yes]')
  const ready = () => first.locator('.quote-highlight').first().waitFor()
  await ready()
  await page.locator('.rail .index-progress').waitFor({ state: 'hidden' })
  await shot('studio')
  await choose('双页阅读')
  await page
    .locator('.paper-page[data-page="2"][data-rendered=yes] .textLayer span')
    .first()
    .waitFor()
  await ready()
  await shot('spread')
  await choose('单页阅读')
  await ready()
  await page.keyboard.press('Control+k')
  await page.locator('.search-input input').fill('evidence')
  await choose('组合筛选')
  await page.getByLabel('起始年份').fill('2024')
  await page.getByLabel('截止年份').fill('2025')
  await page.locator('.body-results mark').first().waitFor()
  await page.locator('.search-status [data-state=ready]').waitFor()
  await shot('search')
  await choose('关闭搜索')
  await choose('框选截图')
  const box = await first.boundingBox()
  await page.mouse.move(box.x + box.width * 0.07, box.y + box.height * 0.428)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width * 0.93, box.y + box.height * 0.606, { steps: 20 })
  await page.locator('.snip-box').waitFor()
  await shot('region', true)
  await page.mouse.up()
  await page.locator('.figure-thumb img').first().waitFor()
  await page.getByLabel('截图说明', { exact: true }).first().fill('图 1 · 上下文与关系证据的融合')
  await page
    .getByLabel('公式或手动备注')
    .first()
    .fill('候选 A 的得分为 0.86。可随节点度数分组，检查多跳证据对长尾实体的影响。')
  await choose('截图标为蓝色')
  await choose('完成')
  await shot('snip')
  const library = () => page.getByRole('button', { name: /^文献库/ }).click()
  const pick = (i) => page.locator('.library-table tbody tr').nth(i).locator('label.check').click()
  await library()
  await choose('清空选择')
  await pick(0)
  await pick(3)
  await choose('并排阅读')
  await page.locator('.pair-pane').first().locator('.quote-highlight').first().waitFor()
  const right = page.locator('.pair-pane').last()
  await right.getByLabel('页码').fill('3')
  await right.getByLabel('页码').press('Enter')
  await right.locator('.paper-page[data-page="3"][data-rendered=yes]').waitFor()
  const remark = page.getByLabel('对照记录', { exact: true })
  await remark.fill(
    'TrustED 依赖多跳邻域，TailLink 用描述初始化类别原型。两者对长尾实体可用证据的假设不同。',
  )
  await choose('写入图谱')
  await remark.fill('下一组对照可固定候选集，按节点度数分别报告 Hits@1 与校准误差。')
  await shot('split')
  await choose('查看对照图谱')
  await page.locator('.network .vertex.paper').first().waitFor()
  await page.locator('.linked-observation').first().waitFor()
  await shot('graph')
  await choose('对比矩阵')
  await choose('研究空白')
  await page.getByLabel('热力图范围').selectOption('all')
  await page.getByLabel('研究空白横轴').selectOption('scenes')
  await choose('图神经网络 × 小样本学习 · 未覆盖')
  await shot('heatmap')
  await library()
  await pick(1)
  await choose('相关工作')
  await page.getByLabel('小节标题 1').fill('长尾实体的消歧方法')
  await page
    .getByLabel('小节正文 1')
    .fill(
      '图结构证据和实体描述提供了两条互补的消歧路径。TrustED 对多跳邻居赋予不同权重 [@demotrusted, p. 2]。当长尾实体的邻域稀疏时，TailLink 则以实体描述初始化类别原型，并引入同名难负例 [@demotailink]。',
    )
  await choose('添加小节')
  await page.getByLabel('小节标题 2').fill('证据缺失与评测边界')
  await page
    .getByLabel('小节正文 2')
    .fill(
      '两项研究的测试集与指标并不相同。前者报告总体准确率，后者在五样本条件下报告 Hits@1 \\cite{demotrusted,demotailink}。若要对比两类证据的作用，可固定候选集，分别掩去邻域信息与实体描述，再按节点度数分组评测。',
    )
  await page.locator('.preview-sheet h1').click()
  await page.locator('.desk-refs li').nth(1).waitFor()
  await shot('writing')
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
