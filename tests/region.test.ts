import { describe, it, expect } from 'vitest'
import {
  relative,
  between,
  cropPlan,
  validBox,
  validRegion,
  parsePNG,
  imageData,
  serializable,
  type Region,
} from '../src/region'
import { emptyNotes, colors, SearchIndex, type Paper } from '../src/model'
import { noteFile } from '../src/export'
import { unzipSync, strFromU8 } from 'fflate'

const png =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='
const size = { width: 1, height: 1 }
const region: Region = {
  ...size,
  bbox: [0, 0.25, 0.5, 0.25],
  memo: 'f(x) = x^2',
  kind: '公式',
  png: parsePNG(png, size),
}
const paper = {
  ...emptyNotes,
  id: 'a',
  title: '数学笔记',
  year: '2026',
  tags: [],
  extra: {},
  authors: 'ABC',
  status: '精读中',
  rating: 3,
  venue: '',
  pages: 2,
  added: 1,
  updated: 2,
  firstPage: '',
  size: 1,
  excerpts: [{ id: 'pic', page: 2, color: colors[0], text: '面积公式', region }],
} as Paper
describe('region snapshots', () => {
  it('clips reverse drags to page bounds and maps rotated viewport coordinates at 2x', () => {
    const rect = { width: 800, height: 400, left: 60, top: 200 }
    const a = relative(920, 500, rect),
      b = relative(260, 100, rect)
    expect(a).toEqual({ x: 1, y: 0.75 })
    expect(b).toEqual({ x: 0.25, y: 0 })
    const box = between(a, b)
    expect(box).toEqual(between(b, a))
    const plan = cropPlan(box, rect, { width: 400, height: 200 })
    expect([plan.width, plan.height]).toEqual([1200, 600])
    const [xx, , , yy, x, y] = plan.transform
    expect(x + xx * 100).toBe(0)
    expect(y + yy * 150).toBe(600)
  })
  it('rejects degenerate and out-of-range boxes, tiny and oversized bitmaps', () => {
    expect(validBox([0, 0, 0.3, 0])).toBe(false)
    expect(validBox([0, 0, Number.NaN, 1])).toBe(false)
    expect(validBox([0.95, 0.1, 0.2, 0.5])).toBe(false)
    expect(() => cropPlan(region.bbox, size, size)).toThrow('过小')
    expect(() => cropPlan([0, 0, 1, 1], { width: 6100, height: 6100 }, size)).toThrow('过大')
  })
  it('serializes binary data once and validates the type and PNG dimensions', async () => {
    expect(validRegion(region)).toBe(true)
    expect(validRegion({ ...region, png: new Blob(['invalid']) })).toBe(false)
    expect(await imageData(region.png)).toBe(png)
    const raw = await serializable(paper)
    expect(raw.excerpts[0].region?.png).toBe(png)
    expect(paper.excerpts[0].region!.png).toBeInstanceOf(Blob)
    expect(() => parsePNG(png, { ...size, width: 8 })).toThrow()
    expect(() => parsePNG(png.replace('png', 'svg+xml'), size)).toThrow()
    expect(() => parsePNG(png.slice(0, 62), size)).toThrow()
  })
  it('preserves image, page number and math both inline and in a portable asset package', async () => {
    const md = await (await noteFile(paper)).text()
    expect(md).toContain('公式 · p.2')
    expect(md).toContain('(' + png + ')')
    expect(md).toContain('f(x) = x^2')
    const files = unzipSync(new Uint8Array(await (await noteFile(paper, true)).arrayBuffer()))
    expect(strFromU8(files['notes.md'])).toContain('(images/figure-1-p2.png)')
    expect(files['images/figure-1-p2.png']).toEqual(new Uint8Array(await region.png.arrayBuffer()))
    const index = new SearchIndex()
    index.put(paper)
    expect(index.search('x^2', true)[0].field).toBe('excerpt-pic')
  })
})
