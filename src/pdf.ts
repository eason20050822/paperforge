import { getDocument, PDFWorker, type PDFDocumentProxy } from 'pdfjs-dist'
import InlinePDFWorker from 'pdfjs-dist/build/pdf.worker.min.mjs?worker&inline'
import assets from 'virtual:paperforge-assets'
import { emptyNotes, makeBib, type Paper } from './model'
import { normalizePdfHan } from './fulltext'

// A single inline classic worker also runs under file:// in Chromium.
export const makePDFWorker = () => PDFWorker.create({ port: new InlinePDFWorker() })
const pdfWorker = makePDFWorker()

export function decode(s: string) {
  const bytes = atob(s)
  const result = new Uint8Array(bytes.length)
  for (let i = 0; i < bytes.length; i++) result[i] = bytes.charCodeAt(i)
  return result
}
class LocalResources {
  async fetch({ filename }: { filename: string }) {
    const name = Object.hasOwn(assets, filename) ? filename : filename + '.bcmap'
    if (!Object.hasOwn(assets, name) || name.endsWith('.pdf')) throw Error('Missing PDF resource')
    return decode(assets[name])
  }
}
export function openPDF(data: ArrayBuffer, worker = pdfWorker) {
  return getDocument({
    data,
    worker,
    BinaryDataFactory: LocalResources,
    useWorkerFetch: false,
    cMapPacked: true,
    useSystemFonts: true,
    stopAtErrors: false,
  })
}
export function exampleBlob(id: string) {
  return new Blob([decode(assets[id + '.pdf'])], { type: 'application/pdf' })
}
export async function readPage(doc: PDFDocumentProxy, n: number) {
  const page = await doc.getPage(n)
  const content = await page.getTextContent()
  return normalizePdfHan(
    content.items
      .flatMap((item) => ('str' in item ? [item.str + (item.hasEOL ? '\n' : '')] : []))
      // PDF.js returns explicit space items for separate words. Font changes
      // can split one word into multiple text runs without a separator.
      .join('')
      .replace(/[ \t]+/g, ' ')
      .trim(),
  )
}
export async function readPaper(file: File) {
  const task = openPDF(await file.arrayBuffer())
  try {
    const doc = await task.promise
    const info = (await doc.getMetadata()).info as Record<string, string>
    const firstPage = await readPage(doc, 1)
    const metadataTitle = info.Title?.trim()
    const title =
      metadataTitle && !/^(untitled|Microsoft Word)/i.test(metadataTitle)
        ? metadataTitle
        : file.name.replace(/\.pdf$/i, '')
    const year =
      info.CreationDate?.match(/(?:19|20)\d{2}/)?.[0] ||
      firstPage.match(/\b(?:19|20)\d{2}\b/)?.[0] ||
      ''
    const p: Paper = {
      ...emptyNotes,
      id: crypto.randomUUID(),
      title,
      authors: info.Author?.trim() || '',
      year,
      venue: '',
      rating: 0,
      tags: [],
      status: '未读',
      firstPage,
      pages: doc.numPages,
      excerpts: [],
      size: file.size,
      added: Date.now(),
      updated: Date.now(),
      extra: {},
    }
    p.bibtex = makeBib(p)
    return p
  } finally {
    await task.destroy()
  }
}
