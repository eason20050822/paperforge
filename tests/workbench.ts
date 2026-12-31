import { test as base, expect, type Page } from '@playwright/test'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import { readFile } from 'node:fs/promises'

export { expect, type Page }
export const test = base.extend<{ localGuard: void }>({
  localGuard: [
    async ({ page }, use) => {
      const issues: string[] = []
      page.on('pageerror', (e) => issues.push(e.message))
      page.on('console', (m) => {
        if (m.type() === 'error') issues.push(m.text().slice(0, 240))
      })
      page.on('request', (r) => {
        if (
          /^https?:/.test(r.url()) &&
          (!r.url().startsWith('http://127.0.0.1:4193/') ||
            r.method() !== 'GET' ||
            page.url().startsWith('file:'))
        )
          issues.push(r.url())
      })
      await use()
      expect(issues).toEqual([])
    },
    { auto: true },
  ],
})
export const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
export const fileURL = pathToFileURL(
  resolve(process.env.PAPERFORGE_STANDALONE || 'standalone/PaperForge.html'),
).href
export const pdf = (p: Page, n = 1) =>
  p.locator('.paper-page[data-page="' + n + '"][data-rendered=yes]')
export async function enter(p: Page, offline = false) {
  if (offline) await p.context().setOffline(true)
  await p.goto(offline ? fileURL : '/')
  await expect(pdf(p)).toBeVisible()
}
export async function exportJSON(p: Page) {
  await button(p, '设置与备份').click()
  const dl = p.waitForEvent('download')
  await button(p, '导出整库 JSON').click()
  return JSON.parse(await readFile(await (await dl).path(), 'utf8'))
}
export async function restoreJSON(p: Page, value: unknown) {
  p.once('dialog', (d) => d.accept())
  await p
    .getByLabel('选择 JSON 备份')
    .setInputFiles({
      name: 'library.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(value)),
    })
  await expect(p.locator('.library-table')).toBeVisible()
}
export async function findText(p: Page, q: string) {
  await p.keyboard.press('Control+k')
  await p.locator('.search-input input').fill(q)
  await expect(p.locator('.search-status [data-state=ready]')).toBeVisible({ timeout: 16000 })
}
