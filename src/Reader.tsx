import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import {
  ArrowUpRight,
  BookOpen,
  BookOpenText,
  ChartNoAxesCombined,
  CircleHelp,
  CodeXml,
  Database,
  Download,
  Ellipsis,
  FilePenLine,
  FileText,
  Focus,
  Lightbulb,
  NotebookPen,
  Plus,
  Quote,
  ScanSearch,
  Shapes,
  Trash2,
  X,
} from 'lucide-react'
import {
  fields,
  colors,
  keys,
  makeBib,
  parseBib,
  withStatus,
  type Field,
  type Hit,
  type Paper,
} from './model'
import { download, exportNote } from './export'
import { RegionCard } from './RegionTools'
import { splitConcepts } from './graph'
import { AssistBar, Suggestion } from './AssistPanel'
import type { AssistConfig } from './assist'
import { ImportDialog, RecordView } from './ImportDialog'
import { getPDF } from './storage'
import { Icon, Modal, Stars, StatusControl, Mark, type Patch, type Notify } from './ui'
import { PdfView, type Nav } from './PdfView'
const symbols = {
  question: CircleHelp,
  method: Shapes,
  data: Database,
  metrics: ChartNoAxesCombined,
  innovation: Lightbulb,
  limits: ScanSearch,
  bibtex: CodeXml,
}

function AutoField({
  field,
  p,
  patch,
  hit,
}: {
  field: Field
  p: Paper
  patch: Patch
  hit: Hit | null
}) {
  const ref = useRef<HTMLTextAreaElement>(null)
  const [message, setMessage] = useState('')
  const active = hit?.field === field
  useLayoutEffect(() => {
    const el = ref.current!
    function resize() {
      el.style.height = 'auto'
      el.style.height = el.scrollHeight + 2 + 'px'
    }
    resize()
    const ob = new ResizeObserver(resize)
    ob.observe(el.parentElement!)
    return () => ob.disconnect()
  }, [p[field]])
  useEffect(() => {
    if (!active) return
    const timer = setTimeout(() => {
      const el = ref.current!
      el.focus({ preventScroll: true })
      const i = el.value.toLowerCase().indexOf(hit.word)
      if (i >= 0) el.setSelectionRange(i, i + hit.word.length)
      el.closest('.note-block')!.scrollIntoView({ block: 'center', behavior: 'smooth' })
    }, 120)
    return () => clearTimeout(timer)
  }, [hit])
  const Glyph = symbols[field]
  return (
    <div className={'note-block ' + field}>
      <label htmlFor={'note-' + field}>
        <Glyph size={17} strokeWidth={2} />
        {fields[field]}
      </label>
      <textarea
        rows={1}
        id={'note-' + field}
        spellCheck={false}
        placeholder={'填写' + fields[field] + '…'}
        ref={ref}
        value={p[field]}
        onChange={(e) => {
          setMessage('')
          patch(p, { [field]: e.target.value })
        }}
      />
      {p.draft && <Suggestion p={p} field={field} patch={patch} />}
      {field === 'bibtex' && (
        <div className="flex gap-3 flex-wrap mt-2">
          <button
            className="link"
            onClick={() => {
              try {
                patch(p, parseBib(p.bibtex))
                setMessage('题录已更新')
              } catch (err) {
                setMessage((err as Error).message)
              }
            }}
          >
            解析并更新题录
          </button>
          <button
            className="link"
            onClick={() => {
              patch(p, { bibtex: makeBib(p) })
              setMessage('已根据题录生成 BibTeX')
            }}
          >
            从题录生成
          </button>
          {message && <span className="subtle">{message}</span>}
        </div>
      )}
    </div>
  )
}

