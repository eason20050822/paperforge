import { test, expect } from '@playwright/test'
import { readFileSync, readdirSync } from 'node:fs'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'

// Emulate an existing Pages installation. Keep the 10-minute HTTP cache warm
// during deployment so a cache-first service worker cannot mask a stale HTML file.
for (const mismatch of [false, true]) {
  const name = mismatch
    ? 'Pages 仍返回旧首页时拒绝混装，原缓存可断网重开'
    : 'Pages 更新时重新核验入口，旧首页尚在 HTTP 缓存中也能离线启动新版本'
  test(name, async ({ page, context }) => {
    const scope = '/paperforge/'
    const old = Buffer.from(
      '<title>Earlier release</title><link rel="icon" href="data:,"><script>navigator.serviceWorker.register("./sw.js")</script>',
    )
    const initialWorker = Buffer.from(`
    const name='paperforge-'+self.registration.scope+'-old'
    self.addEventListener('install',e=>e.waitUntil(caches.open(name).then(c=>c.addAll(['./','./index.html']))))
    self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()))
    self.addEventListener('fetch',e=>e.respondWith(caches.match(e.request).then(r=>r||fetch(e.request))))
  `)
    const files = new Map(
      ['index.html', 'sw.js', ...readdirSync('dist/assets').map((f) => 'assets/' + f)].map(
        (path) => [path, readFileSync('dist/' + path)],
      ),
    )
    const bootstrap = new Map([
      ['index.html', old],
      ['sw.js', initialWorker],
    ])
    if (mismatch) files.set('index.html', old)
    const mime: Record<string, string> = {
      js: 'text/javascript',
      css: 'text/css',
      html: 'text/html',
      woff2: 'font/woff2',
    }
    const requests: string[] = []
    let deployed = false
    const server = createServer((req, res) => {
      const path = req.url?.split('?')[0] || ''
      const key = path.slice(scope.length) || 'index.html'
      const bytes = path.startsWith(scope) && (deployed ? files : bootstrap).get(key)
      if (req.method !== 'GET' || !bytes) {
        res.writeHead(404)
        res.end()
        return
      }
      if (deployed) requests.push(path)
      res.writeHead(200, {
        'Cache-Control': 'max-age=600',
        'Content-Type': mime[key.split('.').at(-1)!],
      })
      res.end(bytes)
    })
    await new Promise<void>((done) => server.listen(0, '127.0.0.1', done))
    const url = 'http://127.0.0.1:' + (server.address() as AddressInfo).port + scope
    const errors: string[] = []
    page.on('pageerror', (e) => errors.push(e.message))
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text().slice(0, 120))
    })
    context.on('request', (r) => {
      if (/^https?:/.test(r.url()) && (!r.url().startsWith(url) || r.method() !== 'GET'))
        errors.push(r.url())
    })
    try {
      await page.goto(url)
      await page.waitForFunction(() => navigator.serviceWorker.controller?.state === 'activated')
      await expect(page).toHaveTitle('Earlier release')
      await page.evaluate(async () => {
        await caches.open('unrelated-app')
      })
      const entries = () => page.evaluate(() => caches.keys())
      expect(await entries()).toContain('paperforge-' + url + '-old')
      deployed = true
      const state = await page.evaluate(async () => {
        const reg = await navigator.serviceWorker.ready
        const changed = new Promise<string>((resolve) =>
          reg.addEventListener(
            'updatefound',
            () => {
              const worker = reg.installing!
              const check = () => {
                if (worker.state === 'redundant' || worker.state === 'activated')
                  resolve(worker.state)
              }
              worker.addEventListener('statechange', check)
              check()
            },
            { once: true },
          ),
        )
        await reg.update()
        return changed
      })
      expect(state).toBe(mismatch ? 'redundant' : 'activated')
      await page.waitForFunction(() => navigator.serviceWorker.controller?.state === 'activated')
      const keys = await entries()
      expect(keys).toContain('unrelated-app')
      await context.setOffline(true)
      if (mismatch) {
        expect(keys).toHaveLength(2)
        expect(keys).toContain('paperforge-' + url + '-old')
        expect((await page.reload())?.fromServiceWorker()).toBe(true)
        await expect(page).toHaveTitle('Earlier release')
      } else {
        expect(keys).not.toContain('paperforge-' + url + '-old')
        expect(requests).toEqual(expect.arrayContaining([scope, scope + 'index.html']))
        for (const address of [url, url + 'index.html?from=home']) {
          expect((await page.goto(address))?.fromServiceWorker()).toBe(true)
          await expect(page.locator('.paper-page[data-rendered=yes]').first()).toBeVisible()
          await expect(page.getByRole('button', { name: '相关工作', exact: true })).toBeVisible()
        }
      }
      expect(errors).toEqual([])
    } finally {
      server.closeAllConnections()
      await new Promise<void>((resolve) => server.close(() => resolve()))
    }
  })
}
