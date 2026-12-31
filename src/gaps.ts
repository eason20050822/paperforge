import { concepts } from './graph'
import type { Paper } from './model'
import { mdCell } from './export'

export const axes = {
  datasets: '数据集',
  scenes: '研究场景',
  dimensions: '评测维度',
  limitations: '局限主题',
}
export type Axis = keyof typeof axes
type Rules = [RegExp, string][]
const methods: Rules = [
  [
    /图(?:神经|注意力|卷积)|\b(?:GNN|GCN|GAT|graph (?:attention|convolution|neural))/i,
    '图神经网络',
  ],
  [/校准|calibrat/i, '置信度校准'],
  [/约束|规则校验|constraint|rule[- ]based/i, '规则约束'],
  [/联合抽取|joint extraction/i, '联合抽取'],
  [/检索|retriev|\bRAG\b/i, '证据检索'],
  [/蕴含|entailment|\bNLI\b/i, '自然语言推断'],
  [/原型网络|类别原型|prototyp/i, '原型学习'],
  [/对比学习|contrastive/i, '对比学习'],
  [/聚类|cluster/i, '聚类'],
  [/区间重叠|时序检测|temporal detection/i, '时序检测'],
  [/微调|fine[- ]?tun|\bLoRA\b/i, '微调'],
  [/提示学习|prompt/i, '提示学习'],
  [/\b(?:BERT|RoBERTa|Transformer|BiLSTM|CNN|SVM|LSTM|BM25)\b/i, ''],
]
const dimensions: Rules = [
  [/准确率|\bacc(?:uracy)?\b/i, '准确率'],
  [/校准误差|\bECE\b/i, '校准误差'],
  [/\bf[- ]?1\b|F1值/i, 'F1'],
  [/精确率|查准率|precision/i, '精确率'],
  [/召回|查全率|recall/i, '召回率'],
  [/一致性|kappa|κ/i, '一致性'],
  [/追溯|traceability/i, '可追溯性'],
  [/延迟|耗时|latency/i, '耗时'],
  [/\b(?:Hits|Recall|NDCG|Precision)@\d+|\b(?:MRR|MAP|AUC|ROUGE|BLEU|RMSE|MAE)\b/i, ''],
  [/覆盖率|coverage/i, '覆盖率'],
]
const limits: Rules = [
  [/长尾|稀疏|稀有|long[- ]?tail|sparse/i, '长尾与稀疏'],
  [/跨域|迁移|域外|泛化|分布|domain|generaliza/i, '泛化与迁移'],
  [/成本|资源|耗时|时间开销|昂贵|latency|cost/i, '计算成本'],
  [/缺失|丢失|缺少|未被|不足|遗漏|missing|incomplete/i, '证据缺失'],
  [/噪声|误标|鲁棒|不稳定|noise|robust/i, '噪声与稳定性'],
  [/指代|上下文|context|coreference/i, '上下文依赖'],
  [/偏差|偏见|bias/i, '偏差'],
]
function recognize(text: string, rules: Rules) {
  return rules.flatMap(([re, label]) =>
    label
      ? re.test(text)
        ? [label]
        : []
      : Array.from(text.matchAll(new RegExp(re, 'gi')), (m) => m[0].toUpperCase()),
  )
}
const canonical = (v: string) =>
  v
    .normalize('NFKC')
    .trim()
    .toLowerCase()
    .replace(/[\s‐‑_-]+/g, '')
function unique(values: string[]) {
  const seen = new Set<string>()
  return values
    .map((v) => v.trim())
    .filter((v) => {
      const id = canonical(v)
      if (!id || seen.has(id)) return false
      seen.add(id)
      return true
    })
}
const sampleData: Record<string, [string, string]> = {
  domainkg: ['材料科学摘要', '材料科学摘要'],
  evalscope: ['420 个问题', '事实一致性评测集'],
  graphcheck: ['12 个快照', '增量图谱'],
  calibrag: ['问答集 900', '问答集'],
}
export function profile(p: Paper) {
  const facts = concepts(p)
  const sample = p.sample && sampleData[p.id]
  const data = p.datasets?.length
    ? p.datasets
    : sample && p.data.includes(sample[0])
      ? [sample[1]]
      : facts.datasets
  return {
    paper: p,
    methods: unique(
      p.methods?.length ? p.methods : recognize(p.method || p.abstract || '', methods),
    ),
    datasets: unique(data),
    scenes: unique([...facts.tags, ...facts.topics]),
    dimensions: unique(p.dimensions?.length ? p.dimensions : recognize(p.metrics, dimensions)),
    limitations: unique(recognize(p.limits, limits)),
  }
}
export type Profile = ReturnType<typeof profile>
type Field = Axis | 'methods'
function group(items: Profile[], key: Field) {
  const map = new Map<string, { id: string; title: string; items: Profile[] }>()
  for (const item of items)
    for (const title of item[key]) {
      const id = canonical(title)
      if (!map.has(id)) map.set(id, { id, title, items: [] })
      map.get(id)!.items.push(item)
    }
  return [...map.values()].sort(
    (a, b) => b.items.length - a.items.length || a.title.localeCompare(b.title, 'zh-CN'),
  )
}
// Groups are sparse. Never materialize a methods × datasets array for the entire library.
export function aggregate(papers: Paper[], axis: Axis, dimension = '') {
  const items = Array.from(new Map(papers.map((p) => [p.id, p])).values(), profile)
  const metrics = group(items, 'dimensions')
  const metric = metrics.find((m) => m.id === dimension)
  const subset = metric?.items || items
  const missing = subset.filter((x) => !x.methods.length || !x[axis].length)
  const rows = group(items, 'methods'),
    cols = group(items, axis)
  const cells = new Map<string, Map<string, Profile[]>>()
  let count = 0,
    peak = 0
  for (const item of subset)
    for (const name of item.methods) {
      const row = canonical(name)
      if (!cells.has(row)) cells.set(row, new Map())
      const byColumn = cells.get(row)!
      for (const col of item[axis].map(canonical)) {
        if (!byColumn.has(col)) {
          byColumn.set(col, [])
          count++
        }
        const cell = byColumn.get(col)!
        cell.push(item)
        peak = Math.max(peak, cell.length)
      }
    }
  const cell = (row: string, col: string) => cells.get(row)?.get(col) || []
  return {
    rows,
    cols,
    metrics,
    metric,
    items,
    subset,
    missing,
    cell,
    peak,
    count,
    total: rows.length * cols.length,
  }
}
export function gapMarkdown(grid: ReturnType<typeof aggregate>, axis: Axis) {
  const { cols, rows, metric, cell, subset, missing } = grid
  const row = (list: string[]) => '| ' + list.map(mdCell).join(' | ') + ' |'
  return [
    '## 方法 × ' + axes[axis] + (metric ? ' · ' + metric.title : ''),
    '',
    '共 ' +
      subset.length +
      ' 篇，分类信息不完整 ' +
      missing.length +
      ' 篇。数字表示同时涉及两项的文献篇数，0 仅表示当前样本未覆盖。',
    '',
    row(['方法类别', ...cols.map((c) => c.title)]),
    row(['---', ...cols.map(() => '---:')]),
    ...rows.map((r) => row([r.title, ...cols.map((c) => String(cell(r.id, c.id).length))])),
    '',
  ].join('\n')
}
