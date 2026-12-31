import {
  forceCollide,
  forceLink,
  forceManyBody,
  forceSimulation,
  forceX,
  forceY,
  type SimulationNodeDatum,
  type SimulationLinkDatum,
} from 'd3-force'
import type { Paper, Relation } from './model'

export const facets = { tags: '标签', datasets: '数据集', topics: '研究主题', manual: '手动关系' }
export type Facet = keyof typeof facets
export type Vertex = SimulationNodeDatum & {
  id: string
  label: string
  kind: Facet | 'paper'
  paper?: Paper
  count: number
  w: number
  h: number
}
export type Link = SimulationLinkDatum<Vertex> & {
  source: Vertex
  target: Vertex
  kind: Facet
  label?: Relation
  lane?: number
}
export const splitConcepts = (value: string) => [
  ...new Set(
    value
      .split(/[,，;；、\n]/)
      .map((s) => s.trim())
      .filter(Boolean),
  ),
]
const topicRules: [RegExp, string][] = [
  [/entity (?:linking|disambiguation)|实体(?:消歧|链接)/i, '实体链接'],
  [/knowledge graphs?|知识图谱|图谱构建|领域图谱/i, '图谱构建'],
  [/large language model|大语言模型|大模型评测|语言模型|retrieval.augmented|检索增强/i, '语言模型'],
  [/relation extraction|关系抽取|三元组/i, '关系抽取'],
  [/confidence|calibrat|置信度|校准/i, '置信度校准'],
  [/few.shot|小样本/i, '小样本学习'],
  [/retrieval|检索/i, '信息检索'],
  [/reasoning|推理/i, '推理'],
  [/recommendation|推荐系统/i, '推荐系统'],
  [/segmentation|图像分割/i, '图像分割'],
  [/object detection|目标检测/i, '目标检测'],
  [/time.series|时间序列/i, '时间序列'],
]
const canonical = (s: string) =>
  s
    .normalize('NFKC')
    .trim()
    .toLowerCase()
    .replace(/[\s_-]+/g, '')
export function concepts(p: Paper) {
  const source = [p.title, p.question, p.abstract, p.method].filter(Boolean).join(' ')
  const topics = p.topics?.length
    ? p.topics
    : topicRules.filter(([re]) => re.test(source)).map(([, v]) => v)
  const data = p.data.split(/(?:基线|对比|比较|baseline|versus|vs\.)/i)[0]
  const names = [
    ...data.matchAll(/\b(?:[A-Z][A-Za-z0-9]*(?:[._-][A-Za-z0-9]+)*|[a-z]+[A-Z][A-Za-z0-9_-]*)\b/gi),
  ]
    .map((m) => m[0])
    .filter(
      (t) =>
        t.length >= 2 &&
        (/[A-Z\d]/.test(t) ||
          /^(?:mnist|cifar|imagenet|wikidata|squad|cora|pubmed|wikipedia|conll|movielens|glue)$/i.test(
            t,
          )) &&
        !/^(?:the|in|on|and|vs|we|using|data|dataset|datasets|test|train|dev|validation|f1|bert|gat|svm|llm|lstm|random)$/i.test(
          t,
        ),
    )
  const labeled = Array.from(data.matchAll(/([\u3400-\u9fff]{2,15})(?:数据集|语料库)/g), (m) =>
    m[1].replace(/^(使用|基于|采用|在|模拟)/, ''),
  ).filter(Boolean)
  return {
    tags: p.tags,
    topics,
    datasets: p.datasets?.length ? p.datasets : [...names, ...labeled],
  }
}

// A concept hub replaces pairwise cliques, keeping edges proportional to the input size.
export function buildGraph(ps: Paper[], visible: Facet[]) {
  const papers = new Map<string, Vertex>()
  const groups = new Map<string, { type: Facet; label: string; members: Set<Vertex> }>()
  const nodes: Vertex[] = [],
    links: Link[] = []
  for (const p of ps) {
    const v: Vertex = { id: p.id, label: p.title, kind: 'paper', paper: p, count: 0, w: 158, h: 74 }
    nodes.push(v)
    papers.set(p.id, v)
    const c = concepts(p)
    for (const key of visible) {
      if (key === 'manual') continue
      for (const label of c[key]) {
        const name = canonical(label)
        if (!name) continue
        const id = key + ':' + name
        if (!groups.has(id)) groups.set(id, { type: key, label, members: new Set() })
        groups.get(id)!.members.add(v)
      }
    }
  }
  for (const [id, { type, label, members }] of groups) {
    if (members.size < 2) continue
    const hub: Vertex = {
      id,
      kind: type,
      label,
      count: members.size,
      w: Math.min(
        145,
        49 + Array.from(label).reduce((n, t) => n + (t.charCodeAt(0) > 255 ? 13 : 7), 0),
      ),
      h: 32,
    }
    nodes.push(hub)
    for (const v of members) {
      v.count++
      links.push({ kind: type, source: v, target: hub })
    }
  }
  const directedPairs = new Map<string, number>()
  if (visible.includes('manual'))
    for (const v of papers.values()) {
      for (const edge of v.paper!.edges || []) {
        const target = papers.get(edge.target)
        if (!target || target === v) continue
        const pair = JSON.stringify([v.id, target.id])
        const lane = directedPairs.get(pair) || 0
        directedPairs.set(pair, lane + 1)
        links.push({ kind: 'manual', source: v, target, label: edge.kind, lane })
        v.count++
        target.count++
      }
    }
  return { nodes, links }
}

export function arrange(nodes: Vertex[], links: Link[], chronological: boolean) {
  const years = Array.from(new Set(nodes.map((n) => n.paper?.year).filter(Boolean))).sort()
  const size = Math.max(1, Math.sqrt(nodes.length / 12))
  const simulation = forceSimulation(nodes)
    .stop()
    .force(
      'links',
      forceLink<Vertex, Link>(links)
        .id((v) => v.id)
        .distance((e) => (e.kind === 'manual' ? 235 : 164))
        .strength(chronological ? 0.13 : 0.38),
    )
    .force(
      'repel',
      forceManyBody<Vertex>().strength((n) => (n.paper ? -660 : -365)),
    )
    .force(
      'x',
      forceX<Vertex>((v) =>
        chronological && v.paper?.year
          ? (years.indexOf(v.paper.year) - (years.length - 1) / 2) * 225
          : 0,
      ).strength((v) => (chronological && v.paper?.year?.length ? 0.9 : 0.062)),
    )
    .force('y', forceY<Vertex>(0).strength(0.094))
    .force('separate', forceCollide<Vertex>((n) => (n.paper ? 84 : n.w * 0.48 + 9)).iterations(3))
  nodes.forEach((v, i) => {
    v.fx = v.fy = null
    v.vx = v.vy = 0
    const a = i * 2.4
    v.x = Math.cos(a) * Math.sqrt(i + 1) * 93
    v.y = Math.sin(a) * Math.sqrt(i + 1) * 74
  })
  simulation.tick(Math.max(32, Math.floor(170 / size)))
  return simulation
}
