import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { viteSingleFile } from 'vite-plugin-singlefile'
import { readdirSync, readFileSync, writeFileSync, renameSync } from 'node:fs'
import { join } from 'node:path'
import { createHash } from 'node:crypto'

// Serve the same bytes on file:, localhost and Pages. PDF.js requests resources by filename.
function resources(): Plugin {
  const id = 'virtual:paperforge-assets'
  return {
    name: 'paperforge-assets',
    resolveId(name) {
      if (name === id) return '\0' + id
    },
    load(name) {
      if (name !== '\0' + id) return
      const files: Record<string, string> = {}
      for (const folder of [
        'src/assets',
        'node_modules/pdfjs-dist/cmaps',
        'node_modules/pdfjs-dist/standard_fonts',
        'node_modules/pdfjs-dist/wasm',
      ]) {
        // NTFS and Linux enumerate mixed-case CMap names in different orders.
        for (const file of readdirSync(folder).sort()) {
          if (/\.(pdf|pfb|ttf|bcmap|wasm)$/.test(file) && !file.startsWith('quickjs'))
            files[file] = readFileSync(join(folder, file)).toString('base64')
        }
      }
      return 'export default ' + JSON.stringify(files)
    },
  }
}

function deliver(offline: boolean): Plugin {
  return {
    name: 'paperforge-delivery',
    apply: 'build',
    enforce: 'post',
    closeBundle() {
      if (offline) {
        renameSync('standalone/index.html', 'standalone/PaperForge.html')
        return
      }
      const paths = [
        './',
        './index.html',
        ...readdirSync('dist/assets')
          .sort()
          .map((f) => './assets/' + f),
      ]
      const version = createHash('sha256')
        .update(readFileSync('dist/index.html'))
        .digest('hex')
        .slice(0, 16)
      writeFileSync(
        'dist/sw.js',
        `
const prefix='paperforge-'+self.registration.scope+'-'
const version=prefix+'${version}'
const shell=${JSON.stringify(paths)}
self.addEventListener('install', e=>e.waitUntil(caches.open(version).then(c=>c.addAll(shell)).then(()=>self.skipWaiting())))
self.addEventListener('activate',e=>e.waitUntil((async()=>{
  for (const key of await caches.keys()) if(key.startsWith(prefix)&&key!==version) await caches.delete(key)
  await self.clients.claim()
})()))
self.addEventListener('fetch',e=>{
  const url=new URL(e.request.url)
  if(e.request.method!=='GET'||url.origin!==self.location.origin||
     !shell.some(path=>new URL(path,self.registration.scope).pathname===url.pathname)) return
  e.respondWith(caches.open(version).then(async c=>(await c.match(e.request,{ignoreSearch:true,ignoreVary:true}))||fetch(e.request)))
})
`,
      )
    },
  }
}
export default defineConfig(({ mode }) => {
  const offline = mode === 'standalone'
  return {
    base: './',
    plugins: [
      react(),
      tailwindcss(),
      resources(),
      ...(offline ? [viteSingleFile()] : []),
      deliver(offline),
    ],
    build: {
      target: 'es2022',
      outDir: offline ? 'standalone' : 'dist',
      chunkSizeWarningLimit: 6000,
      rollupOptions: { output: { inlineDynamicImports: true } },
    },
  }
})
