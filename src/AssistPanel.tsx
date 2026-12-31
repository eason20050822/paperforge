import { useState, useEffect, useRef } from 'react'
import { Check, LoaderCircle, Server, Undo2, X, FilePenLine } from 'lucide-react'
import {
  endpoint,
  validConfig,
  requestNotes,
  fieldDecision,
  type AssistConfig,
  textLimit,
  disabledAssist,
} from './assist'
import { openPDF, readPage } from './pdf'
import { getPDF } from './storage'
import { fields, type Field, type Paper } from './model'
import { type Patch, Icon } from './ui'

export function AssistSettings({
  config,
  apply,
}: {
  config: AssistConfig
  apply: (c: AssistConfig) => void
}) {
  const [form, setForm] = useState(config)
  const [error, setError] = useState('')
  function change(partial: Partial<AssistConfig>) {
    setForm({ ...form, ...partial })
    setError('')
  }
  let address = ''
  try {
    address = endpoint(form).href
  } catch {
    /* show validation on submit */
  }
  return (
    <form
      className="assist-config"
      onSubmit={(e) => {
        e.preventDefault()
        try {
          if (form.enabled) validConfig(form)
          apply(form.enabled ? form : { ...form, token: '' })
        } catch (err) {
          setError((err as Error).message)
        }
      }}
    >
      <label className="enable-assist">
        <Server size={17} />
        <b>精读辅助</b>
        <input
          type="checkbox"
          role="switch"
          aria-label="开启精读辅助"
          checked={form.enabled}
          onChange={(e) => change({ enabled: e.target.checked })}
        />
      </label>
      <p>
        默认关闭。只有点击「AI 提取首稿」时，才会把所选页的纯文本发送到指定端点。PDF
        文件、手写笔记和其他文献都不会发送。
      </p>
      {form.enabled && (
        <div className="form">
          <div className="config-grid">
            <label>
              服务类型
              <select
                aria-label="服务类型"
                value={form.provider}
                onChange={(e) => {
                  const provider = e.target.value as AssistConfig['provider']
                  change({
                    provider,
                    endpoint:
                      provider === 'llama'
                        ? disabledAssist.endpoint
                        : provider === 'ollama'
                          ? 'http://127.0.0.1:11434'
                          : '',
                    model: provider === 'llama' ? 'local-model' : '',
                    token: '',
                  })
                }}
              >
                <option value="llama">llama-server</option>
                <option value="ollama">Ollama</option>
                <option value="compatible">OpenAI 兼容</option>
              </select>
            </label>
            <label>
              读取范围
              <select
                aria-label="读取范围"
                value={form.pages}
                onChange={(e) => change({ pages: Number(e.target.value) })}
              >
                {[1, 2, 3, 4, 5].map((n) => (
                  <option key={n} value={n}>
                    前 {n} 页
                  </option>
                ))}
              </select>
            </label>
          </div>
          <label>
            服务端点
            <input
              type="url"
              required
              autoComplete="off"
              placeholder="https://example.org/v1"
              value={form.endpoint}
              onChange={(e) => change({ endpoint: e.target.value, token: '' })}
            />
          </label>
          <label>
            模型名称
            <input
              required
              autoComplete="off"
              placeholder="填写服务中可用的模型名"
              value={form.model}
              onChange={(e) => change({ model: e.target.value })}
            />
          </label>
          <label>
            API 密钥（可选）
            <input
              type="password"
              autoComplete="new-password"
              placeholder="仅在本页内存中保留"
              value={form.token}
              onChange={(e) => change({ token: e.target.value })}
            />
          </label>
          {address && (
            <p className="endpoint-preview">
              发送至 {address}　最多 {textLimit.toLocaleString()} 字符。请确认此地址可信。
            </p>
          )}
        </div>
      )}
      {error && (
        <p role="alert" className="import-error">
          {error}
        </p>
      )}
      <div className="flex justify-end">
        <button className="btn primary">保存模型设置</button>
      </div>
    </form>
  )
}
export function AssistBar({ p, config, patch }: { p: Paper; config: AssistConfig; patch: Patch }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const ref = useRef<AbortController | null>(null)
  const latest = useRef(p)
  latest.current = p
  const count = Math.min(p.pages, config.pages)
  useEffect(() => {
    setError('')
    setBusy(false)
    return () => ref.current?.abort()
  }, [config])
  async function extract() {
    if (busy) return
    const ac = (ref.current = new AbortController())
    setBusy(true)
    setError('')
    try {
      validConfig(config)
      const docTask = openPDF(await (await getPDF(p.id)).arrayBuffer())
      const parts: string[] = []
      try {
        const pdf = await docTask.promise
        for (let n = 1; n <= count; n++) {
          ac.signal.throwIfAborted()
          const text = await readPage(pdf, n)
          if (text) parts.push(text)
        }
      } finally {
        await docTask.destroy()
      }
      const values = await requestNotes(config, parts.join('\n\n'), ac.signal)
      if (!ac.signal.aborted)
        patch(latest.current, {
          draft: { values, originals: {}, model: config.model, pages: count },
        })
    } catch (err) {
      if (!ac.signal.aborted) setError((err as Error).message)
    } finally {
      if (ref.current === ac) setBusy(false)
    }
  }
  if (!p.draft && (!config.enabled || !p.pages)) return null
  return (
    <div className="assist-bar">
      {p.draft ? (
        <>
          <div className="flex items-center justify-between">
            <b>AI 草稿·待核对</b>
            <button
              className="link"
              onClick={() => {
                if (confirm('结束核对并移除草稿？已采纳的内容会保留，之后无法再通过草稿还原。'))
                  patch(p, { draft: undefined })
              }}
            >
              结束核对
            </button>
          </div>
          <small>
            {p.draft.model} · 前 {p.draft.pages} 页 · 仅采纳的内容会写入笔记
          </small>
        </>
      ) : (
        <div className="flex items-center justify-between gap-2">
          <button className="btn small" disabled={busy} onClick={extract}>
            {busy ? <LoaderCircle className="spin" /> : <FilePenLine />}
            {busy ? '正在提取' : 'AI 提取首稿'}
          </button>
          {busy ? (
            <Icon
              label="取消提取"
              onClick={() => {
                ref.current?.abort()
                setBusy(false)
              }}
            >
              <X />
            </Icon>
          ) : (
            <small title={endpoint(config).href}>
              前 {count} 页 → {endpoint(config).host}
            </small>
          )}
        </div>
      )}
      {error && (
        <p role="alert" className="import-error">
          {error}
        </p>
      )}
    </div>
  )
}

export function Suggestion({ p, field, patch }: { p: Paper; field: Field; patch: Patch }) {
  const draft = p.draft!
  const adopted = Object.hasOwn(draft.originals, field)
  const edited = adopted && p[field] !== draft.values[field]
  return (
    <div className="suggestion">
      <div className="flex items-center justify-between gap-2">
        <b>{edited ? '采纳后已手动编辑' : adopted ? '已采纳' : 'AI 草稿·待核对'}</b>
        {draft.values[field] && !edited && (
          <button
            className="link"
            aria-label={(adopted ? '还原' : '采纳') + fields[field]}
            onClick={() => patch(p, fieldDecision(p, field, !adopted))}
          >
            {adopted ? <Undo2 size={13} /> : <Check size={13} />}
            {adopted ? '还原' : '采纳'}
          </button>
        )}
      </div>
      {!adopted ? (
        <p>{draft.values[field] || '原文中未找到依据'}</p>
      ) : (
        <details>
          <summary>采纳前的内容</summary>
          <p>{draft.originals[field] || '原字段为空'}</p>
        </details>
      )}
    </div>
  )
}
