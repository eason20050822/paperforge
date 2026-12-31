import { useEffect, useMemo, useRef, useState } from 'react'
import {
  BookOpenText,
  FileCode2,
  FilePlus2,
  FileText,
  Link2,
  LoaderCircle,
  Search,
  Upload,
} from 'lucide-react'
import { parseBibliography, duplicateRows, type Citation } from './bib'
import { fetchCitation, identifier, type Source } from './lookup'
import { emptyNotes, type Paper } from './model'
import { CheckBox, Modal, Mark } from './ui'

export function newCard(c: Citation, added: number): Paper {
  const { title, authors, venue, year, abstract, doi, arxiv, tags, bibtex } = c
  return {
    ...emptyNotes,
    id: crypto.randomUUID(),
    title,
    authors,
    venue,
    year,
    abstract,
    doi,
    arxiv,
    tags,
    bibtex,
    pages: 0,
    size: 0,
    added,
    updated: added,
    firstPage: '',
    excerpts: [],
    status: '未读',
    rating: 0,
    extra: {},
  }
}
export function ImportDialog({
  papers,
  target,
  close,
  commit,
}: {
  papers: Paper[]
  target?: Paper
  close: () => void
  commit: (rows: Citation[]) => Promise<void>
}) {
  const [online, setOnline] = useState(!!target)
  const [text, setText] = useState('')
  const [id, setId] = useState(
    target?.doi ||
      target?.arxiv ||
      target?.firstPage.match(
        /10\.\d{4,9}\/[-._;()/:a-z0-9]+|arXiv:\s*\d{4}\.\d{4,5}(?:v\d+)?/i,
      )?.[0] ||
      '',
  )
  const [source, setSource] = useState<'arXiv' | 'DataCite'>('DataCite')
  const [result, setResult] = useState<Citation | null>(null)
  const [skipped, setSkipped] = useState(new Set<number>())
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [writing, setWriting] = useState(false)
  const job = useRef<AbortController | null>(null)
  const input = useRef<HTMLInputElement>(null)
  const parsed = useMemo(() => parseBibliography(text), [text])
  const rows = useMemo(
    () => (online ? (result ? [result] : []) : parsed.records),
    [online, result, parsed],
  )
  const duplicates = useMemo(
    () => (target ? new Set<number>() : duplicateRows(rows, papers)),
    [rows, papers, target],
  )
  const chosen = rows.filter((_, i) => !duplicates.has(i) && !skipped.has(i))
  const preprint = (() => {
    try {
      return identifier(id).kind === 'arxiv'
    } catch {
      return false
    }
  })()
  const provider: Source = preprint ? source : 'Crossref'
  useEffect(() => () => job.current?.abort(), [])
  function reset() {
    job.current?.abort()
    job.current = null
    setBusy(false)
    setResult(null)
    setError('')
    setSkipped(new Set())
  }
  async function lookup() {
    if (busy) return
    reset()
    setBusy(true)
    const controller = (job.current = new AbortController())
    try {
      const row = await fetchCitation(id, provider, controller.signal)
      if (!controller.signal.aborted) setResult(row)
    } catch (e) {
      if (!controller.signal.aborted) setError((e as Error).message)
    } finally {
      if (job.current === controller) setBusy(false)
    }
  }
  async function save() {
    if (!chosen.length || writing) return
    setWriting(true)
    try {
      await commit(chosen)
      close()
    } catch {
      setError('写入文献库失败，请检查本地存储空间。')
      setWriting(false)
    }
  }
  return (
    <Modal
      title={target ? '补全当前题录' : '导入题录'}
      close={() => {
        if (!writing) close()
      }}
      className="citation-dialog"
    >
      <div className="seg">
        <button
          className={!online ? 'on' : ''}
          onClick={() => {
            reset()
            setOnline(false)
          }}
        >
          <FileCode2 />
          BibTeX
        </button>
        <button
          className={online ? 'on' : ''}
          onClick={() => {
            reset()
            setOnline(true)
          }}
        >
          <Link2 />
          DOI / arXiv
        </button>
      </div>
      {online ? (
        <form
          onSubmit={(e) => {
            e.preventDefault()
            void lookup()
          }}
        >
          <label className="lookup-line">
            <input
              data-focus
              aria-label="DOI 或 arXiv 编号"
              className="input"
              placeholder="粘贴 DOI、arXiv 编号或链接"
              value={id}
              onChange={(e) => {
                reset()
                setId(e.target.value)
              }}
            />
            <button className="btn primary" disabled={!id.trim() || busy}>
              {busy ? <LoaderCircle className="spin" /> : <Search />}查询题录
            </button>
          </label>
          {preprint && (
            <select
              aria-label="arXiv 题录来源"
              value={source}
              onChange={(e) => {
                reset()
                setSource(e.target.value as typeof source)
              }}
            >
              <option value="DataCite">arXiv 登记题录 · DataCite</option>
              <option value="arXiv">arXiv 原生接口 · Atom</option>
            </select>
          )}
          <p className="subtle">
            点击查询后仅向 {provider} 发送编号。
            {provider === 'arXiv' ? '如遇跨域限制，请切换登记题录。' : '未提供的摘要将留空。'}
          </p>
        </form>
      ) : (
        <>
          <textarea
            data-focus
            aria-label="BibTeX 文本"
            spellCheck={false}
            value={text}
            placeholder={
              '粘贴一条或多条 BibTeX 记录\n@article{key, title = {...}, author = {...}, year = {2025}}'
            }
            onChange={(e) => {
              reset()
              setText(e.target.value)
            }}
          />
          <div className="flex items-center justify-between gap-2">
            <button className="btn small" onClick={() => input.current?.click()}>
              <Upload />
              打开 .bib 文件
            </button>
            <span className="subtle">本地解析 · 可批量导入</span>
          </div>
          <input
            hidden
            ref={input}
            type="file"
            accept=".bib,.bibtex,.txt"
            aria-label="选择 BibTeX 文件"
            onChange={async (e) => {
              const f = e.target.files?.[0]
              e.target.value = ''
              if (!f) return
              reset()
              try {
                setText(await f.text())
              } catch {
                setError('文件读取失败，请粘贴文本。')
              }
            }}
          />
          {text && parsed.errors.length > 0 && (
            <p role="alert" className="import-error">
              {parsed.errors.slice(0, 3).join('；')}
            </p>
          )}
        </>
      )}
      {error && (
        <p role="alert" className="import-error">
          {error}
        </p>
      )}
      {rows.length > 0 && (
        <div className="citation-results">
          {rows.map((c, i) => (
            <article key={i} className={duplicates.has(i) ? 'duplicate' : ''}>
              {duplicates.has(i) ? (
                <FileText size={16} />
              ) : (
                <CheckBox
                  checked={!skipped.has(i)}
                  label={'选择题录 ' + c.title}
                  onChange={() => {
                    const next = new Set(skipped)
                    if (next.has(i)) next.delete(i)
                    else next.add(i)
                    setSkipped(next)
                  }}
                />
              )}
              <div>
                <b>{c.title}</b>
                <p>{[c.authors, c.year, c.venue].filter(Boolean).join(' · ')}</p>
                {duplicates.has(i) ? (
                  <span className="subtle">已存在，跳过重复题录</span>
                ) : (
                  <>
                    {c.abstract && <p className="bib-summary">{c.abstract}</p>}
                    <details>
                      <summary>{c.source} · 查看 BibTeX</summary>
                      <pre>{c.bibtex}</pre>
                    </details>
                  </>
                )}
              </div>
            </article>
          ))}
        </div>
      )}
      {target && (
        <p className="subtle">
          请选择一条记录。应用后会更新当前文献的题录与 BibTeX，保留已有精读笔记。
        </p>
      )}
      <footer>
        <button className="btn" onClick={close} disabled={writing}>
          取消
        </button>
        <button
          className="btn primary"
          disabled={writing || busy || !chosen.length || (!!target && chosen.length !== 1)}
          onClick={save}
        >
          {target ? <BookOpenText /> : <FilePlus2 />}
          {target ? '更新当前题录' : '导入 ' + chosen.length + ' 篇'}
        </button>
      </footer>
    </Modal>
  )
}

