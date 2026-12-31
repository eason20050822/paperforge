import { useMemo, useState } from 'react'
import {
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  Clipboard,
  Download,
  FlaskConical,
  Pencil,
  SquareDashed,
} from 'lucide-react'
import { axes, aggregate, gapMarkdown, type Axis, type Profile } from './gaps'
import { Metadata } from './Reader'
import type { Paper } from './model'
import { Icon } from './ui'
import type { Shared } from './Collections'
import { copyText, download } from './export'
import './gaps.css'

function windowOf<T>(
  items: T[],
  page: number,
  size: number,
  title: string,
  set: (n: number) => void,
) {
  const n = Math.min(page, Math.max(Math.ceil(items.length / size) - 1, 0))
  return {
    visible: items.slice(n * size, n * size + size),
    controls: items.length > size && (
      <span className="gap-pager">
        <Icon label={'上一组' + title} disabled={!n} onClick={() => set(n - 1)}>
          <ChevronLeft />
        </Icon>
        {title} {n * size + 1}–{Math.min(items.length, (n + 1) * size)} / {items.length}
        <Icon
          label={'下一组' + title}
          disabled={(n + 1) * size >= items.length}
          onClick={() => set(n + 1)}
        >
          <ChevronRight />
        </Icon>
      </span>
    ),
  }
}
export function GapMatrix({ papers, shared }: { papers: Paper[]; shared: Shared }) {
  const [axis, setAxis] = useState<Axis>('datasets')
  const [dimension, filter] = useState('')
  const [r, pageR] = useState(0),
    [c, pageC] = useState(0)
  const [focus, inspect] = useState<[string, string]>(['', ''])
  const [mode, list] = useState<'all' | 'missing' | 'cell'>('all')
  const [isEditing, edit] = useState<Paper>()
  const grid = useMemo(() => aggregate(papers, axis, dimension), [papers, axis, dimension])
  const { rows, cols, cell, total, count, peak, missing, subset, metric } = grid
  const across = windowOf(cols, c, 24, '列', pageC),
    down = windowOf(rows, r, 40, '行', pageR)
  const row = rows.find((v) => v.id === focus[0]),
    col = cols.find((v) => v.id === focus[1])
  const selected = mode === 'cell' && row && col
  const sources = selected ? cell(...focus) : mode === 'missing' ? missing : subset
  const neighbors =
    selected && !sources.length
      ? grid.items.filter((x) => row!.items.includes(x) || col!.items.includes(x))
      : []
  const context = metric ? '（' + metric.title + '）' : ''
  const title = selected
    ? row!.title + ' × ' + col!.title + context
    : mode === 'missing'
      ? '分类待补充'
      : '文献与分类'
  const idea =
    '在当前筛选的 ' +
    subset.length +
    ' 篇文献中，尚未发现同时涉及“' +
    row?.title +
    '”与“' +
    col?.title +
    '”的研究' +
    context +
    '。可补查相关文献，并核对数据可用性与评测条件。'
  function item({ paper: p, methods, dimensions, ...rest }: Profile) {
    const labels = axis === 'dimensions' ? dimensions : rest[axis]
    return (
      <article key={p.id}>
        <div className="flex items-center gap-1">
          <button className="evidence-title" onClick={() => shared.open(p)}>
            {p.title}
            <ArrowUpRight size={12} />
          </button>
          <Icon label={'校正分类 · ' + p.title} onClick={() => edit(p)}>
            <Pencil />
          </Icon>
        </div>
        <div className="gap-tags">
          {[
            methods.join('、') || '方法待补充',
            labels.join('、') || axes[axis] + '待补充',
            axis !== 'dimensions' && dimensions.join('、'),
          ]
            .filter(Boolean)
            .join(' · ')}
        </div>
        {p.metrics && <p>{p.metrics}</p>}
        {p.limits && (
          <p className="limit">
            <b>局限</b>
            {p.limits}
          </p>
        )}
      </article>
    )
  }
  const [more, setMore] = useState(15)
  const entries = neighbors.length ? neighbors : sources
  return (
    <div className="gap-view">
      <div className="heat-box">
        <header>
          <strong>
            方法类别 <span>×</span>
          </strong>
          <select
            aria-label="研究空白横轴"
            value={axis}
            onChange={(e) => {
              setAxis(e.target.value as Axis)
              pageC(0)
              list('all')
              filter('')
            }}
          >
            {Object.entries(axes).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
          {axis !== 'dimensions' && (
            <select
              aria-label="按评测维度筛选"
              value={metric?.id || ''}
              onChange={(e) => filter(e.target.value)}
            >
              <option value="">全部评测维度</option>
              {grid.metrics.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.title} · {m.items.length}
                </option>
              ))}
            </select>
          )}
          <Icon
            label="导出热力矩阵 Markdown"
            className="ml-auto"
            disabled={!total || total > 500000}
            onClick={() => download('研究空白矩阵.md', gapMarkdown(grid, axis))}
          >
            <Download />
          </Icon>
        </header>
        <div className="heat-stats">
          <button onClick={() => list('all')}>{subset.length} 篇文献</button>
          <span>
            覆盖 {count} / {total} 个组合
          </span>
          <button className={missing.length ? 'link' : ''} onClick={() => list('missing')}>
            分类待补充 {missing.length}
          </button>
        </div>
        {total ? (
          <div className="gap-scroll">
            <table className="heat-table">
              <thead>
                <tr>
                  <th scope="col">方法 / {axes[axis]}</th>
                  {across.visible.map((v) => (
                    <th scope="col" key={v.id}>
                      {v.title}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {down.visible.map((m) => (
                  <tr key={m.id}>
                    <th scope="row">{m.title}</th>
                    {across.visible.map((d) => {
                      const n = cell(m.id, d.id).length
                      const label = m.title + ' × ' + d.title + ' · ' + (n ? n + ' 篇' : '未覆盖')
                      return (
                        <td key={d.id}>
                          <button
                            className={
                              'heat-cell level-' + (n ? Math.ceil((4 * n) / Math.max(3, peak)) : 0)
                            }
                            title={label}
                            aria-label={label}
                            aria-pressed={!!selected && row === m && col === d}
                            onClick={() => {
                              inspect([m.id, d.id])
                              list('cell')
                              setMore(15)
                            }}
                          >
                            {n || <SquareDashed size={13} />}
                          </button>
                        </td>
                      )
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="empty">
            {papers.length
              ? '请补充方法类别与' + axes[axis] + '，或切换横轴。'
              : '没有匹配的文献，请调整筛选条件。'}
          </div>
        )}
        <div className="heat-legend">
          <span>
            <SquareDashed size={13} />
            当前样本未覆盖
          </span>
          <span>
            少{' '}
            {[1, 2, 3, 4].map((n) => (
              <i key={n} className={'level-' + n} />
            ))}{' '}
            多
          </span>
          {across.controls}
          {down.controls}
        </div>
        <p>
          类别由精读卡片与标签归纳，可手动校正。同一篇在每格只计一次。空白仅反映所选样本，不代表该领域尚无研究。
        </p>
      </div>
      <aside className="gap-detail">
        <header>
          <FlaskConical size={16} />
          <strong>{title}</strong>
          {selected && (
            <button className="link ml-auto" onClick={() => list('all')}>
              全部
            </button>
          )}
        </header>
        {selected && !sources.length && (
          <div className="gap-idea">
            <b>待核实的研究空白</b>
            <p>{idea}</p>
            <button
              className="btn small"
              onClick={async () =>
                shared.notify(
                  (await copyText(idea)) ? '已复制研究线索' : '未能复制，请手动选择文本',
                )
              }
            >
              <Clipboard />
              复制线索
            </button>
          </div>
        )}
        <div key={title} className="gap-results">
          <div className="gap-kicker">
            {neighbors.length
              ? '相邻证据 · 含其他评测维度'
              : mode === 'missing'
                ? '待补充'
                : '来源文献'}{' '}
            · {entries.length} 篇
          </div>
          {entries.slice(0, more).map(item)}
          {entries.length > more && (
            <button className="link" onClick={() => setMore((n) => n + 30)}>
              显示更多
            </button>
          )}
        </div>
      </aside>
      {isEditing && <Metadata p={isEditing} patch={shared.patch} close={() => edit(undefined)} />}
    </div>
  )
}
