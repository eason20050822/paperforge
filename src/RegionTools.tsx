import { useLayoutEffect, useEffect, useRef, useState, type PointerEvent as Pointer } from 'react'
import { createPortal } from 'react-dom'
import {
  ArrowUpRight,
  Check,
  Download,
  Expand,
  FilePenLine,
  Image as Picture,
  LoaderCircle,
  Scan,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react'
import type { PDFDocumentProxy } from 'pdfjs-dist'
import { colors, type Excerpt } from './model'
import {
  captureRegion,
  relative,
  between,
  bounds,
  figureKinds,
  type BBox,
  type Region,
  type Point,
} from './region'
import { Icon, Mark, Modal, type Notify } from './ui'
import { download } from './export'
import './region.css'

interface Drag {
  sheet: HTMLElement
  start: Point
  pointer: number
  bbox: BBox
}
export function useSnip({
  doc,
  add,
  color,
  notify,
  prepare,
}: {
  doc?: PDFDocumentProxy
  add: (excerpt: Excerpt) => void
  color: string
  notify: Notify
  prepare: (page: number) => void
}) {
  const [active, toggle] = useState(false)
  const [busy, working] = useState(false)
  const [drag, draw] = useState<Drag>()
  const latest = useRef(add)
  latest.current = add
  const cancelled = useRef(false)
  useEffect(
    () => () => {
      cancelled.current = true
    },
    [],
  )
  function clear() {
    toggle(false)
    draw(undefined)
  }
  useEffect(() => {
    if (!drag && !active) return
    const escape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        clear()
      }
    }
    window.addEventListener('keydown', escape, true)
    window.addEventListener('blur', clear)
    return () => {
      window.removeEventListener('keydown', escape, true)
      window.removeEventListener('blur', clear)
    }
  }, [!!drag, active])
  function begin(e: Pointer<HTMLDivElement>) {
    if (!(e.altKey || active) || busy || !doc || e.button !== 0 || !e.isPrimary) return
    const sheet = (e.target as Element).closest<HTMLElement>('.paper-page')
    if (!sheet) return
    e.preventDefault()
    e.stopPropagation()
    if (sheet.dataset.rendered !== 'yes') {
      notify('等待当前页完成渲染')
      return
    }
    const start = relative(e.clientX, e.clientY, sheet.getBoundingClientRect())
    window.getSelection()?.removeAllRanges()
    prepare(Number(sheet.dataset.page))
    e.currentTarget.setPointerCapture(e.pointerId)
    draw({ start, sheet, pointer: e.pointerId, bbox: between(start, start) })
  }
  function update(e: Pointer<HTMLDivElement>) {
    if (!drag || drag.pointer !== e.pointerId) return
    e.preventDefault()
    e.stopPropagation()
    const point = relative(e.clientX, e.clientY, drag.sheet.getBoundingClientRect())
    draw({ ...drag, bbox: between(drag.start, point) })
  }
  async function finish(e: Pointer<HTMLDivElement>) {
    if (!doc || !drag || drag.pointer !== e.pointerId) return
    e.preventDefault()
    e.stopPropagation()
    const page = Number(drag.sheet.dataset.page)
    const size = drag.sheet.getBoundingClientRect()
    const bbox = between(drag.start, relative(e.clientX, e.clientY, size))
    clear()
    working(true)
    try {
      const region = await captureRegion(doc, page, bbox, size)
      if (!cancelled.current)
        latest.current({ id: crypto.randomUUID(), page, color, text: '', region })
    } catch (err) {
      if (!cancelled.current) notify((err as Error)?.message || '截图失败，请重新框选。')
    } finally {
      working(false)
    }
  }
  return {
    active: active || !!drag,
    controls: (
      <Icon
        label="框选截图"
        title="框选截图（Alt + 拖动）"
        className={active ? 'snip-tool active' : 'snip-tool'}
        aria-pressed={active}
        disabled={busy || !doc}
        onClick={() => {
          window.getSelection()?.removeAllRanges()
          prepare(0)
          toggle(!active)
        }}
      >
        {busy ? <LoaderCircle className="spin" /> : <Scan />}
      </Icon>
    ),
    hint: active && !drag && (
      <div className="snip-hint">
        <Scan size={15} />
        在单页内拖动框选
        <Icon label="取消框选" onClick={clear}>
          <X />
        </Icon>
      </div>
    ),
    handlers: {
      onPointerDownCapture: begin,
      onPointerMoveCapture: update,
      onPointerUpCapture: finish,
      onPointerCancelCapture: clear,
      onLostPointerCapture: () => draw(undefined),
    },
    overlay: drag
      ? createPortal(
          <div className="snip-mask">
            <div className="snip-box" style={bounds(drag.bbox)}>
              <span>
                {Math.round(drag.bbox[2] * drag.sheet.clientWidth * 2)} ×{' '}
                {Math.round(drag.bbox[3] * drag.sheet.clientHeight * 2)} px
              </span>
            </div>
          </div>,
          drag.sheet,
        )
      : null,
  }
}