export function RecordView({
  p,
  word,
  attach,
  edit,
}: {
  p: Paper
  word: string
  attach: (file: File) => Promise<void>
  edit: () => void
}) {
  const input = useRef<HTMLInputElement>(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  return (
    <div className="viewer record-view">
      <article>
        <div className="record-kicker">
          <BookOpenText size={17} />
          题录　/　{p.year || '年份待补充'}
        </div>
        <h1>{p.title}</h1>
        <p>{[p.authors, p.venue].filter(Boolean).join(' · ')}</p>
        <p className="identifier">
          {[p.doi && 'DOI ' + p.doi, p.arxiv && 'arXiv ' + p.arxiv].filter(Boolean).join('　')}
        </p>
        <div className="record-actions">
          <button className="btn primary" disabled={loading} onClick={() => input.current?.click()}>
            <FilePlus2 />
            {loading ? '读取中' : '关联本地 PDF'}
          </button>
          <button className="btn" onClick={edit}>
            编辑题录
          </button>
        </div>
        <input
          hidden
          type="file"
          aria-label="关联 PDF 文件"
          ref={input}
          accept=".pdf,application/pdf"
          onChange={async (e) => {
            const f = e.target.files?.[0]
            e.target.value = ''
            if (!f) return
            setLoading(true)
            setError('')
            try {
              await attach(f)
            } catch {
              setError('无法关联此文件，请检查 PDF 是否损坏或加密。')
            } finally {
              setLoading(false)
            }
          }}
        />
        {error && (
          <p role="alert" className="import-error">
            {error}
          </p>
        )}
        <h3>摘要</h3>
        <p className="abstract-copy">
          <Mark text={p.abstract || '暂无摘要，可编辑题录补充。'} q={word} />
        </p>
      </article>
    </div>
  )
}
