import { useSyncExternalStore } from 'react'
import { openDB, type DBSchema } from 'idb'
import BodyWorker from './body.worker?worker&inline'
import type { BodyMessage, PageSource, PageText, QueryResult } from './fulltext'
import type { Paper } from './model'
import { getPDF } from './storage'
import { makePDFWorker, openPDF, readPage } from './pdf'

// Isolate the disposable cache so existing v1/v2 documents never need a blocking
// version upgrade. Multiple pages may be read at once, only one is parsed at a time.
interface Cache extends DBSchema {
  pages: { key: [string, string, number]; value: PageText }
}
const cache = openDB<Cache>('PaperForge.fulltext', 1, {
  upgrade(d) {
    d.createObjectStore('pages', { keyPath: ['id', 'stamp', 'page'] })
  },
}).catch(() => null)
type Progress = {
  total: number
  done: number
  cached: number
  empty: number
  errors: number
  active: boolean
  temporary: boolean
  revision: number
}
const initial: Progress = {
  total: 0,
  done: 0,
  cached: 0,
  empty: 0,
  errors: 0,
  active: false,
  temporary: false,
  revision: 0,
}

class BodyEngine {
  private worker?: Worker
  private pdfWorker?: ReturnType<typeof makePDFWorker>
  private epoch = 0
  private manifest = ''
  private docs: PageSource[] = []
  private first = ''
  private progress = { ...initial }
  private listeners = new Set<() => void>()
  private queue = Promise.resolve()
  private loaded = new Map<string, { stamp: string; count: number; empty: number }>()
  private lastUpdate = 0
  private requests = new Set<() => void>()
  subscribe = (fn: () => void) => {
    this.listeners.add(fn)
    return () => {
      this.listeners.delete(fn)
    }
  }
  snapshot = () => this.progress
  private report(progress: Progress) {
    this.progress = { ...progress, revision: this.progress.revision + 1 }
    this.lastUpdate = Date.now()
    this.listeners.forEach((fn) => fn())
  }
  private send<T>(m: BodyMessage): Promise<T> {
    if (!this.worker) {
      this.worker = new BodyWorker()
      this.worker.onerror = () => {
        for (const cancel of this.requests) cancel()
        this.worker?.terminate()
        this.worker = undefined
        this.loaded.clear()
      }
    }
    const worker = this.worker
    return new Promise((resolve, reject) => {
      const { port1, port2 } = new MessageChannel()
      const finish = (value?: T) => {
        this.requests.delete(cancel)
        port1.close()
        if (!value) reject(Error('正文索引暂不可用'))
        else resolve(value)
      }
      const cancel = () => finish()
      this.requests.add(cancel)
      port1.onmessage = (e) => finish(e.data)
      port1.onmessageerror = cancel
      worker.postMessage(m, [port2])
    })
  }
  query(q: string, ids: string[], limit: number) {
    return this.send<QueryResult>({ kind: 'query', q, ids, limit })
  }
  sync(papers: Paper[], first?: string) {
    this.first = first || ''
    const docs = papers
      .filter((p) => p.pages > 0)
      .map((p) => ({
        id: p.id,
        pages: p.pages,
        stamp: '2-' + (p.pdfKey || [p.added, p.size, p.pages].join('-')),
      }))
    const key = JSON.stringify(docs)
    if (key === this.manifest) return
    this.docs = docs
    this.manifest = key
    this.start(false)
  }
  rebuild = () => this.start(true)
  private start(force: boolean) {
    const epoch = ++this.epoch
    const docs = this.docs
    const progress = { ...initial, active: true, total: docs.reduce((n, p) => n + p.pages, 0) }
    this.report(progress)
    this.queue = this.queue
      .then(async () => {
        if (force) this.loaded.clear()
        const keep = new Map(docs.map((d) => [d.id, d]))
        const db = await cache
        progress.temporary = !db
        if (db)
          try {
            if (force) await db.clear('pages')
            else {
              const keys = await db.getAllKeys('pages')
              const stale = keys.filter(([id, stamp, page]) => {
                const d = keep.get(id)
                return !d || stamp !== d.stamp || page > d.pages
              })
              if (stale.length) {
                const tx = db.transaction('pages', 'readwrite')
                await Promise.all([...stale.map((k) => tx.store.delete(k)), tx.done])
              }
            }
          } catch {
            progress.temporary = true
          }
        if (epoch !== this.epoch) return
        await this.send({ kind: 'retain', docs: force ? [] : docs })
        for (const [id, old] of this.loaded) {
          if (keep.get(id)?.stamp !== old.stamp) this.loaded.delete(id)
          else {
            progress.done += old.count
            progress.cached += old.count
            progress.empty += old.empty
          }
        }
        const pending = docs.filter((d) => d.pages !== this.loaded.get(d.id)?.count)
        const advance = () => {
          if (epoch === this.epoch && Date.now() - this.lastUpdate >= 110) this.report(progress)
        }
        advance()
        while (pending.length && epoch === this.epoch) {
          const [doc] = pending.splice(
            Math.max(
              0,
              pending.findIndex((d) => d.id === this.first),
            ),
            1,
          )
          const { id, pages, stamp } = doc
          const state = this.loaded.get(id) || { stamp, count: 0, empty: 0 }
          this.loaded.set(id, state)
          let task: ReturnType<typeof openPDF> | undefined
          let n = state.count + 1
          try {
            while (n <= pages && epoch === this.epoch) {
              const cached: PageText[] =
                !progress.temporary && db
                  ? await db
                      .getAll(
                        'pages',
                        IDBKeyRange.bound([id, stamp, n], [id, stamp, Math.min(n + 15, pages)]),
                      )
                      .catch(() => [] as PageText[])
                  : []
              const batch: PageText[] = []
              for (const row of cached) {
                if (row.page !== n + batch.length) break
                batch.push(row)
              }
              if (batch.length) progress.cached += batch.length
              else {
                if (!task) {
                  const bytes = await (await getPDF(id)).arrayBuffer()
                  if (epoch !== this.epoch) break
                  this.pdfWorker ??= makePDFWorker()
                  task = openPDF(bytes, this.pdfWorker)
                }
                const pdf = await task.promise
                let text = ''
                try {
                  text = await readPage(pdf, n)
                } catch {
                  progress.errors++
                  progress.done++
                  n++
                  advance()
                  continue
                }
                const row = { id, stamp, page: n, text }
                if (epoch !== this.epoch) break
                if (db && !progress.temporary)
                  try {
                    await db.put('pages', row)
                  } catch {
                    progress.temporary = true
                  }
                batch.push(row)
              }
              if (epoch !== this.epoch) break
              await this.send({ kind: 'add', pages: batch })
              progress.done += batch.length
              const empty = batch.filter((p) => !p.text).length
              progress.empty += empty
              if (n === state.count + 1) {
                state.count += batch.length
                state.empty += empty
              }
              n += batch.length
              advance()
              if (n <= pages && pending.some((d) => d.id === this.first) && state.count === n - 1) {
                pending.push(doc)
                break
              }
            }
          } catch {
            progress.errors += pages - n + 1
            progress.done += pages - n + 1
          } finally {
            if (task) await task.destroy().catch(() => {})
          }
        }
        if (epoch === this.epoch) this.report({ ...progress, active: false })
      })
      .catch(() => {
        if (epoch === this.epoch)
          this.report({
            ...progress,
            active: false,
            errors: Math.max(1, progress.total - progress.done),
          })
      })
  }
}
export const bodyIndex = new BodyEngine()
export const useProgress = () => useSyncExternalStore(bodyIndex.subscribe, bodyIndex.snapshot)
