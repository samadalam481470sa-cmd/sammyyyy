import { X } from 'lucide-react'
import type { EngagementRecord } from '@/types/companies'

/**
 * Read-only view of correspondence saved to a company, for when the messages are not in this
 * person's own mailbox (someone else saved them). Shows only what was shared.
 */
export function SavedCorrespondence({ row, onClose }: { row: EngagementRecord; onClose: () => void }) {
  const messages = [...(row.emailMessages ?? [])].sort((a, b) => a.sentAt.localeCompare(b.sentAt))
  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center p-4" data-testid="saved-correspondence">
      <button type="button" aria-label="Close" className="absolute inset-0 bg-navy-950/40 backdrop-blur-[2px]" onClick={onClose} />
      <div role="dialog" aria-modal="true" aria-label={row.title} className="relative flex max-h-[85vh] w-full max-w-3xl flex-col rounded-xl bg-white shadow-xl">
        <div className="flex items-start justify-between gap-3 border-b border-[#e0e0e0] px-5 py-3">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold tracking-[0.08em] text-[#0f6cbd] uppercase">Saved to company records</p>
            <h2 className="truncate text-base font-semibold">{row.title}</h2>
            <p className="text-xs text-[#616161]">
              {messages.length} message{messages.length === 1 ? '' : 's'} · saved by {row.createdBy}. These messages are not in your own mailbox, so the shared copy is shown.
            </p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close saved email" className="rounded-md p-1 hover:bg-[#f5f5f5]">
            <X className="h-4 w-4" />
          </button>
        </div>
        <ol className="min-h-0 flex-1 divide-y divide-[#e0e0e0] overflow-y-auto">
          {messages.map((m) => (
            <li key={m.messageId} className="px-5 py-3">
              <p className="text-sm font-semibold">{m.subject}</p>
              <p className="text-xs text-[#616161]">
                From {m.from} · {new Date(m.sentAt).toLocaleString()}
                {m.to.length ? ` · To ${m.to.join(', ')}` : ''}
              </p>
              <pre className="mt-2 font-sans text-sm leading-relaxed whitespace-pre-wrap text-[#242424]">{m.bodyText}</pre>
              {m.attachments.length > 0 && <p className="mt-1 text-xs text-[#616161]">Attachments: {m.attachments.map((a) => a.name).join(', ')}</p>}
            </li>
          ))}
        </ol>
      </div>
    </div>
  )
}