export function Metadata({ p, close, patch }: { p: Paper; close: () => void; patch: Patch }) {
  const [meta, setMeta] = useState({
    title: p.title,
    authors: p.authors,
    year: p.year,
    venue: p.venue,
    topics: (p.topics || []).join('、'),
    datasets: (p.datasets || []).join('、'),
    methods: (p.methods || []).join('、'),
    dimensions: (p.dimensions || []).join('、'),
    abstract: p.abstract || '',
    doi: p.doi || '',
    arxiv: p.arxiv || '',
  })
  return (
    <Modal title="编辑题录" close={close}>
      <form
        className="form paper-meta"
        onSubmit={(e) => {
          e.preventDefault()
          if (meta.title.trim()) {
            patch(p, {
              ...meta,
              topics: splitConcepts(meta.topics),
              datasets: splitConcepts(meta.datasets),
              methods: splitConcepts(meta.methods),
              dimensions: splitConcepts(meta.dimensions),
              title: meta.title.trim(),
              ...(p.bibtex === makeBib(p) ? { bibtex: makeBib({ ...p, ...meta }) } : {}),
            })
            close()
          }
        }}
      >
        {(
          [
            'title',
            'authors',
            'year',
            'venue',
            'topics',
            'datasets',
            'methods',
            'dimensions',
            'doi',
            'arxiv',
          ] as const
        ).map((k, i) => (
          <label key={k}>
            {
              [
                '论文标题',
                '作者',
                '年份',
                '出处',
                '研究主题（多个用顿号分隔）',
                '数据集名称（多个用顿号分隔）',
                '方法类别（多个用顿号分隔）',
                '评测维度（多个用顿号分隔）',
                'DOI',
                'arXiv 编号',
              ][i]
            }
            <input
              data-focus={i === 0 ? '' : undefined}
              required={i === 0}
              value={meta[k]}
              onChange={(e) => setMeta({ ...meta, [k]: e.target.value })}
            />
          </label>
        ))}
        <label>
          摘要
          <textarea
            aria-label="摘要"
            rows={4}
            value={meta.abstract}
            onChange={(e) => setMeta({ ...meta, abstract: e.target.value })}
          />
        </label>
        {p.sample && <span className="subtle">示例研究使用虚构作者与模拟数据，请勿正式引用。</span>}
        <footer>
          <button type="button" className="btn" onClick={close}>
            取消
          </button>
          <button className="btn primary" disabled={!meta.title.trim()}>
            保存题录
          </button>
        </footer>
      </form>
    </Modal>
  )
}
function Tags({ p, patch, q }: { p: Paper; patch: Patch; q: string }) {
  const [editing, setEditing] = useState(false)
  const [text, setText] = useState('')
  function add() {
    const tags = [
      ...new Set([
        ...p.tags,
        ...text
          .split(/[,，、]/)
          .map((s) => s.trim())
          .filter(Boolean),
      ]),
    ]
    if (tags.length !== p.tags.length) patch(p, { tags })
    setText('')
    setEditing(false)
  }
  return (
    <div className="tags flex items-center flex-wrap gap-2">
      {p.tags.map((tag, i) => (
        <span className={'tag t' + (i % 5)} key={tag}>
          <Mark text={tag} q={q} />
          <button
            aria-label={'移除标签 ' + tag}
            onClick={() => patch(p, { tags: p.tags.filter((t) => t !== tag) })}
          >
            <X size={11} />
          </button>
        </span>
      ))}
      {editing ? (
        <input
          autoFocus
          aria-label="自定义标签"
          placeholder="标签，回车添加"
          value={text}
          onChange={(e) => setText(e.target.value)}
          onBlur={add}
          onKeyDown={(e) => {
            if (!e.nativeEvent.isComposing && e.key === 'Enter') add()
            if (e.key === 'Escape') {
              setEditing(false)
              setText('')
            }
          }}
        />
      ) : (
        <Icon label="添加标签" className="add-tag" onClick={() => setEditing(true)}>
          <Plus />
        </Icon>
      )}
    </div>
  )
}
export function Reader({
  library,
  attach,
  config,
  p,
  patch,
  notify,
  hit,
  focus,
  backToSearch,
  toggleFocus,
  remove,
}: {
  p: Paper
  patch: Patch
  notify: Notify
  hit: Hit | null
  focus: boolean
  backToSearch?: () => void
  toggleFocus: () => void
  config: AssistConfig
  attach: (file: File) => Promise<void>
  library: Paper[]
  remove: () => void
}) {
  const [filter, filterBy] = useState('')
  const [tab, setTab] = useState<'notes' | 'clips'>('notes')
  const [mobile, setMobile] = useState(false)
  const [nav, setNav] = useState<Nav | null>(null)
  const [modal, setModal] = useState<'edit' | 'front' | 'bib' | null>(null)
  const [menu, setMenu] = useState(false)
  const scroll = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!hit) return
    if (hit.field === 'body' && hit.page && hit.matches) {
      setNav({ n: hit.page, at: Date.now(), matches: hit.matches })
      setMobile(false)
      return
    }
    setNav((previous) => (previous?.matches ? null : previous))
    setMobile(!!p.pages || !['abstract', 'doi', 'arxiv'].includes(hit.field))
    filterBy('')
    const clip = hit.field.startsWith('excerpt-')
    setTab(clip ? 'clips' : 'notes')
    if (clip) {
      const q = p.excerpts.find((e) => 'excerpt-' + e.id === hit.field)
      if (q) setNav({ n: q.page, at: Date.now(), excerpt: q.id })
    }
    const timer = setTimeout(() => {
      const el = scroll.current?.querySelector('mark')
      if (el) el.scrollIntoView({ block: 'center' })
      else if (!keys.includes(hit.field as Field)) scroll.current?.scrollTo(0, 0)
    }, 100)
    return () => clearTimeout(timer)
  }, [hit])
  function switchTo(t: 'notes' | 'clips') {
    setTab(t)
    setMenu(false)
    scroll.current?.scrollTo(0, 0)
  }
  const word = hit?.field === 'body' ? '' : hit?.word || ''
  return (
    <div className={'reader ' + (mobile && !focus ? 'mobile-notes' : 'mobile-pdf')}>
      <div className="mobile-tabs">
        <button className={!mobile ? 'chosen' : ''} onClick={() => setMobile(false)}>
          <BookOpen size={16} />
          论文原文
        </button>
        <button className={mobile ? 'chosen' : ''} onClick={() => setMobile(true)}>
          <NotebookPen size={16} />
          笔记与摘录
        </button>
      </div>
      {!p.pages ? (
        <RecordView p={p} word={word} edit={() => setModal('edit')} attach={attach} />
      ) : (
        <PdfView
          p={p}
          nav={nav}
          backToSearch={backToSearch}
          focus={focus}
          toggleFocus={toggleFocus}
          notify={notify}
          add={(e) => {
            patch(p, {
              excerpts: [e, ...p.excerpts],
              ...(p.status === '未读' ? withStatus('精读中') : {}),
            })
            filterBy('')
            switchTo('clips')
            if (e.region) {
              if (focus) toggleFocus()
              setMobile(true)
            }
            notify('已摘录到笔记 · p.' + e.page)
          }}
        />
      )}
      <aside className="notes" aria-label="精读笔记">
        <div className="note-tabs">
          <button className={tab === 'notes' ? 'chosen' : ''} onClick={() => switchTo('notes')}>
            <NotebookPen />
            精读笔记
          </button>
          <button className={tab === 'clips' ? 'chosen' : ''} onClick={() => switchTo('clips')}>
            <Quote />
            原文摘录 <span className="count">{p.excerpts.length}</span>
          </button>
          <Icon
            label="导出单篇 Markdown"
            className="ml-auto"
            onClick={() =>
              exportNote(p, false, library).catch(() => notify('导出失败，请检查可用内存。'))
            }
          >
            <Download />
          </Icon>
          <Icon label="更多论文操作" onClick={() => setMenu(!menu)}>
            <Ellipsis />
          </Icon>
          {menu && (
            <>
              <div className="dismiss" onClick={() => setMenu(false)} />
              <div className="pop note-menu" onClick={() => setMenu(false)}>
                <button onClick={() => setModal('edit')}>
                  <FilePenLine />
                  编辑题录
                </button>
                <button onClick={() => setModal('bib')}>
                  <BookOpenText />
                  补全题录
                </button>
                {p.excerpts.some((e) => e.region) && (
                  <button
                    onClick={() =>
                      exportNote(p, true, library).catch(() => notify('打包失败，请检查可用内存。'))
                    }
                  >
                    <Download />
                    笔记与图片 ZIP
                  </button>
                )}
                {p.pages > 0 && (
                  <>
                    <button onClick={() => setModal('front')}>
                      <BookOpenText />
                      首页提取文本
                    </button>
                    <button
                      onClick={() =>
                        getPDF(p.id).then((pdf) => download(p.title.slice(0, 100) + '.pdf', pdf))
                      }
                    >
                      <FileText />
                      下载原 PDF
                    </button>
                    <button
                      onClick={() => {
                        setMobile(false)
                        toggleFocus()
                      }}
                    >
                      <Focus />
                      专注阅读
                    </button>
                  </>
                )}
                <button className="danger" onClick={remove}>
                  <Trash2 />
                  删除文献
                </button>
              </div>
            </>
          )}
        </div>
        <div className="note-scroll" ref={scroll}>
          <div className="title-block">
            <button className="paper-title" title="编辑题录" onClick={() => setModal('edit')}>
              <Mark text={p.title} q={word} />
            </button>
            <div className="byline">
              <Mark
                text={[p.authors, p.year, p.sample ? p.venue.replace('PaperForge · ', '') : p.venue]
                  .filter(Boolean)
                  .join('  ·  ')}
                q={word}
              />
            </div>
            <div className="flex items-center gap-4 mt-4">
              <StatusControl status={p.status} onChange={(s) => patch(p, withStatus(s))} />
              <i className="sep" />
              <Stars rating={p.rating} rate={(rating) => patch(p, { rating })} />
            </div>
            <Tags p={p} patch={patch} q={word} />
            {p.pages > 0 && p.abstract && (
              <details className="reader-abstract" open={hit?.field === 'abstract'}>
                <summary>摘要</summary>
                <p>
                  <Mark text={p.abstract} q={word} />
                </p>
              </details>
            )}
            {hit &&
              ['topics', 'datasets', 'methods', 'dimensions', 'doi', 'arxiv', 'citekey'].includes(
                hit.field,
              ) && (
                <div className="search-meta">
                  <Mark text={hit.snippet} q={word} />
                </div>
              )}
            <AssistBar p={p} patch={patch} config={config} />
          </div>
          {tab === 'notes' ? (
            keys.map((k) => <AutoField key={k} field={k} p={p} patch={patch} hit={hit} />)
          ) : (
            <div className="quotes">
              {!p.excerpts.length && (
                <p className="subtle py-5">
                  在 PDF 中选中文字，点击「摘录到笔记」即可保留原文和页码。
                </p>
              )}
              {!!p.excerpts.length && (
                <div className="color-filter">
                  <button className={filter ? '' : 'on'} onClick={() => filterBy('')}>
                    全部
                  </button>
                  {colors.map((color, i) => (
                    <button
                      key={color}
                      aria-label={'筛选' + ['黄色', '绿色', '蓝色', '粉色'][i] + '摘录'}
                      aria-pressed={color === filter}
                      onClick={() => filterBy(filter === color ? '' : color)}
                    >
                      <i style={{ background: color }} />
                      {p.excerpts.filter((e) => e.color === color).length}
                    </button>
                  ))}
                </div>
              )}
              {!!filter && !p.excerpts.some((e) => e.color === filter) && (
                <p className="subtle">暂无该颜色的摘录</p>
              )}
              {p.excerpts
                .filter((e) => !filter || e.color === filter)
                .map((e) => (
                  <article key={e.id} style={{ borderLeftColor: e.color }}>
                    <div className="flex items-center justify-between">
                      <button
                        className="link"
                        onClick={() => {
                          setMobile(false)
                          setNav({ n: e.page, at: Date.now(), excerpt: e.id })
                        }}
                      >
                        p.{e.page} <ArrowUpRight size={14} />
                      </button>
                      <Icon
                        label="删除摘录"
                        onClick={() => {
                          if (confirm('从笔记中移除这条摘录和对应的高亮？'))
                            patch(p, { excerpts: p.excerpts.filter((item) => item.id !== e.id) })
                        }}
                      >
                        <Trash2 />
                      </Icon>
                    </div>
                    {e.region ? (
                      <RegionCard
                        e={e}
                        query={hit?.field === 'excerpt-' + e.id ? word : ''}
                        jump={() => {
                          setMobile(false)
                          setNav({ n: e.page, at: Date.now(), excerpt: e.id })
                        }}
                        update={(item) =>
                          patch(p, {
                            excerpts: p.excerpts.map((old) => (old.id === item.id ? item : old)),
                          })
                        }
                      />
                    ) : (
                      <p>
                        <Mark text={e.text} q={hit?.field === 'excerpt-' + e.id ? word : ''} />
                      </p>
                    )}
                  </article>
                ))}
            </div>
          )}
        </div>
      </aside>
      {modal === 'bib' && (
        <ImportDialog
          papers={[]}
          target={p}
          close={() => setModal(null)}
          commit={async ([c]) => {
            const { title, year, authors, venue, abstract, doi, arxiv, bibtex } = c
            patch(p, {
              title,
              year: year || p.year,
              authors: authors || p.authors,
              venue: venue || p.venue,
              abstract: abstract || p.abstract,
              doi: doi || p.doi,
              arxiv: arxiv || p.arxiv,
              bibtex,
              tags: [...new Set([...p.tags, ...c.tags])],
            })
            notify('已补全题录')
          }}
        />
      )}
      {modal === 'edit' && <Metadata p={p} patch={patch} close={() => setModal(null)} />}
      {modal === 'front' && (
        <Modal title="首页提取文本" close={() => setModal(null)}>
          <div className="front-text">{p.firstPage || '首页没有可提取的文本层。'}</div>
        </Modal>
      )}
    </div>
  )
}
