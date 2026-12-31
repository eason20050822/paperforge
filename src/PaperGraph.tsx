import {
  useEffect,
  useState,
  useMemo,
  useRef,
  useLayoutEffect,
  type PointerEvent as ReactPointer,
} from 'react'
import {
  ArrowRight,
  ArrowUpRight,
  CalendarDays,
  Check,
  Focus,
  GitBranch,
  Minus,
  Network,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react'
import { arrange, buildGraph, facets, type Facet, type Vertex, type Link } from './graph'
import { relations, type Paper, type Relation } from './model'
import { type Shared } from './Collections'
import { Icon, Modal } from './ui'
import { Metadata } from './Reader'

type Camera = { x: number; y: number; k: number }
const types = Object.keys(facets) as Facet[]
function short(text: string, limit: number) {
  let count = 0
  for (const [i, ch] of Array.from(text).entries()) {
    count += ch.charCodeAt(0) > 255 ? 2 : 1
    if (count > limit) return Array.from(text).slice(0, i).join('') + '…'
  }
  return text
}
function NodeLabel({ n }: { n: Vertex }) {
  if (!n.paper)
    return (
      <>
        <rect className="hub-shape" width={n.w} height={n.h} x={-n.w / 2} y={-n.h / 2} rx={16} />
        <circle r="3.5" cx={-n.w / 2 + 15} fill="currentColor" />
        <text className="hub-text" y="4.5" x={5} textAnchor="middle">
          {short(n.label, 14)}
        </text>
      </>
    )
  const p = n.paper
  return (
    <>
      <rect className="paper-shape" width={n.w} height={n.h} x={-n.w / 2} y={-n.h / 2} rx={11} />
      <g transform="translate(-66 -22)" className="paper-glyph">
        <path
          d="M0,-5h6l3,3v8h-9zM2,0h5M2,3h4"
          fill="none"
          stroke="currentColor"
          strokeWidth={1.15}
          strokeLinejoin="round"
        />
        <text x={15} y={4}>
          {p.year || '年份待定'}
        </text>
      </g>
      <circle
        cx={62}
        cy={-21}
        r={4}
        fill={p.status === '已吃透' ? '#26ad88' : p.status === '精读中' ? '#8b79e5' : '#bec3d2'}
      />
      <foreignObject x={-66} y={-10} width={134} height={40}>
        <div className="vertex-title">{p.title}</div>
      </foreignObject>
    </>
  )
}
function stroke({ source: a, target: b, kind, label, lane = 0 }: Link) {
  if (a.x === undefined || b.x === undefined) return null
  const dx = b.x! - a.x!,
    dy = b.y! - a.y!
  const d = Math.hypot(dx, dy) || 1
  const curve = kind === 'manual' ? 42 + lane * 72 : Math.min(25, d * 0.08)
  const x = (a.x! + b.x!) / 2 - (dy / d) * curve,
    y = (a.y! + b.y!) / 2 + (dx / d) * curve
  const tx = b.x! - x,
    ty = b.y! - y
  const r =
    kind === 'manual'
      ? Math.min((b.w / 2 + 5) / Math.abs(tx || 0.001), (b.h / 2 + 5) / Math.abs(ty || 0.001), 1)
      : 0
  return (
    <>
      <path
        d={`M${a.x},${a.y} Q${x},${y} ${b.x! - tx * r},${b.y! - ty * r}`}
        markerEnd={label && label !== '对比' ? 'url(#graph-arrow)' : undefined}
      />
      {label && (
        <text x={(a.x! + b.x! + 2 * x) / 4} y={(a.y! + b.y! + 2 * y) / 4} textAnchor="middle">
          {label}
        </text>
      )}
    </>
  )
}
function NetworkMap({
  nodes,
  links,
  chosen,
  onPick,
  onRead,
  timeline,
}: {
  nodes: Vertex[]
  links: Link[]
  chosen: Vertex
  onPick: (n: Vertex) => void
  onRead: (n: Vertex) => void
  timeline: boolean
}) {
  const svg = useRef<SVGSVGElement>(null)
  const [, redraw] = useState(0)
  const [camera, move] = useState<Camera>({ k: 1, x: 0, y: 0 })
  const drag = useRef<{
    cx: number
    cy: number
    node?: Vertex
    x: number
    y: number
    pointer: number
    didMove: boolean
  } | null>(null)
  const sim = useRef<ReturnType<typeof arrange> | null>(null)
  const focus = new Set([
    chosen,
    ...links
      .filter((e) => e.source === chosen || e.target === chosen)
      .flatMap((e) => [e.source, e.target]),
  ])
  function fit() {
    if (!nodes.length || !svg.current) return
    const w = svg.current.clientWidth,
      h = svg.current.clientHeight
    const left = Math.min(...nodes.map((n) => n.x! - n.w / 2)),
      top = Math.min(...nodes.map((n) => n.y! - n.h / 2))
    const right = Math.max(...nodes.map((n) => n.x! + n.w / 2)),
      bottom = Math.max(...nodes.map((n) => n.y! + n.h / 2))
    const k = Math.max(0.01, Math.min(1.3, (w - 32) / (right - left), (h - 108) / (bottom - top)))
    move({ x: (w - (right + left) * k) / 2, y: (h - (bottom + top) * k) / 2 - 20, k })
  }
  useLayoutEffect(() => {
    const run = (sim.current = arrange(nodes, links, timeline))
    run.on('tick', () => redraw((i) => i + 1))
    fit()
    const resize = new ResizeObserver(fit)
    resize.observe(svg.current!)
    return () => {
      run.stop()
      resize.disconnect()
    }
  }, [nodes, links, timeline])
  function zoom(
    ratio: number,
    cx = svg.current!.clientWidth / 2,
    cy = svg.current!.clientHeight / 2,
  ) {
    move((old) => {
      const k = Math.max(0.025, Math.min(5, old.k * ratio))
      return { x: cx + ((old.x - cx) * k) / old.k, y: cy + ((old.y - cy) * k) / old.k, k }
    })
  }
  useEffect(() => {
    const el = svg.current!
    const wheel = (e: WheelEvent) => {
      e.preventDefault()
      const box = el.getBoundingClientRect()
      zoom(Math.exp(-Math.sign(e.deltaY) * 0.16), e.clientX - box.left, e.clientY - box.top)
    }
    el.addEventListener('wheel', wheel, { passive: false })
    return () => el.removeEventListener('wheel', wheel)
  }, [])
  function start(e: ReactPointer, node?: Vertex) {
    if (e.button !== 0) return
    e.stopPropagation()
    e.currentTarget.setPointerCapture(e.pointerId)
    drag.current = {
      pointer: e.pointerId,
      cx: e.clientX,
      cy: e.clientY,
      node,
      x: node?.x ?? camera.x,
      y: node?.y ?? camera.y,
      didMove: false,
    }
  }
  function update(e: ReactPointer) {
    const b = drag.current
    if (!b || b.pointer !== e.pointerId) return
    const dx = e.clientX - b.cx,
      dy = e.clientY - b.cy
    if (!b.didMove && Math.hypot(dx, dy) < 4) return
    b.didMove = true
    if (b.node) {
      b.node.fx = b.node.x = b.x + dx / camera.k
      b.node.fy = b.node.y = b.y + dy / camera.k
      sim.current?.alpha(0.16).restart()
      redraw((i) => i + 1)
    } else move({ ...camera, x: b.x + dx, y: b.y + dy })
  }
  return (
    <div className="map-area">
      <svg
        className="network"
        ref={svg}
        onPointerDown={(e) => start(e)}
        onPointerMove={update}
        onPointerUp={() => {
          drag.current = null
        }}
        onPointerCancel={() => {
          drag.current = null
        }}
        aria-label="文献力导向图"
      >
        <defs>
          <marker
            id="graph-arrow"
            viewBox="0 0 10 10"
            refX={9}
            refY={5}
            markerWidth={6}
            markerHeight={6}
            orient="auto-start-reverse"
          >
            <path d="M0 0L10 5L0 10Z" fill="var(--accent)" />
          </marker>
        </defs>
        <g transform={`translate(${camera.x},${camera.y}) scale(${camera.k})`}>
          {links.map((e, i) => (
            <g
              key={i}
              className={`strand ${e.kind} ${e.source === chosen || e.target === chosen ? 'strong' : ''}`}
            >
              {stroke(e)}
            </g>
          ))}
          {nodes.map((n) => (
            <g
              className={`vertex ${n.kind} ${n === chosen ? 'sel' : focus.has(n) ? 'adj' : ''}`}
              role="button"
              key={n.id}
              aria-label={n.label}
              tabIndex={0}
              transform={`translate(${n.x ?? 0},${n.y ?? 0})`}
              onPointerDown={(e) => start(e, n)}
              onClick={() => onPick(n)}
              onDoubleClick={() => onRead(n)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') onRead(n)
                else if (e.key === ' ') onPick(n)
              }}
            >
              <title>{n.label}</title>
              <NodeLabel n={n} />
            </g>
          ))}
        </g>
      </svg>
      <div className="map-tools">
        <Icon label="缩小图谱" onClick={() => zoom(0.8)}>
          <Minus />
        </Icon>
        <span>{Math.round(camera.k * 100)}%</span>
        <Icon label="放大图谱" onClick={() => zoom(1.25)}>
          <Plus />
        </Icon>
        <Icon label="图谱居中" onClick={fit}>
          <Focus />
        </Icon>
      </div>
      <small className="map-hint">
        {timeline ? '年份从左至右' : '拖动节点或画布'}　·　双击文献精读
      </small>
    </div>
  )
}

