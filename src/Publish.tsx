import { useState } from 'react'
import {
  BookOpenText,
  CalendarCheck,
  Clipboard,
  Download,
  FileText,
  ListChecks,
  Printer,
} from 'lucide-react'
import { dateText, fields, keys, startOfWeek, value, type Paper, type Column } from './model'
import { copyText, download, review, weekly } from './export'
import { Head, Picker, type Shared } from './Collections'
import { RegionImage } from './RegionTools'
import { documentedPairs } from './comparison'

const num = (i: number) => String(i + 1).padStart(2, '0')
// Bound individual print blocks even for pasted pages of text or unbroken strings.
function parts(s: string, limit = 440) {
  const chunks: string[] = []
  let part = '',
    cost = 0
  for (const ch of s || '—') {
    const weight = ch === '\n' ? Math.ceil(limit / 14) : 1
    if (cost + weight > limit) {
      chunks.push(part)
      part = ''
      cost = 0
    }
    part += ch
    cost += weight
  }
  return [...chunks, part]
}
function PrintTable({
  ps,
  cols,
  index,
  total,
}: {
  ps: Paper[]
  cols: Column[]
  index: number
  total: number
}) {
  return (
    <section className="print-section">
      <div className="runhead">
        PaperForge　 /　对比矩阵　 {index + 1} / {total}
      </div>
      <h2>文献对比</h2>
      <table>
        <thead>
          <tr>
            <th>编号</th>
            {cols.map((c) => (
              <th key={c.key}>{c.label}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {ps.flatMap((p, i) => {
            const cells = cols.map((c) => parts(value(p, c.key), 180))
            const n = Math.max(...cells.map((x) => x.length))
            return Array.from({ length: n }, (_, r) => (
              <tr key={p.id + '-' + r}>
                <td>
                  {num(i)}
                  {r ? ' 续' : ''}
                </td>
                {cells.map((v, k) => (
                  <td key={k}>{v[r]}</td>
                ))}
              </tr>
            ))
          })}
        </tbody>
      </table>
    </section>
  )
}
export function PrintReport({ ps, cols }: { ps: Paper[]; cols: Column[] }) {
  const pairs = documentedPairs(ps)
  const groups = Array.from({ length: Math.ceil(cols.length / 3) }, (_, i) =>
    cols.slice(i * 3, i * 3 + 3),
  )
  return (
    <div className="print-root">
      <section className="title-sheet">
        <div className="folio-brand">
          <BookOpenText size={23} /> PaperForge <span>阅读档案　 /　 {dateText(Date.now())}</span>
        </div>
        <div className="folio-body">
          <div className="folio-rule" />
          <h1>{ps.length === 1 ? '文献精读笔记' : '文献精读合集'}</h1>
          <div className="folio-sub">
            {ps.length === 1
              ? ps[0].title.slice(0, 230) + (ps[0].title.length > 230 ? '…' : '')
              : [...new Set(ps.flatMap((p) => p.tags))]
                  .slice(0, 4)
                  .map((t) => t.slice(0, 20))
                  .join('　/　') || '研究文献与笔记'}
          </div>
        </div>
        <div className="folio-footer">
          <div>
            <b>{num(ps.length - 1)}</b>篇文献
          </div>
          <div>
            <b>{ps.reduce((n, p) => n + p.excerpts.length, 0)}</b>条摘录
          </div>
          <div>
            <b>{ps.length > 1 ? cols.length : 0}</b>个对比维度
          </div>
        </div>
        {ps.some((p) => p.sample) && <p>含虚构教学示例与模拟数据，请勿用于正式引用。</p>}
      </section>
      <section className="cover print-contents">
        <div className="runhead">PaperForge　 /　目录　　 {dateText(Date.now())}</div>
        <p>
          共 {ps.length} 篇文献　 ·　 {ps.length > 1 ? cols.length : 0} 个对比维度
        </p>
        {ps.some((p) => p.sample) && <p>示例研究均为虚构练习材料，含模拟数据，请勿正式引用。</p>}
        <h2>目录</h2>
        {ps.map((p, i) => (
          <a key={p.id} href={'#item-' + p.id}>
            <b>{num(i)}</b>
            <span>
              {p.title.slice(0, 220)}
              {p.title.length > 220 ? '…' : ''}
            </span>
            <span>{p.year.slice(0, 12)}</span>
          </a>
        ))}
        {!!pairs.length && (
          <a href="#observations">
            <b>附</b>双篇对照记录
          </a>
        )}
        {ps.length >= 2 && (
          <a href="#compare">
            <b>附</b>文献对比矩阵
          </a>
        )}
      </section>
      {ps.map((p, i) => (
        <section className="print-section" key={p.id} id={'item-' + p.id}>
          <div className="runhead">
            PaperForge　 /　精读笔记　 {num(i)}　　 {p.status}　 {p.rating ? p.rating + ' / 5' : ''}
          </div>
          <h2>{p.title}</h2>
          <p>{[p.authors, p.year, p.venue, p.tags.join('、')].filter(Boolean).join('　·　')}</p>
          {p.abstract &&
            parts(p.abstract).map((s, r) => (
              <div className="print-card" key={'abstract' + r}>
                <h3>摘要{r ? '（续）' : ''}</h3>
                <div>{s}</div>
              </div>
            ))}
          {keys
            .filter((k) => p[k])
            .flatMap((k) =>
              parts(p[k]).map((s, r) => (
                <div className="print-card" key={k + r}>
                  <h3>
                    {fields[k]}
                    {r ? '（续）' : ''}
                  </h3>
                  <div className={k === 'bibtex' ? 'print-bib' : ''}>{s}</div>
                </div>
              )),
            )}
          {p.excerpts.flatMap((e) =>
            parts(
              e.region
                ? [e.text, e.region.memo].filter(Boolean).join('\n') || e.region.kind
                : e.text,
              e.region ? 230 : 440,
            ).map((s, r) => (
              <div
                className={'print-card quote-card' + (e.region ? ' print-figure' : '')}
                key={e.id + r}
              >
                <h3>
                  {e.region?.kind || '原文摘录'} · p.{e.page}
                  {r ? '（续）' : ''}
                </h3>
                {r === 0 && e.region && (
                  <RegionImage region={e.region} alt={e.text || e.region.kind} />
                )}
                <div>{s}</div>
              </div>
            )),
          )}
        </section>
      ))}
      {!!pairs.length && (
        <section className="print-section" id="observations">
          <div className="runhead">PaperForge　 /　双篇对照记录　 {pairs.length} 条</div>
          <h2>双篇对照记录</h2>
          {pairs.flatMap(({ source, target, note, kind }) =>
            parts(note.note).map((text, r) => (
              <div className="print-card" key={source.id + note.id + '-' + r}>
                <h3>
                  {num(ps.indexOf(source))}　p.{note.sourcePage}　{kind}　{num(ps.indexOf(target))}
                  　p.{note.targetPage}
                  {r ? '（续）' : ''}
                </h3>
                {!r && (
                  <p>
                    {source.title.slice(0, 160)} {kind === '对比' ? '↔' : '→'}{' '}
                    {target.title.slice(0, 160)}
                  </p>
                )}
                <div>{text}</div>
              </div>
            )),
          )}
        </section>
      )}
      {ps.length >= 2 && (
        <div id="compare">
          {groups.map((chunk, i) => (
            <PrintTable ps={ps} cols={chunk} key={i} index={i} total={groups.length} />
          ))}
        </div>
      )}
    </div>
  )
}

const tabs = [
  { name: 'A4 精读合集', icon: Printer },
  { name: '综述草稿', icon: BookOpenText },
  { name: '组会周报', icon: CalendarCheck },
]
export function Publish({ shared }: { shared: Shared }) {
  const { selected, prefs, setPrefs, papers, notify } = shared
  const [mode, setMode] = useState(0)
  const [picker, setPicker] = useState(false)
  const [group, setGroup] = useState<'tag' | 'year'>('tag')
  const completed = papers.filter(
    (p) =>
      p.status === '已吃透' &&
      p.finished &&
      p.finished >= startOfWeek() &&
      p.finished <= Date.now(),
  )
  const content = mode === 1 ? review(selected, group) : weekly(selected, prefs.plan)
  const filename = (mode === 1 ? '文献综述' : '组会周报') + '-' + dateText(Date.now()) + '.md'
  return (
    <div className="section-page export">
      <Head title="导出中心" desc={'当前选择 ' + selected.length + ' 篇文献'}>
        <button className="btn" onClick={() => setPicker(true)}>
          <ListChecks />
          选择文献
        </button>
        {mode === 0 ? (
          <button
            className="btn primary"
            disabled={!selected.length}
            onClick={async () => {
              try {
                await Promise.all(
                  Array.from(
                    document.querySelectorAll<HTMLImageElement>('.print-figure img'),
                    (img) => img.decode(),
                  ),
                )
                window.print()
              } catch {
                notify('有图表未能加载，请先核对原文摘录。')
              }
            }}
          >
            <Printer />
            打印 / 存为 PDF
          </button>
        ) : (
          <button
            className="btn primary"
            disabled={!selected.length}
            onClick={() => download(filename, content)}
          >
            <Download />
            下载 Markdown
          </button>
        )}
      </Head>
      <div className="publish-tabs">
        {tabs.map(({ name, icon: Glyph }, i) => (
          <button key={name} className={mode === i ? 'chosen' : ''} onClick={() => setMode(i)}>
            <Glyph />
            {name}
          </button>
        ))}
      </div>
      <div className="export-inner">
        <div className="export-opts">
          {mode === 0 ? (
            <>
              <h3>封面与打印</h3>
              <p>纸张选 A4，缩放设为 100%，关闭浏览器页眉和页脚。文献顺序与目录一致。</p>
              <h3>对比矩阵</h3>
              <p>
                {selected.length < 2
                  ? '至少选择两篇文献即可附上矩阵。'
                  : prefs.columns.map((c) => c.label).join('、')}
              </p>
              <button className="link" onClick={() => (location.hash = '/matrix')}>
                调整对比维度
              </button>
            </>
          ) : mode === 1 ? (
            <>
              <h3>分组依据</h3>
              <select
                aria-label="分组依据"
                value={group}
                onChange={(e) => setGroup(e.target.value as 'year' | 'tag')}
              >
                <option value="tag">首个标签</option>
                <option value="year">发表年份</option>
              </select>
              <p>同一篇文献只列一次。参考文献按正文首次出现的顺序编号。</p>
              <button className="link" onClick={() => (location.hash = '/writing')}>
                打开相关工作写作台 ↗
              </button>
            </>
          ) : (
            <>
              <h3>本周阅读</h3>
              <p>
                {dateText(startOfWeek())} 起，共 {completed.length} 篇标为已吃透。
              </p>
              <button
                className="btn small"
                disabled={!completed.length}
                onClick={() => setPrefs({ selection: completed.map((p) => p.id) })}
              >
                选中本周读完的文献
              </button>
              <h3>下周计划</h3>
              <textarea
                aria-label="下周计划"
                placeholder="留空时采用所选文献的局限与启发"
                value={prefs.plan}
                onChange={(e) => setPrefs({ plan: e.target.value })}
              />
            </>
          )}
          {mode !== 0 && (
            <button
              className="btn mt-4"
              disabled={!selected.length}
              onClick={async () =>
                notify((await copyText(content)) ? '已复制 Markdown' : '请在右侧预览中选中并复制')
              }
            >
              <Clipboard />
              复制 Markdown
            </button>
          )}
        </div>
        {!selected.length ? (
          <div className="empty">
            <FileText />
            请先选择要导出的文献。
          </div>
        ) : mode === 0 ? (
          <div className="cover preview">
            <div className="runhead">PaperForge　 /　阅读记录　　 {dateText(Date.now())}</div>
            <h1>{selected.length === 1 ? '文献精读笔记' : '文献精读合集'}</h1>
            <p>
              共 {selected.length} 篇文献　 ·　{' '}
              {selected.length >= 2 ? '附横向对比矩阵' : '单篇精读'}
            </p>
            <h2>目录</h2>
            {selected.map((p, i) => (
              <button key={p.id} onClick={() => shared.open(p)}>
                <b>{num(i)}</b>
                <span>{p.title}</span>
                <small>{p.year}</small>
              </button>
            ))}
          </div>
        ) : (
          <pre className="draft">{content}</pre>
        )}
      </div>
      {picker && <Picker shared={shared} close={() => setPicker(false)} />}
    </div>
  )
}
