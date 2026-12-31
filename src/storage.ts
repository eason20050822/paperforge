import { openDB, type DBSchema } from 'idb'
import { demoRecords } from './demo'
import { validWriting, type Writing } from './writing'
import { validKey } from './references'
import { validRegion, serializable, hydrateImages } from './region'
import { decode, openPDF } from './pdf'
import {
  columns,
  keys,
  relations,
  colors,
  statuses,
  validPublication,
  type Paper,
  type Column,
} from './model'

interface Library extends DBSchema {
  papers: { key: string; value: Paper }
  files: { key: string; value: Blob }
  settings: { key: string; value: unknown }
}
const db = openDB<Library>('PaperForge', 1, {
  upgrade(d) {
    d.createObjectStore('papers', { keyPath: 'id' })
    d.createObjectStore('files')
    d.createObjectStore('settings')
  },
})
// IndexedDB can abort an unfinished transaction during navigation. Keep only the
// uncommitted edits in a short-lived journal; PDF bytes never enter localStorage.
const journalKey = 'paperforge.pending.'
const outstanding = new Map<string, Paper>()
const writingKey = 'paperforge.pendingWriting'
let pendingDraft: Writing | undefined
function clearDraft() {
  try {
    localStorage.removeItem(writingKey)
  } catch {
    /* Browser storage can be restricted. */
  }
}
export async function loadWriting() {
  const database = await db
  const saved = (await database.get('settings', 'writing')) as Writing | undefined
  let pending: Writing | undefined
  try {
    pending = JSON.parse(localStorage.getItem(writingKey) || 'null')
  } catch {
    /* Ignore an incomplete journal. */
  }
  if (pending && validWriting(pending) && (!saved || pending.updated > saved.updated)) {
    await saveWriting(pending)
    return pending
  }
  if (pending) clearDraft()
  return saved
}
export async function saveWriting(w: Writing) {
  pendingDraft = w
  await (await db).put('settings', w, 'writing')
  if (pendingDraft === w) {
    pendingDraft = undefined
    clearDraft()
  }
}
function clearIfCurrent(p: Paper) {
  try {
    const key = journalKey + p.id
    const item = localStorage.getItem(key)
    if (item && JSON.parse(item).updated === p.updated) localStorage.removeItem(key)
  } catch {
    /* IndexedDB still works when Web Storage is disabled. */
  }
}
function journal() {
  if (pendingDraft) {
    try {
      localStorage.setItem(writingKey, JSON.stringify(pendingDraft))
    } catch {
      /* The unload warning remains active. */
    }
  }
  for (const p of outstanding.values()) {
    try {
      localStorage.setItem(journalKey + p.id, JSON.stringify(p))
    } catch {
      /* Keep the tab warning if storage is full. */
    }
  }
}
window.addEventListener('pagehide', journal)
window.addEventListener('beforeunload', journal)
document.addEventListener('visibilitychange', () => {
  if (document.hidden) journal()
})

