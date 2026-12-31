import { memo, useMemo, useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { TextLayer, type PDFDocumentProxy, type RenderTask } from 'pdfjs-dist'
import {
  ChevronLeft,
  ChevronRight,
  ArrowLeft,
  Minus,
  Plus,
  Maximize,
  Minimize,
  PanelLeft,
  BookOpen,
  File,
  ScanLine,
  Highlighter,
  Download,
  List,
  LayoutGrid,
  X,
  Quote,
  Check,
} from 'lucide-react'
import { colors, type Paper, type Excerpt } from './model'
import { openPDF, readPage } from './pdf'
import { getPDF } from './storage'
import { download } from './export'
import { Icon, type Notify } from './ui'
import { occurrences, matchWindow, normalizePdfHan, type Phrase } from './fulltext'
import { useSnip } from './RegionTools'
import { bounds } from './region'

type Doc = PDFDocumentProxy
export type Nav = { n: number; at: number; excerpt?: string; matches?: Phrase[] }

function useNear(ref: RefObject<HTMLElement | null>) {
  const [visible, setVisible] = useState(false)
  useEffect(() => {
    const ob = new IntersectionObserver((entries) => setVisible(entries[0].isIntersecting), {
      rootMargin: '700px 100px',
    })
    ob.observe(ref.current!)
    return () => ob.disconnect()
  }, [ref])
  return visible
}

// Store percentages in page space so an excerpt follows zoom and window resizing.
function rectangles(range: Range, page: HTMLElement) {
  const area = page.getBoundingClientRect()
  const rects = Array.from(range.getClientRects()).filter((r) => r.width > 0.7 && r.height > 0)
  const lines: DOMRect[] = []
  for (const r of rects) {
    const last = lines.at(-1)
    if (
      last &&
      Math.abs(last.top - r.top) < 1 &&
      Math.abs(last.height - r.height) < 2 &&
      r.left <= last.right + 3 &&
      r.left >= last.left - 1
    ) {
      last.width = Math.max(last.width, r.right - last.left)
    } else lines.push(r)
  }
  return lines.map((r) => [
    ((r.left - area.left) * 100) / area.width,
    ((r.top - area.top) * 100) / area.height,
    (r.width * 100) / area.width,
    (r.height * 100) / area.height,
  ])
}
function findQuote(layer: HTMLElement, quote: string) {
  const spans = Array.from(layer.querySelectorAll('span')).filter(
    (s) => s.firstChild?.nodeType === Node.TEXT_NODE,
  )
  let text = ''
  const offsets: number[] = []
  for (const span of spans) {
    offsets.push(text.length)
    text += span.textContent!.replace(/\s/g, '')
  }
  const phrase = normalizePdfHan(quote.replace(/\s/g, ''))
  const begin = normalizePdfHan(text).indexOf(phrase)
  if (begin < 0 || !phrase) return []
  function locate(index: number) {
    const n = offsets.findLastIndex((pos) => pos <= index)
    const s = spans[n].textContent!
    let count = index - offsets[n]
    for (let k = 0; k < s.length; k++)
      if (!/\s/.test(s[k]) && count-- === 0) return { node: spans[n].firstChild!, k }
    return { node: spans[n].firstChild!, k: s.length - 1 }
  }
  const range = document.createRange()
  const a = locate(begin),
    b = locate(begin + phrase.length - 1)
  range.setStart(a.node, a.k)
  range.setEnd(b.node, b.k + 1)
  return rectangles(range, layer)
}

function findBody(layer: HTMLElement, hit: Phrase) {
  let raw = ''
  const nodes: Array<{ node: Text; start: number }> = []
  for (const el of layer.querySelectorAll('span,br')) {
    if (el.tagName === 'BR') {
      raw += '\n'
      continue
    }
    if (el.firstChild?.nodeType !== Node.TEXT_NODE) continue
    const node = el.firstChild as Text
    nodes.push({ node, start: raw.length })
    raw += node.data
  }
  const win = matchWindow(raw, hit)
  if (!win) return
  function areas(first: number, last: number) {
    const a = nodes.findLast((n) => n.start <= first)
    const b = nodes.findLast((n) => n.start < last)
    if (!a || !b || first >= last) return []
    const range = document.createRange()
    range.setStart(a.node, Math.min(a.node.length, first - a.start))
    range.setEnd(b.node, Math.min(b.node.length, last - b.start))
    return rectangles(range, layer)
  }
  const sentence = areas(win.start, win.until)
  const term = areas(win.begin, win.end)
  return {
    sentence,
    text: win.sentence,
    parts: [
      ...sentence.map((rect) => ({ rect, kind: 'body-sentence' })),
      ...term.map((rect) => ({ rect, kind: 'body-highlight' })),
    ],
  }
}
const noQuotes: Excerpt[] = []
const Page = memo(function Page({
  doc,
  n,
  width,
  quotes,
  match,
  thumb = false,
}: {
  doc: Doc
  n: number
  width: number
  quotes: Excerpt[]
  match?: Phrase
  thumb?: boolean
}) {
  const elem = useRef<HTMLDivElement>(null)
  const near = useNear(elem)
  const [ratio, setRatio] = useState(792 / 612)
  const [painted, setPainted] = useState(0)
  const [failed, setFailed] = useState(false)
  const canvas = useRef<HTMLCanvasElement>(null)
  const layer = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!near || !width) return
    let stopped = false,
      render: RenderTask | undefined,
      text: TextLayer | undefined
    const el = layer.current
    async function paint() {
      const page = await doc.getPage(n)
      if (stopped) return
      const natural = page.getViewport({ scale: 1 })
      const scale = width / natural.width
      const viewport = page.getViewport({ scale })
      setRatio(viewport.height / viewport.width)
      const dpi = Math.min(
        thumb ? 1.25 : Math.max(1.75, window.devicePixelRatio),
        Math.sqrt(15500000 / (viewport.width * viewport.height)),
      )
      const c = canvas.current!
      c.width = Math.round(viewport.width * dpi)
      c.height = Math.round(viewport.height * dpi)
      render = page.render({ canvas: c, viewport, transform: [dpi, 0, 0, dpi, 0, 0] })
      const tasks: Promise<unknown>[] = [render.promise]
      if (el) {
        el.replaceChildren()
        el.style.setProperty('--total-scale-factor', String(scale * page.userUnit))
        el.style.setProperty('--scale-round-x', '1px')
        el.style.setProperty('--scale-round-y', '1px')
        text = new TextLayer({
          textContentSource: page.streamTextContent(),
          container: el,
          viewport,
        })
        tasks.push(text.render())
      }
      await Promise.all(tasks)
      if (!stopped) setPainted(Date.now())
    }
    paint().catch(() => {
      if (!stopped) setFailed(true)
    })
    return () => {
      stopped = true
      render?.cancel()
      text?.cancel()
      setPainted(0)
    }
  }, [doc, n, width, near, thumb])

  return (
    <div
      className={thumb ? 'thumb-page' : 'paper-page'}
      ref={elem}
      data-page={thumb ? undefined : n}
      data-rendered={painted ? 'yes' : 'no'}
      style={{ width, height: Math.ceil(ratio * width) }}
    >
      {near && (
        <>
          <canvas ref={canvas} aria-label={'第 ' + n + ' 页' + (thumb ? '缩略图' : '')} />
          {!thumb && <div lang="en" ref={layer} className="textLayer" />}
          {painted > 0 &&
            layer.current &&
            quotes
              .filter((q) => !q.region)
              .flatMap((q) =>
                (q.rects || findQuote(layer.current!, q.text)).map(([left, top, w, h], i) => (
                  <div
                    className="quote-highlight"
                    data-quote={q.id}
                    key={q.id + i}
                    style={{
                      left: left + '%',
                      top: top + '%',
                      width: w + '%',
                      height: h + '%',
                      background: q.color,
                    }}
                  />
                )),
              )}
          {painted > 0 &&
            quotes
              .filter((q) => q.region)
              .map((q) => (
                <div
                  key={q.id}
                  className="quote-highlight region-anchor"
                  data-quote={q.id}
                  style={{ ...bounds(q.region!.bbox), borderColor: q.color }}
                />
              ))}
          {painted > 0 &&
            match &&
            layer.current &&
            findBody(layer.current, match)?.parts.map(({ rect: [x, y, w, h], kind }, i) => (
              <div
                key={'hit-' + i}
                className={kind}
                style={{ left: x + '%', top: y + '%', width: w + '%', height: h + '%' }}
              />
            ))}
          {failed && <span className="page-error">此页无法渲染</span>}
        </>
      )}
    </div>
  )
})
type Bookmark = { title: string; dest: string | unknown[] | null; items: Bookmark[] }
function Directory({
  doc,
  n,
  jump,
  close,
}: {
  doc: Doc
  n: number
  jump: (n: number) => void
  close: () => void
}) {
  const [outline, setOutline] = useState<Bookmark[]>([])
  const [thumb, setThumb] = useState(true)
  useEffect(() => {
    doc
      .getOutline()
      .then((o) => setOutline(o || []))
      .catch(() => {})
  }, [doc])
  function list(items: Bookmark[]) {
    return items.map((b, i) => (
      <div className="bookmark" key={i}>
        <button
          onClick={async () => {
            try {
              const target = typeof b.dest === 'string' ? await doc.getDestination(b.dest) : b.dest
              if (target)
                jump(
                  (typeof target[0] === 'number'
                    ? target[0]
                    : await doc.getPageIndex(target[0] as { num: number; gen: number })) + 1,
                )
            } catch {
              /* Invalid PDF bookmark. */
            }
          }}
        >
          {b.title}
        </button>
        {b.items?.length > 0 && list(b.items)}
      </div>
    ))
  }
  return (
    <div className="directory">
      <div className="flex items-center gap-2 border-b p-2">
        <Icon label="缩略图" className={thumb ? 'active' : ''} onClick={() => setThumb(true)}>
          <LayoutGrid />
        </Icon>
        <Icon label="目录" className={!thumb ? 'active' : ''} onClick={() => setThumb(false)}>
          <List />
        </Icon>
        <Icon label="关闭目录" className="ml-auto" onClick={close}>
          <X />
        </Icon>
      </div>
      <div className="directory-body">
        {thumb ? (
          Array.from({ length: doc.numPages }, (_, i) => (
            <button
              key={i}
              className={'thumb ' + (i + 1 === n ? 'current' : '')}
              onClick={() => jump(i + 1)}
            >
              <Page doc={doc} n={i + 1} width={112} thumb quotes={noQuotes} />
              {i + 1}
            </button>
          ))
        ) : outline.length ? (
          list(outline)
        ) : (
          <p className="subtle p-3">此 PDF 没有书签目录</p>
        )}
      </div>
    </div>
  )
}

