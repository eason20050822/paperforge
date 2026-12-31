import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { mkdtemp, readFile, writeFile, unlink, rmdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { chromium } from 'playwright'
import { unzipSync, strFromU8 } from 'fflate'

// Run on a fresh browser profile. No personal library or model settings are opened.
const local = process.argv.includes('--local')
const { version } = JSON.parse(await readFile('package.json', 'utf8'))
const target = local
  ? null
  : execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8', windowsHide: true }).trim()
const host = local
  ? await (
      await import('vite')
    ).preview({ preview: { host: '127.0.0.1', port: 0, strictPort: true } })
  : null
const base = host ? host.resolvedUrls.local[0] : 'https://eason20050822.github.io/paperforge/'
const sha = (bytes) => createHash('sha256').update(bytes).digest('hex')
const dir = await mkdtemp(join(tmpdir(), 'paperforge-pages-'))
const file = join(dir, 'PaperForge.html')
const browser = await chromium.launch()
const errors = []

async function checkWorkspace(url, offline) {
  const ctx = await browser.newContext({
    offline,
    locale: 'zh-CN',
    viewport: { width: 1440, height: 950 },
    serviceWorkers: 'allow',
  })
  ctx.on('request', (r) => {
    if (/^https?:/.test(r.url()) && (offline || r.method() !== 'GET' || !r.url().startsWith(base)))
      errors.push(r.url().slice(0, 120))
  })
  const p = await ctx.newPage()
  p.on('pageerror', (e) => errors.push(e.message))
  p.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text().slice(0, 120))
  })
  p.setDefaultTimeout(18000)
  const btn = (name) => p.getByRole('button', { name, exact: true })
  const page = (n) => p.locator('.paper-page[data-rendered=yes][data-page="' + n + '"]').first()
  try {
    const response = await p.goto(url, { timeout: 90000 })
    if (!offline) {
      assert.equal(response.status(), 200)
      await page(1).waitFor()
      await p.waitForFunction(() => !!navigator.serviceWorker.controller, undefined, {
        timeout: 65000,
      })
      await ctx.setOffline(true)
      const reload = await p.reload()
      assert.equal(reload.fromServiceWorker(), true)
    }
    await page(1).locator('.quote-highlight').first().waitFor()
    await btn('设置与备份').click()
    await p.getByText('PaperForge Pro v' + version, { exact: true }).waitFor()
    await btn('关闭').click()
    await p.keyboard.press('Control+k')
    await p.locator('.search-input input').fill('"duplicate source"')
    await p.locator('.search-status [data-state=ready]').waitFor()
    await p.locator('.body-results button').first().click()
    await page(2).locator('.body-highlight').first().waitFor()
    await btn('关闭正文高亮').click()
    await btn('框选截图').click()
    const rect = await page(2).boundingBox()
    await p.mouse.move(rect.x + rect.width * 0.07, rect.y + rect.height * 0.42)
    await p.mouse.down()
    await p.mouse.move(rect.x + rect.width * 0.93, rect.y + rect.height * 0.53, { steps: 12 })
    await p.mouse.up()
    await p.locator('.figure-thumb img').first().waitFor()
    await p.getByLabel('截图说明', { exact: true }).first().fill('公式取证')
    await btn('完成').click()
    await p.getByRole('button', { name: /^文献库/ }).click()
    await btn('清空选择').click()
    for (const n of [0, 1])
      await p.locator('.library-table tbody tr').nth(n).locator('label.check').click()
    await btn('并排阅读').click()
    await p
      .locator('.pair-pane')
      .first()
      .locator('.paper-page[data-rendered=yes]')
      .first()
      .waitFor()
    await p.getByLabel('对照记录', { exact: true }).fill('公式和来源检查')
    await btn('写入图谱').click()
    await btn('记录 1').click()
    await p.locator('.pair-history').getByText('公式和来源检查', { exact: true }).waitFor()
    await btn('返回文献库').click()
    await btn('对比矩阵').click()
    await btn('研究空白').click()
    await p.locator('.heat-cell.level-0').first().click()
    await p.locator('.gap-idea').waitFor()
    await btn('相关工作').click()
    await btn('插入摘录 p.2').first().click()
    await p.locator('.saved').filter({ hasText: '已保存' }).waitFor()
    await p.reload()
    assert.match(await p.getByLabel('小节正文 1').inputValue(), /公式取证.*\[@demotrusted, p\. 2\]/)
    const downloaded = p.waitForEvent('download')
    await btn('LaTeX + BibTeX').click()
    const zip = unzipSync(await readFile(await (await downloaded).path()))
    assert.ok(strFromU8(zip['related_work.tex']).includes('\\cite{demotrusted}'))
    assert.ok(strFromU8(zip['references.bib']).includes('@techreport{demotrusted,'))
    console.log(
      offline ? 'Downloaded file:' : 'Cached website:',
      'offline PDF → search → capture → split → matrix → writing → TeX passed',
    )
  } finally {
    await ctx.close()
  }
}

try {
  const check = await browser.newContext()
  const get = async (path) => {
    const res = await check.request.get(new URL(path, base).href, {
      timeout: 90000,
      headers: { 'Cache-Control': 'no-cache' },
    })
    assert.equal(res.status(), 200, 'HTTP ' + res.status() + ' for ' + path)
    return await res.body()
  }
  const raw = await get('release.json' + (target ? '?commit=' + target : ''))
  const release = JSON.parse(raw.toString())
  assert.equal(release.version, version)
  if (!local) assert.equal(release.revision, target, 'This deployment is not the current checkout.')
  console.log('HTTP 200', base, 'v' + release.version, release.revision || 'local')
  const own = await readFile('standalone/PaperForge.html')
  let html
  const index = await get('./')
  assert.equal(sha(index), release.files['index.html'].sha256, 'The root page is stale')
  const expected = ['index.html', 'sw.js', 'PaperForge.zip']
  for (const file of expected) assert.ok(Object.hasOwn(release.files, file))
  for (const [path, item] of Object.entries(release.files)) {
    assert.match(path, /^(?:index\.html|sw\.js|PaperForge\.zip|assets\/[\w.-]+)$/)
    const bytes = await get(path)
    assert.equal(bytes.length, item.bytes, path)
    assert.equal(sha(bytes), item.sha256, path)
    console.log('HTTP 200', path, bytes.length, 'bytes', item.sha256.slice(0, 12))
    if (path === 'PaperForge.zip') {
      const entries = unzipSync(bytes)
      assert.deepEqual(Object.keys(entries), ['PaperForge.html'])
      html = Buffer.from(entries['PaperForge.html'])
    }
  }
  assert.equal(html.length, release.offline.bytes)
  assert.equal(sha(html), release.offline.sha256)
  assert.ok(own.equals(html), 'Published HTML does not match the local standalone build')
  await check.close()
  await writeFile(file, html)
  console.log('Standalone HTML verified', sha(html))
  await checkWorkspace(base, false)
  await checkWorkspace(pathToFileURL(file).href, true)
  assert.deepEqual(errors, [])
  console.log('No page errors, console errors or unexpected requests')
} finally {
  await browser.close()
  await host?.close()
  await unlink(file).catch(() => {})
  await rmdir(dir)
}
