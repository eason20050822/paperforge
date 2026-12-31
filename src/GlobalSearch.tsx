import { useEffect, useMemo, useState } from 'react'
import {
  ArrowRight,
  Check,
  FileSearch,
  FileText,
  Filter,
  LoaderCircle,
  NotebookText,
  RefreshCw,
  Search,
  X,
} from 'lucide-react'
import type { Shared } from './Collections'
import { examplesForSearch } from './demo'
import { SearchIndex, statuses, type Hit } from './model'
import { Icon, Mark, Modal, PdfIcon } from './ui'
import { bodyIndex, useProgress } from './bodyIndex'
import {
  blankFilters,
  matchesFilters,
  type QueryResult,
  type SearchFilters,
  type BodyHit,
} from './fulltext'
import './search.css'

const scopes = { all: '全部', meta: '题录与笔记', excerpts: '仅搜摘录', body: '仅搜正文' }
type Scope = keyof typeof scopes
// Kept only while the reader shows this result. Never save search history in storage.
export type SearchCursor = {
  q: string
  scope: Scope
  filters: SearchFilters
  open: boolean
  limit: number
  anchor: { id: string; page: number }
}

export function IndexProgress({
  compact = false,
  settings = false,
}: {
  compact?: boolean
  settings?: boolean
}) {
  const state = useProgress()
  if (!state.total || (compact && !state.active && !state.errors)) return null
  const status = state.active ? '正文索引中' : state.errors ? '部分页面未索引' : '正文已索引'
  return (
    <div
      className={'index-progress' + (compact ? ' short' : '')}
      data-cached={state.cached}
      data-state={state.active ? 'busy' : state.errors ? 'error' : 'ready'}
    >
      {state.active ? (
        <LoaderCircle size={14} className="spin" />
      ) : state.errors ? (
        <FileSearch size={15} />
      ) : (
        <Check size={14} />
      )}
      <span>
        {status} {state.done - state.errors} / {state.total} 页
      </span>
      <progress aria-label="正文索引进度" value={state.done} max={state.total} />
      {!compact && state.empty > 0 && <span>{state.empty} 页无文本层</span>}
      {!compact && state.temporary && <span>缓存写入失败，本次仍可检索</span>}
      {settings && (
        <button className="link" disabled={state.active} onClick={bodyIndex.rebuild}>
          <RefreshCw size={13} />
          重建索引
        </button>
      )}
    </div>
  )
}

function BodySnippet({ hit }: { hit: BodyHit }) {
  let last = 0
  const output = []
  for (const [start, end] of hit.marks) {
    output.push(
      hit.snippet.slice(last, start),
      <mark key={start}>{hit.snippet.slice(start, end)}</mark>,
    )
    last = end
  }
  output.push(hit.snippet.slice(last))
  return <>{output}</>
}

