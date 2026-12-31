import { BodyIndex, type BodyMessage } from './fulltext'

const index = new BodyIndex()
self.onmessage = (event: MessageEvent<BodyMessage>) => {
  const m = event.data
  const port = event.ports[0]
  try {
    if (m.kind === 'query') port.postMessage(index.query(m.q, m.ids, m.limit))
    else {
      if (m.kind === 'retain') index.retain(m.docs)
      else m.pages.forEach((p) => index.put(p))
      port.postMessage(true)
    }
  } catch {
    port.postMessage(null)
  } finally {
    port.close()
  }
}
