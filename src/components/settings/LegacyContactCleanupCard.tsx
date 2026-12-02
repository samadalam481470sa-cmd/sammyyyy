import { useMemo, useState } from 'react'
import { useData } from '@/data/DataContext'
import { mockContacts } from '@/data/mockModules'
import { seedV2Contacts } from '@/data/sprintSeedV2'
import { useContacts } from '@/hooks/useContacts'
import { useEngagements } from '@/hooks/useCompanyData'
import { useCrmMeetings } from '@/hooks/useCrmMeetings'
import { useWorkspaceRole } from '@/lib/workspaceSync'
import { planLegacyContactCleanup } from '@/lib/legacyContactCleanup'

const SEED_CONTACT_IDS = new Set([...mockContacts, ...seedV2Contacts].map((c) => c.id))
const CONFIRM_WORD = 'REMOVE OLD CONTACTS'

/** Targeted, previewed removal of the old "Alex …" sample contacts. Repeatable; real contacts are never touched. */
export function LegacyContactCleanupCard() {
  const { applyDemoReset } = useData()
  const contacts = useContacts()
  const engagements = useEngagements()
  const meetingsApi = useCrmMeetings()
  const role = useWorkspaceRole()
  const [open, setOpen] = useState(false)
  const [typed, setTyped] = useState('')
  const [running, setRunning] = useState(false)
  const [note, setNote] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const plan = useMemo(
    () => (open ? planLegacyContactCleanup({ contacts: contacts.items, seedContactIds: SEED_CONTACT_IDS, engagements: engagements.items, meetings: meetingsApi.meetings }) : null),
    [open, contacts.items, engagements.items, meetingsApi.meetings],
  )

  const run = async () => {
    if (!plan || typed.trim() !== CONFIRM_WORD || !plan.remove.length) return
    setRunning(true)
    setError(null)
    try {
      // Detach first (this person's own Meeting History, then shared engagements), then remove.
      for (const meeting of plan.meetings) await meetingsApi.save(meeting)
      const result = await applyDemoReset({
        upsert: { companies: [], opportunities: [], contacts: [], tasks: [], engagements: plan.engagements },
        remove: { companies: [], opportunities: [], contacts: plan.remove.map((c) => c.id), tasks: [], engagements: [], followUps: [], documents: [] },
        kept: { opportunities: 0, companies: 0, contacts: plan.keep, tasks: 0, engagements: 0, documents: 0 },
        warnings: [],
      })
      setNote(`Removed ${plan.remove.length} old sample contact${plan.remove.length === 1 ? '' : 's'} (${result.applied} changes saved${result.skipped ? `, ${result.skipped} skipped because they changed first — run it again` : ''}).`)
      setTyped('')
      setOpen(false)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'The cleanup did not finish; run it again.')
    } finally {
      setRunning(false)
    }
  }

  return (
    <section data-testid="settings-legacy-contacts" className="min-w-0 rounded-xl border border-border bg-surface p-4 shadow-(--shadow-card)">
      <h2 className="font-brand text-base font-bold text-navy-900">Old Sample Contacts</h2>
      <p className="mt-1 text-sm leading-relaxed text-ink-muted">
        Removes the old sample contacts from before the Company A–T refresh (for example “Alex A”, “Alex AB”, addresses on fictional-demo.test). The new demo contacts, the Company A Outlook test contact and every contact people created are kept.
      </p>
      {!open ? (
        <button type="button" onClick={() => setOpen(true)} className="mt-2 inline-flex h-9 items-center rounded-lg border border-border px-3 text-sm font-semibold hover:bg-canvas" data-testid="legacy-contacts-preview">
          Preview cleanup
        </button>
      ) : (
        plan && (
          <div className="mt-3 space-y-2 rounded-lg border border-border bg-canvas p-3 text-xs" data-testid="legacy-contacts-plan">
            <p className="text-ink">
              <span className="font-semibold">{plan.remove.length}</span> to remove · <span className="font-semibold">{plan.keep}</span> kept · {plan.engagements.length} engagement{plan.engagements.length === 1 ? '' : 's'} and {plan.meetings.length} of your meeting{plan.meetings.length === 1 ? '' : 's'} will drop the removed people from their participants.
            </p>
            {plan.remove.length > 0 && (
              <details open={plan.remove.length <= 12}>
                <summary className="cursor-pointer font-semibold text-navy-900">Contacts to remove</summary>
                <ul className="mt-1 max-h-56 overflow-y-auto pl-1 text-ink-muted">
                  {plan.remove.map((c) => (
                    <li key={c.id} className="truncate">
                      {c.name} · {c.email || 'no email'} · {c.company || 'no company'} <span className="text-ink-subtle">({c.id})</span>
                    </li>
                  ))}
                </ul>
              </details>
            )}
            {plan.review.length > 0 && (
              <p className="text-attention">
                {plan.review.length} contact{plan.review.length === 1 ? ' looks' : 's look'} old but {plan.review.length === 1 ? 'was' : 'were'} not created by the sample data, so {plan.review.length === 1 ? 'it is' : 'they are'} kept: {plan.review.map((c) => c.name).join(', ')}. Delete {plan.review.length === 1 ? 'it' : 'them'} from Contacts if you are sure.
              </p>
            )}
            {!plan.remove.length ? (
              <p className="text-ink">Nothing to remove: no old sample contacts are left.</p>
            ) : role === 'viewer' ? (
              <p className="text-ink-muted">Your account can view records but not change them.</p>
            ) : (
              <div className="flex flex-wrap items-center gap-2">
                <label className="text-ink">
                  Type <span className="font-semibold">{CONFIRM_WORD}</span>:
                  <input value={typed} onChange={(e) => setTyped(e.target.value)} className="ml-2 h-8 w-44 rounded-md border border-border px-2 text-sm" data-testid="legacy-contacts-confirm" />
                </label>
                <button type="button" disabled={running || typed.trim() !== CONFIRM_WORD} onClick={() => void run()} className="h-8 rounded-lg bg-navy-900 px-3 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:bg-border disabled:text-ink-muted" data-testid="legacy-contacts-apply">
                  {running ? 'Removing…' : 'Remove old contacts'}
                </button>
              </div>
            )}
            <button type="button" disabled={running} onClick={() => setOpen(false)} className="h-8 rounded-lg border border-border px-3 text-sm font-semibold">
              Close
            </button>
          </div>
        )
      )}
      {note && <p className="mt-2 text-sm text-navy-800">{note}</p>}
      {error && <p className="mt-2 text-sm text-attention">{error}</p>}
    </section>
  )
}
