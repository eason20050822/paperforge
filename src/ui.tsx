import { useEffect, useRef, type ButtonHTMLAttributes, type ReactNode } from 'react'
import { Check, ChevronDown, Circle, CircleCheck, Clock3, Star, X } from 'lucide-react'
import { highlightParts, statuses, type Paper, type Status } from './model'

export type Patch = (
  p: Paper,
  changes: Partial<Paper>,
  rename?: { from: string; to: string },
) => void
export type Notify = (message: string) => void

export function Icon({
  label,
  children,
  className = '',
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={'icon ' + className}
      {...props}
    >
      {children}
    </button>
  )
}
export function Logo() {
  return (
    <span className="brand flex items-center">
      <svg aria-hidden viewBox="0 0 36 36" width="33" height="33">
        <path fill="#4336a5" d="M3 10.5 18 3l15 7.5v7L18 25 3 17.5z" />
        <path fill="#6756d7" d="M3 19.2 18 27l15-7.8v6.3L18 33 3 25.5z" />
        <path fill="#8b7ef4" d="M3 10.5 18 3l15 7.5L18 18z" />
        <path fill="#d9d4ff" d="M10.6 14.3 25.5 6.8l4 2L14.6 16.3v7l-4-2z" />
        <path fill="#4e3cb9" d="M18 27v6l15-7.5v-6.3z" />
      </svg>
      PaperForge
    </span>
  )
}
export function PdfIcon() {
  return (
    <svg className="pdf-icon" viewBox="0 0 26 30" width="23" height="27" aria-hidden>
      <path
        d="M4 3.9A2.4 2.4 0 0 1 6.4 1.5h10.3L23 8v17.5a2.4 2.4 0 0 1-2.4 2.4H6.4A2.4 2.4 0 0 1 4 25.5z"
        fill="var(--surface)"
        stroke="currentColor"
        strokeWidth="1.45"
      />
      <path
        d="M16.1 2v5a1.4 1.4 0 0 0 1.4 1.4h5"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.45"
      />
      <rect x="1" y="13" rx="2" width="21" height="10" fill="currentColor" />
      <text
        x="11.5"
        y="20.6"
        fill="white"
        fontWeight="700"
        fontSize="7.5"
        textAnchor="middle"
        fontFamily="Arial"
      >
        PDF
      </text>
    </svg>
  )
}
export function StatusControl({
  status,
  onChange,
}: {
  status: Status
  onChange?: (s: Status) => void
}) {
  const index = statuses.indexOf(status)
  const Glyph = [Circle, Clock3, CircleCheck][index]
  return (
    <span className={'status status-' + index}>
      <Glyph size={14} />
      {status}
      {onChange && (
        <>
          <ChevronDown size={13} />
          <select
            aria-label="阅读状态"
            value={status}
            onChange={(e) => onChange(e.target.value as Status)}
          >
            {statuses.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </>
      )}
    </span>
  )
}
export function Stars({ rating, rate }: { rating: number; rate?: (r: number) => void }) {
  return (
    <span className="stars flex items-center" aria-label={'评分 ' + rating + ' 星'}>
      {[1, 2, 3, 4, 5].map((n) => (
        <button
          type="button"
          key={n}
          aria-label={n + ' 星'}
          disabled={!rate}
          title={rating === n ? '取消评分' : n + ' 星'}
          onClick={() => rate?.(n === rating ? 0 : n)}
          className={n <= rating ? 'lit' : ''}
        >
          <Star size={17} fill={n <= rating ? 'currentColor' : 'none'} strokeWidth={1.65} />
        </button>
      ))}
    </span>
  )
}
export function Mark({ text, q }: { text: string; q: string }) {
  return (
    <>{highlightParts(text, q).map((part, i) => (i % 2 ? <mark key={i}>{part}</mark> : part))}</>
  )
}
export function Modal({
  title,
  children,
  close,
  className = '',
}: {
  title: string
  children: ReactNode
  close: () => void
  className?: string
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const el = ref.current!
    el.showModal()
    const target = el.querySelector<HTMLElement>('[data-focus]')
    if (target) target.focus()
    return () => el.close()
  }, [])
  return (
    <dialog
      aria-label={title}
      ref={ref}
      className={'modal ' + className}
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current) close()
      }}
    >
      <div>
        <header className="flex justify-between items-center gap-4">
          <h2>{title}</h2>
          <Icon label="关闭" onClick={close}>
            <X />
          </Icon>
        </header>
        {children}
      </div>
    </dialog>
  )
}

export function CheckBox({
  checked,
  onChange,
  label,
}: {
  checked: boolean
  onChange: () => void
  label: string
}) {
  return (
    <label className={'check ' + (checked ? 'selected' : '')} onClick={(e) => e.stopPropagation()}>
      <input type="checkbox" aria-label={label} checked={checked} onChange={onChange} />
      {checked && <Check size={13} strokeWidth={3} />}
    </label>
  )
}
