import type { Paper, PaperEdge, Relation, ComparisonNote } from './model'

export function linkedPage(n: number, from: number, to: number) {
  if (from < 2 || to < 2) return 1
  return Math.max(1, Math.min(to, 1 + Math.round(((n - 1) * (to - 1)) / (from - 1))))
}
export function canCompare(ps: Paper[]) {
  return ps.length === 2 && ps[0].id !== ps[1].id && ps.every((p) => p.pages > 0)
}
export function comparePath(a: Paper, b: Paper, noteId?: string) {
  return '/split/' + a.id + '/' + b.id + (noteId ? '/' + noteId : '')
}
export function pairHistory(a: Paper, b: Paper) {
  return [
    [a, b],
    [b, a],
  ]
    .flatMap(([source, target]) =>
      (source.edges || [])
        .filter((e) => e.target === target.id)
        .flatMap((edge) => (edge.notes || []).map((n) => ({ source, target, edge, n }))),
    )
    .sort((x, y) => y.n.at - x.n.at)
}

// An undirected contrast has one home even if the panes have changed sides.
// Keep page coordinates in owner/target order when appending to that edge.
export function appendComparison(a: Paper, b: Paper, kind: Relation, input: ComparisonNote) {
  if (!canCompare([a, b]) || !input.note.trim()) throw Error('需要两份 PDF 和一条对照记录。')
  const reverse = kind === '对比' && b.edges?.some((e) => e.kind === kind && e.target === a.id)
  const [owner, target] = reverse ? [b, a] : [a, b]
  const note = {
    ...input,
    note: input.note.trim(),
    sourcePage: reverse ? input.targetPage : input.sourcePage,
    targetPage: reverse ? input.sourcePage : input.targetPage,
  }
  const edges = [...(owner.edges || [])]
  const index = edges.findIndex((e) => e.target === target.id && e.kind === kind)
  const updated: PaperEdge = {
    target: target.id,
    kind,
    notes: [note, ...(edges[index]?.notes || [])],
  }
  if (index < 0) edges.push(updated)
  else edges[index] = updated
  return { owner, edges }
}
export function changeComparison(owner: Paper, id: string, text: string | null) {
  return (owner.edges || []).map((e) => {
    if (!e.notes?.some((n) => n.id === id)) return e
    const notes =
      text === null
        ? e.notes.filter((n) => n.id !== id)
        : e.notes.map((n) => (n.id === id ? { ...n, note: text.trim() } : n))
    return { ...e, notes }
  })
}

export function documentedPairs(papers: Paper[], involving?: string) {
  const sourceById = new Map(papers.map((p) => [p.id, p]))
  return papers
    .flatMap((source) =>
      (source.edges || []).flatMap((edge) => {
        const target = sourceById.get(edge.target)
        if (!target || (involving && source.id !== involving && target.id !== involving)) return []
        return (edge.notes || []).map((note) => ({ source, target, kind: edge.kind, note }))
      }),
    )
    .sort((a, b) => b.note.at - a.note.at)
}