export function PaperGraph({ shared, initialId }: { shared: Shared; initialId?: string }) {
  const { papers, open, patch } = shared
  const [visible, show] = useState(types)
  const [id, setId] = useState(initialId || '')
  const [timeline, setTimeline] = useState(false)
  const [editing, setEditing] = useState(false)
  const [adding, setAdding] = useState(false)
  const [relation, kind] = useState<Relation>('承接')
  const [target, setTarget] = useState('')
  const [q, setQ] = useState('')
  const { nodes, links } = useMemo(() => buildGraph(papers, visible), [papers, visible])
  const selected = nodes.find((n) => n.id === id) || nodes[0]
  const p = selected?.paper
  const related = links.filter((e) => e.source === selected || e.target === selected)
  const pick = (n: Vertex) => {
    setId(n.id)
    setQ('')
  }
  function exists(src: Paper, dest: Paper) {
    return (
      src.edges?.some((e) => e.target === dest.id && e.kind === relation) ||
      (relation === '对比' && dest.edges?.some((e) => e.target === src.id && e.kind === relation))
    )
  }
  const options = p ? papers.filter((o) => o.id !== p.id && !exists(p, o)) : []
  const other = options.find((o) => o.id === target) || options[0]
  const found = nodes
    .filter((n) => n.label.toLowerCase().includes(q.trim().toLowerCase()))
    .slice(0, 12)
  return (
    <div className="graph-page">
      <div className="graph-space">
        <div className="graph-heading">
          <div>
            <h1>关系图谱</h1>
            <p>
              {papers.length} 篇文献 · {nodes.length - papers.length} 个共享概念 · {links.length}{' '}
              条连接
            </p>
          </div>
          <div className="graph-search">
            <Search size={15} />
            <input
              type="search"
              placeholder="查找节点"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && found.length) pick(found[0])
                if (e.key === 'Escape') setQ('')
              }}
            />
            {q && (
              <div className="pop">
                {found.map((n) => (
                  <button key={n.id} onClick={() => pick(n)}>
                    {n.label}
                  </button>
                ))}
                {!found.length && <p>无匹配节点</p>}
              </div>
            )}
          </div>
          <div className="seg">
            <Icon
              label="力导向布局"
              className={!timeline ? 'on' : ''}
              onClick={() => setTimeline(false)}
            >
              <Network />
            </Icon>
            <Icon
              label="按年份布局"
              className={timeline ? 'on' : ''}
              onClick={() => setTimeline(true)}
            >
              <CalendarDays />
            </Icon>
          </div>
        </div>
        <div className="legend">
          {types.map((key) => (
            <button
              key={key}
              className={key}
              aria-pressed={visible.includes(key)}
              onClick={() =>
                show(visible.includes(key) ? visible.filter((v) => v !== key) : [...visible, key])
              }
            >
              <i>{visible.includes(key) && <Check size={10} />}</i>
              {facets[key]}
            </button>
          ))}
        </div>
        {selected ? (
          <NetworkMap
            nodes={nodes}
            links={links}
            chosen={selected}
            timeline={timeline}
            onPick={pick}
            onRead={(n) => (n.paper ? open(n.paper) : pick(n))}
          />
        ) : (
          <div className="empty">请先导入文献。</div>
        )}
      </div>
      {selected && (
        <aside className="graph-preview">
          <div className="preview-head">
            <b>{selected.kind === 'paper' ? '文献预览' : facets[selected.kind]}</b>
            {p && (
              <button className="link" onClick={() => open(p)}>
                打开精读 <ArrowUpRight size={15} />
              </button>
            )}
          </div>
          <h2>{selected.label}</h2>
          {p && (
            <>
              <p className="subtle">{[p.authors, p.year].filter(Boolean).join(' · ')}</p>
              <div className="chips">
                {p.tags.map((t, i) => (
                  <span className={'tag t' + (i % 5)} key={t}>
                    {t}
                  </span>
                ))}
              </div>
              <h3>核心方法</h3>
              <p>{p.method || '尚未记录'}</p>
              <h3>局限与启发</h3>
              <p>{p.limits || '尚未记录'}</p>
              <button className="link" onClick={() => setEditing(true)}>
                编辑主题与数据集
              </button>
            </>
          )}
          <div className="connection-head">
            <b>
              {p ? '关联节点' : '相关文献'} · {related.length}
            </b>
            {p && (
              <button
                disabled={papers.length < 2}
                className="link"
                onClick={() => {
                  setAdding(true)
                  setTarget('')
                }}
              >
                <Plus size={15} />
                添加关系
              </button>
            )}
          </div>
          {[...related]
            .sort((a, b) => Number(!!b.label) - Number(!!a.label))
            .map((e, i) => {
              const outgoing = e.source === selected,
                neighbor = outgoing ? e.target : e.source
              const notes = e.label
                ? e.source.paper?.edges?.find((x) => x.target === e.target.id && x.kind === e.label)
                    ?.notes
                : undefined
              return (
                <div key={i}>
                  <div className="connection">
                    <button onClick={() => pick(neighbor)}>
                      <small className={e.kind}>
                        {e.label
                          ? outgoing || e.label === '对比'
                            ? e.label
                            : '被' + e.label
                          : e.kind === 'manual'
                            ? '手动关系'
                            : facets[e.kind]}
                      </small>
                      <span>{neighbor.label}</span>
                    </button>
                    {e.label && (
                      <Icon
                        label={'删除关系 ' + neighbor.label}
                        onClick={() => {
                          const src = e.source.paper!
                          if (
                            notes?.length &&
                            !confirm(
                              '此关系包含 ' +
                                notes.length +
                                ' 条对照记录，删除后将一并移除。继续吗？',
                            )
                          )
                            return
                          patch(src, {
                            edges: src.edges!.filter(
                              (x) => x.target !== e.target.id || x.kind !== e.label,
                            ),
                          })
                        }}
                      >
                        <Trash2 />
                      </Icon>
                    )}
                  </div>
                  {notes?.map((n) => (
                    <button
                      className="linked-observation"
                      key={n.id}
                      onClick={() => {
                        location.hash = '/split/' + e.source.id + '/' + e.target.id + '/' + n.id
                      }}
                    >
                      <span>{n.note}</span>
                      <small>
                        双篇对照　p.{n.sourcePage} / p.{n.targetPage} ↗
                      </small>
                    </button>
                  ))}
                </div>
              )
            })}
          {!related.length && (
            <p className="subtle">共享概念或添加手动关系后，连接会显示在这里。</p>
          )}
        </aside>
      )}
      {editing && p && <Metadata p={p} patch={patch} close={() => setEditing(false)} />}
      {adding && p && (
        <Modal title="添加文献关系" close={() => setAdding(false)}>
          <div className="edge-form">
            <b>{p.title}</b>
            <div className="seg">
              {relations.map((r) => (
                <button
                  key={r}
                  className={r === relation ? 'on' : ''}
                  onClick={() => {
                    kind(r)
                    setTarget('')
                  }}
                >
                  <GitBranch />
                  {r}
                </button>
              ))}
            </div>
            <select
              aria-label="目标文献"
              value={other?.id || ''}
              onChange={(e) => setTarget(e.target.value)}
            >
              {options.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.title}
                </option>
              ))}
            </select>
            <p className="subtle">
              {!other
                ? '该类型的关系已全部添加。'
                : relation === '对比'
                  ? '对比关系不区分方向。'
                  : '当前文献 ' + relation + ' 所选文献，箭头指向所选文献。'}
            </p>
          </div>
          <footer>
            <button className="btn" onClick={() => setAdding(false)}>
              <X />
              取消
            </button>
            <button
              className="btn primary"
              disabled={!other}
              onClick={() => {
                patch(p, { edges: [...(p.edges || []), { target: other.id, kind: relation }] })
                if (!visible.includes('manual')) show([...visible, 'manual'])
                setAdding(false)
              }}
            >
              <ArrowRight />
              保存关系
            </button>
          </footer>
        </Modal>
      )}
    </div>
  )
}
