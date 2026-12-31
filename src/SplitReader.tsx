import { useState, useRef, useEffect } from 'react'
import {
  ArrowLeft,
  ArrowUpRight,
  ArrowLeftRight,
  BookOpen,
  Check,
  GitBranch,
  History,
  Link2,
  Network,
  Pencil,
  Trash2,
  Unlink2,
  X,
} from 'lucide-react'
import { PdfView, type Nav } from './PdfView'
import { Icon, Mark } from './ui'
import { withStatus, type Paper, type Relation, type Excerpt } from './model'
import { appendComparison, linkedPage, pairHistory, changeComparison } from './comparison'
import type { Shared } from './Collections'
import './split.css'

type RecordRow = ReturnType<typeof pairHistory>[number]
function stored(p: Paper) {
  return Math.min(p.pages, Math.max(1, Number(localStorage.getItem('page-' + p.id)) || 1))
}

export function SplitReader({
  left,
  right,
  anchor,
  query,
  shared,
}: {
  left: Paper
  right: Paper
  anchor?: string
  query?: string
  shared: Shared
}) {
  const { patch, notify, open } = shared
  const [reversed, swap] = useState(false)
  const [a, b] = reversed ? [right, left] : [left, right]
  const [active, select] = useState(a.id)
  const [solo, expand] = useState(false)
  const [linked, link] = useState(false)
  const [kind, choose] = useState<Relation>('对比')
  const [editing, edit] = useState('')
  const [replacement, replace] = useState('')
  const [show, toggle] = useState(!!anchor)
  const records = pairHistory(a, b)
  const [positions, setPositions] = useState<Record<string, number>>(() => ({
    [a.id]: stored(a),
    [b.id]: stored(b),
  }))
  const [nav, send] = useState<Record<string, Nav>>({})
  const key = 'paperforge.pair.' + [a.id, b.id].sort().join('.')
  const [text, setText] = useState(() => sessionStorage.getItem(key) || '')
  const input = useRef<HTMLTextAreaElement>(null)
  function update(value: string) {
    setText(value)
    if (value) sessionStorage.setItem(key, value)
    else sessionStorage.removeItem(key)
  }
  function goTo(row: RecordRow) {
    const { source, target, n } = row
    send({
      [source.id]: { n: n.sourcePage, at: Date.now() },
      [target.id]: { n: n.targetPage, at: Date.now() },
    })
    select(source.id)
    expand(false)
    link(false)
  }
  useEffect(() => {
    const row = records.find((r) => r.n.id === anchor)
    if (row) {
      goTo(row)
      toggle(true)
    }
  }, [anchor])
  function reflow(source: Paper, n: number) {
    const target = source.id === a.id ? b : a
    const page = linkedPage(n, source.pages, target.pages)
    if (page !== positions[target.id])
      send((old) => ({ ...old, [target.id]: { n: page, at: Date.now() } }))
  }
  function changed(p: Paper, n: number) {
    setPositions((old) => (old[p.id] === n ? old : { ...old, [p.id]: n }))
    if (linked && active === p.id) reflow(p, n)
  }
  function save() {
    if (!text.trim()) {
      input.current?.focus()
      return
    }
    const result = appendComparison(a, b, kind, {
      id: crypto.randomUUID(),
      note: text,
      at: Date.now(),
      sourcePage: positions[a.id],
      targetPage: positions[b.id],
    })
    patch(result.owner, { edges: result.edges })
    update('')
    notify('已写入图谱 · ' + kind)
  }
  function add(p: Paper, e: Excerpt) {
    patch(p, { excerpts: [e, ...p.excerpts], ...(p.status === '未读' ? withStatus('精读中') : {}) })
    notify((p === a ? '左' : '右') + '篇已摘录 · p.' + e.page)
  }
  function describe(row: RecordRow) {
    const { source, edge } = row
    return (
      (source.id === a.id ? '左篇' : '右篇') +
      (edge.kind === '对比' ? '对比' : edge.kind) +
      (source.id === a.id ? '右篇' : '左篇')
    )
  }
  return (
    <div className="split-reading">
      <div className="pair-bar">
        <Icon label="返回文献库" onClick={() => (location.hash = '/library')}>
          <ArrowLeft />
        </Icon>
        <div className="pair-entry">
          <select
            aria-label="对照关系"
            value={kind}
            onChange={(e) => choose(e.target.value as Relation)}
          >
            <option value="对比">核心差异点</option>
            <option value="承接">左篇承接右篇</option>
            <option value="改进">左篇改进右篇</option>
          </select>
          <textarea
            ref={input}
            rows={1}
            aria-label="对照记录"
            placeholder={kind === '对比' ? '记录核心差异…' : '记录方法承接…'}
            value={text}
            onChange={(e) => update(e.target.value)}
            onKeyDown={(e) => {
              if (!e.nativeEvent.isComposing && (e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                e.preventDefault()
                save()
              }
            }}
          />
          <button
            className="btn primary small"
            disabled={!text.trim()}
            title="Ctrl + Enter"
            onClick={save}
          >
            <GitBranch />
            写入图谱
          </button>
        </div>
        <div className="pair-actions">
          <button
            className={'btn small history-btn' + (show ? ' selected' : '')}
            aria-expanded={show}
            onClick={() => toggle(!show)}
          >
            <History />
            记录 {records.length}
          </button>
          <i className="sep" />
          <Icon
            label={linked ? '取消同步翻页' : '同步翻页'}
            aria-pressed={linked}
            onClick={() => {
              link(!linked)
              if (!linked) {
                reflow(active === a.id ? a : b, positions[active])
                notify('已按页数比例同步翻页')
              }
            }}
          >
            {linked ? <Link2 /> : <Unlink2 />}
          </Icon>
          <Icon label="交换左右文献" onClick={() => swap(!reversed)}>
            <ArrowLeftRight />
          </Icon>
          <Icon
            label="查看对照图谱"
            onClick={() => {
              location.hash = '/graph/' + a.id
            }}
          >
            <Network />
          </Icon>
        </div>
      </div>
      <div className="pair-mobile">
        {[a, b].map((p, i) => (
          <button
            key={p.id}
            className={active === p.id ? 'chosen' : ''}
            onClick={() => select(p.id)}
          >
            {i ? '右篇' : '左篇'} · p.{positions[p.id]}
          </button>
        ))}
      </div>
      {show && (
        <section className="pair-history">
          <header>
            <strong>对照记录 · {records.length}</strong>
            <Icon label="收起对照记录" onClick={() => toggle(false)}>
              <X />
            </Icon>
          </header>
          {!records.length && <p>写入图谱后，可在这里回到两篇原文的对应页。</p>}
          {records.map((row) => {
            const { source, n } = row
            const fromLeft = source.id === a.id
            return (
              <article key={n.id} className={anchor === n.id ? 'pinned' : ''}>
                <div className="flex items-center gap-2">
                  <button
                    className="link"
                    onClick={() => {
                      goTo(row)
                      toggle(false)
                    }}
                  >
                    {describe(row)}　p.{fromLeft ? n.sourcePage : n.targetPage} / p.
                    {fromLeft ? n.targetPage : n.sourcePage}
                    <ArrowUpRight size={13} />
                  </button>
                  <Icon
                    label="编辑对照记录"
                    className="ml-auto"
                    onClick={() => {
                      edit(n.id)
                      replace(n.note)
                    }}
                  >
                    <Pencil />
                  </Icon>
                  <Icon
                    label="删除对照记录"
                    onClick={() => {
                      if (confirm('删除这条对照记录？两篇文献的关系会保留。'))
                        patch(source, { edges: changeComparison(source, n.id, null) })
                    }}
                  >
                    <Trash2 />
                  </Icon>
                </div>
                {editing === n.id ? (
                  <div className="flex items-center gap-2">
                    <textarea
                      aria-label="修改对照内容"
                      value={replacement}
                      onChange={(e) => replace(e.target.value)}
                    />
                    <Icon
                      label="保存对照修改"
                      disabled={!replacement.trim()}
                      onClick={() => {
                        patch(source, { edges: changeComparison(source, n.id, replacement) })
                        edit('')
                      }}
                    >
                      <Check />
                    </Icon>
                    <Icon label="取消对照修改" onClick={() => edit('')}>
                      <X />
                    </Icon>
                  </div>
                ) : (
                  <p>
                    <Mark text={n.note} q={query || ''} />
                  </p>
                )}
              </article>
            )
          })}
        </section>
      )}
      <div className={'pair-panes' + (solo ? ' single' : '')}>
        {[a, b].map((p, i) => (
          <section
            key={p.id}
            className={'pair-pane' + (p.id === active ? ' operating' : '')}
            aria-label={i ? '右篇' : '左篇'}
            onPointerDownCapture={() => select(p.id)}
            onWheelCapture={() => select(p.id)}
            onFocusCapture={() => select(p.id)}
          >
            <div className="pair-title">
              <span>{i ? '右' : '左'}</span>
              <strong title={p.title}>{p.title}</strong>
              <small>{p.year}</small>
              <Icon label={i ? '精读右篇' : '精读左篇'} onClick={() => open(p)}>
                <BookOpen />
              </Icon>
            </div>
            <PdfView
              p={p}
              nav={nav[p.id] || null}
              active={p.id === active}
              focus={solo}
              toggleFocus={() => {
                select(p.id)
                expand(!solo)
              }}
              onPage={(n) => changed(p, n)}
              add={(e) => add(p, e)}
              notify={notify}
            />
          </section>
        ))}
      </div>
    </div>
  )
}
