import { chromium } from 'playwright'
import { strict as assert } from 'node:assert'
import { execFileSync } from 'node:child_process'
import { mkdtemp, writeFile, readFile, unlink, rmdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { unzipSync } from 'fflate'

// Read the actual released files, not fixtures downgraded from today's schema.
const releases = [
  [1, '025e89be5400ad73f0e403718bbf041602b1e596'],
  [2, '0fb07a09af8b6e2a9e833b9b15eaaa7d3ddc570a'],
]
const live = unzipSync(await readFile('standalone/PaperForge.zip'))['PaperForge.html']
const temp = await mkdtemp(join(tmpdir(), 'paperforge-history-'))
const file = join(temp, 'PaperForge.html')
const url = pathToFileURL(file).href
const browser = await chromium.launch()
async function fresh() {
  const ctx = await browser.newContext({
    offline: true,
    locale: 'zh-CN',
    viewport: { width: 1440, height: 960 },
  })
  const page = await ctx.newPage()
  const errors = []
  page.setDefaultTimeout(13000)
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text().slice(0, 200))
  })
  ctx.on('request', (req) => {
    if (/^https?:/.test(req.url())) errors.push(req.url())
  })
  const btn = (name) => page.getByRole('button', { name, exact: true })
  const note = page.getByLabel('研究问题', { exact: true })
  async function load() {
    await page.goto(url)
    await page.locator('.paper-page[data-page="1"][data-rendered=yes]').first().waitFor()
  }
  async function backup() {
    await btn('设置与备份').click()
    const task = page.waitForEvent('download')
    await btn('导出整库 JSON').click()
    return JSON.parse(await readFile(await (await task).path(), 'utf-8'))
  }
  async function finish() {
    await ctx.close()
    assert.deepEqual(errors, [])
  }
  return { page, btn, note, load, backup, finish }
}
try {
  for (const [v, sha] of releases) {
    const original = execFileSync('git', ['show', sha + ':standalone/PaperForge.html'], {
      maxBuffer: 12 * 1024 ** 2,
      windowsHide: true,
    })
    await writeFile(file, original)
    const existing = await fresh()
    await existing.load()
    const label = 'v' + v + ' 迁移前的手写内容'
    await existing.note.fill(label)
    await existing.page.locator('.saved').filter({ hasText: '已保存' }).waitFor()
    if (v === 2) {
      await existing.btn('关系图谱').click()
      await existing.btn('添加关系').click()
      await existing.btn('改进').click()
      await existing.btn('保存关系').click()
    }
    const before = await existing.backup()
    assert.equal(before.version, v)
    assert.equal(before.entries[0].paper.question, label)
    await existing.page.goto('about:blank')
    await writeFile(file, live)
    await existing.load()
    await existing.btn('相关工作').waitFor()
    assert.equal(await existing.note.inputValue(), label)
    const same = await existing.backup()
    assert.deepEqual(same.entries, before.entries, 'Old library must open without mutation')
    await existing.page.keyboard.press('Control+k')
    await existing.page.locator('.search-input input').fill('strongest source is removed')
    await existing.page.locator('.body-results button').first().click()
    await existing.page.locator('.body-highlight').first().waitFor()
    await existing.btn('设置与备份').click()
    await existing.page.getByRole('button', { name: /补入 v3 教学示例/ }).click()
    await existing.page.locator('.library-table').waitFor()
    const extra = await existing.backup()
    assert.equal(extra.entries.length, 12)
    assert.equal(extra.entries.find((r) => r.paper.id === 'trusted').paper.question, label)
    assert.equal(extra.entries.filter((r) => r.paper.lessonId).length, 6)
    await existing.finish()
    const dest = await fresh()
    await dest.load()
    dest.page.once('dialog', (d) => d.accept())
    await dest.page
      .getByLabel('选择 JSON 备份')
      .setInputFiles({
        name: 'old.json',
        mimeType: 'application/json',
        buffer: Buffer.from(JSON.stringify(before)),
      })
    await dest.page.locator('.library-table').waitFor()
    const restored = await dest.backup()
    assert.equal(restored.entries.length, before.entries.length)
    for (const record of before.entries) {
      const other = restored.entries.find((row) => row.paper.id === record.paper.id)
      assert.ok(other.pdf === record.pdf, 'The PDF bytes changed')
      for (const field of [
        'question',
        'title',
        'method',
        'metrics',
        'limits',
        'tags',
        'excerpts',
        'edges',
        'bibtex',
        'status',
      ])
        assert.deepEqual(other.paper[field], record.paper[field], field)
    }
    await dest.finish()
    console.log(
      'v' + v + ' → v3: real in-place IndexedDB upgrade and full JSON restore passed offline',
    )
  }
} finally {
  await browser.close()
  await unlink(file).catch(() => {})
  await rmdir(temp)
}
