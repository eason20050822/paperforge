import { createHash } from 'node:crypto'
import { copyFile, readFile, readdir, writeFile } from 'node:fs/promises'

const { version } = JSON.parse(await readFile('package.json', 'utf8'))
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex')
const revision = process.env.GITHUB_SHA || null
await copyFile('standalone/PaperForge.zip', 'dist/PaperForge.zip')
const files = {}
for (const path of [
  'index.html',
  'sw.js',
  'PaperForge.zip',
  ...(await readdir('dist/assets')).sort().map((f) => 'assets/' + f),
]) {
  const bytes = await readFile('dist/' + path)
  files[path] = { bytes: bytes.length, sha256: sha256(bytes) }
}
const html = await readFile('standalone/PaperForge.html')
const manifest = { version, revision, files, offline: { bytes: html.length, sha256: sha256(html) } }
await writeFile('dist/release.json', JSON.stringify(manifest, null, 2) + '\n')
console.log(
  'Pages v' + version,
  revision || 'local',
  '·',
  Object.keys(files).length,
  'files and offline HTML recorded',
)