const empty: QueryResult = { count: 0, hits: [] }
export function GlobalSearch({
  shared,
  index,
  close,
  jump,
  resume,
  previous,
}: {
  shared: Shared
  index: SearchIndex
  close: () => void
  jump: (hit: Hit, cursor?: SearchCursor) => void
  resume?: SearchCursor
  previous?: SearchCursor
}) {
  const [q, setQ] = useState(resume?.q ?? '')
  const [position, setPosition] = useState(0)
  const [anchor, pin] = useState(resume?.anchor)
  const [limit, setLimit] = useState(resume?.limit ?? 30)
  const [scope, setScope] = useState<Scope>(resume?.scope ?? 'all')
  const [filters, filter] = useState<SearchFilters>(resume?.filters ?? blankFilters)
  const [open, toggle] = useState(resume?.open ?? false)
  const [body, setBody] = useState<{ key: string; data: QueryResult; failed?: boolean }>({
    key: '',
    data: empty,
  })
  const state = useProgress()
  const lookup = useMemo(() => new Map(shared.papers.map((p) => [p.id, p])), [shared.papers])
  const tags = useMemo(
    () => Array.from(new Set(shared.papers.flatMap((p) => p.tags))).sort(),
    [shared.papers],
  )
  const ids = useMemo(
    () => shared.papers.filter((p) => matchesFilters(p, filters)).map((p) => p.id),
    [shared.papers, filters],
  )
  const query = q.trim()
  const probes = useMemo(() => examplesForSearch(shared.papers), [shared.papers])
  const showBody = !!query && (scope === 'all' || scope === 'body')
  const showMeta = scope !== 'body' || !query
  const meta = useMemo<Hit[]>(() => {
    const allowed = new Set(ids)
    if (!showMeta) return []
    if (!query)
      return shared.papers
        .filter(
          (p) =>
            allowed.has(p.id) &&
            (scope !== 'excerpts' || p.excerpts.length) &&
            (scope !== 'body' || p.pages),
        )
        .map((p) => ({ id: p.id, field: 'title', word: '', snippet: p.authors, label: p.year }))
    return index.search(query, scope === 'excerpts').filter((x) => allowed.has(x.id))
  }, [scope, ids, shared.papers, index, query, showMeta])
  const request = showBody ? JSON.stringify([query, scope, filters, limit]) : ''
  useEffect(() => {
    if (!showBody) return
    let live = true
    const timer = setTimeout(() => {
      bodyIndex
        .query(query, ids, limit)
        .then((data) => {
          if (live) setBody({ key: request, data })
        })
        .catch(() => {
          if (live) setBody({ key: request, data: empty, failed: true })
        })
    }, 25)
    return () => {
      live = false
      clearTimeout(timer)
    }
  }, [ids, query, request, state.revision, limit, showBody])
  const hits = showBody && body.key === request ? body.data : empty
  const shown = meta.slice(0, limit)
  const results: Hit[] = [...shown, ...hits.hits]
  const restored = anchor
    ? hits.hits.findIndex((h) => h.id === anchor.id && h.page === anchor.page)
    : -1
  const pos =
    restored >= 0
      ? shown.length + restored
      : anchor && request !== body.key
        ? -1
        : Math.min(position, results.length - 1)
  function setPos(next: number) {
    pin(undefined)
    setPosition(next)
  }
  function visit(h: Hit) {
    jump(
      h,
      h.field === 'body' && h.page
        ? { q, scope, filters, open, limit, anchor: { id: h.id, page: h.page } }
        : undefined,
    )
  }
  const activeFilters = Object.values(filters).filter(Boolean).length
  function reset() {
    setPos(0)
    setLimit(30)
  }
  function change(f: Partial<SearchFilters>) {
    filter({ ...filters, ...f })
    reset()
  }
  useEffect(() => {
    document.getElementById('hit' + pos)?.scrollIntoView({ block: 'nearest' })
  }, [pos])
  function renderRow(hit: Hit | BodyHit, i: number) {
    const p = lookup.get(hit.id)
    if (!p) return null
    const clip = hit.field.startsWith('excerpt-')
      ? p.excerpts.find((e) => 'excerpt-' + e.id === hit.field)
      : undefined
    return (
      <button
        key={hit.id + '-' + hit.field + '-' + hit.page}
        className={i === pos ? 'pointed' : ''}
        id={'hit' + i}
        onClick={() => visit(hit)}
      >
        {'marks' in hit ? (
          <span className="page-chip">p.{hit.page}</span>
        ) : p.pages ? (
          <PdfIcon />
        ) : (
          <FileText className="record-icon" size={21} />
        )}
        <span>
          <b>{'marks' in hit ? p.title : <Mark text={p.title} q={q} />}</b>
          <small>
            {'marks' in hit ? (
              <BodySnippet hit={hit} />
            ) : (
              <>
                {hit.label}
                {clip ? ' · p.' + clip.page : ''}　<Mark text={hit.snippet} q={q} />
              </>
            )}
          </small>
        </span>
        <ArrowRight size={14} />
      </button>
    )
  }
  return (
    <Modal className="search-modal search-v3" title="搜索文献、笔记和正文" close={close}>
      <div className="search-input">
        <Search size={20} />
        <input
          aria-label="搜索文献、笔记和正文"
          data-focus
          autoComplete="off"
          placeholder="搜索文献、笔记或 PDF 正文"
          value={q}
          onChange={(e) => {
            setQ(e.target.value)
            reset()
          }}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing) return
            if (e.key === 'Enter' && results[pos]) visit(results[pos])
            if (['ArrowUp', 'ArrowDown'].includes(e.key)) {
              e.preventDefault()
              setPos(
                Math.max(0, Math.min(results.length - 1, pos + (e.key === 'ArrowDown' ? 1 : -1))),
              )
            }
          }}
        />
        {q && (
          <Icon
            label="清空搜索"
            onClick={() => {
              setQ('')
              reset()
            }}
          >
            <X />
          </Icon>
        )}
        <button className="esc-search" onClick={close} aria-label="关闭搜索">
          <kbd>Esc</kbd>
        </button>
      </div>
      <div className="query-tools">
        {(Object.keys(scopes) as Scope[]).map((k) => (
          <button
            key={k}
            aria-pressed={scope === k}
            onClick={() => {
              setScope(k)
              reset()
            }}
          >
            {scopes[k]}
          </button>
        ))}
        <button
          aria-label="组合筛选"
          aria-expanded={open}
          className="open-filters"
          onClick={() => toggle(!open)}
        >
          <Filter size={14} />
          <span>筛选</span>
          {activeFilters ? activeFilters : ''}
        </button>
      </div>
      {open && (
        <div className="query-filters">
          <div>
            <input
              aria-label="起始年份"
              placeholder="起始年"
              inputMode="numeric"
              value={filters.from}
              onChange={(e) => change({ from: e.target.value.replace(/\D/g, '').slice(0, 4) })}
            />{' '}
            –{' '}
            <input
              aria-label="截止年份"
              placeholder="截止年"
              inputMode="numeric"
              value={filters.to}
              onChange={(e) => change({ to: e.target.value.replace(/\D/g, '').slice(0, 4) })}
            />
          </div>
          <select
            aria-label="筛选阅读状态"
            value={filters.status}
            onChange={(e) => change({ status: e.target.value })}
          >
            <option value="">所有状态</option>
            {statuses.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
          <select
            aria-label="筛选标签"
            value={filters.tag}
            onChange={(e) => change({ tag: e.target.value })}
          >
            <option value="">所有标签</option>
            {tags.map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
          <select
            aria-label="是否已读完"
            value={filters.finished}
            onChange={(e) => change({ finished: e.target.value })}
          >
            <option value="">完成情况</option>
            <option value="yes">已读完</option>
            <option value="no">未读完</option>
          </select>
          <button
            className="link"
            onClick={() => {
              filter(blankFilters)
              reset()
            }}
          >
            重置
          </button>
        </div>
      )}
      {!query && previous && !open && scope === 'all' ? (
        <div className="sample-probes">
          <span>上次检索</span>
          <button
            className="previous-query"
            title={previous.q}
            aria-label="继续上次检索"
            onClick={(e) => {
              setQ(previous.q)
              setScope(previous.scope)
              filter(previous.filters)
              toggle(previous.open)
              setLimit(previous.limit)
              pin(previous.anchor)
              e.currentTarget
                .closest('dialog')
                ?.querySelector<HTMLInputElement>('.search-input input')
                ?.focus()
            }}
          >
            {previous.q}
          </button>
        </div>
      ) : (
        !query &&
        probes.length > 0 &&
        !open &&
        scope !== 'excerpts' && (
          <div className="sample-probes">
            <span>示例原句</span>
            {probes.slice(0, 3).map((v) => (
              <button
                key={v}
                onClick={() => {
                  setQ('"' + v + '"')
                  setScope('body')
                  reset()
                }}
              >
                {v}
              </button>
            ))}
          </div>
        )
      )}
      <div className={'query-results ' + (showBody && showMeta ? 'two-streams' : '')}>
        {showMeta && (
          <section>
            <h3>
              <NotebookText size={15} />
              {query ? (scope === 'excerpts' ? '原文摘录' : '题录与笔记') : '文献库'}{' '}
              <span>{meta.length}</span>
            </h3>
            <div className="search-result meta-results">
              {shown.map(renderRow)}
              {meta.length > limit && (
                <button className="link" onClick={() => setLimit(limit + 30)}>
                  更多文献
                </button>
              )}
              {!meta.length && <p className="no-hit">没有匹配的记录</p>}
            </div>
          </section>
        )}
        {showBody && (
          <section>
            <h3>
              <FileSearch size={15} />
              PDF 正文原句 <span>{hits.count} 页</span>
            </h3>
            <div className="search-result body-results">
              {hits.hits.map((h, i) => renderRow(h, i + shown.length))}
              {hits.count > hits.hits.length && (
                <button className="link" onClick={() => setLimit(limit + 30)}>
                  更多正文
                </button>
              )}
              {!hits.count && (
                <p className="no-hit">
                  {body.key !== request
                    ? '正在检索…'
                    : body.failed
                      ? '索引不可用，请在设置中重建。'
                      : state.active
                        ? '已索引页面中尚无匹配'
                        : '没有匹配的正文'}
                </p>
              )}
            </div>
          </section>
        )}
      </div>
      <div className="search-status">
        <IndexProgress />
        <span>用双引号查找连续短语</span>
      </div>
    </Modal>
  )
}
