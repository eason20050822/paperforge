import { useState, type ReactNode } from 'react'
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clipboard,
  Columns3,
  Columns2,
  Download,
  FileCode2,
  FileText,
  ListChecks,
  Plus,
  Search,
  Table2,
  Grid2x2,
  Trash2,
  X,
} from 'lucide-react'
import {
  columns,
  defaultColumns,
  move,
  order,
  statuses,
  terms,
  value,
  withStatus,
  type Column,
  type Paper,
} from './model'
import { latex, markdown, copyText, download } from './export'
import {
  CheckBox,
  Icon,
  Mark,
  Modal,
  PdfIcon,
  Stars,
  StatusControl,
  type Notify,
  type Patch,
} from './ui'
import type { Preferences } from './storage'
import { canCompare, comparePath } from './comparison'
import { GapMatrix } from './GapMatrix'

export type Shared = {
  papers: Paper[]
  selected: Paper[]
  prefs: Preferences
  setPrefs: (changes: Partial<Preferences>) => void
  patch: Patch
  open: (p: Paper) => void
  notify: Notify
}
const has = (list: Paper[], p: Paper) => list.some((x) => x.id === p.id)
function toggle(list: Paper[], p: Paper) {
  return has(list, p) ? list.filter((x) => x.id !== p.id) : [...list, p]
}
function match(p: Paper, query: string) {
  const str = [
    p.title,
    p.authors,
    p.venue,
    p.year,
    p.abstract,
    p.doi,
    p.arxiv,
    ...(p.methods || []),
    ...(p.dimensions || []),
    ...(p.topics || []),
    ...(p.datasets || []),
    ...p.tags,
    p.question,
    p.method,
    p.metrics,
    p.data,
    p.limits,
    p.innovation,
    value(p, 'excerpts'),
    ...Object.values(p.extra),
  ]
    .join(' ')
    .toLowerCase()
  return terms(query).every((t) => str.includes(t))
}
export function Head({
  title,
  desc,
  children,
}: {
  title: string
  desc: string
  children?: ReactNode
}) {
  return (
    <header className="section-head">
      <div>
        <h1>{title}</h1>
        <p>{desc}</p>
      </div>
      <div className="actions">{children}</div>
    </header>
  )
}
function useFilters(ps: Paper[], matrix = false) {
  const [tag, setTag] = useState('')
  const [status, setStatus] = useState('')
  const [q, setQ] = useState('')
  const tags = Array.from(new Set(ps.flatMap((p) => p.tags)))
  const active = tags.includes(tag) ? tag : ''
  const filtered = ps.filter(
    (p) =>
      (!active || p.tags.includes(active)) &&
      (!status || status === p.status) &&
      (matrix || match(p, q)),
  )
  const controls = (
    <div className="filters">
      <label className="filter-query">
        <Search size={16} />
        <input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={matrix ? '高亮关键词' : '查找文献'}
        />
      </label>
      <select aria-label="按标签筛选" value={active} onChange={(e) => setTag(e.target.value)}>
        <option value="">全部标签</option>
        {tags.map((t) => (
          <option key={t}>{t}</option>
        ))}
      </select>
      <select aria-label="按状态筛选" value={status} onChange={(e) => setStatus(e.target.value)}>
        <option value="">全部状态</option>
        {statuses.map((s) => (
          <option key={s}>{s}</option>
        ))}
      </select>
      {(q || status || active) && (
        <button
          className="link"
          onClick={() => {
            setQ('')
            setStatus('')
            setTag('')
          }}
        >
          清除
        </button>
      )}
    </div>
  )
  return { filtered, controls, q }
}

