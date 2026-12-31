import { readFileSync, writeFileSync } from 'node:fs'
import { zipSync, unzipSync } from 'fflate'
import { strict as assert } from 'node:assert'
const name = 'PaperForge.html'
const html = readFileSync('standalone/' + name)
const out = 'standalone/PaperForge.zip'
const archive = zipSync({ [name]: html }, { mtime: new Date(2025, 0, 1), level: 7 })
writeFileSync(out, archive)
const entries = unzipSync(readFileSync(out))
assert.deepEqual(Object.keys(entries), [name])
assert.ok(html.equals(entries[name]))
console.log(out + ' verified · ' + archive.length + ' bytes')
