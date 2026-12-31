import { useState } from 'react'
import {
  ArrowUpRight,
  BookOpen,
  Check,
  ChevronDown,
  ChevronRight,
  CircleCheck,
  FilePlus2,
  Hash,
  ListChecks,
  Quote,
  Search,
  Undo2,
} from 'lucide-react'
import {
  publicationFields,
  publicationTypes,
  type Publication,
  type Paper,
  type Excerpt,
} from './model'
import { Icon, Modal, type Patch } from './ui'
import { RegionImage } from './RegionTools'
import { groupsOf, evidenceText, type Writing, type Analysis } from './writing'
import { validKey, reference, type Catalog, type Reference } from './references'
import { excerptText } from './region'
import { Metadata } from './Reader'

export type Filter = '全部' | '已核对' | '未引用' | '待核对'
export type EvidenceProps = {
  w: Writing
  analysis: Analysis
  library: Catalog
  papers: Paper[]
  form: Filter
  changeForm: (f: Filter) => void
  pick: () => void
  insert: (v: string) => void
  open: (p: Paper) => void
  locate: (p: Paper, e: Excerpt) => void
  verify: (id: string, checked: boolean) => void
  edit: (r: Reference) => void
  selected: string
  select: (id: string) => void
}
export function Evidence(props: EvidenceProps) {
  const {
    w,
    analysis,
    library,
    papers,
    pick,
    insert,
    open,
    locate,
    verify,
    edit,
    form,
    changeForm,
    selected,
    select,
  } = props
  const [query, search] = useState('')
  const verified = new Set(w.verified),
    unused = new Set(analysis.unused)
  const counts = {
    全部: papers.length,
    已核对: papers.filter((p) => verified.has(p.id)).length,
    未引用: unused.size,
    待核对: papers.filter((p) => !verified.has(p.id)).length,
  }
  const visible = papers.filter((p) => {
    const r = library.ids.get(p.id)!
    if (
      query.trim() &&
      ![r.title, p.authors, r.key, p.year, ...p.tags, ...(p.topics || [])]
        .join(' ')
        .toLowerCase()
        .includes(query.trim().toLowerCase())
    )
      return false
    if (form === '已核对') return verified.has(p.id)
    if (form === '未引用') return unused.has(p.id)
    if (form === '待核对') return !verified.has(p.id)
    return true
  })
  const groups = groupsOf(visible)
  return (
    <aside className="desk-evidence">
      <header className="desk-toolbar">
        <b>文献证据</b>
        <span>{papers.length} 篇</span>
        <button className="link ml-auto" onClick={pick}>
          <ListChecks size={15} />
          选择文献
        </button>
      </header>
      <div className="evidence-filters">
        <label>
          <Search size={14} />
          <input
            type="search"
            placeholder="题名、主题或引用键"
            aria-label="查找证据"
            value={query}
            onChange={(e) => search(e.target.value)}
          />
        </label>
        <div>
          {(Object.keys(counts) as Filter[])
            .filter((f) => f !== '待核对' || counts[f] || form === f)
            .map((f) => (
              <button key={f} aria-pressed={form === f} onClick={() => changeForm(f)}>
                {f} {counts[f]}
              </button>
            ))}
        </div>
      </div>
      <div className="evidence-scroll">
        {!visible.length && (
          <div className="writing-hint">
            {papers.length ? '没有符合条件的文献。' : '还未选择写作所用的文献。'}
            <button
              className="link"
              onClick={() => {
                if (!papers.length) pick()
                else {
                  search('')
                  changeForm('全部')
                }
              }}
            >
              {papers.length ? '显示全部' : '选择文献'}
            </button>
          </div>
        )}
        {[...groups].map(([name, items]) => (
          <section key={name}>
            <h3>
              {name}
              <span>{items.length}</span>
            </h3>
            {items.map((p) => {
              const ref = library.ids.get(p.id)!
              const ok = verified.has(p.id)
              const repeated = analysis.repeated.has(ref.key),
                disabled = !ok || repeated
              const expanded = selected === p.id
              const limit = p.limits
              const insertLabel = disabled
                ? repeated
                  ? '请先修正重复引用键'
                  : '核对后即可插入'
                : '插入到当前小节'
              const first = ref.authors[0]?.family || p.authors
              return (
                <article
                  className={'evidence-card' + (expanded ? ' expanded' : '')}
                  key={p.id}
                  data-source={p.id}
                >
                  <button
                    className="open-evidence"
                    aria-expanded={expanded}
                    onClick={() => select(expanded ? '' : p.id)}
                  >
                    <div>
                      <span>
                        {first}
                        {ref.authors.length > 1 ? ' 等' : ''} {ref.year}
                      </span>
                      {p.sample && <small>示例</small>}
                      {unused.has(p.id) && <small className="unused">未引用</small>}
                      {ok ? (
                        <CircleCheck size={14} className="verified" aria-label="已核对" />
                      ) : (
                        <small>待核对</small>
                      )}
                    </div>
                    <strong>
                      {p.title}
                      {expanded ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                    </strong>
                  </button>
                  <div className="evidence-key">
                    <button
                      className={repeated ? 'conflict' : ''}
                      title="编辑引用键与出版信息"
                      aria-label={'编辑引用键 ' + ref.key}
                      onClick={() => edit(ref)}
                    >
                      <Hash size={12} />
                      {ref.key}
                    </button>
                    <Icon label={'精读 ' + p.title} onClick={() => open(p)}>
                      <BookOpen />
                    </Icon>
                    <button
                      className="cite-btn"
                      aria-label={'插入引用 ' + ref.key}
                      title={insertLabel}
                      disabled={disabled}
                      onClick={() => insert(evidenceText(ref))}
                    >
                      <Quote size={12} />
                      引用
                    </button>
                  </div>
                  {repeated && (
                    <button className="conflict" onClick={() => edit(ref)}>
                      引用键重复 · 点击修改
                    </button>
                  )}
                  {expanded && (
                    <div className="evidence-detail">
                      {!ok && (
                        <p className="verify-tip">请先对照原文核实摘录与笔记，再插入正文。</p>
                      )}
                      {p.excerpts.map((e) => (
                        <div
                          className="excerpt-snippet"
                          key={e.id}
                          style={{ borderLeftColor: e.color }}
                        >
                          <div>
                            <button
                              type="button"
                              className="page-link"
                              aria-label={'查看原页 p.' + e.page}
                              onClick={() => locate(p, e)}
                            >
                              p.{e.page}
                              <ArrowUpRight size={12} />
                            </button>
                            <Icon
                              label={'插入摘录 p.' + e.page}
                              title={insertLabel}
                              disabled={disabled}
                              onClick={() => insert(evidenceText(ref, e))}
                            >
                              <FilePlus2 />
                            </Icon>
                          </div>
                          {e.region && (
                            <button className="evidence-region" onClick={() => locate(p, e)}>
                              <RegionImage region={e.region} alt={e.text || e.region.kind} />
                            </button>
                          )}
                          <p>{excerptText(e)}</p>
                        </div>
                      ))}
                      {(
                        [
                          ['limits', '核心局限', limit],
                          ['method', '核心方法', p.method],
                        ] as const
                      ).map(
                        ([k, label, content]) =>
                          content && (
                            <div className="excerpt-snippet field-snippet" key={k}>
                              <div>
                                <b>{label}</b>
                                <Icon
                                  label={'插入' + label}
                                  title={insertLabel}
                                  disabled={disabled}
                                  onClick={() => insert(evidenceText(ref, k))}
                                >
                                  <FilePlus2 />
                                </Icon>
                              </div>
                              <p>{content}</p>
                            </div>
                          ),
                      )}
                      {!p.excerpts.length && !limit && !p.method && (
                        <p className="verify-tip">暂无笔记，可打开精读台补充原文与局限。</p>
                      )}
                      <div className="verify-actions">
                        <button
                          className={ok ? 'subtle' : 'link'}
                          onClick={() => verify(p.id, !ok)}
                        >
                          {ok ? (
                            <>
                              <Undo2 size={12} />
                              撤销核对
                            </>
                          ) : (
                            <>
                              <Check size={13} />
                              标记已核对
                            </>
                          )}
                        </button>
                        <button className="subtle" onClick={() => open(p)}>
                          回到原文
                          <ArrowUpRight size={12} />
                        </button>
                      </div>
                    </div>
                  )}
                </article>
              )
            })}
          </section>
        ))}
      </div>
    </aside>
  )
}

export function KeyDialog({
  item,
  library,
  patch,
  close,
  usage,
}: {
  item: Reference
  library: Catalog
  patch: Patch
  close: () => void
  usage: number
}) {
  const [sync, setSync] = useState(true)
  const [key, change] = useState(item.key)
  const [meta, edit] = useState(false)
  const [pub, setPub] = useState<Publication>(item.p.publication || {})
  const [expanded, setExpanded] = useState(!!item.p.publication)
  const original = reference({ ...item.p, citekey: undefined, publication: undefined })
  const raw = original.key
  const base: Record<string, string> = {
    ...original.fields,
    pages: original.pages,
    number: original.issue,
    publisher: original.publisher,
    address: original.address,
    url: original.url,
  }
  const value = key.trim() || raw
  const updating = usage > 0 && value !== item.key
  const duplicate = (library.keys.get(item.key)?.length || 0) > 1
  const taken = library.keys.get(value)?.some((r) => r.p.id !== item.p.id)
  const error = taken
    ? '此键已有其他文献使用。'
    : !validKey(value)
      ? '可使用中英文字母、数字和 . _ : + / -，最多 180 个字符。'
      : ''
  if (meta) return <Metadata p={item.p} close={close} patch={patch} />
  return (
    <Modal title="编辑引用键" close={close}>
      <form
        className="form key-edit"
        onSubmit={(e) => {
          e.preventDefault()
          if (!error) {
            const trimmed = Object.entries(pub)
              .map(([k, v]) => [k, v.trim()])
              .filter(([, v]) => v)
            patch(
              item.p,
              {
                citekey: value === raw ? undefined : value,
                publication: trimmed.length
                  ? (Object.fromEntries(trimmed) as Publication)
                  : undefined,
              },
              updating && sync && !duplicate ? { from: item.key, to: value } : undefined,
            )
            close()
          }
        }}
      >
        <p>{item.p.title}</p>
        <label>
          引用键
          <input
            data-focus
            value={key}
            placeholder={raw}
            onChange={(e) => change(e.target.value)}
            maxLength={180}
          />
        </label>
        {error ? (
          <p className="conflict">{error}</p>
        ) : (
          <p className="subtle">
            用于写作台和导出的 BibTeX，保留原始题录。{duplicate && '旧键对应多篇文献，请逐条核对。'}
          </p>
        )}
        {updating && !error && !duplicate && (
          <label className="rename-citations">
            <input type="checkbox" checked={sync} onChange={(e) => setSync(e.target.checked)} />
            同步更新正文中的 {usage} 处引用
          </label>
        )}
        <details
          className="publication"
          open={expanded}
          onToggle={(e) => setExpanded(e.currentTarget.open)}
        >
          <summary>出版类型与卷期页码</summary>
          <div>
            <label>
              文献类型
              <select
                value={pub.type || ''}
                onChange={(e) => setPub({ ...pub, type: e.target.value as Publication['type'] })}
              >
                <option value="">
                  原题录 ·{' '}
                  {Object.hasOwn(publicationTypes, original.type)
                    ? publicationTypes[original.type as keyof typeof publicationTypes]
                    : original.type}
                </option>
                {Object.entries(publicationTypes).map(([value, name]) => (
                  <option key={value} value={value}>
                    {name}
                  </option>
                ))}
              </select>
            </label>
            {(Object.keys(publicationFields) as (keyof typeof publicationFields)[]).map((name) => (
              <label key={name}>
                {publicationFields[name]}
                <input
                  value={pub[name] || ''}
                  onChange={(e) => setPub({ ...pub, [name]: e.target.value })}
                  placeholder={
                    base[name] ||
                    (name === 'urldate' ? 'YYYY-MM-DD' : name === 'pages' ? '15-27' : '')
                  }
                />
              </label>
            ))}
          </div>
          <p>留空沿用原题录。校正出版信息后，需重新核对证据。</p>
        </details>
        <footer>
          <button type="button" className="link mr-auto" onClick={() => edit(true)}>
            编辑题录
          </button>
          <button type="button" className="btn" onClick={() => change(raw)}>
            使用原键
          </button>
          <button className="btn primary" disabled={!!error}>
            {expanded ? '保存引文信息' : '保存引用键'}
          </button>
        </footer>
      </form>
    </Modal>
  )
}
