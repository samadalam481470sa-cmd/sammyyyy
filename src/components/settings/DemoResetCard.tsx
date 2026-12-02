import { useMemo, useState } from 'react'
import { useData } from '@/data/DataContext'
import { mockContacts, type ContactRecord } from '@/data/mockModules'
import { useResource } from '@/hooks/useResource'
import { useCompanies, useEngagements, useFollowUps } from '@/hooks/useCompanyData'
import { useDealLeads } from '@/hooks/useDealLeads'
import { useWorkspaceRole } from '@/lib/workspaceSync'
import { planDemoReset, type DemoResetPlan } from '@/lib/demoReset'

const CONFIRM_WORD = 'RESET DEMO'

/**
 * Demo-only reset, previewed first. Builds Company A…T around the seeded demo deals and replaces the
 * fictional contacts and tasks. Records people created (anything without a demo id or demo company)
 * are listed as kept and never changed. Running it again changes nothing new.
 */
export function DemoResetCard() {
  const { opportunities, tasks, documents, applyDemoReset } = useData()
  const companies = useCompanies()
  const engagements = useEngagements()
  const followUps = useFollowUps()
  const contacts = useResource<ContactRecord>('contacts', mockContacts)
  const { leads } = useDealLeads()
  const role = useWorkspaceRole()
  const [open, setOpen] = useState(false)
  const [typed, setTyped] = useState('')
  const [running, setRunning] = useState(false)
  const [note, setNote] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [frozen, setFrozen] = useState<DemoResetPlan | null>(null)

  const plan = useMemo(
    () =>
      open
        ? planDemoReset({ opportunities, contacts: contacts.items, tasks, companies: companies.items, engagements: engagements.items, followUps: followUps.items, documents, leads })
        : null,
    [open, opportunities, contacts.items, tasks, companies.items, engagements.items, followUps.items, documents, leads],
  )
  const viewer = role === 'viewer'

  const run = async () => {
    if (!plan || typed.trim() !== CONFIRM_WORD) return
    setRunning(true)
    setError(null)
    setFrozen(plan)
    try {
      const result = await applyDemoReset(plan)
      setNote(
        `Demo data replaced: ${result.applied} record changes saved.${result.skipped ? ` ${result.skipped} were skipped because someone changed them first; run it again to finish.` : ''}${result.blocked.length ? ` ${result.blocked.length} blocked: ${[...new Set(result.blocked)].join(' ')}` : ''}`,
      )
      setTyped('')
      setOpen(false)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'The reset did not finish. Nothing outside the demo data was changed; run it again to finish.')
    } finally {
      setRunning(false)
      setFrozen(null)
    }
  }

  const shown = frozen ?? plan
  const row = (label: string, add: number, remove: number) => (
    <tr key={label} className="border-b border-border/60">
      <td className="py-1 pr-3 text-ink">{label}</td>
      <td className="py-1 pr-3 tabular-nums text-ink">{add}</td>
      <td className="py-1 tabular-nums text-ink">{remove}</td>
    </tr>
  )

  return (
    <section data-testid="settings-demo-reset" className="min-w-0 rounded-xl border border-border bg-surface p-4 shadow-(--shadow-card)">
      <h2 className="font-brand text-base font-bold text-navy-900">Demo Data</h2>
      <p className="mt-1 text-sm leading-relaxed text-ink-muted">
        Replace the fictional demo records with Company A–T, 49 demo deals, fresh contacts and tasks dated from today. Only demo records are changed. Deals, companies and other records people created are kept as they are, and nothing in Outlook or the calendar is touched.
      </p>
      {!open ? (
        <button type="button" onClick={() => setOpen(true)} className="mt-2 inline-flex h-9 items-center rounded-lg border border-border px-3 text-sm font-semibold hover:bg-canvas" data-testid="demo-reset-preview">
          Preview demo reset
        </button>
      ) : (
        shown && (
          <div className="mt-3 space-y-3 rounded-lg border border-border bg-canvas p-3 text-xs" data-testid="demo-reset-plan">
            <table className="w-full text-left">
              <thead className="text-[11px] tracking-[0.06em] text-ink-subtle uppercase">
                <tr>
                  <th className="py-1 pr-3 font-semibold">Demo records</th>
                  <th className="py-1 pr-3 font-semibold">Create / update</th>
                  <th className="py-1 font-semibold">Remove</th>
                </tr>
              </thead>
              <tbody>
                {row('Companies', shown.upsert.companies.length, shown.remove.companies.length)}
                {row('Opportunities', shown.upsert.opportunities.length, shown.remove.opportunities.length)}
                {row('Contacts', shown.upsert.contacts.length, shown.remove.contacts.length)}
                {row('Tasks', shown.upsert.tasks.length, shown.remove.tasks.length)}
                {row('Engagements', 0, shown.remove.engagements.length)}
                {row('Follow-ups', 0, shown.remove.followUps.length)}
                {row('Documents', 0, shown.remove.documents.length)}
              </tbody>
            </table>
            <p className="text-ink" data-testid="demo-reset-kept">
              Kept unchanged (not demo data): {shown.kept.opportunities} deals, {shown.kept.companies} companies, {shown.kept.contacts} contacts, {shown.kept.tasks} tasks, {shown.kept.engagements} engagements, {shown.kept.documents} documents.
            </p>
            {shown.warnings.length > 0 && (
              <ul className="list-disc space-y-0.5 pl-5 text-attention">
                {shown.warnings.map((w) => (
                  <li key={w}>{w}</li>
                ))}
              </ul>
            )}
            <details>
              <summary className="cursor-pointer font-semibold text-navy-900">Company A deals</summary>
              <ul className="mt-1 list-disc pl-5 text-ink-muted">
                {shown.upsert.opportunities
                  .filter((o) => o.companyLinks?.[0]?.companyId === 'co-demo-a')
                  .map((o) => (
                    <li key={o.id}>
                      {o.projectName} · {o.status} · {o.dealLead || 'No deal lead'}
                    </li>
                  ))}
              </ul>
            </details>
            {viewer ? (
              <p className="text-ink-muted">Your account can view records but not change them.</p>
            ) : (
              <div className="flex flex-wrap items-center gap-2">
                <label className="text-ink">
                  Type <span className="font-semibold">{CONFIRM_WORD}</span> to apply:
                  <input value={typed} onChange={(e) => setTyped(e.target.value)} className="ml-2 h-8 w-32 rounded-md border border-border px-2 text-sm" data-testid="demo-reset-confirm" />
                </label>
                <button type="button" disabled={running || typed.trim() !== CONFIRM_WORD} onClick={() => void run()} className="h-8 rounded-lg bg-navy-900 px-3 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:bg-border disabled:text-ink-muted" data-testid="demo-reset-apply">
                  {running ? 'Replacing…' : 'Replace demo data'}
                </button>
                <button type="button" disabled={running} onClick={() => setOpen(false)} className="h-8 rounded-lg border border-border px-3 text-sm font-semibold">
                  Cancel
                </button>
              </div>
            )}
          </div>
        )
      )}
      {note && <p className="mt-2 text-sm text-navy-800">{note}</p>}
      {error && <p className="mt-2 text-sm text-attention">{error}</p>}
    </section>
  )
}
