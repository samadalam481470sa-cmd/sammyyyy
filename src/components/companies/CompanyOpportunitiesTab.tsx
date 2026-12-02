import { useMemo, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { Link2 } from 'lucide-react'
import { useData } from '@/data/DataContext'
import { OpportunityTable } from '@/components/opportunities/OpportunityTable'
import { CenteredModal, ModalHeader } from '@/components/shared/Overlay'
import { SearchSelect } from '@/components/shared/SearchSelect'
import { useSessionState } from '@/hooks/useSessionState'
import { opportunitiesForCompany } from '@/lib/companies'
import { dealIdFromOpportunity } from '@/lib/dealId'
import { opportunityRowState, sortOpportunityRows, type OpportunitySort } from '@/lib/opportunityOrder'
import { COMPANY_ROLES, type CompanyRecord } from '@/types/companies'

/** Every deal linked to this company (all statuses). Rows open the full Opportunity Profile. */
export function CompanyOpportunitiesTab({ company }: { company: CompanyRecord }) {
  const { opportunities, tasks, saveOpportunity, logCompanyActivity } = useData()
  const navigate = useNavigate()
  const location = useLocation()
  const [sort, setSort] = useSessionState<OpportunitySort | null>(`company:${company.id}:oppSort`, null)
  const [linking, setLinking] = useState(false)
  const [pick, setPick] = useState<string | null>(null)
  const [role, setRole] = useState<string>('Acquisition Target')
  const [error, setError] = useState<string | null>(null)
  const linked = useMemo(() => opportunitiesForCompany(company.id, opportunities), [company.id, opportunities])
  const rows = useMemo(() => sortOpportunityRows(linked.map((opp) => opportunityRowState(opp, tasks)), sort), [linked, tasks, sort])
  const choices = opportunities
    .filter((opp) => !linked.some((row) => row.id === opp.id))
    .sort((a, b) => (a.projectNumber ?? 0) - (b.projectNumber ?? 0))
    .map((opp) => ({ id: opp.id, label: opp.projectName, detail: `${dealIdFromOpportunity(opp)} · ${opp.entityName}` }))

  const link = async () => {
    const opp = opportunities.find((row) => row.id === pick)
    if (!opp) return setError('Choose an opportunity.')
    try {
      await saveOpportunity(opp.id, { companyLinks: [...(opp.companyLinks ?? []), { companyId: company.id, role }] })
      logCompanyActivity({ message: `Linked ${opp.projectName} to ${company.name} as ${role}`, companyId: company.id, companyName: company.name, targetType: 'opportunity', targetId: opp.id, projectId: opp.id })
      setLinking(false)
      setPick(null)
      setError(null)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not link the opportunity.')
    }
  }

  return (
    <section className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-border bg-surface shadow-(--shadow-card)" data-testid="company-opportunities">
      <div className="flex items-center justify-between gap-3 border-b border-border px-5 py-3">
        <h2 className="font-brand text-lg font-bold text-navy-900">Opportunities ({linked.length})</h2>
        <button type="button" onClick={() => setLinking(true)} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-navy-900 px-3 text-sm font-semibold text-white hover:bg-navy-800" data-testid="link-opportunity">
          <Link2 className="h-4 w-4" /> Link Opportunity
        </button>
      </div>
      <div className="custom-scroll min-h-0 flex-1 overflow-auto">
        {rows.length ? (
          <OpportunityTable
            rows={rows}
            showCompany={false}
            sort={sort}
            onSort={setSort}
            testId="company-opportunities-table"
            minWidth="min-w-[960px]"
            onOpen={(id) => navigate(`/opportunities/${id}`, { state: { from: `${location.pathname}${location.search}` } })}
          />
        ) : (
          <p className="px-6 py-10 text-center text-sm text-ink-muted">No opportunities are linked to {company.name} yet. A company can exist without deals.</p>
        )}
      </div>
      <CenteredModal open={linking} onRequestClose={() => setLinking(false)} label="Link opportunity" width="max-w-lg">
        <ModalHeader title="Link Opportunity" subtitle={`Add an existing deal to ${company.name}. The deal is not copied; it simply lists this company too.`} onClose={() => setLinking(false)} />
        <div className="space-y-3 px-5 py-4">
          <SearchSelect value={pick} options={choices} onChange={setPick} placeholder="Search opportunities" emptyText="No other opportunities" />
          <label className="block text-[11px] font-semibold tracking-[0.06em] text-ink-muted uppercase">
            Role on this deal
            <select className="mt-1 h-9 w-full rounded-lg border border-border bg-surface px-2 text-sm font-normal text-ink normal-case" value={role} onChange={(e) => setRole(e.target.value)}>
              {COMPANY_ROLES.map((option) => (
                <option key={option}>{option}</option>
              ))}
            </select>
          </label>
          {error && <p className="text-xs text-[var(--color-danger)]">{error}</p>}
        </div>
        <div className="flex justify-end gap-2 border-t border-border px-5 py-3">
          <button type="button" onClick={() => setLinking(false)} className="h-9 rounded-lg border border-border px-3 text-sm font-semibold">
            Cancel
          </button>
          <button type="button" onClick={() => void link()} className="h-9 rounded-lg bg-navy-900 px-4 text-sm font-semibold text-white" data-testid="confirm-link-opportunity">
            Link
          </button>
        </div>
      </CenteredModal>
    </section>
  )
}
