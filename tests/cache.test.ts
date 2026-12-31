import { createHash } from 'node:crypto'
import { expect, it } from 'vitest'
import { siteCache } from '../scripts/site-cache'

it('builds the same installation manifest across file systems with both URL aliases', () => {
  const index = Buffer.from('<main>PaperForge</main>')
  const scripts = Buffer.from('reader()')
  const style = Buffer.from('body{color:navy}')
  const items = new Map([
    ['reader-1.js', scripts],
    ['main.css', style],
  ])
  const manifest = siteCache(index, items)
  expect(manifest).toEqual(siteCache(index, new Map([...items].reverse())))
  expect(Object.keys(manifest.files)).toEqual([
    './',
    './index.html',
    './assets/main.css',
    './assets/reader-1.js',
  ])
  expect(manifest.files['./']).toBe(manifest.files['./index.html'])
  expect(manifest.files['./assets/reader-1.js']).toBe(
    'sha256-' + createHash('sha256').update(scripts).digest('base64'),
  )
  const changed = siteCache(Buffer.from('<main>Update</main>'), items)
  expect(changed.revision).not.toBe(manifest.revision)
  expect(changed.files['./']).not.toBe(manifest.files['./'])
})
it('keeps local attachments and unrelated paths out of the site worker', () => {
  for (const name of [
    '../outside.js',
    '/notes.css',
    'http://example.invalid/a.js',
    'paper.pdf',
    'PaperForge.zip',
    'library.json',
  ])
    expect(() => siteCache(Buffer.from('html'), new Map([[name, Buffer.from('sample')]]))).toThrow(
      'Unexpected web asset',
    )
})
