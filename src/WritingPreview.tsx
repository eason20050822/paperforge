import { useRef } from 'react'
import { BookOpenCheck, ChevronRight, Copy, Download } from 'lucide-react'
import { type Style, type Reference, numeric } from './references'
import {
  type Analysis,
  type Located,
  type Writing,
  citationText,
  renderBody,
  hasSource,
} from './writing'
import { Icon } from './ui'
import { copyText, download } from './export'

export type View = '预览' | 'Markdown' | 'LaTeX'
type PreviewProps = {
  w: Writing
  a: Analysis
  preview: View
  show: (v: View) => void
  source: string
  locate: (t: Located) => void
  edit: (r: Reference) => void
  notify: (v: string) => void
}
type MarkedProps = {
  section: Analysis['sections'][number]
  analysis: Analysis
  style: Style
  locate?: (t: Located) => void
  follow?: (n: number) => void
}
export function MarkedBody({ section, analysis, style, locate, follow }: MarkedProps) {
  const children = []
  let i = 0
  for (const token of section.tokens) {
    children.push(section.text.slice(i, token.start))
    const bad = !!token.issues.length
    const warn = token.cites.some((c) => analysis.unchecked.some((r) => r.key === c.key))
    const className = bad ? 'bad-cite' : warn ? 'warning-cite' : 'valid-cite'
    const why = bad
      ? token.issues.map((v) => v.why + ' · ' + v.key).join(' / ')
      : warn
        ? '文献待核对'
        : token.raw
    if (!locate)
      children.push(
        <mark data-offset={token.start} key={token.start} className={className}>
          {token.raw}
        </mark>,
      )
    else
      children.push(
        <button
          className={className}
          title={why}
          key={token.start}
          onClick={() => {
            const ref = analysis.byKey.get(token.cites[0].key)
            if (bad || !ref) locate(token)
            else follow?.(ref.number)
          }}
        >
          {bad ? token.raw : citationText(token, analysis, style)}
        </button>,
      )
    i = token.end
  }
  children.push(section.text.slice(i))
  return <>{children}</>
}
export function WritingPreview({
  w,
  a,
  preview,
  show,
  source,
  locate,
  edit,
  notify,
}: PreviewProps) {
  const reader = useRef<HTMLDivElement>(null)
  function jumpTo(number: number) {
    const target = reader.current?.querySelector('[data-ref="' + number + '"]')
    if (!target) return
    target.scrollIntoView({ block: 'center', behavior: 'smooth' })
    target.animate([{ backgroundColor: 'var(--tint)' }, { backgroundColor: 'transparent' }], {
      duration: 1600,
    })
  }
  return (
    <section className="writing-preview" aria-label="文稿预览">
      <header className="desk-toolbar">
        <div className="preview-tabs">
          {(['预览', 'Markdown', 'LaTeX'] as const).map((v) => (
            <button key={v} onClick={() => show(v)} aria-pressed={v === preview}>
              {v}
            </button>
          ))}
        </div>
        <Icon
          label={'复制' + (preview === '预览' ? '预览文本' : preview + ' 正文')}
          className="ml-auto"
          onClick={async () => {
            const text = preview === '预览' ? reader.current?.innerText || '' : source
            notify((await copyText(text)) ? '已复制到剪贴板' : '请选中正文手动复制')
          }}
        >
          <Copy />
        </Icon>
        {preview !== '预览' && (
          <Icon
            label={'下载 ' + preview}
            disabled={preview === 'LaTeX' && !!a.issues.length}
            onClick={() =>
              download(preview === 'LaTeX' ? 'related_work.tex' : 'related_work.md', source)
            }
          >
            <Download />
          </Icon>
        )}
      </header>
      <div className="preview-scroll" key={preview} ref={reader}>
        {preview !== '预览' ? (
          <pre className="preview-code">{source}</pre>
        ) : (
          <article className="preview-sheet">
            <h1>{w.title || '相关工作'}</h1>
            {a.sections.map((s, index) => (
              <section key={s.id}>
                <h2>
                  {index + 1}. {s.title || '未命名小节'}
                </h2>
                {s.text ? (
                  <p>
                    <MarkedBody
                      section={s}
                      analysis={a}
                      style={w.style}
                      locate={locate}
                      follow={jumpTo}
                    />
                  </p>
                ) : (
                  <div className="preview-empty">本节尚无正文</div>
                )}
              </section>
            ))}
            <h2 className="ref-title">参考文献</h2>
            <ol className="desk-refs">
              {a.lines.map((row) => (
                <li key={row.ref.key} data-ref={row.number}>
                  {numeric(w.style) && <span>[{row.number}]</span>}
                  <button title={'检查题录 · ' + row.ref.key} onClick={() => edit(row.ref)}>
                    {row.spans.map(({ text, italic }, i) =>
                      italic ? <em key={i}>{text}</em> : text,
                    )}
                  </button>
                </li>
              ))}
            </ol>
            {!a.lines.length && <p className="preview-empty">文中引用的文献将列在这里。</p>}
          </article>
        )}
      </div>
    </section>
  )
}
export function Diagnostics({
  a,
  locate,
  edit,
  review,
}: {
  a: Analysis
  locate: (t: Located) => void
  edit: (r: Reference) => void
  review: (r: Reference) => void
}) {
  return (
    <div className="writing-issues">
      {a.issues.map((t) => (
        <button key={t.section + t.start} onClick={() => locate(t)}>
          <span className="conflict">
            {t.issues.map((i) => i.why + ' · ' + (i.key || '空键')).join('，')}
          </span>
          <small>
            {a.sections.find((s) => s.id === t.section)?.title}　{t.raw}
          </small>
          <ChevronRight />
        </button>
      ))}
      {a.repeated.size > 0 && <p>文献库含同名引用键，请在证据卡上修改。</p>}
      {a.outside.map((r) => (
        <button key={'outside-' + r.p.id} onClick={() => review(r)}>
          <span>已引用，未选入证据栏</span>
          <small>{r.title}</small>
          <BookOpenCheck />
        </button>
      ))}
      {a.unchecked
        .filter((r) => !a.outside.includes(r))
        .map((r) => (
          <button key={'verify-' + r.p.id} onClick={() => review(r)}>
            <span>文献待核对 · {r.key}</span>
            <small>{r.title}</small>
            <ChevronRight />
          </button>
        ))}
      {a.incomplete.map((r) => (
        <button key={'incomplete-' + r.p.id} onClick={() => edit(r)}>
          <span>
            缺少
            {[!r.authors.length && '作者', !r.year && '年份', !hasSource(r) && '出处或网址']
              .filter(Boolean)
              .join('、')}
          </span>
          <small>{r.title}</small>
          <ChevronRight />
        </button>
      ))}
      {a.unused.length > 0 && (
        <p>有 {a.unused.length} 篇已选文献尚未引用，可在证据栏按“未引用”查看。</p>
      )}
      {!a.lines.length && !a.issues.length && (
        <p>可输入 [@citekey] 或 \cite{'{citekey}'}。按首次引用编号，作者年份制自动排序。</p>
      )}
    </div>
  )
}
export const characters = (a: Analysis) =>
  a.sections.reduce(
    (total, s) =>
      total +
      renderBody(
        s,
        (v) => v,
        () => '',
      ).replace(/\s/g, '').length,
    0,
  )
