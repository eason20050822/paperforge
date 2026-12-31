import { useEffect, useMemo, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { version } from '../package.json'
import { flushSync } from 'react-dom'
import {
  ArrowDownToLine,
  ArrowUpFromLine,
  BookOpenText,
  PenLine,
  Check,
  ChevronRight,
  CircleAlert,
  CloudOff,
  Database,
  FileOutput,
  HardDrive,
  History,
  LibraryBig,
  LoaderCircle,
  Menu,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Search,
  Settings2,
  Network,
  BookPlus,
  FileText,
  Sun,
  Table2,
  X,
} from 'lucide-react'
import { SearchIndex, dateText, defaultColumns, sizeText, type Hit, type Paper } from './model'
import { readPaper } from './pdf'
import {
  backup,
  addCards,
  addExamples,
  importBackup,
  loadLibrary,
  loadWriting,
  saveWriting,
  removePaper,
  restore,
  saveEdit,
  savePaper,
  type Preferences,
} from './storage'
import { download } from './export'
import { ImportDialog, newCard } from './ImportDialog'
import { PaperGraph } from './PaperGraph'
import { AssistSettings } from './AssistPanel'
import { validConfig, disabledAssist, type AssistConfig } from './assist'
import { Reader } from './Reader'
import { SplitReader } from './SplitReader'
import { WritingDesk } from './WritingDesk'
import { WritingPrint } from './WritingPrint'
import { evidenceChanged, renameCitations, type Writing } from './writing'
import { Library, Matrix, type Shared } from './Collections'
import { PrintReport, Publish } from './Publish'
import { bodyIndex } from './bodyIndex'
import { missingExamples } from './demo'
import { GlobalSearch, IndexProgress, type SearchCursor } from './GlobalSearch'
import { Icon, Logo, Modal, PdfIcon, type Patch } from './ui'
import './style.css'
import './v2.css'
import notices from '../THIRD_PARTY_NOTICES.txt?raw'

const routes = [
  { id: 'library', name: '文献库', icon: LibraryBig },
  { id: 'reader', name: '精读工作台', icon: BookOpenText },
  { id: 'matrix', name: '对比矩阵', icon: Table2 },
  { id: 'graph', name: '关系图谱', icon: Network },
  { id: 'writing', name: '相关工作', icon: PenLine },
  { id: 'publish', name: '导出中心', icon: FileOutput },
]
const path = () => location.hash.replace(/^#\/?/, '').split('/')
function getStored<T>(key: string, initial: T): T {
  try {
    return JSON.parse(localStorage.getItem(key) || 'null') ?? initial
  } catch {
    return initial
  }
}
function App() {
  const [assist, setAssist] = useState<AssistConfig>(() => {
    const value = { ...disabledAssist, ...getStored('paperforge.assist', {}), token: '' }
    if (value.enabled !== true || !['llama', 'ollama', 'compatible'].includes(value.provider))
      return disabledAssist
    try {
      validConfig(value)
      return value
    } catch {
      return disabledAssist
    }
  })
  const [papers, setPapers] = useState<Paper[]>([])
  const [ready, setReady] = useState(false)
  const [printing, setPrinting] = useState(false)
  useEffect(() => {
    const before = () => flushSync(() => setPrinting(true))
    const after = () => setPrinting(false)
    window.addEventListener('beforeprint', before)
    window.addEventListener('afterprint', after)
    return () => {
      window.removeEventListener('beforeprint', before)
      window.removeEventListener('afterprint', after)
    }
  }, [])
  const [trouble, setTrouble] = useState('')
  const [writing, setWriting] = useState<Writing>()
  const [pathParts, setPathParts] = useState(path)
  const [history, setHistory] = useState<string[]>(() => getStored('recent', []))
  const [prefs, setSettings] = useState<Preferences>(() =>
    getStored('preferences', {
      theme: 'light',
      selection: ['trusted', 'domainkg', 'evalscope'],
      columns: defaultColumns,
      custom: [],
      plan: '',
    }),
  )
  const [nav, setNav] = useState(false)
  const [compact, setCompact] = useState(() => getStored('compact', false))
  const [focus, setFocus] = useState(false)
  const [drag, setDrag] = useState(false)
  const [modal, setModal] = useState<
    'search' | 'results' | 'settings' | 'delete' | 'import' | 'citations' | null
  >(null)
  const [deleting, setDeleting] = useState<Paper | null>(null)
  const [hit, setHit] = useState<(Hit & { cursor?: SearchCursor }) | null>(null)
  const [toast, setToast] = useState('')
  const [busy, setBusy] = useState('')
  const [pending, setPending] = useState(0)
  const [issues, setIssues] = useState<string[]>([])
  const [revision, setRevision] = useState(0)
  const timer = useRef<number>(0)
  const picker = useRef<HTMLInputElement>(null),
    json = useRef<HTMLInputElement>(null)
  const index = useRef(new SearchIndex())
  const [page, id, secondId, anchor] = pathParts
  const lookup = useMemo(() => new Map(papers.map((p) => [p.id, p])), [papers])
  const recent = Array.from(new Set([...history, ...lookup.keys()]))
    .map((k) => lookup.get(k))
    .filter((p): p is Paper => !!p)
  const current = lookup.get(id) || recent[0]
  const left = lookup.get(id),
    right = lookup.get(secondId)
  const route =
    page === 'split'
      ? left?.pages && right?.pages && left !== right
        ? 'split'
        : 'library'
      : page === 'graph' ||
          page === 'matrix' ||
          page === 'publish' ||
          page === 'writing' ||
          page === 'library'
        ? page
        : current
          ? 'reader'
          : 'library'
  const selected = prefs.selection.map((id) => lookup.get(id)).filter((p): p is Paper => !!p)
  useEffect(() => {
    if (ready) bodyIndex.sync(papers, current?.id)
  }, [ready, papers, current?.id])
  const dark = prefs.theme === 'dark'
  const totalSize = papers.reduce((s, p) => s + p.size, 0)
  const pictureBytes = useMemo(
    () =>
      papers.reduce(
        (sum, p) => sum + p.excerpts.reduce((n, e) => n + (e.region?.png.size || 0), 0),
        0,
      ),
    [papers],
  )
  function setPrefs(changes: Partial<Preferences>) {
    setSettings((old) => ({ ...old, ...changes }))
  }
  function notify(msg: string) {
    setToast(msg)
    clearTimeout(timer.current)
    timer.current = window.setTimeout(() => setToast(''), 2650)
  }
  async function refresh() {
    const all = await loadLibrary()
    setWriting(await loadWriting())
    index.current = new SearchIndex()
    all.forEach((p) => index.current.put(p))
    setPapers(all)
    setReady(true)
  }
  useEffect(() => {
    refresh().catch((e) =>
      setTrouble('本地库打开失败。请确认浏览器允许 IndexedDB 存储。' + e.message),
    )
    const routeChange = () => {
      setHit(null)
      setPathParts(path())
      setFocus(false)
      setNav(false)
      setModal(null)
    }
    window.addEventListener('hashchange', routeChange)
    return () => window.removeEventListener('hashchange', routeChange)
  }, [])
  useEffect(() => {
    if (ready && current && route === 'reader') {
      const recentIds = [current.id, ...history.filter((k) => k !== current.id)].slice(0, 20)
      setHistory(recentIds)
      localStorage.setItem('recent', JSON.stringify(recentIds))
    }
    document.title =
      (route === 'split'
        ? '双篇对照'
        : route === 'reader' && current
          ? current.title
          : routes.find((x) => x.id === route)?.name) + ' · PaperForge'
  }, [route, current?.id, ready, current?.title])
  useEffect(() => {
    document.documentElement.dataset.theme = prefs.theme
    localStorage.setItem('preferences', JSON.stringify(prefs))
  }, [prefs])
  useEffect(() => {
    localStorage.setItem('compact', JSON.stringify(compact))
  }, [compact])
  useEffect(() => {
    function shortcuts(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        if (!busy) {
          setModal('search')
          setNav(false)
        }
      } else if (e.key === 'Escape') setNav(false)
    }
    window.addEventListener('keydown', shortcuts)
    return () => window.removeEventListener('keydown', shortcuts)
  }, [busy])
  useEffect(() => {
    if (!pending && !trouble) return
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault()
      e.returnValue = true
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [pending, trouble])
  function review(p: Paper, next: Paper, rename?: { from: string; to: string }) {
    if (!writing) return
    let revised = rename ? renameCitations(writing, rename.from, rename.to) : writing
    if (revised.verified.includes(p.id) && evidenceChanged(p, next))
      revised = { ...revised, verified: revised.verified.filter((id) => id !== p.id) }
    if (revised !== writing)
      return { ...revised, updated: Math.max(Date.now(), writing.updated + 1) }
  }
  const patch: Patch = (p, changes, rename) => {
    const next = { ...p, ...changes, updated: Math.max(p.updated + 1, Date.now()) }
    const revised = review(p, next, rename)
    if (revised) setWriting(revised)
    index.current.put(next)
    setPapers((old) => old.map((x) => (x.id === p.id ? next : x)))
    setPending((x) => x + 1)
    saveEdit(next, revised)
      .catch(() => setTrouble('保存失败，请检查浏览器剩余空间并导出备份。'))
      .finally(() => setPending((x) => x - 1))
  }
  function changeDraft(next: Writing) {
    const edited = { ...next, updated: Math.max(Date.now(), next.updated + 1) }
    setWriting(edited)
    setPending((x) => x + 1)
    saveWriting(edited)
      .catch(() => setTrouble('写作稿保存失败，请先导出备份并检查浏览器剩余空间。'))
      .finally(() => setPending((x) => x - 1))
  }
  function go(to: string) {
    if (location.hash !== '#/' + to) window.history.pushState(null, '', '#/' + to)
    setPathParts(path())
    setHit(null)
    setFocus(false)
    setNav(false)
    setModal(null)
  }
  function open(p: Paper) {
    go('reader/' + p.id)
  }
  function remove(p: Paper) {
    setDeleting(p)
    setModal('delete')
  }
  async function confirmDelete() {
    if (!deleting) return
    const id = deleting.id
    try {
      const detached = papers
        .filter((other) => other.id !== id && other.edges?.some((e) => e.target === id))
        .map((other) => ({
          ...other,
          updated: Date.now(),
          edges: other.edges!.filter((e) => e.target !== id),
        }))
      await removePaper(id, detached)
      index.current.delete(id)
      detached.forEach((p) => index.current.put(p))
      setPapers((ps) =>
        ps.filter((p) => p.id !== id).map((o) => detached.find((v) => v.id === o.id) || o),
      )
      setPrefs({ selection: prefs.selection.filter((x) => x !== id) })
      if (writing && (writing.selected.includes(id) || writing.verified.includes(id)))
        changeDraft({
          ...writing,
          selected: writing.selected.filter((k) => k !== id),
          verified: writing.verified.filter((k) => k !== id),
        })
      if (route === 'reader' && id === current?.id) go('library')
      setModal(null)
      notify('已从本地文献库删除')
    } catch {
      notify('删除失败')
    }
  }
  async function attachPDF(p: Paper, file: File) {
    setBusy('正在关联 PDF…')
    try {
      const { pages, firstPage, size } = await readPaper(file)
      const next = {
        ...p,
        pages,
        firstPage,
        size,
        pdfKey: crypto.randomUUID(),
        updated: Math.max(p.updated + 1, Date.now()),
      }
      const revised = review(p, next)
      await savePaper(next, file, revised)
      if (revised) setWriting(revised)
      index.current.put(next)
      setPapers((old) => old.map((x) => (x.id === p.id ? next : x)))
      notify('PDF 已关联，保留原题录与笔记')
    } finally {
      setBusy('')
    }
  }
  async function addFiles(files: File[]) {
    if (!files.length || busy) return
    const done: Paper[] = [],
      errors: string[] = []
    const batchTime = Date.now()
    setModal(null)
    for (const [i, file] of files.entries()) {
      if (!/\.pdf$/i.test(file.name)) {
        errors.push(file.name + ' · 请选择 PDF 文件')
        continue
      }
      setBusy('正在导入 ' + (i + 1) + ' / ' + files.length + ' · ' + file.name)
      try {
        const p = await readPaper(file)
        // Keep the order chosen by the user, including after reloading or restoring.
        p.added = batchTime - i
        await savePaper(p, file)
        done.push(p)
        index.current.put(p)
      } catch (e) {
        const name = (e as Error).name
        errors.push(
          file.name +
            ' · ' +
            (name === 'PasswordException'
              ? '请先解除 PDF 密码保护'
              : name === 'QuotaExceededError'
                ? '本地存储空间不足'
                : 'PDF 损坏或无法读取'),
        )
      }
    }
    setBusy('')
    if (done.length) {
      setPapers((old) => [...done, ...old])
      if (done.length > 1) {
        setPrefs({ selection: done.map((p) => p.id) })
        go('library')
      } else open(done[0])
      notify('已导入 ' + done.length + ' 篇文献')
    }
    if (errors.length) {
      setIssues(errors)
      setModal('import')
    }
  }
  async function restoreExamples() {
    setModal(null)
    setBusy('正在准备教学示例…')
    try {
      const n = await addExamples(papers)
      await refresh()
      go('library')
      notify('已添加 ' + n + ' 篇 v3 教学示例')
    } catch {
      notify('示例未能添加，请检查浏览器剩余空间。')
    } finally {
      setBusy('')
    }
  }
  async function saveBackup() {
    setModal(null)
    setBusy('正在整理本地备份…')
    try {
      download('PaperForge-' + dateText(Date.now()) + '.json', await backup(papers, prefs, writing))
      notify('整库备份已生成')
    } catch {
      notify('备份失败，请检查存储空间')
    } finally {
      setBusy('')
    }
  }
  async function loadBackup(file: File) {
    setModal(null)
    setBusy('正在校验备份…')
    try {
      const { entries, preferences, positions, writing: incoming } = await importBackup(file)
      const same = entries.filter((x) => lookup.has(x.p.id)).length
      if (
        (same || (incoming && writing)) &&
        !confirm(
          '备份包含 ' +
            entries.length +
            ' 篇文献，恢复会覆盖 ' +
            same +
            ' 篇相同 ID 的记录和当前设置。' +
            (incoming && writing ? '当前相关工作草稿也将被备份中的草稿替换。' : '') +
            '其他文献将保留。继续恢复？',
        )
      )
        return
      const restoredIds = new Set(entries.map(({ p }) => p.id))
      const retained =
        writing && !incoming && same
          ? {
              ...writing,
              verified: writing.verified.filter((id) => !restoredIds.has(id)),
              updated: Date.now(),
            }
          : undefined
      await restore(entries, positions, incoming || retained)
      setSettings(preferences)
      await refresh()
      setRevision((x) => x + 1)
      go('library')
      setTrouble('')
      notify('已恢复 ' + entries.length + ' 篇文献')
    } catch {
      setIssues(['无法恢复此备份。请检查文件格式、PDF 数据及浏览器剩余空间。'])
      setModal('import')
    } finally {
      setBusy('')
    }
  }
  if (!ready)
    return (
      <div className="startup">
        <Logo />
        <p>{trouble || '正在打开本地文献库…'}</p>
      </div>
    )
  const shared: Shared = { papers, selected, prefs, setPrefs, open, patch, notify }
  const close = () => setModal(null)
  const chooseFiles = () => picker.current?.click()
  const pageTitle = route === 'split' ? '双篇对照' : routes.find((r) => r.id === route)!.name
  return (
    <>
      <div
        className={
          'app ' +
          (nav ? 'nav-open ' : '') +
          (compact ? 'compact ' : '') +
          (focus ? 'focused' : '') +
          (route === 'split' ? ' split-mode' : '')
        }
        onDragOver={(e) => {
          if (e.dataTransfer.types.includes('Files')) {
            e.preventDefault()
            setDrag(true)
          }
        }}
        onDragLeave={(e) => {
          if (!e.relatedTarget) setDrag(false)
        }}
        onDrop={(e) => {
          e.preventDefault()
          setDrag(false)
          void addFiles(Array.from(e.dataTransfer.files))
        }}
      >
        <input
          ref={picker}
          type="file"
          hidden
          multiple
          accept=".pdf,application/pdf"
          aria-label="选择 PDF 文件"
          onChange={(e) => {
            void addFiles(Array.from(e.target.files || []))
            e.target.value = ''
          }}
        />
        <input
          ref={json}
          type="file"
          hidden
          accept=".json,application/json"
          aria-label="选择 JSON 备份"
          onChange={(e) => {
            const f = e.target.files?.[0]
            if (f) void loadBackup(f)
            e.target.value = ''
          }}
        />
        {nav && <div className="nav-dim" onClick={() => setNav(false)} />}
        <aside className="rail">
          <div className="brand-row">
            <Logo />
            <Icon label="收起侧栏" className="collapse-nav" onClick={() => setCompact(true)}>
              <PanelLeftClose />
            </Icon>
            <Icon label="关闭导航" className="mobile-icon" onClick={() => setNav(false)}>
              <X />
            </Icon>
          </div>
          <nav>
            {routes.map(({ id, name, icon: Glyph }) => (
              <button
                key={id}
                className={route === id || (route === 'split' && id === 'library') ? 'active' : ''}
                onClick={() => go(id === 'reader' && current ? 'reader/' + current.id : id)}
              >
                <Glyph />
                {name}
                {id === 'library' && <span>{papers.length}</span>}
              </button>
            ))}
          </nav>
          <div className="recent-title">
            <span>最近阅读</span>
            <Icon label="查看全部文献" onClick={() => go('library')}>
              <ChevronRight />
            </Icon>
          </div>
          <div className="recent-list">
            {recent.slice(0, 8).map((p) => (
              <button
                className={
                  'recent ' + (route === 'reader' && p.id === current?.id ? 'current' : '')
                }
                key={p.id}
                title={p.title}
                onClick={() => open(p)}
              >
                {p.pages ? <PdfIcon /> : <FileText className="record-icon" size={21} />}
                <span>
                  <b>{p.title}</b>
                  <small>
                    {p.authors.split(',')[0] || '作者待补充'}
                    {p.authors.includes(',') ? ' et al.' : ''}
                    {p.year ? ' · ' + p.year : ''}
                  </small>
                </span>
              </button>
            ))}
          </div>
          <IndexProgress compact />
          <button className="storage-btn" onClick={() => setModal('settings')}>
            <Database size={18} />
            <span>
              数据与备份<small>本地附件 · {sizeText(totalSize + pictureBytes)}</small>
            </span>
            <ChevronRight className="ml-auto" size={15} />
          </button>
        </aside>
        <div className="workspace">
          <header className="topbar">
            <Icon label="打开导航" className="mobile-icon" onClick={() => setNav(true)}>
              <Menu />
            </Icon>
            {compact && (
              <Icon label="展开侧栏" className="expand" onClick={() => setCompact(false)}>
                <PanelLeftOpen />
              </Icon>
            )}
            <span className="mobile-name">{pageTitle}</span>
            <button className="global" aria-label="全局搜索" onClick={() => setModal('search')}>
              <Search size={17} />
              <span>搜索文献、笔记或 PDF 正文</span>
              <kbd>Ctrl K</kbd>
            </button>
            <div className="top-actions">
              <span className={'saved ' + (trouble ? 'danger' : '')}>
                {trouble ? (
                  <CircleAlert />
                ) : pending ? (
                  <LoaderCircle className="spin" />
                ) : (
                  <Check />
                )}
                {trouble ? '保存失败' : pending ? '保存中' : '已保存到本地'}
              </span>
              <Icon
                label={dark ? '切换亮色模式' : '切换暗色模式'}
                onClick={() => setPrefs({ theme: dark ? 'light' : 'dark' })}
              >
                {dark ? <Sun /> : <Moon />}
              </Icon>
              <Icon label="设置与备份" className="settings" onClick={() => setModal('settings')}>
                <Settings2 />
              </Icon>
              <i className="sep" />
              <button
                aria-label="导入题录"
                title="导入 BibTeX、DOI 或 arXiv"
                className="btn add-citation"
                onClick={() => setModal('citations')}
              >
                <BookPlus />
                <span>导入题录</span>
              </button>
              <button className="btn primary import" onClick={chooseFiles}>
                <Plus />
                导入 PDF
              </button>
            </div>
          </header>
          {trouble && <div className="warning">{trouble}</div>}
          <main inert={!!busy}>
            {route === 'reader' && current ? (
              <Reader
                library={papers}
                attach={(file) => attachPDF(current, file)}
                config={assist}
                key={current.id + revision}
                p={current}
                hit={hit?.id === current.id ? hit : null}
                backToSearch={hit?.cursor ? () => setModal('results') : undefined}
                patch={patch}
                notify={notify}
                focus={focus}
                toggleFocus={() => setFocus(!focus)}
                remove={() => remove(current)}
              />
            ) : route === 'split' && left && right ? (
              <SplitReader
                key={left.id + ':' + right.id + ':' + revision}
                shared={shared}
                left={left}
                right={right}
                anchor={anchor}
                query={hit?.word}
              />
            ) : route === 'graph' ? (
              <PaperGraph shared={shared} initialId={id} />
            ) : route === 'matrix' ? (
              <Matrix shared={shared} />
            ) : route === 'writing' ? (
              <WritingDesk
                key={revision}
                shared={shared}
                saved={writing}
                save={changeDraft}
                locate={(p, e) => {
                  open(p)
                  setHit({
                    id: p.id,
                    field: 'excerpt-' + e.id,
                    label: '原文摘录',
                    word: e.text.slice(0, 22),
                    snippet: e.text,
                  })
                }}
              />
            ) : route === 'publish' ? (
              <Publish shared={shared} />
            ) : (
              <Library shared={shared} chooseFiles={chooseFiles} remove={remove} />
            )}
          </main>
        </div>
        {modal === 'citations' && (
          <ImportDialog
            papers={papers}
            close={close}
            commit={async (rows) => {
              const stamp = Date.now()
              const cards = rows.map((c, i) => newCard(c, stamp - i))
              await addCards(cards)
              for (const p of cards) index.current.put(p)
              setPapers((old) => [...cards, ...old])
              if (cards.length === 1) open(cards[0])
              else {
                setPrefs({ selection: cards.map((p) => p.id) })
                go('library')
              }
              notify('已导入 ' + cards.length + ' 篇题录')
            }}
          />
        )}
        {(modal === 'search' || modal === 'results') && (
          <GlobalSearch
            resume={modal === 'results' ? hit?.cursor : undefined}
            previous={hit?.cursor}
            shared={shared}
            index={index.current}
            close={close}
            jump={(h, cursor) => {
              go(
                h.field.startsWith('pair-')
                  ? 'split/' + h.id + '/' + h.field.slice(5)
                  : 'reader/' + h.id,
              )
              setHit({ ...h, cursor })
            }}
          />
        )}
        {modal === 'settings' && (
          <Modal title="设置与备份" className="preferences" close={close}>
            <div className="settings-body">
              <div className="storage-info">
                <HardDrive />
                <div>
                  <h3>本地文献库</h3>
                  <p>
                    {papers.length} 篇文献 · PDF {sizeText(totalSize)}
                    {pictureBytes > 0 ? ' · 截图 ' + sizeText(pictureBytes) : ''}
                  </p>
                </div>
              </div>
              <p>
                PDF
                和笔记只保存在当前浏览器。切换设备、浏览器或打开方式前，请先下载整库备份。清除站点数据会移除本地文献。
              </p>
              <div className="actions">
                <button className="btn primary" onClick={saveBackup}>
                  <ArrowDownToLine />
                  导出整库 JSON
                </button>
                <button className="btn" onClick={() => json.current?.click()}>
                  <ArrowUpFromLine />
                  导入备份
                </button>
              </div>
              <hr />
              <h3>
                <Search size={17} />
                正文检索
              </h3>
              <IndexProgress settings />
              <p>仅在本机索引 PDF 文本层。扫描图像需先做 OCR。重建不会更改笔记和原件。</p>
              <hr />
              <AssistSettings
                config={assist}
                apply={(value) => {
                  const { token, ...publicConfig } = value
                  localStorage.setItem('paperforge.assist', JSON.stringify(publicConfig))
                  setAssist({ ...publicConfig, token })
                  close()
                  notify('已保存模型设置')
                }}
              />
              <hr />
              <h3>
                <History size={17} />
                阅读记录
              </h3>
              <p>
                备份含 PDF、精读卡片、图文摘录、对照记录、矩阵设置与写作稿。导入时会合并文献，ID
                相同的记录在确认后覆盖。
              </p>
              <h3>
                <CloudOff size={17} />
                离线阅读
                <small className="ml-auto subtle">PaperForge Pro v{version}</small>
              </h3>
              <p>
                离线阅读、图谱和导出无需接入模型。示例研究使用虚构题录和模拟数据，不能作为正式参考文献。
              </p>
              {missingExamples(papers).length > 0 && (
                <p>
                  <button className="link" onClick={restoreExamples}>
                    补入 v3 教学示例（{missingExamples(papers).length} 篇）
                  </button>
                  　保留当前版本及其笔记。
                </p>
              )}
              <button
                className="link"
                onClick={() =>
                  download('PaperForge-licenses.txt', new Blob([notices], { type: 'text/plain' }))
                }
              >
                开源许可与第三方声明
              </button>
            </div>
          </Modal>
        )}
        {modal === 'delete' && deleting && (
          <Modal title="删除这篇文献？" close={close}>
            <p className="my-4 break-words">{deleting.title}</p>
            <p className="subtle">PDF、精读笔记和摘录将从本地一并删除。</p>
            <footer>
              <button className="btn" onClick={close}>
                取消
              </button>
              <button className="btn destructive" onClick={confirmDelete}>
                确认删除
              </button>
            </footer>
          </Modal>
        )}
        {modal === 'import' && (
          <Modal title="导入未完成" close={close}>
            {issues.map((msg, i) => (
              <p key={i} className="my-4">
                {msg}
              </p>
            ))}
            <footer>
              <button className="btn" onClick={close}>
                关闭提示
              </button>
            </footer>
          </Modal>
        )}
        {drag && (
          <div className="dropzone">
            <ArrowDownToLine size={32} />
            松开以导入本地 PDF
          </div>
        )}
        {busy && (
          <div className="busy">
            <LoaderCircle className="spin" />
            {busy}
          </div>
        )}
        {toast && (
          <div role="status" className="toast">
            {toast}
          </div>
        )}
      </div>
      {printing && route === 'writing' ? (
        <WritingPrint writing={writing} papers={papers} selected={selected} />
      ) : (
        (printing || route === 'publish') && (
          <PrintReport
            ps={
              route === 'split' && left && right
                ? [left, right]
                : route === 'reader' && current
                  ? [current]
                  : selected
            }
            cols={prefs.columns}
          />
        )
      )}
    </>
  )
}

createRoot(document.getElementById('root')!).render(<App />)
if (import.meta.env.PROD && location.protocol !== 'file:' && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(() => {}))
}
