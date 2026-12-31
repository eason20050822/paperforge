import { dateText, fields, keys, startOfWeek, value, type Column, type Paper } from './model'
import { imageData } from './region'
import { documentedPairs } from './comparison'
import { strToU8, zipSync } from 'fflate'

export function mdCell(s: string) {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/([\\|`*_[\]~])/g, '\\$1')
    .replace(/\r\n?|\n/g, '<br>')
}
export function texCell(s: string) {
  const escapes: Record<string, string> = {
    '\\': '\\textbackslash{}',
    '{': '\\{',
    '}': '\\}',
    $: '\\$',
    '%': '\\%',
    _: '\\_',
    '#': '\\#',
    '&': '\\&',
    '~': '\\textasciitilde{}',
    '^': '\\textasciicircum{}',
    '<': '\\textless{}',
    '>': '\\textgreater{}',
    '|': '\\textbar{}',
  }
  return s.replace(/[\\{}$%_#&~^<>|]/g, (c) => escapes[c]).replace(/\r\n?|\n/g, '\\newline{} ')
}

export function matrixRows(papers: Paper[], cols: Column[]) {
  return [
    ['论文', ...cols.map((c) => c.label)],
    ...papers.map((p) => [p.title, ...cols.map((c) => value(p, c.key) || '—')]),
  ]
}
export function markdown(papers: Paper[], cols: Column[]) {
  const rows = matrixRows(papers, cols).map((row) => '| ' + row.map(mdCell).join(' | ') + ' |')
  rows.splice(1, 0, '|' + ' --- |'.repeat(cols.length + 1))
  return rows.join('\n')
}
export function latex(papers: Paper[], cols: Column[]) {
  const n = cols.length + 1
  const spec = 'p{\\dimexpr(\\linewidth-' + 2 * (n - 1) + '\\tabcolsep)/' + n + '\\relax}'
  const rows = matrixRows(papers, cols).map((row) => row.map(texCell).join(' & ') + ' \\\\')
  return [
    '% XeLaTeX + ctex, booktabs',
    '\\begingroup',
    '\\small',
    '\\setlength{\\tabcolsep}{3pt}',
    '\\begin{tabular}{@{}*{' + n + '}{' + spec + '}@{}}',
    '\\toprule',
    rows[0],
    '\\midrule',
    ...rows.slice(1),
    '\\bottomrule',
    '\\end{tabular}',
    '\\endgroup',
  ].join('\n')
}
const warning = (ps: Paper[]) =>
  ps.some((p) => p.sample)
    ? '> 标有「示例研究」的文献和数据为虚构练习材料，请勿用于正式引用。\n'
    : ''
export function note(p: Paper, images = new Map<string, string>(), library: Paper[] = [p]) {
  const pairs = documentedPairs(library, p.id)
  return [
    '# ' + mdCell(p.title),
    '',
    warning([p]),
    [p.authors, p.year, p.venue].filter(Boolean).map(mdCell).join(' · '),
    '',
    p.status +
      ' · ' +
      (p.rating ? p.rating + '/5' : '未评分') +
      ' · ' +
      p.tags.map((t) => '#' + mdCell(t)).join(' '),
    '',
    ...(p.doi ? ['DOI ' + mdCell(p.doi), ''] : []),
    ...(p.arxiv ? ['arXiv ' + mdCell(p.arxiv), ''] : []),
    ...(p.abstract ? ['## 摘要', '', p.abstract, ''] : []),
    ...keys
      .filter((k) => k !== 'bibtex')
      .flatMap((k) => ['## ' + fields[k], '', p[k] || '待补充', '']),
    '## 原文摘录',
    '',
    ...p.excerpts.flatMap((e) =>
      e.region
        ? [
            '### ' + e.region.kind + ' · p.' + e.page,
            '',
            '![图表摘录 p.' + e.page + '](' + images.get(e.id) + ')',
            '',
            ...(e.text ? [e.text, ''] : []),
            ...(e.region.memo ? ['```text', e.region.memo.replace(/```/g, '`` `'), '```', ''] : []),
          ]
        : ['> ' + e.text.replace(/\n/g, '\n> ') + '  (p.' + e.page + ')', ''],
    ),
    ...(pairs.length
      ? [
          '## 双篇对照',
          '',
          ...pairs.flatMap(({ kind, source, target, note: n }) => [
            '### ' +
              kind +
              ' · ' +
              mdCell(source.title) +
              ' (p.' +
              n.sourcePage +
              ') ' +
              (kind === '对比' ? '↔' : '→') +
              ' ' +
              mdCell(target.title) +
              ' (p.' +
              n.targetPage +
              ')',
            '',
            n.note,
            '',
          ]),
        ]
      : []),
    '## BibTeX',
    '',
    '```bibtex',
    p.bibtex.replace(/```/g, '`` `'),
    '```',
    '',
  ].join('\n')
}
export async function noteFile(p: Paper, pack = false, library: Paper[] = [p]) {
  const images = new Map<string, string>()
  const files: Record<string, Uint8Array> = {}
  for (const [i, e] of p.excerpts.entries())
    if (e.region) {
      const path = 'images/figure-' + (i + 1) + '-p' + e.page + '.png'
      if (pack) files[path] = new Uint8Array(await e.region.png.arrayBuffer())
      images.set(e.id, pack ? path : await imageData(e.region.png))
    }
  const md = note(p, images, library)
  if (!pack) return new Blob([md], { type: 'text/markdown;charset=utf-8' })
  files['notes.md'] = strToU8(md)
  return new Blob([zipSync(files, { level: 0 }).slice()], { type: 'application/zip' })
}
export async function exportNote(p: Paper, pack = false, library: Paper[] = [p]) {
  download(p.title.slice(0, 100) + (pack ? '.zip' : '.md'), await noteFile(p, pack, library))
}
export function review(ps: Paper[], group: 'tag' | 'year') {
  const buckets = new Map<string, Paper[]>()
  for (const p of ps) {
    const k = group === 'year' ? p.year || '年份待补充' : p.tags[0] || '未分类'
    buckets.set(k, [...(buckets.get(k) || []), p])
  }
  const groups = [...buckets.keys()]
  if (group === 'year') groups.sort((a, b) => a.localeCompare(b))
  const refs: Paper[] = []
  const out = [
    '# 文献综述草稿',
    '',
    warning(ps),
    '## 研究背景',
    '',
    '本文围绕［研究主题］，从' +
      (group === 'year' ? '研究时间' : '研究方向') +
      '梳理以下 ' +
      ps.length +
      ' 篇文献。',
    '',
  ]
  for (const g of groups) {
    out.push('## ' + mdCell(g), '')
    for (const p of buckets.get(g)!) {
      const num = refs.push(p)
      out.push(
        mdCell(p.authors || p.title) + ' [' + num + ']',
        '',
        [p.question, p.method, p.data, p.metrics].filter(Boolean).join(' ') ||
          '［补充研究问题、方法和主要发现］',
        '',
      )
      if (p.innovation) out.push('主要贡献为' + p.innovation, '')
      if (p.limits) out.push('局限与启发：' + p.limits, '')
    }
  }
  out.push(
    '## 综合讨论与研究空白',
    '',
    '结合' +
      refs.map((_, i) => '[' + (i + 1) + ']').join('') +
      '，比较任务设定、数据划分和评价口径。［说明本文切入点］',
    '',
    '## 参考文献',
    '',
  )
  return [
    ...out,
    ...refs.map(
      (p, i) =>
        '[' +
        (i + 1) +
        '] ' +
        [p.authors, p.title, p.venue, p.year].filter(Boolean).map(mdCell).join('. ') +
        '.\n',
    ),
  ].join('\n')
}
export function weekly(ps: Paper[], plan: string) {
  return [
    '# 组会周报 · ' + dateText(startOfWeek()) + ' 至 ' + dateText(Date.now()),
    '',
    warning(ps),
    '## 本周文献进度',
    '',
    '共整理 ' +
      ps.length +
      ' 篇，已吃透 ' +
      ps.filter((p) => p.status === '已吃透').length +
      ' 篇。',
    '',
    ...ps.map((p, i) => i + 1 + '. ' + mdCell(p.title) + '（' + p.status + '）'),
    '',
    '## 核心结论',
    '',
    ...ps.map(
      (p, i) =>
        '- [' +
        (i + 1) +
        '] ' +
        ([p.innovation || p.method, p.metrics].filter(Boolean).join(' ') || '待补充'),
    ),
    '',
    '## 下周计划',
    '',
    plan.trim() ||
      ps.map((p, i) => '- [' + (i + 1) + '] ' + (p.limits || '补充实验细节与适用条件')).join('\n'),
    '',
  ].join('\n')
}
export function download(name: string, content: string | Blob) {
  const url = URL.createObjectURL(
    typeof content === 'string'
      ? new Blob([content], { type: 'text/markdown;charset=utf-8' })
      : content,
  )
  const a = document.createElement('a')
  a.href = url
  a.download = name.replace(/[<>:"/\\|?*]/g, '_')
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 60000)
}
export async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    const el = document.createElement('textarea')
    el.style.cssText = 'position:fixed;opacity:0;top:0'
    el.value = text
    document.body.append(el)
    el.select()
    try {
      return document.execCommand('copy')
    } catch {
      return false
    } finally {
      el.remove()
    }
  }
}
