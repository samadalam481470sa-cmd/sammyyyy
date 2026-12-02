import { useEffect, useRef, useState } from 'react'
import { AlertTriangle, ChevronDown, Clock } from 'lucide-react'
import type { AttentionLevel, CompanyAttention } from '@/lib/companyAttention'

export const ATTENTION_TONE: Record<AttentionLevel, string> = {
  red: 'border-attention-border bg-[#fdecea] text-[var(--color-danger)]',
  amber: 'border-[#f0e2bd] bg-[#fdf7e7] text-[#8a5a00]',
  blue: 'border-accent-muted bg-accent-soft text-navy-900',
}

/**
 * Compact Needs Attention pill with a chevron. Shows nothing for a healthy company. Clicking it opens
 * the reasons in place (strongest first) without opening the Company Profile.
 */
export function CompanyAttentionBadge({ attention, align = 'right', heading = false, testId = 'company-attention' }: { attention: CompanyAttention; align?: 'left' | 'right'; /** Prefix Needs Attention (profile header). */ heading?: boolean; testId?: string }) {
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    if (!open) return
    const close = (event: MouseEvent) => {
      if (box.current && !box.current.contains(event.target as Node)) setOpen(false)
    }
    const esc = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', close)
    document.addEventListener('keydown', esc)
    return () => {
      document.removeEventListener('mousedown', close)
      document.removeEventListener('keydown', esc)
    }
  }, [open])
  const top = attention.top
  if (!top) return null
  const more = attention.items.length - 1
  const Icon = top.level === 'blue' ? Clock : AlertTriangle
  return (
    <span ref={box} className="relative inline-flex shrink-0" data-testid={testId}>
      <button
        type="button"
        aria-expanded={open}
        aria-label={`Needs attention: ${attention.items.map((item) => item.label).join(', ')}`}
        onClick={(event) => {
          event.stopPropagation()
          event.preventDefault()
          setOpen((value) => !value)
        }}
        onKeyDown={(event) => event.stopPropagation()}
        className={`inline-flex h-6 items-center gap-1 rounded-full border px-2 text-[11px] leading-none font-semibold whitespace-nowrap ${ATTENTION_TONE[top.level]}`}
        data-testid={`${testId}-pill`}
        data-level={top.level}
      >
        <Icon className="h-3 w-3 shrink-0" strokeWidth={2.25} />
        {heading && <span>Needs Attention ·</span>}
        {top.label}
        {more > 0 && <span className="font-normal opacity-80">+{more}</span>}
        <ChevronDown className={`h-3 w-3 shrink-0 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <span
          role="dialog"
          aria-label="Why this needs attention"
          onClick={(event) => event.stopPropagation()}
          className={`absolute top-7 z-30 block w-72 cursor-default rounded-lg border border-border bg-surface p-3 text-left text-xs shadow-lg ${align === 'right' ? 'right-0' : 'left-0'}`}
          data-testid={`${testId}-detail`}
        >
          {attention.items.map((item) => (
            <span key={item.kind} className="mb-2 block last:mb-0">
              <span className={`inline-flex items-center gap-1 rounded-full border px-1.5 py-0.5 text-[10px] font-semibold ${ATTENTION_TONE[item.level]}`}>{item.label}</span>
              <span className="mt-1 block text-ink">{item.detail}</span>
              {item.names.length > 0 && (
                <span className="mt-0.5 block text-ink-muted">
                  {item.names.slice(0, 4).join(' · ')}
                  {item.names.length > 4 ? ` · +${item.names.length - 4} more` : ''}
                </span>
              )}
            </span>
          ))}
        </span>
      )}
    </span>
  )
}