function useSort(ps: Paper[]) {
  const [sort, setSort] = useState<{ key: string; dir: 1 | -1 } | null>(null)
  function heading(key: string, title: string) {
    const IconSort = sort?.key === key ? (sort.dir === 1 ? ArrowUp : ArrowDown) : ArrowUpDown
    return (
      <button
        className="sort"
        aria-label={'按' + title + '排序'}
        onClick={() => {
          if (sort?.key !== key) setSort({ key, dir: 1 })
          else setSort(sort.dir === 1 ? { key, dir: -1 } : null)
        }}
      >
        {title}
        <IconSort size={13} />
      </button>
    )
  }
  return { heading, sorted: sort ? order(ps, sort.key, sort.dir) : ps }
}
export function Picker({
  shared,
  close,
  min = 1,
}: {
  shared: Shared
  close: () => void
  min?: number
}) {
  const { papers, selected, setPrefs } = shared
  const [draft, setDraft] = useState(selected)
  const { filtered, controls } = useFilters(papers)
  const max = min === 2 ? 12 : papers.length
  return (
    <Modal title="选择文献" className="picker" close={close}>
      {controls}
      <div className="pick-list">
        {filtered.map((p) => (
          <div
            key={p.id}
            className={'pick-row ' + (has(draft, p) ? 'picked' : '')}
            onClick={() => setDraft(toggle(draft, p))}
          >
            <CheckBox
              label={p.title}
              checked={has(draft, p)}
              onChange={() => setDraft(toggle(draft, p))}
            />
            <div>
              <b>{p.title}</b>
              <p>
                {p.authors} · {p.year}
              </p>
            </div>
            <StatusControl status={p.status} />
          </div>
        ))}
        {!filtered.length && <div className="empty">暂无匹配的文献</div>}
      </div>
      <footer>
        <button className="link" onClick={() => setDraft([])}>
          清空
        </button>
        <button className="link" onClick={() => setDraft(filtered.slice(0, max))}>
          全选当前结果{filtered.length > max ? '的前 12 篇' : ''}
        </button>
        <span className="ml-auto subtle">{min === 2 ? '选择 2–12 篇' : '至少选择 1 篇'}</span>
        <button
          disabled={draft.length < min || draft.length > max}
          className="btn primary"
          onClick={() => {
            setPrefs({ selection: draft.map((p) => p.id) })
            close()
          }}
        >
          确定（{draft.length}）
        </button>
      </footer>
    </Modal>
  )
}