export function RegionImage({ region, alt }: { region: Region; alt: string }) {
  const image = useRef<HTMLImageElement>(null)
  useLayoutEffect(() => {
    const url = URL.createObjectURL(region.png)
    image.current!.src = url
    return () => URL.revokeObjectURL(url)
  }, [region.png])
  return <img ref={image} alt={alt} width={region.width} height={region.height} draggable={false} />
}

export function RegionCard({
  e,
  update,
  jump,
  query,
}: {
  e: Excerpt
  update: (e: Excerpt) => void
  jump: () => void
  query: string
}) {
  const region = e.region!
  const [view, setView] = useState(false)
  const [actual, scale] = useState(false)
  const [editing, edit] = useState(!e.text && !region.memo && !region.example)
  const title = region.kind + ' · p.' + e.page
  const savePNG = () =>
    download('PaperForge-p' + e.page + '-' + e.id.slice(0, 8) + '.png', region.png)
  const change = (values: Partial<Region>, patch: Partial<Excerpt> = {}) =>
    update({ ...e, ...patch, region: { ...region, ...values, example: false } })
  return (
    <div className="region-card">
      <div className="figure-actions">
        <Picture size={14} />
        <span>{region.kind}</span>
        <small>
          {region.width} × {region.height} PNG
        </small>
        <Icon label="编辑截图说明" aria-pressed={editing} onClick={() => edit(!editing)}>
          <FilePenLine />
        </Icon>
        <Icon label="下载截图 PNG" onClick={savePNG}>
          <Download />
        </Icon>
      </div>
      <button
        className="figure-thumb"
        aria-label={'放大截图 p.' + e.page}
        onClick={() => {
          scale(false)
          setView(true)
        }}
      >
        <RegionImage region={region} alt={e.text || title} />
        <Expand size={18} />
      </button>
      {editing ? (
        <div className="figure-edit">
          <div className="flex items-center justify-between gap-2">
            <select
              aria-label="截图类型"
              value={region.kind}
              onChange={(ev) => change({ kind: ev.target.value as Region['kind'] })}
            >
              {figureKinds.map((k) => (
                <option key={k}>{k}</option>
              ))}
            </select>
            <div className="region-colors">
              {colors.map((c, i) => (
                <button
                  key={c}
                  style={{ background: c }}
                  aria-label={'截图标为' + ['黄色', '绿色', '蓝色', '粉色'][i]}
                  aria-pressed={e.color === c}
                  onClick={() => change({}, { color: c })}
                >
                  {e.color === c && <Check size={13} />}
                </button>
              ))}
            </div>
          </div>
          <textarea
            rows={2}
            aria-label="截图说明"
            placeholder="添加图表说明"
            value={e.text}
            onChange={(ev) => change({}, { text: ev.target.value })}
          />
          <textarea
            rows={2}
            aria-label="公式或手动备注"
            placeholder="手动记录公式、符号或实验条件"
            value={region.memo}
            onChange={(ev) => change({ memo: ev.target.value })}
          />
          <button className="link" onClick={() => edit(false)}>
            <Check size={13} />
            完成
          </button>
        </div>
      ) : (
        <>
          {!!e.text && (
            <p>
              <Mark text={e.text} q={query} />
            </p>
          )}
          {!!region.memo && (
            <div className="figure-memo">
              <Mark text={region.memo} q={query} />
            </div>
          )}
          {!e.text && !region.memo && (
            <button className="link" onClick={() => edit(true)}>
              补充说明或公式
            </button>
          )}
        </>
      )}
      {view && (
        <Modal title={title} className="figure-modal" close={() => setView(false)}>
          <div className={'figure-full' + (actual ? ' actual' : '')}>
            <RegionImage region={region} alt={e.text || title} />
          </div>
          <p>{e.text}</p>
          {region.memo && <div className="figure-memo">{region.memo}</div>}
          <footer>
            <button className="btn small" onClick={() => scale(!actual)}>
              {actual ? <ZoomOut /> : <ZoomIn />}
              {actual ? '适应窗口' : '原始尺寸'}
            </button>
            <button className="btn small" onClick={savePNG}>
              <Download />
              下载 PNG
            </button>
            <button
              className="btn primary small"
              onClick={() => {
                setView(false)
                jump()
              }}
            >
              回到原页 <ArrowUpRight />
            </button>
          </footer>
        </Modal>
      )}
    </div>
  )
}
