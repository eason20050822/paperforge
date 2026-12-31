import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import {
  disabledAssist,
  endpoint,
  fieldDecision,
  parseDraft,
  requestNotes,
  schema,
  textLimit,
  type AssistConfig,
} from '../src/assist'
import { emptyNotes, keys, type Paper } from '../src/model'

const sample = {
  ...emptyNotes,
  question: '识别问题',
  method: '示例方法',
  bibtex: '@misc{demo, title={example}}',
}
const received: { path: string; key?: string; body: Record<string, unknown> }[] = []
const server = createServer(async (req, res) => {
  let body = ''
  for await (const chunk of req) body += chunk
  const parsed = JSON.parse(body)
  received.push({ path: req.url!, key: req.headers.authorization, body: parsed })
  if (parsed.model === 'timeout') {
    setTimeout(() => res.end('{}'), 120)
    return
  }
  if (parsed.model === 'redirect') {
    res.writeHead(307, { location: '/elsewhere' })
    res.end()
    return
  }
  if (parsed.model.startsWith('status')) {
    res.writeHead(Number(parsed.model.slice(6)))
    res.end('private error details')
    return
  }
  if (parsed.model === 'invalid') {
    res.end('bad response')
    return
  }
  const message = { content: JSON.stringify(sample) }
  const responses: Record<string, unknown> = {
    absent: { choices: [] },
    broken: { choices: [{ message: { content: '{"method":' } }] },
    refusal: { choices: [{ message: { refusal: 'No' } }] },
    truncated: { choices: [{ finish_reason: 'length', message }] },
    error: { error: 'private details' },
  }
  res.setHeader('Content-Type', 'application/json')
  res.end(
    JSON.stringify(
      responses[parsed.model] ??
        (req.url === '/api/chat' ? { message } : { choices: [{ message }] }),
    ),
  )
})
let config: AssistConfig
beforeAll(async () => {
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  config = {
    ...disabledAssist,
    enabled: true,
    endpoint: 'http://127.0.0.1:' + (server.address() as AddressInfo).port,
    token: 'test-only',
  }
})
afterAll(() => {
  server.closeAllConnections()
  server.close()
})

describe('模型 HTTP 协议', () => {
  it('never makes a request while disabled, for an empty document or after cancellation', async () => {
    const before = received.length
    await expect(requestNotes({ ...config, enabled: false }, 'text')).rejects.toThrow('开启')
    await expect(requestNotes(config, '  ')).rejects.toThrow('OCR')
    await expect(requestNotes(config, 'text', AbortSignal.abort())).rejects.toThrow('取消')
    expect(received).toHaveLength(before)
  })
  it('sends only bounded text with exact seven-field JSON Schema and explicit authorization', async () => {
    expect(await requestNotes(config, 'a'.repeat(22000))).toEqual(sample)
    const last = received.at(-1)!
    expect(last.path).toBe('/v1/chat/completions')
    expect(last.key).toBe('Bearer test-only')
    expect(last.body).toMatchObject({
      stream: false,
      response_format: { type: 'json_schema', json_schema: { strict: true, schema } },
      messages: [{ role: 'system' }, { role: 'user', content: 'a'.repeat(textLimit) }],
    })
    expect(Object.keys(schema.properties)).toEqual(keys)
    expect(schema.required).toHaveLength(7)
    expect(schema.additionalProperties).toBe(false)
  })
  it('supports native non-streaming Ollama format and omits empty keys', async () => {
    expect(await requestNotes({ ...config, provider: 'ollama', token: '' }, 'pdf')).toEqual(sample)
    expect(received.at(-1)).toMatchObject({
      path: '/api/chat',
      key: undefined,
      body: { format: schema, stream: false },
    })
  })
  it('preserves custom API prefixes and complete paths', async () => {
    const url = config.endpoint + '/proxy/v1/chat/completions'
    expect(
      await requestNotes({ ...config, provider: 'compatible', endpoint: url }, 'text'),
    ).toEqual(sample)
    expect(received.at(-1)?.path).toBe('/proxy/v1/chat/completions')
    expect(endpoint({ ...config, endpoint: config.endpoint + '/v1/' }).href).toBe(
      config.endpoint + '/v1/chat/completions',
    )
    for (const value of [
      'abc',
      'file:///demo',
      'https://abc:xyz@example.org/',
      'https://example.org/?key=123',
    ])
      expect(() => endpoint({ ...config, endpoint: value })).toThrow()
  })
  it.each([400, 401, 403, 404, 429, 500, 503])(
    'handles HTTP %i without surfacing private details',
    async (status) => {
      const message = await requestNotes({ ...config, model: 'status' + status }, 'text').catch(
        (e) => (e as Error).message,
      )
      expect(message).toContain('HTTP ' + status)
      expect(message).not.toContain('private')
    },
  )
  it.each([
    ['invalid', '未返回 JSON'],
    ['broken', '完整 JSON'],
    ['refusal', '未生成'],
    ['error', '返回错误'],
    ['absent', '未返回文本'],
    ['truncated', '截断'],
    ['redirect', '无法连接'],
  ])('handles %s', async (model, error) => {
    const before = received.length
    await expect(requestNotes({ ...config, model }, 'text')).rejects.toThrow(error)
    expect(received.length - before).toBe(1)
  })
  it('bounds time and handles a network failure without retrying', async () => {
    await expect(
      requestNotes({ ...config, model: 'timeout' }, 'text', undefined, 15),
    ).rejects.toThrow('超时')
    const f = vi.spyOn(globalThis, 'fetch').mockRejectedValueOnce(new TypeError('denied'))
    try {
      await expect(requestNotes(config, 'text')).rejects.toThrow('无法连接')
      expect(f).toHaveBeenCalledOnce()
    } finally {
      f.mockRestore()
    }
  })
})
describe('逐字段核对', () => {
  it('rejects arrays, unknown keys, missing keys, empty, null and invalid content', () => {
    for (const value of [
      null,
      [],
      emptyNotes,
      { ...sample, other: 'x' },
      { method: 'only one' },
      { ...sample, method: null },
      { ...sample, data: ['bad'] },
    ]) {
      expect(() => parseDraft(JSON.stringify(value))).toThrow()
    }
    expect(() => parseDraft('```json\n' + JSON.stringify(sample) + '\n```')).toThrow()
  })
  it('retains the exact previous value and protects edits made after adoption', () => {
    const p = {
      ...emptyNotes,
      method: ' 手写记录 \n第二行',
      draft: { values: sample, originals: {}, model: 'x', pages: 2 },
    } as Paper
    const accepted = { ...p, ...fieldDecision(p, 'method', true) }
    expect(accepted.method).toBe(sample.method)
    expect(accepted.question).toBe('')
    expect(fieldDecision(accepted, 'method', false).method).toBe(p.method)
    expect(fieldDecision({ ...accepted, method: '之后修改' }, 'method', false)).toEqual({})
    expect(p.draft!.originals).toEqual({})
  })
})
