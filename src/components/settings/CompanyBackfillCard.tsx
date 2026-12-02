import { useMemo, useState } from 'react'
import { useData } from '@/data/DataContext'
import { mockContacts, type ContactRecord } from '@/data/mockModules'
import { useResource } from '@/hooks/useResource'
import { newRecordId, useCompanies } from '@/hooks/useCompanyData'
import { planCompanyBackfill } from '@/lib/companies'

/**
 * One-time, previewed setup: each deal's Entity becomes its Acquisition Target company, and contacts
 * whose Company text matches exactly join it. Existing links are never changed; nothing is deleted.
 */
export function CompanyBackfillCard() {
  const { opportunities, saveOpportunity, logCompanyActivity } = useData()
  const companies = useCompanies()
  const contactsApi = useResource<ContactRecord>('contacts', mockContacts)
  const [showPlan, setShowPlan] = useState(false)
  const [running, setRunning] = useState(false)
  const [note, setNote] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const plan = useMemo(
    () => planCompanyBackfill(opportunities, contactsApi.items, companies.items, () => newRecordId('company'), new Date().toISOString()),
    [opportunities, contactsApi.items, companies.items],
  )
  const nothing = !plan.newCompanies.length && !plan.opportunityLinks.length && !plan.contactCompanies.length
  const nameOf = (id: string) => plan.newCompanies.find((c) => c.id === id)?.name ?? companies.items.find((c) => c.id === id)?.name ?? id

  const apply = async () => {
    setRunning(true)
    setError(null)
    try {
      // Companies first, so every link below points at a record that exists.
      companies.upsertMany(plan.newCompanies)
      for (const company of plan.newCompanies) logCompanyActivity({ message: `Created company ${company.name} from existing deal data`, companyId: company.id, companyName: company.name, type: 'create' })
      for (const link of plan.opportunityLinks) {
        const opp = opportunities.find((row) => row.id === link.opportunityId)
        if (!opp) continue
        await saveOpportunity(opp.id, { companyLinks: [...(opp.companyLinks ?? []), { companyId: link.companyId, role: link.role }] })
      }
      const byId = new Map(contactsApi.items.map((row) => [row.id, row]))
      const linkedContacts: ContactRecord[] = []
      for (const { contactId, companyId } of plan.contactCompanies) {
        const contact = byId.get(contactId)
        if (contact) linkedContacts.push({ ...contact, companyId })
      }
      contactsApi.upsertMany(linkedContacts)
      setNote(`Created ${plan.newCompanies.length} companies, linked ${plan.opportunityLinks.length} deals and ${plan.contactCompanies.length} contacts.`)
      setShowPlan(false)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Some links could not be saved. Nothing was deleted; run it again to finish.')
    } finally {
      setRunning(false)
    }
  }

  return (
    <section data-testid="settings-company-backfill" className="min-w-0 rounded-xl border border-border bg-surface p-4 shadow-(--shadow-card)">
      <h2 className="font-brand text-base font-bold text-navy-900">Company Links</h2>
      <p className="mt-1 text-sm leading-relaxed text-ink-muted">
        Create Relationships companies from existing deals: each deal’s Company Name becomes its Acquisition Target, and contacts whose company text matches exactly are linked. Existing links are kept; nothing is deleted.
      </p>
      {nothing ? (
        <p className="mt-2 text-sm text-ink" data-testid="backfill-nothing">Every deal already has a company link.</p>
      ) : (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <span className="text-sm text-ink">
            Ready: {plan.newCompanies.length} new companies · {plan.opportunityLinks.length} deal links · {plan.contactCompanies.length} contact links
          </span>
          <button type="button" className="inline-flex h-9 items-center rounded-lg border border-border px-3 text-sm font-semibold hover:bg-canvas" onClick={() => setShowPlan((v) => !v)} data-testid="backfill-preview">
            {showPlan ? 'Hide preview' : 'Preview'}
          </button>
        </div>
      )}
      {showPlan && !nothing && (
        <div className="mt-3 max-h-64 overflow-y-auto rounded-lg border border-border bg-canvas p-3 text-xs" data-testid="backfill-plan">
          <p className="font-semibold text-ink">New companies</p>
          <ul className="mb-2 list-disc pl-5 text-ink-muted">
            {plan.newCompanies.map((c) => (
              <li key={c.id}>{c.name}</li>
            ))}
          </ul>
          <p className="font-semibold text-ink">Deal links (Acquisition Target)</p>
          <ul className="mb-2 list-disc pl-5 text-ink-muted">
            {plan.opportunityLinks.map((l) => (
              <li key={l.opportunityId}>
                {opportunities.find((o) => o.id === l.opportunityId)?.projectName} → {nameOf(l.companyId)}
              </li>
            ))}
          </ul>
          <p className="font-semibold text-ink">Contact links</p>
          <ul className="list-disc pl-5 text-ink-muted">
            {plan.contactCompanies.map((l) => (
              <li key={l.contactId}>
                {contactsApi.items.find((c) => c.id === l.contactId)?.name} → {nameOf(l.companyId)}
              </li>
            ))}
            {!plan.contactCompanies.length && <li>None match exactly</li>}
          </ul>
          <button type="button" disabled={running} onClick={() => void apply()} className="mt-3 h-9 rounded-lg bg-navy-900 px-4 text-sm font-semibold text-white disabled:opacity-60" data-testid="backfill-apply">
            {running ? 'Saving…' : 'Create these links'}
          </button>
        </div>
      )}
      {note && <p className="mt-2 text-sm text-navy-800">{note}</p>}
      {error && <p className="mt-2 text-sm text-attention">{error}</p>}
    </section>
  )
}
