import type { Paper } from './model'
import { catalog, numeric, styles } from './references'
import { analyze, citationText, renderBody, startWriting, type Writing } from './writing'

export function WritingPrint({
  writing,
  papers,
  selected,
}: {
  writing?: Writing
  papers: Paper[]
  selected: Paper[]
}) {
  const w = writing || startWriting(papers, selected)
  const a = analyze(w, catalog(papers))
  return (
    <article className="print-root writing-print">
      <div className="runhead">
        PaperForge　 /　 {styles[w.style]}　 /　{a.lines.length} 篇参考文献
      </div>
      <h1>{w.title || '相关工作'}</h1>
      {a.lines.some((l) => l.ref.p.sample) && (
        <p className="print-notice">含教学示例和模拟数据，请勿用于正式引用。</p>
      )}
      {(a.issues.length > 0 || a.unchecked.length > 0) && (
        <p className="print-notice">
          核对稿　·　{a.issues.length} 处未解析引用，{a.unchecked.length} 篇文献待核对
        </p>
      )}
      {a.sections.map((s, i) => (
        <section key={s.id}>
          <h2>
            {i + 1}. {s.title || '未命名小节'}
          </h2>
          <p>
            {renderBody(
              s,
              (v) => v,
              (t) =>
                citationText(t, a, w.style).replace(
                  /([,\]]) (\(?pp?\.) (?=\d)/gi,
                  '$1\u00a0$2\u00a0',
                ),
            )}
          </p>
        </section>
      ))}
      {!!a.lines.length && (
        <>
          <h2>参考文献</h2>
          <ol>
            {a.lines.map((row) => (
              <li key={row.ref.key}>
                {numeric(w.style) && <span>[{row.number}] </span>}
                {row.spans.map(({ text, italic }, i) => (italic ? <em key={i}>{text}</em> : text))}
              </li>
            ))}
          </ol>
        </>
      )}
    </article>
  )
}
