import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { viteSingleFile } from 'vite-plugin-singlefile'
import { readdirSync, readFileSync, writeFileSync, renameSync } from 'node:fs'
import { join } from 'node:path'
import { siteCache } from './scripts/site-cache'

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
      const release = siteCache(
        readFileSync('dist/index.html'),
        new Map(
          readdirSync('dist/assets').map((name) => [name, readFileSync(join('dist/assets', name))]),
        ),
      )
      const worker = readFileSync('scripts/site-worker.js', 'utf8')
      writeFileSync('dist/sw.js', 'const release = ' + JSON.stringify(release) + '\n' + worker)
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