export async function saveEdit(p: Paper, draft?: Writing) {
  outstanding.set(p.id, p)
  if (draft) pendingDraft = draft
  await savePaper(p, undefined, draft)
  if (draft && pendingDraft === draft) {
    pendingDraft = undefined
    clearDraft()
  }
  if (outstanding.get(p.id) === p) {
    outstanding.delete(p.id)
    clearIfCurrent(p)
  }
}
export async function loadLibrary() {
  const d = await db
  if (!(await d.get('settings', 'initialized'))) {
    const records = await demoRecords([])
    const tx = d.transaction(['papers', 'files', 'settings'], 'readwrite')
    if (!(await tx.objectStore('settings').get('initialized'))) {
      for (const { p, pdf } of records) {
        void tx.objectStore('papers').put(p)
        void tx.objectStore('files').put(pdf, p.id)
      }
      void tx.objectStore('settings').put(true, 'initialized')
    }
    await tx.done
  }
  const all = await d.getAll('papers')
  for (const [i, p] of all.entries()) {
    let cached: Paper | undefined
    try {
      const item = localStorage.getItem(journalKey + p.id)
      if (!item) continue
      cached = JSON.parse(item)
      if (!cached || cached.id !== p.id) continue
      // The short-lived JSON journal only contains the editable figure metadata.
      // Reattach immutable image bytes from the last committed IndexedDB record.
      for (const e of cached.excerpts)
        if (e.region) {
          const saved = p.excerpts.find((other) => other.id === e.id)
          if (saved?.region) e.region.png = saved.region.png
        }
      validate(cached)
    } catch {
      continue
    }
    if (cached.updated >= p.updated) {
      await savePaper(cached)
      all[i] = cached
    }
    clearIfCurrent(cached)
  }
  return all.sort((a, b) => b.added - a.added)
}
export async function savePaper(p: Paper, file?: Blob, draft?: Writing) {
  const database = await db
  if (!file && !draft) {
    await database.put('papers', p)
    return
  }
  // A key rename must reach storage together with its updated citations.
  const tx = database.transaction(['papers', 'files', 'settings'], 'readwrite')
  void tx.objectStore('papers').put(p)
  if (file) void tx.objectStore('files').put(file, p.id)
  if (draft) void tx.objectStore('settings').put(draft, 'writing')
  await tx.done
}
export async function addExamples(papers: Paper[]) {
  const records = await demoRecords(papers)
  const tx = (await db).transaction(['papers', 'files'], 'readwrite')
  await Promise.all([
    ...records.flatMap(({ p, pdf }) => [
      tx.objectStore('papers').add(p),
      tx.objectStore('files').add(pdf, p.id),
    ]),
    tx.done,
  ])
  return records.length
}
export async function addCards(ps: Paper[]) {
  const tx = (await db).transaction('papers', 'readwrite')
  await Promise.all([...ps.map((p) => tx.store.add(p)), tx.done])
}
export async function removePaper(id: string, incoming: Paper[] = []) {
  const tx = (await db).transaction(['papers', 'files'], 'readwrite')
  for (const other of incoming) void tx.objectStore('papers').put(other)
  void tx.objectStore('papers').delete(id)
  void tx.objectStore('files').delete(id)
  await tx.done
  outstanding.delete(id)
  localStorage.removeItem(journalKey + id)
  localStorage.removeItem('page-' + id)
}
export async function getPDF(id: string) {
  const blob = await (await db).get('files', id)
  if (!blob) throw Error('本地 PDF 不存在')
  return blob
}
function base64(blob: Blob) {
  return new Promise<string>((resolve, reject) => {
    const fr = new FileReader()
    fr.onload = () => resolve((fr.result as string).split(',')[1])
    fr.onerror = () => reject(fr.error)
    fr.readAsDataURL(blob)
  })
}
export interface Preferences {
  columns: Column[]
  custom: Column[]
  selection: string[]
  theme: 'dark' | 'light'
  plan: string
}
export async function backup(ps: Paper[], preferences: Preferences, writing?: Writing) {
  // Keep the old envelope for libraries that have no authored v3 data.
  const version =
    writing ||
    ps.some(
      (p) =>
        p.excerpts.some((e) => e.region && !e.region.example) ||
        p.edges?.some((e) => e.notes?.length) ||
        p.methods?.length ||
        p.dimensions?.length ||
        p.citekey ||
        p.publication,
    )
      ? 3
      : 2
  const positions = Object.fromEntries(
    ps.map((p) => [p.id, Number(localStorage.getItem('page-' + p.id)) || 1]),
  )
  const parts: BlobPart[] = [
    '{"format":"PaperForge","version":' + version + ',"preferences":',
    JSON.stringify(preferences),
    ',"positions":',
    JSON.stringify(positions),
    writing ? ',"writing":' + JSON.stringify(writing) : '',
    ',"entries":[',
  ]
  for (const [i, p] of ps.entries()) {
    if (i) parts.push(',')
    parts.push(
      new Blob([
        '{"paper":',
        JSON.stringify(await serializable(p)),
        ',"pdf":',
        p.pages ? '"' + (await base64(await getPDF(p.id))) + '"' : 'null',
        '}',
      ]),
    )
  }
  parts.push(']}')
  return new Blob(parts, { type: 'application/json' })
}
export function validate(p: Paper) {
  const valid =
    p &&
    typeof p.id === 'string' &&
    /^[a-z0-9-]+$/i.test(p.id) &&
    [...keys, 'title', 'authors', 'venue', 'year', 'firstPage'].every(
      (k) => typeof p[k as keyof Paper] === 'string',
    ) &&
    Array.isArray(p.tags) &&
    p.tags.every((t) => typeof t === 'string') &&
    statuses.includes(p.status) &&
    Number.isInteger(p.pages) &&
    p.pages >= 0 &&
    Number.isFinite(p.size) &&
    p.size >= 0 &&
    (!p.citekey || validKey(p.citekey)) &&
    (p.publication === undefined || validPublication(p.publication)) &&
    ['abstract', 'doi', 'arxiv', 'citekey', 'lessonId'].every(
      (k) => p[k as keyof Paper] === undefined || typeof p[k as keyof Paper] === 'string',
    ) &&
    [p.topics, p.datasets, p.methods, p.dimensions].every(
      (a) => a === undefined || (Array.isArray(a) && a.every((t) => typeof t === 'string')),
    ) &&
    (p.edges === undefined ||
      (Array.isArray(p.edges) &&
        p.edges.every(
          (e) =>
            e &&
            typeof e.target === 'string' &&
            e.target !== p.id &&
            relations.includes(e.kind) &&
            (e.notes === undefined ||
              (Array.isArray(e.notes) &&
                e.notes.every(
                  (v) =>
                    v &&
                    typeof v.id === 'string' &&
                    /^[a-z0-9-]+$/i.test(v.id) &&
                    typeof v.note === 'string' &&
                    Number.isFinite(v.at) &&
                    Number.isInteger(v.sourcePage) &&
                    v.sourcePage > 0 &&
                    Number.isInteger(v.targetPage) &&
                    v.targetPage > 0,
                ))),
        ))) &&
    (!p.draft ||
      (typeof p.draft.model === 'string' &&
        Number.isInteger(p.draft.pages) &&
        p.draft.originals &&
        typeof p.draft.originals === 'object' &&
        keys.every(
          (k) =>
            typeof p.draft!.values?.[k] === 'string' &&
            (!Object.hasOwn(p.draft!.originals, k) || typeof p.draft!.originals[k] === 'string'),
        ))) &&
    Number.isInteger(p.rating) &&
    p.rating >= 0 &&
    p.rating <= 5 &&
    Number.isFinite(p.updated) &&
    Number.isFinite(p.added) &&
    typeof p.extra === 'object' &&
    p.extra &&
    Object.values(p.extra).every((v) => typeof v === 'string') &&
    Array.isArray(p.excerpts) &&
    new Set(p.excerpts.map((e) => e.id)).size === p.excerpts.length &&
    p.excerpts.every(
      (e) =>
        typeof e.id === 'string' &&
        typeof e.text === 'string' &&
        (e.region === undefined || validRegion(e.region)) &&
        colors.includes(e.color) &&
        Number.isInteger(e.page) &&
        e.page >= 1 &&
        e.page <= p.pages &&
        (!e.rects ||
          (Array.isArray(e.rects) &&
            e.rects.every((r) => Array.isArray(r) && r.length === 4 && r.every(Number.isFinite)))),
    )
  if (!valid) throw Error('备份中的论文信息不完整')
}
export async function importBackup(file: File) {
  const data = JSON.parse(await file.text())
  if (
    data.format !== 'PaperForge' ||
    ![1, 2, 3].includes(data.version) ||
    !Array.isArray(data.entries) ||
    (data.writing !== undefined && !validWriting(data.writing))
  )
    throw Error('无法识别的备份文件')
  const entries: { p: Paper; pdf: Blob | null }[] = []
  const ids = new Set<string>()
  for (const item of data.entries) {
    const p: Paper = item.paper
    await hydrateImages(p)
    validate(p)
    if (ids.has(p.id)) throw Error('备份含重复记录')
    ids.add(p.id)
    if (!p.pages) {
      if (data.version < 2 || item.pdf !== null || p.size || p.excerpts.length)
        throw Error('题录附件不一致')
      entries.push({ p, pdf: null })
      continue
    }
    const pdf = new Blob([decode(item.pdf)], { type: 'application/pdf' })
    const t = openPDF(await pdf.arrayBuffer())
    try {
      const doc = await t.promise
      if (doc.numPages !== p.pages) throw Error('PDF 页数不一致')
      await doc.getPage(1)
    } finally {
      await t.destroy()
    }
    entries.push({ p: { ...p, size: pdf.size, pdfKey: crypto.randomUUID() }, pdf })
  }
  const preferences = data.preferences as Preferences
  if (
    !preferences ||
    !Array.isArray(preferences.selection) ||
    !Array.isArray(preferences.columns) ||
    !Array.isArray(preferences.custom) ||
    ![...preferences.columns, ...preferences.custom].every(
      (x) => x && typeof x.label === 'string' && typeof x.key === 'string',
    ) ||
    !preferences.selection.every((id) => typeof id === 'string') ||
    !preferences.columns.length ||
    !preferences.columns.every(
      (c) => Object.hasOwn(columns, c.key) || preferences.custom.some((v) => v.key === c.key),
    ) ||
    !preferences.custom.every((c) => /^extra-[a-z0-9-]+$/i.test(c.key) && c.label.length <= 40) ||
    typeof preferences.plan !== 'string' ||
    !['dark', 'light'].includes(preferences.theme)
  )
    throw Error('备份设置无效')
  const positions = Object.fromEntries(
    entries.map(({ p }) => {
      const page = data.positions?.[p.id]
      return [p.id, Number.isInteger(page) && page >= 1 && page <= p.pages ? page : 1]
    }),
  )
  return { entries, preferences, positions, writing: data.writing as Writing | undefined }
}
export async function restore(
  entries: { p: Paper; pdf: Blob | null }[],
  positions: Record<string, number>,
  writing?: Writing,
) {
  const tx = (await db).transaction(['papers', 'files', 'settings'], 'readwrite')
  if (writing) void tx.objectStore('settings').put(writing, 'writing')
  for (const { p, pdf } of entries) {
    void tx.objectStore('papers').put(p)
    if (pdf) void tx.objectStore('files').put(pdf, p.id)
    else void tx.objectStore('files').delete(p.id)
  }
  await tx.done
  if (writing) {
    pendingDraft = undefined
    clearDraft()
  }
  for (const { p } of entries) {
    outstanding.delete(p.id)
    localStorage.removeItem(journalKey + p.id)
    localStorage.setItem('page-' + p.id, String(positions[p.id]))
  }
}