export function PdfView({
  p,
  nav,
  active = true,
  backToSearch,
  onPage,
  add,
  notify,
  focus,
  toggleFocus,
}: {
  p: Paper
  nav: Nav | null
  active?: boolean
  backToSearch?: () => void
  onPage?: (n: number) => void
  add: (e: Excerpt) => void
  notify: Notify
  focus: boolean
  toggleFocus: () => void
}) {
  const [doc, setDoc] = useState<Doc>()
  const [error, setError] = useState('')
  const [page, setPage] = useState(() =>
    Math.min(p.pages, Number(localStorage.getItem('page-' + p.id)) || 1),
  )
  const [entry, setEntry] = useState(String(page))
  useEffect(() => {
    onPage?.(page)
  }, [page])
  const [directory, setDirectory] = useState(false)
  const [spread, setSpread] = useState(false)
  const [zoom, setZoom] = useState(100)
  const [base, setBase] = useState(0)
  const [color, setColor] = useState(colors[0])
  const [palette, setPalette] = useState(false)
  const [dismissed, dismiss] = useState<Nav | null>(null)
  const search = nav?.matches && nav !== dismissed ? nav : null
  const [localMatches, expanded] = useState<{ nav: Nav; list: Phrase[]; index: number }>()
  const inPage = search && localMatches?.nav === search ? localMatches : undefined
  const which = inPage?.index || 0
  const chosen = inPage?.list[which] || search?.matches?.[0]
  useEffect(() => {
    if (!search?.matches || !doc) return
    let alive = true
    const currentHits = search.matches
    void readPage(doc, search.n)
      .then((raw) => {
        if (!alive) return
        const list = occurrences(raw, currentHits)
        if (list.length) expanded({ nav: search, list, index: 0 })
      })
      .catch(() => {
        /* The original worker hit can still be shown. */
      })
    return () => {
      alive = false
    }
  }, [doc, search])
  function stepMatch(delta: number) {
    if (!inPage) return
    const count = inPage.list.length
    expanded({ ...inPage, index: (which + delta + count) % count })
  }
  function captureSentence() {
    if (!search || !chosen) return
    const sheet = scroller.current?.children[search.n - 1]
    const layer = sheet?.querySelector<HTMLElement>('.textLayer')
    const found = layer && findBody(layer, chosen)
    if (!found?.sentence.length) {
      jump(search.n, undefined, true)
      notify('已定位到命中页，待原文渲染后再摘录。')
      return
    }
    add({ id: crypto.randomUUID(), color, page: search.n, text: found.text, rects: found.sentence })
    dismiss(search)
  }
  const [clip, setClip] = useState<{
    text: string
    n: number
    rects: number[][]
    x: number
    y: number
  }>()
  const scroller = useRef<HTMLDivElement>(null)
  const frame = useRef<HTMLDivElement>(null)
  const width = Math.max(0, Math.round(((spread ? (base - 12) / 2 : base) * zoom) / 100))
  const step = spread ? 2 : 1
  const first = useRef(page)
  const current = useRef(page)
  const keep = useRef(0)
  const pageExcerpts = useMemo(() => {
    const groups = new Map<number, Excerpt[]>()
    for (const e of p.excerpts) {
      if (!groups.has(e.page)) groups.set(e.page, [])
      groups.get(e.page)!.push(e)
    }
    return groups
  }, [p.excerpts])
  const snip = useSnip({
    doc,
    add,
    color,
    notify,
    prepare: (n) => {
      setClip(undefined)
      setPalette(false)
      setDirectory(false)
      if (n) {
        current.current = n
        setPage(n)
        setEntry(String(n))
        localStorage.setItem('page-' + p.id, String(n))
      }
    },
  })

  useEffect(() => {
    let stopped = false,
      task: ReturnType<typeof openPDF> | undefined
    async function load() {
      const bytes = await (await getPDF(p.id)).arrayBuffer()
      if (stopped) return
      task = openPDF(bytes)
      const pdf = await task.promise
      if (!stopped) setDoc(pdf)
    }
    load().catch(() => {
      if (!stopped) setError('无法打开此 PDF，请检查本地文件或重新导入。')
    })
    return () => {
      stopped = true
      void task?.destroy().catch(() => {})
    }
  }, [p.id])
  useLayoutEffect(() => {
    const el = scroller.current!
    const ob = new ResizeObserver(() => {
      const w = el.clientWidth
      if (w > 0) setBase(Math.min(1060, w - (w < 500 ? 22 : w < 740 ? 48 : 76)))
    })
    ob.observe(el)
    return () => ob.disconnect()
  }, [])

  function jump(n: number, excerpt?: string, body = false) {
    const el = scroller.current!
    const target = Math.min(p.pages, Math.max(1, Math.round(n) || 1))
    const sheet = el.children[target - 1] as HTMLElement | undefined
    if (!sheet) return
    el.scrollTop = sheet.offsetTop - 20
    if (spread && sheet.offsetLeft + sheet.offsetWidth > el.clientWidth)
      el.scrollLeft = sheet.offsetLeft - 6
    else if (spread) el.scrollLeft = 0
    setPage(target)
    setEntry(String(target))
    current.current = target
    keep.current = 0
    localStorage.setItem('page-' + p.id, String(target))
    if (excerpt || body) {
      let count = 0
      const locate = () => {
        if (!sheet.isConnected) return
        const hit = body
          ? sheet.querySelector<HTMLElement>('.body-highlight')
          : Array.from(sheet.querySelectorAll<HTMLElement>('.quote-highlight')).find(
              (x) => x.dataset.quote === excerpt,
            )
        if (hit) {
          hit.scrollIntoView({ block: 'center', inline: 'nearest' })
          hit.animate([{ opacity: 1, outline: '2px solid #e08707' }, { opacity: 0.55 }], {
            duration: 1600,
          })
        } else if (count++ < 50) setTimeout(locate, 60)
      }
      locate()
    }
  }
  useLayoutEffect(() => {
    if (!doc || !width) return
    const el = scroller.current!
    const sheet = el.children[current.current - 1] as HTMLElement
    if (sheet) el.scrollTop = sheet.offsetTop - 20 + keep.current * sheet.offsetHeight
  }, [width, doc])
  useEffect(() => {
    if (doc && base) jump(nav?.n || first.current, nav?.excerpt, !!nav?.matches)
  }, [doc, nav, !!base, which])
  function onScroll() {
    const el = scroller.current!
    const reference = el.scrollTop + el.clientHeight * 0.32
    let lo = 0,
      hi = el.children.length - 1
    if (hi < 0) return
    while (lo < hi) {
      const mid = Math.ceil((lo + hi) / 2)
      if ((el.children[mid] as HTMLElement).offsetTop <= reference) lo = mid
      else hi = mid - 1
    }
    if (spread) {
      lo -= lo % 2
      const last = el.scrollTop + el.clientHeight >= el.scrollHeight - 1
      if (last && el.scrollHeight > el.clientHeight)
        lo = 2 * Math.floor((el.children.length - 1) / 2)
      if (el.scrollHeight <= el.clientHeight || Math.floor((current.current - 1) / 2) === lo / 2)
        lo = current.current - 1
    }
    const sheet = el.children[lo] as HTMLElement
    keep.current = (el.scrollTop - sheet.offsetTop + 20) / sheet.offsetHeight
    if (current.current !== lo + 1) {
      current.current = lo + 1
      setPage(lo + 1)
      setEntry(String(lo + 1))
      localStorage.setItem('page-' + p.id, String(lo + 1))
    }
    setClip(undefined)
  }
  function select() {
    const sel = window.getSelection()
    if (!sel || sel.isCollapsed || !sel.rangeCount) {
      setClip(undefined)
      return
    }
    const range = sel.getRangeAt(0)
    const parent = range.commonAncestorContainer
    const layer = (parent instanceof Element ? parent : parent.parentElement)?.closest<HTMLElement>(
      '.textLayer',
    )
    if (!layer || !scroller.current?.contains(layer)) {
      setClip(undefined)
      return
    }
    const text = normalizePdfHan(sel.toString().replace(/\s+/g, ' ').trim())
    if (!text) return
    const rect = range.getBoundingClientRect(),
      bounds = frame.current!.getBoundingClientRect()
    const rects = rectangles(range, layer)
    setClip({
      text,
      n: Number(layer.parentElement!.dataset.page),
      rects,
      x: Math.max(
        8,
        Math.min(bounds.width - 283, (rect.left + rect.right) / 2 - bounds.left - 137),
      ),
      y:
        rect.top - bounds.top > 110
          ? rect.top - bounds.top - 49
          : Math.min(bounds.height - 50, rect.bottom - bounds.top + 7),
    })
  }
  useEffect(() => {
    function keyboard(e: KeyboardEvent) {
      if (!active || e.defaultPrevented) return
      if (
        document.querySelector('dialog[open]') ||
        /INPUT|TEXTAREA|SELECT/.test((e.target as Element)?.tagName)
      )
        return
      if (e.key === 'Escape') {
        setDirectory(false)
        setPalette(false)
        if (focus) toggleFocus()
      }
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight')
        jump(current.current + (e.key === 'ArrowRight' ? step : -step))
    }
    const cleared = () => {
      if (window.getSelection()?.isCollapsed) setClip(undefined)
    }
    document.addEventListener('selectionchange', cleared)
    window.addEventListener('keydown', keyboard)
    return () => {
      document.removeEventListener('selectionchange', cleared)
      window.removeEventListener('keydown', keyboard)
    }
  })
  return (
    <section className="viewer" ref={frame} aria-label="PDF 阅读器">
      <div className="pdf-toolbar">
        <div className="tool-group">
          <Icon
            label="目录与缩略图"
            className={directory ? 'active' : ''}
            onClick={() => setDirectory(!directory)}
          >
            <PanelLeft />
          </Icon>
          <i className="sep" />
          <Icon label="上一页" disabled={page <= step} onClick={() => jump(page - step)}>
            <ChevronLeft />
          </Icon>
          <input
            className="page-no"
            aria-label="页码"
            inputMode="numeric"
            value={entry}
            onFocus={(e) => e.target.select()}
            onChange={(e) => setEntry(e.target.value.replace(/\D/g, ''))}
            onKeyDown={(e) => {
              if (e.key === 'Enter') e.currentTarget.blur()
            }}
            onBlur={() => jump(Number(entry) || page)}
          />
          <span className="page-count">/ &nbsp;{p.pages}</span>
          <Icon
            label="下一页"
            disabled={Math.ceil(page / step) >= Math.ceil(p.pages / step)}
            onClick={() => jump(page + step)}
          >
            <ChevronRight />
          </Icon>
        </div>
        <div className="tool-group">
          <Icon label="缩小" disabled={zoom <= 50} onClick={() => setZoom(zoom - 10)}>
            <Minus />
          </Icon>
          <button className="scale" title="重置缩放" onClick={() => setZoom(100)}>
            {zoom}%
          </button>
          <Icon label="放大" disabled={zoom >= 300} onClick={() => setZoom(zoom + 10)}>
            <Plus />
          </Icon>
          <Icon
            label="适应页宽"
            className="fit-width"
            onClick={() => {
              setSpread(false)
              setZoom(100)
              setClip(undefined)
            }}
          >
            <ScanLine />
          </Icon>
        </div>
        <div className="tool-group">
          <Icon
            label={spread ? '单页阅读' : '双页阅读'}
            aria-pressed={spread}
            className={spread ? 'active' : ''}
            onClick={() => {
              setSpread(!spread)
              setZoom(100)
              setClip(undefined)
            }}
          >
            {spread ? <File /> : <BookOpen />}
          </Icon>
          {snip.controls}
          <Icon label="摘录高亮颜色" className="marker" onClick={() => setPalette(!palette)}>
            <Highlighter />
            <b style={{ background: color }} />
          </Icon>
          <Icon
            label="下载原 PDF"
            className="wide-tool"
            onClick={() =>
              getPDF(p.id)
                .then((pdf) => download(p.title.slice(0, 110) + '.pdf', pdf))
                .catch(() => notify('下载失败'))
            }
          >
            <Download />
          </Icon>
          <i className="sep" />
          <Icon label={focus ? '退出专注阅读' : '专注阅读'} onClick={toggleFocus}>
            {focus ? <Minimize /> : <Maximize />}
          </Icon>
        </div>
        {palette && (
          <div className="palette pop">
            <span>摘录高亮</span>
            {colors.map((c, i) => (
              <button
                key={c}
                aria-label={['黄色', '绿色', '蓝色', '粉色'][i]}
                style={{ background: c }}
                onClick={() => {
                  setColor(c)
                  setPalette(false)
                }}
              >
                {c === color && <Check size={14} />}
              </button>
            ))}
          </div>
        )}
      </div>
      {doc && directory && (
        <Directory
          doc={doc}
          n={page}
          close={() => setDirectory(false)}
          jump={(n) => {
            jump(n)
            setDirectory(false)
          }}
        />
      )}
      {!doc && <div className="loading">{error || '正在打开 PDF…'}</div>}
      <div
        className={'page-scroll ' + (spread ? 'spread' : '') + (snip.active ? ' snipping' : '')}
        {...snip.handlers}
        style={spread ? { gridTemplateColumns: 'repeat(2, ' + width + 'px)' } : undefined}
        ref={scroller}
        onScroll={onScroll}
        onPointerDown={(e) => {
          if (spread) {
            const id = Number(
              (e.target as HTMLElement).closest<HTMLElement>('.paper-page')?.dataset.page,
            )
            if (id) {
              current.current = id
              setPage(id)
              setEntry(String(id))
              localStorage.setItem('page-' + p.id, String(id))
            }
          }
          setPalette(false)
          setDirectory(false)
        }}
        onPointerUp={() => setTimeout(select, 12)}
        onTouchEnd={() => setTimeout(select, 350)}
        onKeyUp={select}
      >
        {doc &&
          width > 0 &&
          Array.from({ length: doc.numPages }, (_, i) => (
            <Page
              doc={doc}
              key={i}
              n={i + 1}
              width={width}
              quotes={pageExcerpts.get(i + 1) || noQuotes}
              match={search?.n === i + 1 ? chosen : undefined}
            />
          ))}
      </div>
      {snip.overlay}
      {snip.hint}
      {search && !snip.active && (
        <div className="match-location">
          {backToSearch && (
            <button
              aria-label="返回搜索结果"
              title="返回搜索结果"
              className="return-search"
              onClick={backToSearch}
            >
              <ArrowLeft size={14} />
              <span>返回结果</span>
            </button>
          )}
          <button onClick={() => jump(search.n, undefined, true)}>正文命中 · p.{search.n}</button>
          {inPage && inPage.list.length > 1 && (
            <div className="match-step">
              <Icon label="本页上一处" onClick={() => stepMatch(-1)}>
                <ChevronLeft />
              </Icon>
              <span>
                {which + 1} / {inPage.list.length}
              </span>
              <Icon label="本页下一处" onClick={() => stepMatch(1)}>
                <ChevronRight />
              </Icon>
            </div>
          )}
          <button className="take-sentence" onClick={captureSentence}>
            <Quote size={13} />
            摘录本句
          </button>
          <Icon label="关闭正文高亮" onClick={() => dismiss(search)}>
            <X />
          </Icon>
        </div>
      )}
      {clip && (
        <div
          className="clip"
          style={{ top: clip.y, left: clip.x }}
          onPointerDown={(e) => e.preventDefault()}
        >
          <div className="quick-colors">
            {colors.map((c, i) => (
              <button
                key={c}
                aria-label={'选用' + ['黄色', '绿色', '蓝色', '粉色'][i]}
                style={{ background: c }}
                onClick={() => setColor(c)}
              >
                {c === color && <Check size={13} />}
              </button>
            ))}
          </div>
          <button
            onClick={() => {
              add({
                id: crypto.randomUUID(),
                text: clip.text,
                page: clip.n,
                rects: clip.rects,
                color,
              })
              setClip(undefined)
              window.getSelection()?.removeAllRanges()
            }}
          >
            <Quote size={15} style={{ color }} />
            摘录到笔记 <small>p.{clip.n}</small>
          </button>
        </div>
      )}
    </section>
  )
}
