import { useState } from 'react'
import { ChevronDown, Forward, MessagesSquare, Reply } from 'lucide-react'
import type { MailMessage } from '@/lib/outlookMailbox'

/**
 * The whole conversation of a message opened from a Company Profile: every message this mailbox can
 * read, oldest first. The message that was clicked is marked; others expand in place.
 */
export function ConversationThread({ thread, selectedId, onReply, onForward }: { thread: { anchorId: string; messages: MailMessage[] }; selectedId: string; onReply: (m: MailMessage) => void; onForward: (m: MailMessage) => void }) {
  const [open, setOpen] = useState<Set<string>>(() => new Set())
  const toggle = (id: string) => setOpen((prev) => {
    const next = new Set(prev)
    if (next.has(id)) next.delete(id)
    else next.add(id)
    return next
  })
  return (
    <section className="mt-4 rounded-md border border-[#e0e0e0]" aria-label="Conversation" data-testid="email-conversation">
      <h3 className="flex items-center gap-1.5 border-b border-[#e0e0e0] bg-[#fafafa] px-3 py-2 text-xs font-semibold text-[#424242]">
        <MessagesSquare className="h-3.5 w-3.5" /> Conversation · {thread.messages.length} messages, oldest first
      </h3>
      <ol className="divide-y divide-[#f0f0f0]">
        {thread.messages.map((m) => {
          const current = m.id === selectedId
          const expanded = open.has(m.id)
          return (
            <li key={m.id} className={current ? 'bg-[#ebf3fc]' : ''} data-testid={`email-conversation-${m.id}`} aria-current={current ? 'true' : undefined}>
              <div className="flex items-start gap-2 px-3 py-2">
                <button type="button" onClick={() => !current && toggle(m.id)} className="min-w-0 flex-1 text-left" disabled={current}>
                  <span className="flex flex-wrap items-center gap-x-2 text-sm">
                    <span className="font-semibold text-[#242424]">{m.fromName || m.from}</span>
                    <span className="text-xs text-[#616161]">{new Date(m.at).toLocaleString()}</span>
                    {m.id === thread.anchorId && <span className="rounded bg-[#0f6cbd] px-1.5 py-0.5 text-[10px] font-semibold text-white">Opened from company</span>}
                    {current && m.id !== thread.anchorId && <span className="rounded bg-[#424242] px-1.5 py-0.5 text-[10px] font-semibold text-white">Shown below</span>}
                  </span>
                  {current ? (
                    <span className="block text-xs text-[#616161]">Full message shown below.</span>
                  ) : (
                    <span className={`block text-xs text-[#424242] ${expanded ? 'whitespace-pre-wrap' : 'truncate'}`}>{expanded ? m.body || m.preview : m.preview}</span>
                  )}
                </button>
                {!current && (
                  <span className="flex shrink-0 items-center gap-1">
                    <button type="button" onClick={() => onReply(m)} aria-label="Reply to this message" className="rounded p-1 text-[#616161] hover:bg-[#f0f0f0]">
                      <Reply className="h-3.5 w-3.5" />
                    </button>
                    <button type="button" onClick={() => onForward(m)} aria-label="Forward this message" className="rounded p-1 text-[#616161] hover:bg-[#f0f0f0]">
                      <Forward className="h-3.5 w-3.5" />
                    </button>
                    <button type="button" onClick={() => toggle(m.id)} aria-label={expanded ? 'Collapse' : 'Expand'} className="rounded p-1 text-[#616161] hover:bg-[#f0f0f0]">
                      <ChevronDown className={`h-3.5 w-3.5 transition-transform ${expanded ? 'rotate-180' : ''}`} />
                    </button>
                  </span>
                )}
              </div>
            </li>
          )
        })}
      </ol>
    </section>
  )
}
