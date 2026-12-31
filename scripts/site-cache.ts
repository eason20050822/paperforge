import { createHash } from 'node:crypto'

// URL keys stay relative so the same bundle works on both / and /paperforge/.
// Include both navigation aliases, but never cache PDFs, requests or the ZIP.
export function siteCache(index: Uint8Array, assets: Map<string, Uint8Array>) {
  const hash = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest()
  const entry = hash(index)
  const integrity = 'sha256-' + entry.toString('base64')
  const files: Record<string, string> = { './': integrity, './index.html': integrity }
  for (const name of [...assets.keys()].sort()) {
    if (!/^[\w.-]+\.(js|css|woff2)$/.test(name)) throw Error('Unexpected web asset: ' + name)
    files['./assets/' + name] = 'sha256-' + hash(assets.get(name)!).toString('base64')
  }
  return { revision: entry.toString('hex').slice(0, 16), files }
}
