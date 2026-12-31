import { useMemo, useRef, useState } from 'react'
import {
  ArrowDown,
  ArrowUp,
  BookCheck,
  BookMarked,
  CheckCircle2,
  CircleAlert,
  ClipboardList,
  Download,
  FileArchive,
  FileText,
  Layers,
  PenLine,
  Printer,
  Plus,
  Trash2,
} from 'lucide-react'
import { type Shared, Picker } from './Collections'
import { move, type Paper, type Excerpt } from './model'
import { catalog, styles, type Style, type Reference } from './references'
import {
  startWriting,
  analyze,
  insertAt,
  groupsOf,
  newSection,
  type Located,
  type Section,
  type Writing,
} from './writing'
import { relatedMarkdown, relatedLatex, bibliography, projectZip } from './writingExport'
import { download } from './export'
import { Icon, Modal } from './ui'
import { Evidence, KeyDialog, type Filter } from './Evidence'
import { WritingPreview, MarkedBody, Diagnostics, characters, type View } from './WritingPreview'
import './writing.css'

type DeskProps = {
  shared: Shared
  saved?: Writing
  save: (next: Writing) => void
  locate: (p: Paper, e: Excerpt) => void
}
type Panel = 'evidence' | 'editor' | 'preview'
export function WritingDesk({ shared, saved, save, locate }: DeskProps) {
  const { papers, open, patch, notify } = shared
  const [initial] = useState(() => startWriting(papers, shared.selected))
  const w = saved || initial
  const library = useMemo(() => catalog(papers), [papers])
  const selected = w.selected.map((id) => library.ids.get(id)?.p).filter((p): p is Paper => !!p)
  const a = useMemo(() => analyze(w, library), [w, library])
  const [preview, show] = useState<View>('预览')
  const [pane, switchTo] = useState<Panel>('editor')
  const [modal, pop] = useState<'picker' | 'check' | 'download' | null>(null)
  const [source, examine] = useState<Reference>()
  const [filter, changeForm] = useState<Filter>('全部')
  const [evidence, select] = useState(selected[0]?.id || '')
  const [reset, resetQuery] = useState(0)
  const [active, activate] = useState(w.sections[0].id)
  const refs = useRef(new Map<string, HTMLTextAreaElement>())
  const selectedIndex = Math.max(
    0,
    w.sections.findIndex((s) => s.id === active),
  )
  const current = w.sections[selectedIndex]
  const problems = a.issues.flatMap((t) => t.issues)
  const dangling = problems.filter((i) => i.why === '悬空引用')
  const conflicts = problems.length - dangling.length
  const warnings = a.unchecked.length + a.outside.length + a.incomplete.length
  const anyIssues = !!a.issues.length
  const rows = useMemo(
    () =>
      preview === 'LaTeX'
        ? relatedLatex(w, a)
        : preview === 'Markdown'
          ? relatedMarkdown(w, a)
          : '',
    [preview, w, a],
  )
  const close = () => {
    pop(null)
    examine(undefined)
  }
  const update = (changes: Partial<Writing>) => save({ ...w, ...changes })
  const change = (id: string, diff: Partial<Section>) =>
    update({ sections: w.sections.map((s) => (s.id === id ? { ...s, ...diff } : s)) })
  function focus(id: string, start?: number, end?: number, marker = start) {
    switchTo('editor')
    activate(id)
    requestAnimationFrame(() => {
      const el = refs.current.get(id)
      if (!el) return
      el.focus({ preventScroll: true })
      const pos = start ?? el.value.length
      el.setSelectionRange(pos, end ?? pos)
      const part = el.parentElement?.querySelector('[data-offset="' + marker + '"]')
      if (part) part.scrollIntoView({ block: 'center' })
      else {
        const viewport = el.closest('.section-list')
        if (!viewport) return
        const rect = el.getBoundingClientRect(),
          bounds = viewport.getBoundingClientRect()
        if (rect.top < bounds.top || rect.bottom > bounds.bottom)
          el.scrollIntoView({ block: pos === 0 ? 'start' : 'nearest' })
      }
    })
  }
  function insert(value: string) {
    const el = refs.current.get(current.id)
    const pos = el?.selectionStart ?? current.text.length
    const result = insertAt(current.text, value, pos, el?.selectionEnd ?? pos)
    change(current.id, { text: result.text })
    focus(current.id, result.cursor)
  }
  function edit(r: Reference) {
    pop(null)
    examine(r)
  }
  function repair(t: Located) {
    close()
    const slot = t.slots.find((s) => t.issues.some((i) => i.key === s.key))
    focus(t.section, slot?.start ?? t.start, slot?.end ?? t.end, t.start)
  }
  function review(r: Reference) {
    close()
    if (!w.selected.includes(r.p.id)) update({ selected: [r.p.id, ...w.selected] })
    changeForm('全部')
    resetQuery((x) => x + 1)
    select(r.p.id)
    switchTo('evidence')
    requestAnimationFrame(() =>
      document
        .querySelector('[data-source="' + r.p.id + '"]')
        ?.scrollIntoView({ block: 'nearest' }),
    )
  }
  function add() {
    const next = newSection('')
    update({ sections: [...w.sections, next] })
    activate(next.id)
    switchTo('editor')
    requestAnimationFrame(() => document.getElementById('title-' + next.id)?.focus())
  }
  function scaffold() {
    const existing = new Set(w.sections.map((s) => s.title))
    const names = [...groupsOf(selected).keys()].filter((name) => !existing.has(name))
    if (!names.length) {
      notify('当前主题都已有对应小节')
      return
    }
    const created = names.map(newSection)
    const empty =
      w.sections.length === 1 && !w.sections[0].text && w.sections[0].title === '研究现状'
    update({ sections: [...(empty ? [] : w.sections), ...created] })
    focus(created[0].id, 0)
  }
  function remove(s: Section) {
    if (s.text.trim() && !confirm('删除“' + (s.title || '未命名小节') + '”及本节正文？')) return
    const kept = w.sections.filter((t) => t.id !== s.id)
    if (!kept.length) kept.push(newSection('研究现状'))
    update({ sections: kept })
    if (s.id === active) activate(kept[Math.max(0, selectedIndex - 1)].id)
  }
  function exportProject() {
    if (anyIssues) {
      pop('check')
      return
    }
    download('related_work.zip', projectZip(w, a))
    close()
  }
  const pickerShared = {
    ...shared,
    selected,
    setPrefs: (changes: Partial<Shared['prefs']>) => {
      if (changes.selection) {
        update({ selected: changes.selection })
        select(changes.selection[0] || '')
        resetQuery((x) => x + 1)
        changeForm('全部')
      }
    },
  }
  return (
    <div className={'writing-desk pane-' + pane}>
      <div className="writing-head">
        <label>
          <PenLine size={17} />
          <input
            aria-label="文稿标题"
            value={w.title}
            placeholder="相关工作"
            onChange={(e) => update({ title: e.target.value })}
          />
        </label>
        <div className="writing-controls">
          <select
            aria-label="引用格式"
            value={w.style}
            onChange={(e) => update({ style: e.target.value as Style })}
          >
            {Object.entries(styles).map(([key, title]) => (
              <option key={key} value={key}>
                {title}
              </option>
            ))}
          </select>
          <button className="btn" onClick={() => pop('download')}>
            <Download />
            导出
          </button>
          <button className="btn primary" onClick={exportProject}>
            <FileArchive />
            LaTeX + BibTeX
          </button>
        </div>
      </div>
      <nav className="desk-mobile" aria-label="写作面板">
        <button onClick={() => switchTo('evidence')} aria-pressed={pane === 'evidence'}>
          <BookMarked size={14} />
          证据
        </button>
        <button onClick={() => switchTo('editor')} aria-pressed={pane === 'editor'}>
          <PenLine size={14} />
          撰写
        </button>
        <button onClick={() => switchTo('preview')} aria-pressed={pane === 'preview'}>
          <BookCheck size={14} />
          预览
        </button>
      </nav>
      <div className="desk-columns">
        <Evidence
          key={reset}
          w={w}
          analysis={a}
          library={library}
          papers={selected}
          form={filter}
          changeForm={changeForm}
          selected={evidence}
          select={select}
          pick={() => pop('picker')}
          insert={insert}
          open={open}
          locate={locate}
          edit={edit}
          verify={(id, checked) =>
            update({
              verified: checked ? [...w.verified, id] : w.verified.filter((key) => key !== id),
            })
          }
        />
        <section className="writing-editor" aria-label="分节撰写">
          <header className="desk-toolbar">
            <b>正文</b>
            <span>{w.sections.length} 节</span>
            <Icon
              label="按主题建节"
              className="ml-auto"
              disabled={!selected.length}
              onClick={scaffold}
            >
              <Layers />
            </Icon>
            <button className="link" onClick={add}>
              <Plus size={14} />
              添加小节
            </button>
          </header>
          <div className="section-list">
            {a.sections.map((s, i) => (
              <section
                key={s.id}
                className={'section-editor' + (s.id === current.id ? ' current' : '')}
                onFocusCapture={() => activate(s.id)}
              >
                <div className="section-row">
                  <span>{String(i + 1).padStart(2, '0')}</span>
                  <input
                    aria-label={'小节标题 ' + (i + 1)}
                    id={'title-' + s.id}
                    value={s.title}
                    placeholder="小节标题"
                    onChange={(e) => change(s.id, { title: e.target.value })}
                  />
                  <Icon
                    label={'上移小节 ' + (i + 1)}
                    disabled={!i}
                    onClick={() => update({ sections: move(w.sections, i, -1) })}
                  >
                    <ArrowUp />
                  </Icon>
                  <Icon
                    label={'下移小节 ' + (i + 1)}
                    disabled={i === a.sections.length - 1}
                    onClick={() => update({ sections: move(w.sections, i, 1) })}
                  >
                    <ArrowDown />
                  </Icon>
                  <Icon label={'删除小节 ' + (i + 1)} onClick={() => remove(s)}>
                    <Trash2 />
                  </Icon>
                </div>
                <div className="text-workspace">
                  <div aria-hidden="true" className="ink-layer">
                    <MarkedBody section={s} analysis={a} style={w.style} />
                    {'\u200b'}
                  </div>
                  <textarea
                    ref={(el) => {
                      if (el) refs.current.set(s.id, el)
                      else refs.current.delete(s.id)
                    }}
                    spellCheck={false}
                    aria-label={'小节正文 ' + (i + 1)}
                    value={s.text}
                    onChange={(e) => change(s.id, { text: e.target.value })}
                    placeholder="写下本节观点，或从证据卡插入摘录与引用。"
                  />
                </div>
              </section>
            ))}
            <p className="section-guide">
              引用格式　<code>[@citekey]</code>　<code>\cite{'{citekey}'}</code>
            </p>
          </div>
        </section>
        <WritingPreview
          w={w}
          a={a}
          preview={preview}
          show={show}
          source={rows}
          locate={repair}
          edit={edit}
          notify={notify}
        />
      </div>
      <footer className="desk-info">
        <span>{characters(a)} 字</span>
        <span>{a.lines.length} 篇已引</span>
        <button
          className={anyIssues ? 'conflict' : warnings ? 'warning' : ''}
          onClick={() => pop('check')}
          aria-label="检查引用"
        >
          {anyIssues ? (
            <CircleAlert size={14} />
          ) : warnings ? (
            <ClipboardList size={14} />
          ) : (
            <CheckCircle2 size={14} />
          )}
          {dangling.length > 0 && <span>悬空引用 {dangling.length}</span>}
          {conflicts > 0 && <span>引用键重复 {conflicts}</span>}
          {!anyIssues &&
            (warnings ? '待检查 ' + warnings : a.lines.length ? '引用完整' : '尚无引用')}
        </button>
        <button
          className={a.unused.length ? 'warning' : ''}
          onClick={() => {
            resetQuery((x) => x + 1)
            changeForm('未引用')
            switchTo('evidence')
          }}
        >
          未引用 {a.unused.length}
        </button>
        {a.lines.some((line) => line.ref.p.sample) && <small>含教学示例，勿用于正式引用</small>}
      </footer>
      {modal === 'picker' && <Picker shared={pickerShared} close={close} />}
      {modal === 'check' && (
        <Modal title="检查引用" close={close} className="writing-check">
          <Diagnostics a={a} locate={repair} review={review} edit={edit} />
          {[...a.repeated].flatMap((k) =>
            library.keys.get(k)!.map((r) => (
              <button className="key-conflict" key={r.p.id} onClick={() => edit(r)}>
                <span>{k}</span>
                {r.title}
              </button>
            )),
          )}
          {a.lines.length > 0 && !anyIssues && !warnings && !a.repeated.size && (
            <p>全部引用键都能对应到唯一文献。</p>
          )}
          <footer>
            <button className="btn primary" onClick={close}>
              返回写作
            </button>
          </footer>
        </Modal>
      )}
      {source && (
        <KeyDialog
          item={source}
          library={library}
          patch={patch}
          usage={a.usage.get(source.key) || 0}
          close={close}
        />
      )}
      {modal === 'download' && (
        <Modal title="导出相关工作" close={close}>
          <div className="desk-download">
            <p>
              {w.sections.length} 节 · 已引 {a.lines.length} 篇 · {styles[w.style]}
            </p>
            {anyIssues && (
              <button className="conflict" onClick={() => pop('check')}>
                存在未解析的引用键，请先修正或保存 Markdown 草稿。
              </button>
            )}
            <button
              className="btn"
              onClick={() => {
                download('related_work.md', relatedMarkdown(w, a))
                close()
              }}
            >
              <FileText />
              related_work.md
            </button>
            <button
              className="btn"
              onClick={() => {
                close()
                requestAnimationFrame(() => window.print())
              }}
            >
              <Printer />
              打印相关工作 / 存为 PDF
            </button>
            <button
              className="btn"
              disabled={anyIssues}
              onClick={() => {
                download('related_work.tex', relatedLatex(w, a))
                close()
              }}
            >
              <FileText />
              related_work.tex
            </button>
            <button
              className="btn"
              disabled={anyIssues}
              onClick={() => {
                download('references.bib', bibliography(a))
                close()
              }}
            >
              <FileText />
              references.bib
            </button>
            <button className="btn primary" disabled={anyIssues} onClick={exportProject}>
              <FileArchive />
              下载 LaTeX + BibTeX 压缩包
            </button>
            <p>用 XeLaTeX 编译两次。正文已内置排好的参考文献，附带的 .bib 可单独用于学校模板。</p>
          </div>
        </Modal>
      )}
    </div>
  )
}
