import { BodyIndex } from '../src/fulltext.ts'
import { readFileSync } from 'node:fs'
import { performance } from 'node:perf_hooks'
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs'
import assert from 'node:assert/strict'
const pages = []
for (const row of JSON.parse(readFileSync('src/examples.json', 'utf8'))) {
  const job = getDocument({
    data: new Uint8Array(readFileSync('src/assets/' + row.id + '.pdf')),
    verbosity: 0,
    useSystemFonts: true,
  })
  const doc = await job.promise
  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i)
    const content = await page.getTextContent()
    pages.push(content.items.map((v) => v.str + (v.hasEOL ? '\n' : '')).join(''))
  }
  await job.destroy()
}
// Deliberately measure the in-memory index only. Exclude PDF decoding, disk I/O
// and browser UI; these are covered in the offline Playwright workflows.
const db = new BodyIndex()
const n = Number(process.argv[2] || 2400)
assert.ok(Number.isInteger(n) && n > 24)
global.gc()
const heap = () =>
  Math.round((process.memoryUsage().heapUsed + process.memoryUsage().arrayBuffers) / 1048576)
const base = heap()
let total = 0
const docs = Array.from({ length: Math.ceil(n / 12) }, (_, i) => ({
  id: 'paper-' + i,
  pages: 12,
  stamp: 'one',
}))
const t0 = performance.now()
for (let i = 0; i < n; i++) {
  const text =
    pages[i % pages.length] +
    '\n对比学习与证据融合 · 实体消歧研究。' +
    ' Benchmark' +
    i +
    ' evaluation. Last word ' +
    (i * 7253 + 1)
  total += text.length
  db.put({ ...docs[Math.floor(i / 12)], page: (i % 12) + 1, text })
}
const t1 = performance.now()
assert.equal(db.size, n)
global.gc()
console.log(
  'indexed',
  db.size,
  'pages',
  total,
  'characters in',
  Math.round(t1 - t0) + 'ms',
  'retained heap + buffers',
  heap() - base,
  'MiB',
)
for (const q of [
  '"evidence"',
  'graph candidate',
  '实体消歧',
  '"Benchmark' + (n - 1) + ' evaluation"',
]) {
  const results = []
  let hits = 0
  for (let i = 0; i < 16; i++) {
    const t = performance.now()
    const r = db.query(q, undefined, 30)
    results.push(performance.now() - t)
    hits = r.count
  }
  console.log(q, hits, 'median', results.sort((a, b) => a - b)[8].toFixed(1) + 'ms')
}
assert.equal(db.query('实体消歧').count, n)
const t2 = performance.now()
db.retain(docs.slice(Math.floor(docs.length / 3)))
console.log('delete 1/3 of library', Math.round(performance.now() - t2) + 'ms', 'left', db.size)

assert.equal(db.size, n - 12 * Math.floor(docs.length / 3))
assert.equal(db.query('实体消歧').count, db.size)
