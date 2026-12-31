import type { Excerpt, Paper } from './model'
import type { PDFDocumentProxy } from 'pdfjs-dist'

export type BBox = [number, number, number, number]
export const figureKinds = ['图示', '表格', '公式', '片段'] as const
export type Region = {
  kind: (typeof figureKinds)[number]
  bbox: BBox
  width: number
  height: number
  memo: string
  png: Blob
  example?: boolean
}
export type Point = { x: number; y: number }
export type Size = { width: number; height: number }
const clamp = (n: number) => Math.min(1, Math.max(0, n))
const maxPixels = 32 * 1024 * 1024
export function relative(x: number, y: number, page: Size & { left: number; top: number }): Point {
  return { x: clamp((x - page.left) / page.width), y: clamp((y - page.top) / page.height) }
}
export function between(a: Point, b: Point): BBox {
  return [Math.min(a.x, b.x), Math.min(a.y, b.y), Math.abs(b.x - a.x), Math.abs(b.y - a.y)]
}
export const bounds = (b: BBox) => ({
  left: b[0] * 100 + '%',
  top: b[1] * 100 + '%',
  width: b[2] * 100 + '%',
  height: b[3] * 100 + '%',
})
export const validBox = (b: BBox) =>
  Array.isArray(b) &&
  b.length === 4 &&
  b.every(Number.isFinite) &&
  b[0] >= 0 &&
  b[1] >= 0 &&
  b[2] > 0 &&
  b[3] > 0 &&
  b[0] + b[2] <= 1.000001 &&
  b[1] + b[3] <= 1.000001

// Map normalized display coordinates into the PDF's rotated viewport. Render only
// the crop, without text/selection overlays or any CSS dark-mode transformation.
export function cropPlan(box: BBox, display: Size, viewport: Size) {
  if (!validBox(box)) throw Error('选区超出页面')
  const [x, y, w, h] = box
  const width = Math.round(w * display.width * 2)
  const height = Math.round(h * display.height * 2)
  if (width < 12 || height < 12) throw Error('选区过小，请重新拖动。')
  if (width * height > maxPixels || Math.max(width, height) > 16384)
    throw Error('选区过大，请缩小页宽或分次框选。')
  const transform = [
    width / (w * viewport.width),
    0,
    0,
    height / (h * viewport.height),
    (-width * x) / w,
    (-height * y) / h,
  ]
  return { width, height, transform }
}
export async function captureRegion(
  doc: PDFDocumentProxy,
  n: number,
  bbox: BBox,
  display: Size,
): Promise<Region> {
  const page = await doc.getPage(n)
  const viewport = page.getViewport({ scale: 1 })
  const { width, height, transform } = cropPlan(bbox, display, viewport)
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  try {
    await page.render({ viewport, canvas, transform, background: '#fff' }).promise
    const png = await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(Error('无法生成截图，请缩小选区。'))),
        'image/png',
      ),
    )
    return { kind: '图示', bbox, width, height, memo: '', png }
  } finally {
    canvas.width = canvas.height = 0
  }
}

export function validRegion(r: Region) {
  return (
    !!r &&
    figureKinds.includes(r.kind) &&
    validBox(r.bbox) &&
    typeof r.memo === 'string' &&
    [r.width, r.height].every((n) => Number.isInteger(n) && n > 0 && n <= 16384) &&
    r.width * r.height <= maxPixels &&
    r.png instanceof Blob &&
    r.png.type === 'image/png' &&
    r.png.size > 0
  )
}
export function excerptText(e: Excerpt) {
  return e.region ? [e.region.kind, e.text, e.region.memo].filter(Boolean).join(' · ') : e.text
}
export async function imageData(blob: Blob) {
  const bytes = new Uint8Array(await blob.arrayBuffer())
  const parts: string[] = []
  for (let i = 0; i < bytes.length; i += 24576)
    parts.push(btoa(String.fromCharCode(...bytes.subarray(i, i + 24576))))
  return 'data:image/png;base64,' + parts.join('')
}
export async function serializable(p: Paper) {
  if (!p.excerpts.some((e) => e.region)) return p
  const excerpts = await Promise.all(
    p.excerpts.map(async (e) =>
      e.region ? { ...e, region: { ...e.region, png: await imageData(e.region.png) } } : e,
    ),
  )
  return { ...p, excerpts }
}
export function parsePNG(data: unknown, { width, height }: Size) {
  const prefix = 'data:image/png;base64,'
  if (typeof data !== 'string' || !data.startsWith(prefix)) throw Error('截图格式不正确')
  const binary = atob(data.slice(prefix.length))
  const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0))
  const view = new DataView(bytes.buffer)
  if (
    bytes.length < 45 ||
    view.getUint32(0) !== 0x89504e47 ||
    view.getUint32(4) !== 0x0d0a1a0a ||
    view.getUint32(12) !== 0x49484452 ||
    view.getUint32(16) !== width ||
    view.getUint32(20) !== height ||
    view.getUint32(bytes.length - 8) !== 0x49454e44
  )
    throw Error('截图文件或尺寸不正确')
  return new Blob([bytes], { type: 'image/png' })
}
export async function hydrateImages(p: Paper) {
  for (const e of p.excerpts)
    if (e.region) {
      const r = e.region
      r.png = parsePNG(r.png, r)
      if (!validRegion(r)) throw Error('无效的图表摘录')
      const bitmap = await createImageBitmap(r.png)
      bitmap.close()
    }
}
