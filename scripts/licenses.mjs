import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
const notices = [readFileSync('LICENSE', 'utf8')]
for (const name of [
  'react',
  'react-dom',
  'scheduler',
  'lucide-react',
  'idb',
  'tailwindcss',
  '@fontsource-variable/inter',
  'pdfjs-dist',
  'pdfjs-dist/cmaps',
  'pdfjs-dist/standard_fonts',
  'pdfjs-dist/wasm',
]) {
  const dir = 'node_modules/' + name
  for (const file of readdirSync(dir)
    .filter((f) => f.startsWith('LICENSE'))
    .sort()) {
    notices.push(
      '----- ' + name + '/' + file + ' -----\n\n' + readFileSync(dir + '/' + file, 'utf8'),
    )
  }
}
writeFileSync(
  'THIRD_PARTY_NOTICES.txt',
  notices
    .join('\n\n')
    .replace(/\r\n/g, '\n')
    .replace(/[ \t]+$/gm, '')
    .trimEnd() + '\n',
)