function CompareButton({ selected }: { selected: Paper[] }) {
  const enabled = canCompare(selected)
  return (
    <button
      className="btn compare-open"
      disabled={!enabled}
      title={enabled ? '并排阅读所选的两篇 PDF' : '请勾选两篇带 PDF 的文献'}
      onClick={() => {
        if (enabled) location.hash = comparePath(selected[0], selected[1])
      }}
    >
      <Columns2 />
      并排阅读
    </button>
  )
}
export function Library({
  shared,
  remove,
  chooseFiles,
}: {
  shared: Shared
  remove: (p: Paper) => void
  chooseFiles: () => void
}) {
  const { papers, selected, setPrefs, open, patch } = shared
  const { filtered, controls, q } = useFilters(papers)
  const { heading, sorted } = useSort(filtered)
  const select = (ps: Paper[]) => setPrefs({ selection: ps.map((p) => p.id) })
  const all = !!filtered.length && filtered.every((p) => has(selected, p))
  return (
    <div className="section-page">
      <Head
        title="文献库"
        desc={
          papers.length +
          ' 篇文献 · ' +
          papers.filter((p) => p.status === '已吃透').length +
          ' 篇已吃透'
        }
      >
        <CompareButton selected={selected} />
        <button
          className="btn"
          disabled={!selected.length}
          onClick={() => (location.hash = '/publish')}
        >
          <Download />
          导出笔记
        </button>
        <button
          className="btn primary"
          disabled={selected.length < 2 || selected.length > 12}
          onClick={() => (location.hash = '/matrix')}
        >
          <Table2 />
          对比所选（{selected.length}）
        </button>
      </Head>
      <div className="toolbar">
        {controls}
        <span className="subtle">
          {selected.length > 12 ? '对比最多 12 篇' : '已选 ' + selected.length + ' 篇'}
        </span>
        {selected.length > 0 && (
          <button className="link" onClick={() => select([])}>
            清空选择
          </button>
        )}
      </div>
      {sorted.length > 0 ? (
        <div className="table-shell library-table">
          <table>
            <thead>
              <tr>
                <th>
                  <CheckBox
                    label="全选当前文献"
                    checked={all}
                    onChange={() =>
                      select(
                        all
                          ? selected.filter((p) => !has(sorted, p))
                          : [...selected, ...sorted.filter((p) => !has(selected, p))],
                      )
                    }
                  />
                </th>
                <th>{heading('title', '论文')}</th>
                <th>{heading('year', '年份')}</th>
                <th>标签</th>
                <th>{heading('status', '阅读状态')}</th>
                <th>{heading('rating', '评分')}</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {sorted.map((p) => (
                <tr key={p.id} className={has(selected, p) ? 'picked' : ''}>
                  <td>
                    <CheckBox
                      label={'选择 ' + p.title}
                      checked={has(selected, p)}
                      onChange={() => select(toggle(selected, p))}
                    />
                  </td>
                  <td>
                    <button className="paper-link" onClick={() => open(p)}>
                      {p.pages ? <PdfIcon /> : <FileText size={20} className="record-icon" />}
                      <span>
                        <b>
                          <Mark text={p.title} q={q} />
                        </b>
                        <small>
                          <Mark
                            text={[p.authors, p.venue, p.pages ? p.pages + ' 页' : '仅题录']
                              .filter(Boolean)
                              .join(' · ')}
                            q={q}
                          />
                        </small>
                      </span>
                    </button>
                  </td>
                  <td>{p.year || '—'}</td>
                  <td>
                    <div className="flex flex-wrap gap-1">
                      {p.tags.map((t, i) => (
                        <span key={t} className={'tag t' + (i % 5)}>
                          {t}
                        </span>
                      ))}
                    </div>
                  </td>
                  <td>
                    <StatusControl status={p.status} onChange={(s) => patch(p, withStatus(s))} />
                  </td>
                  <td>
                    <Stars rating={p.rating} rate={(rating) => patch(p, { rating })} />
                  </td>
                  <td>
                    <Icon label={'删除 ' + p.title} onClick={() => remove(p)}>
                      <Trash2 />
                    </Icon>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="empty">
          <FileText size={33} />
          {papers.length ? '没有找到匹配的文献' : '文献库为空'}
          <button className="btn" onClick={chooseFiles}>
            选择本地 PDF
          </button>
        </div>
      )}
    </div>
  )
}

function ColumnEditor({ shared, close }: { shared: Shared; close: () => void }) {
  const { prefs, setPrefs } = shared
  const [cols, setCols] = useState(prefs.columns)
  const [custom, setCustom] = useState(prefs.custom)
  const [label, setLabel] = useState('')
  const all = [...Object.entries(columns).map(([key, label]) => ({ key, label })), ...custom]
  const unused = all.filter((c) => !cols.some((x) => x.key === c.key))
  function add(c: Column) {
    setCols([...cols, c])
  }
  return (
    <Modal title="设置矩阵列" close={close} className="cols-modal">
      <p className="subtle">论文标题固定在左侧。移除列会保留已填写的内容。</p>
      <div className="col-list">
        {cols.map((c, i) => (
          <div key={c.key}>
            <span className="mr-auto">{c.label}</span>
            <Icon
              label={'左移 ' + c.label}
              disabled={!i}
              onClick={() => setCols(move(cols, i, -1))}
            >
              <ChevronLeft />
            </Icon>
            <Icon
              label={'右移 ' + c.label}
              disabled={i === cols.length - 1}
              onClick={() => setCols(move(cols, i, 1))}
            >
              <ChevronRight />
            </Icon>
            <Icon
              label={'移除 ' + c.label}
              onClick={() => setCols(cols.filter((x) => x.key !== c.key))}
            >
              <X />
            </Icon>
          </div>
        ))}
      </div>
      <div className="flex flex-wrap gap-2 my-4">
        {unused.map((c) => (
          <button key={c.key} className="btn small" onClick={() => add(c)}>
            <Plus />
            {c.label}
          </button>
        ))}
      </div>
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault()
          if (!label.trim() || all.some((c) => c.label === label.trim())) return
          const c = { key: 'extra-' + crypto.randomUUID(), label: label.trim() }
          add(c)
          setCustom([...custom, c])
          setLabel('')
        }}
      >
        <input
          className="input grow min-w-0"
          placeholder="自定义列名"
          maxLength={40}
          value={label}
          onChange={(e) => setLabel(e.target.value)}
        />
        <button
          className="btn"
          disabled={!label.trim() || all.some((c) => c.label === label.trim())}
        >
          添加列
        </button>
      </form>
      <footer>
        <button className="link mr-auto" onClick={() => setCols(defaultColumns)}>
          恢复默认列
        </button>
        <button
          className="btn primary"
          disabled={!cols.length}
          onClick={() => {
            setPrefs({ columns: cols, custom })
            close()
          }}
        >
          应用设置
        </button>
      </footer>
    </Modal>
  )
}
export function Matrix({ shared }: { shared: Shared }) {
  const { selected, open, patch, prefs, notify } = shared
  const cols = prefs.columns
  const [heat, setHeat] = useState(false)
  const [all, setAll] = useState(selected.length < 2)
  const { filtered, controls, q } = useFilters(heat && all ? shared.papers : selected, !heat)
  const { heading, sorted } = useSort(filtered)
  const [modal, setModal] = useState<'columns' | 'picker' | 'Markdown' | 'LaTeX' | null>(null)
  const [copied, setCopied] = useState('')
  const [customEdit, setCustomEdit] = useState('')
  const code = (kind: string) => (kind === 'LaTeX' ? latex(sorted, cols) : markdown(sorted, cols))
  async function copy(kind: 'LaTeX' | 'Markdown') {
    if (await copyText(code(kind))) {
      notify('已复制 ' + kind + ' 表格')
      setCopied(kind)
      setTimeout(() => setCopied(''), 1800)
    } else setModal(kind)
  }
  const valid = selected.length >= 2 && selected.length <= 12
  return (
    <div className="section-page matrix">
      <Head
        title="对比矩阵"
        desc={
          heat
            ? '按文献篇数统计方法与研究条件的共现'
            : '已选 ' + selected.length + ' 篇 · ' + cols.length + ' 个对比维度'
        }
      >
        {canCompare(selected) && <CompareButton selected={selected} />}
        <button className="btn" onClick={() => setHeat(!heat)}>
          {heat ? (
            <>
              <Table2 />
              对比表格
            </>
          ) : (
            <>
              <Grid2x2 />
              研究空白
            </>
          )}
        </button>
        {!heat && (
          <button className="btn" onClick={() => setModal('columns')}>
            <Columns3 />
            设置列
          </button>
        )}
        <button className="btn primary" onClick={() => setModal('picker')}>
          <ListChecks />
          选择文献
        </button>
      </Head>
      {heat ? (
        <>
          <div className="toolbar">
            {controls}
            <select
              value={all ? 'all' : 'selected'}
              aria-label="热力图范围"
              onChange={(e) => setAll(e.target.value === 'all')}
            >
              <option value="selected">已选文献 · {selected.length}</option>
              <option value="all">整个文献库 · {shared.papers.length}</option>
            </select>
          </div>
          <GapMatrix papers={filtered} shared={shared} />
        </>
      ) : valid ? (
        <>
          <div className="toolbar">
            {controls}
            <div className="actions">
              {(['Markdown', 'LaTeX'] as const).map((k) => (
                <div key={k} className="split-button">
                  <button className="btn" disabled={!sorted.length} onClick={() => copy(k)}>
                    {copied === k ? <Check /> : k === 'Markdown' ? <Clipboard /> : <FileCode2 />}
                    复制 {k}
                  </button>
                  <Icon label={'预览 ' + k} disabled={!sorted.length} onClick={() => setModal(k)}>
                    <ChevronDown />
                  </Icon>
                </div>
              ))}
            </div>
          </div>
          {sorted.length ? (
            <div className="table-shell matrix-table">
              <table>
                <thead>
                  <tr>
                    <th>{heading('title', '论文')}</th>
                    {cols.map((c) => (
                      <th key={c.key}>{heading(c.key, c.label)}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {sorted.map((p, index) => (
                    <tr key={p.id}>
                      <td>
                        <div className="row-num">{String(index + 1).padStart(2, '0')}</div>
                        <button onClick={() => open(p)}>
                          <Mark text={p.title} q={q} />
                        </button>
                        <small>{p.authors}</small>
                      </td>
                      {cols.map((c) => {
                        const id = p.id + c.key
                        const cell = value(p, c.key)
                        return (
                          <td key={c.key}>
                            {c.key.startsWith('extra-') ? (
                              id === customEdit ? (
                                <textarea
                                  autoFocus
                                  aria-label={c.label}
                                  value={cell}
                                  onBlur={() => setCustomEdit('')}
                                  onChange={(e) =>
                                    patch(p, { extra: { ...p.extra, [c.key]: e.target.value } })
                                  }
                                />
                              ) : (
                                <button className="extra-edit" onClick={() => setCustomEdit(id)}>
                                  <Mark text={cell || '点击填写…'} q={q} />
                                </button>
                              )
                            ) : (
                              <Mark text={cell || '—'} q={q} />
                            )}
                          </td>
                        )
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="empty">没有匹配的文献，请调整筛选条件。</div>
          )}
          <div className="table-foot">
            <span>当前显示 {sorted.length} 篇</span>
            <span>按当前顺序复制 · 点列名排序</span>
          </div>
        </>
      ) : (
        <div className="empty">
          <Table2 size={36} />
          请选择 2–12 篇文献进行对比。
          <button className="btn" onClick={() => setModal('picker')}>
            选择文献
          </button>
        </div>
      )}
      {modal === 'picker' && <Picker shared={shared} close={() => setModal(null)} min={2} />}
      {modal === 'columns' && <ColumnEditor shared={shared} close={() => setModal(null)} />}
      {(modal === 'Markdown' || modal === 'LaTeX') && (
        <Modal title={modal + ' 表格'} close={() => setModal(null)} className="code-modal">
          <textarea
            aria-label="表格代码"
            readOnly
            value={code(modal)}
            onFocus={(e) => e.target.select()}
          />
          <footer>
            <button
              className="btn"
              onClick={() =>
                download('PaperForge.' + (modal === 'Markdown' ? 'md' : 'tex'), code(modal))
              }
            >
              <Download />
              下载
            </button>
            <button className="btn primary" onClick={() => copy(modal)}>
              <Clipboard />
              复制代码
            </button>
          </footer>
        </Modal>
      )}
    </div>
  )
}
