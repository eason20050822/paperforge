import { readFile } from 'node:fs/promises'
import { strFromU8, unzipSync } from 'fflate'
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs'
import { test, expect, enter, button } from './workbench'

const example = (name: string) => readFile('docs/example/' + name)
test('六篇教学文献的原稿与实际下载的 Markdown、TeX 和 A4 样张一致', async ({ page }) => {
  await enter(page, true)
  await button(page, '相关工作').click()
  await button(page, '选择文献').click()
  await button(page, '全选当前结果').click()
  await button(page, '确定（6）').click()
  const [title, ...parts] = (await example('source.md'))
    .toString('utf8')
    .replace(/\r/g, '')
    .trim()
    .split('\n\n## ')
  expect(parts).toHaveLength(3)
  await page.getByLabel('文稿标题').fill(title.slice(2))
  for (const [i, part] of parts.entries()) {
    if (i) await button(page, '添加小节').click()
    const [heading, ...paragraphs] = part.split('\n\n')
    await page.getByLabel('小节标题 ' + (i + 1)).fill(heading)
    await page.getByLabel('小节正文 ' + (i + 1)).fill(paragraphs.join('\n\n'))
  }
  await expect(page.locator('.saved')).toContainText('已保存')
  await page.reload()
  const labels = [3, 3, 2, 2, 3, 2].map((p, i) => '[' + (i + 1) + '] (p. ' + p + ')')
  await expect(page.locator('.preview-sheet .valid-cite')).toHaveText(labels)
  await expect(page.locator('.desk-refs li')).toHaveCount(6)
  const fetchDownload = async (action: string) => {
    const task = page.waitForEvent('download')
    await button(page, action).click()
    return readFile(await (await task).path())
  }
  const actual = unzipSync(await fetchDownload('LaTeX + BibTeX'))
  const expected = unzipSync(await example('related_work.zip'))
  for (const path of ['related_work.tex', 'references.bib']) {
    expect(strFromU8(actual[path])).toBe(strFromU8(expected[path]))
  }
  await button(page, '导出').click()
  const md = await fetchDownload('related_work.md')
  expect(md.toString()).toBe((await example('related_work.md')).toString().replace(/\r/g, ''))
  const task = getDocument({
    data: new Uint8Array(await example('related_work.pdf')),
    verbosity: 0,
  })
  try {
    const doc = await task.promise
    expect(doc.numPages).toBe(1)
    const sheet = await doc.getPage(1)
    const text = (await sheet.getTextContent()).items
      .flatMap((i) => ('str' in i ? [i.str] : []))
      .join('')
      .replace(/\s/g, '')
    for (const label of labels) expect(text).toContain(label.replace(/\s/g, ''))
    expect(
      (await sheet.getAnnotations()).filter((a) => a.subtype === 'Link' && a.dest),
    ).toHaveLength(6)
  } finally {
    await task.destroy()
  }
})
