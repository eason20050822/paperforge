import { chromium } from 'playwright'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import { mkdir } from 'node:fs/promises'
const browser = await chromium.launch()
try {
  const context = await browser.newContext({
    locale: 'zh-CN',
    viewport: { width: 1504, height: 960 },
    deviceScaleFactor: 2,
    offline: true,
  })
  const page = await context.newPage()
  await page.goto(pathToFileURL(resolve('standalone/PaperForge.html')).href)
  await page
    .locator('.paper-page[data-page="1"][data-rendered=yes] .quote-highlight')
    .first()
    .waitFor()
  await page.evaluate(async () => {
    await document.fonts.ready
  })
  await mkdir('docs/assets', { recursive: true })
  await page.screenshot({ path: 'docs/assets/studio.png', animations: 'disabled' })
} finally {
  await browser.close()
}
