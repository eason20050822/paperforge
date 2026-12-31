import { chromium } from 'playwright'
import { strFromU8, unzipSync } from 'fflate'
import { mkdir, writeFile, readFile } from 'node:fs/promises'
import { execFileSync } from 'node:child_process'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'

// This opt-in development check uses a local Tectonic installation with a
// populated cache. Only the following synthetic records enter the test.
const data = String.raw`@article{王_2024,
  title={中文 & 英文的证据组织方法},
  author={王甲 and 陈乙 and 梁丙 and 刘丁},
  journal={示例学报}, year=2024, volume=16, number=3, pages={18--24},
  doi={10.0000/test_example.24}
}
@inproceedings{test-c:2025, title={{RAG} and Evidence: A 95\% Example},
  author={van der Meer, Anna and Smith, Jean-Paul}, booktitle={Proceedings of the Example Conference},
  year={2025},pages={101--111},publisher={Example Press},address={Example City}}
@book{bk.1,author={Lee, Min},title={Illustrative studies},publisher={Example Press},address={Berlin},year={2026}}
@techreport{lab25,author={{Centre for Language and Vision} and M{\"u}ller, Anna and Garc{\'i}a, Carlo},title={R{\'e}sum{\'e} of the evaluation},institution={Example Lab},year=2025}`
const browser = await chromium.launch()
const issues = []
try {
  const p = await browser.newPage({
    locale: 'zh-CN',
    offline: true,
    viewport: { width: 1440, height: 946 },
  })
  p.on('pageerror', (e) => issues.push(e.message))
  p.on('console', (m) => {
    if (m.type() === 'error') issues.push(m.text().slice(0, 100))
  })
  p.on('request', (r) => {
    if (/^https?:/.test(r.url())) issues.push(r.url())
  })
  const btn = (name) => p.getByRole('button', { name, exact: true })
  await p.goto(pathToFileURL(resolve('standalone/PaperForge.html')).href)
  await btn('导入题录').click()
  await p.getByLabel('BibTeX 文本').fill(data)
  await btn('导入 4 篇').click()
  await p.locator('.library-table').waitFor()
  await btn('相关工作').click()
  await p.getByLabel('小节标题 1').fill('证据组织与跨语言检索')
  await p.getByLabel('小节正文 1')
    .fill(String.raw`中英文引用测试 [@王_2024, p. 21]。第二组 \cite{test-c:2025,bk.1}，再引 [@王_2024]。
κ = 0.81，α ≤ 5%，两个标签的差值为 Δ。特殊字符 A_B、R&D、{N}、#、$、^、~ 和 C:\Paper。`)
  await p.getByRole('button', { name: '添加小节', exact: true }).click()
  await p.getByLabel('小节标题 2').fill('评测指标')
  await p
    .getByLabel('小节正文 2')
    .fill('保留图表对应的页码 [@demotrusted, p. 3]。对照多语言评测 [@lab25]。')
  for (const style of ['gb', 'ieee', 'acl', 'apa']) {
    await p.getByLabel('引用格式').selectOption(style)
    const task = p.waitForEvent('download')
    await btn('LaTeX + BibTeX').click()
    const files = unzipSync(await readFile(await (await task).path()))
    const cwd = resolve('tmp', 'verified-tex', style)
    await mkdir(cwd, { recursive: true })
    for (const name of ['related_work.tex', 'references.bib'])
      await writeFile(resolve(cwd, name), files[name])
    assert.ok(strFromU8(files['references.bib']).includes('@article{王_2024,'))
    assert.ok(
      strFromU8(files['references.bib']).includes(
        '{Centre for Language and Vision} and Müller, Anna and García, Carlo',
      ),
    )
    const args = ['--untrusted', '--keep-logs', 'related_work.tex']
    if (!process.env.TECTONIC_FETCH_PACKAGES) args.unshift('--only-cached')
    try {
      execFileSync('tectonic', args, { cwd, windowsHide: true, stdio: 'pipe' })
    } catch (e) {
      console.error(e.stderr?.toString().slice(-1400))
      throw Error(
        'Tectonic failed. Install the ctex and Fandol dependencies or populate the local cache.',
      )
    }
    const log = await readFile(resolve(cwd, 'related_work.log'), 'utf8')
    const errors = log
      .split('\n')
      .filter((line) =>
        /Missing character:|undefined references|Citation .*undefined|^! /.test(line),
      )
    assert.deepEqual(errors, [])
    const bytes = await readFile(resolve(cwd, 'related_work.pdf'))
    assert.equal(bytes.subarray(0, 5).toString(), '%PDF-')
    console.log(style, bytes.length, 'bytes, compiled in', cwd)
  }
  assert.deepEqual(issues, [])
} finally {
  await browser.close()
}
