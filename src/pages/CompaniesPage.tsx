import { useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Building2, Briefcase, CalendarClock, Plus, Users, X } from 'lucide-react'
import { paginate } from '@/lib/paginate'
import { useFitRows, useGridColumns } from '@/hooks/useFitRows'
import { Pagination } from '@/components/shared/Pagination'
import { useData } from '@/data/DataContext'
import { useCompanies, useEngagements } from '@/hooks/useCompanyData'
import { companyMetrics, opportunitiesForCompany } from '@/lib/companies'
import { compareCompaniesByAttention, companyAttention, visibleCompanyAttention } from '@/lib/companyAttention'
import { useDealLeads } from '@/hooks/useDealLeads'
import { dealIdFromOpportunity } from '@/lib/dealId'
import { SearchSelect } from '@/components/shared/SearchSelect'
import { FilterChips, type ActiveFilterChip } from '@/components/shared/FilterChips'
import { CompanyAttentionBadge } from '@/components/companies/CompanyAttentionBadge'
import { ORGANIZATION_TYPES, RELATIONSHIP_CLASSIFICATIONS, RELATIONSHIP_STATUSES } from '@/types/companies'
import { formatCurrency, formatDate } from '@/utils/dashboard'
import { ContentCard, FieldLabel, FilterPopover, PageShell, PageTitleBar, PageToolbar, PrimaryButton, RecordCount, SearchBox } from '@/components/shared/PageChrome'
import { useSessionState } from '@/hooks/useSessionState'
import { NewCompanyDrawer } from '@/components/companies/NewCompanyDrawer'
import { companyStatusChip } from '@/components/companies/companyStyles'
import { useContacts } from '@/hooks/useContacts'

const KEY = 'companies'

/** Relationships: one card per organization (not per person). Cards open the full Company Profile. */
export function CompaniesPage() {
  const navigate = useNavigate()
  const companies = useCompanies()
  const engagements = useEngagements()
  const contactsApi = useContacts()
  const { opportunities, tasks } = useData()
  const { leads } = useDealLeads()
  const [search, setSearch] = useSessionState(`${KEY}:search`, '')
  const [contactFilter, setContactFilter] = useSessionState(`${KEY}:contact`, '')
  const [projectFilter, setProjectFilter] = useSessionState(`${KEY}:project`, '')
  const [statusFilter, setStatusFilter] = useSessionState(`${KEY}:status`, '')
  const [ownerFilter, setOwnerFilter] = useSessionState(`${KEY}:owner`, '')
  const [typeFilter, setTypeFilter] = useSessionState(`${KEY}:type`, '')
  const [classFilter, setClassFilter] = useSessionState(`${KEY}:class`, '')
  const [pageState, setPageState] = useSessionState(`${KEY}:page`, { key: '', page: 1 })
  const [creating, setCreating] = useState(false)
  const gridRef = useRef<HTMLDivElement>(null)
  const columns = useGridColumns(gridRef, 3)
  const rowsThatFit = useFitRows(gridRef, { rowHeight: 184, headerHeight: 0, gap: 12, min: 1, max: 8, fallback: 3, rowSelector: '[data-card-row]' })
  // Desktop (3 columns): always 3 × 3 cards per page, rows stretched to fill the space above the pager.
  const desktopGrid = columns >= 3
  const pageSize = desktopGrid ? 9 : Math.max(columns, rowsThatFit * columns)

  const cards = useMemo(() => {
    const lastByCompany = new Map<string, string>()
    for (const item of engagements.items) {
      if (!item.companyId || !item.occurredAt) continue
      const prev = lastByCompany.get(item.companyId)
      if (!prev || item.occurredAt > prev) lastByCompany.set(item.companyId, item.occurredAt)
    }
    const q = search.trim().toLowerCase()
    const contact = contactFilter ? contactsApi.items.find((c) => c.id === contactFilter) : null
    return [...companies.items]
      .filter((company) => {
        if (contact && contact.companyId !== company.id) return false
        if (projectFilter && !opportunities.find((o) => o.id === projectFilter)?.companyLinks?.some((link) => link.companyId === company.id)) return false
        if (statusFilter && company.status !== statusFilter) return false
        if (ownerFilter && company.primaryOwnerId !== ownerFilter && !company.additionalOwnerIds?.includes(ownerFilter)) return false
        if (typeFilter && company.organizationType !== typeFilter) return false
        if (classFilter && company.classification !== classFilter) return false
        if (!q) return true
        return [company.name, company.organizationType, company.classification, company.status, company.email, company.website, company.address, company.introducedBy]
          .join(' ')
          .toLowerCase()
          .includes(q)
      })
      .sort((a, b) => (a.createdAt ?? '').localeCompare(b.createdAt ?? '') || (a.recordCreatedAt ?? '').localeCompare(b.recordCreatedAt ?? '') || a.name.localeCompare(b.name))
      .map((company) => ({
        company,
        deals: opportunitiesForCompany(company.id, opportunities).length,
        people: contactsApi.items.filter((contact) => contact.companyId === company.id && !contact.deletedAt).length,
        lastEngagement: lastByCompany.get(company.id) ?? null,
        // Same totals as the Company Profile (each linked deal once). Display only: never added to Reports.
        metrics: companyMetrics(company.id, opportunities),
        attention: visibleCompanyAttention(company, companyAttention(company.id, opportunities, tasks)),
      }))
      // Search and filters first, then attention order, then pages (urgent matches stay on page 1).
      .sort(compareCompaniesByAttention)
  }, [companies.items, engagements.items, contactsApi.items, opportunities, tasks, search, contactFilter, projectFilter, statusFilter, ownerFilter, typeFilter, classFilter])

  const filterKey = JSON.stringify([search, contactFilter, projectFilter, statusFilter, ownerFilter, typeFilter, classFilter])
  const optionsOf = (list: readonly string[], key: 'organizationType' | 'classification' | 'status') => [...new Set([...list, ...companies.items.map((c) => c[key]).filter(Boolean)])].map((v) => ({ id: v, label: v }))
  const contactOptions = useMemo(
    () =>
      contactsApi.items
        .filter((c) => !c.deletedAt && c.companyId)
        .sort((a, b) => a.name.localeCompare(b.name))
        .map((c) => ({ id: c.id, label: c.name, detail: companies.items.find((co) => co.id === c.companyId)?.name ?? '' })),
    [contactsApi.items, companies.items],
  )
  const projectOptions = useMemo(
    () => [...opportunities].sort((a, b) => (a.projectNumber ?? 0) - (b.projectNumber ?? 0)).map((o) => ({ id: o.id, label: o.projectName, detail: dealIdFromOpportunity(o) })),
    [opportunities],
  )
  const ownerOptions = leads.map((lead) => ({ id: lead.id, label: lead.name, detail: lead.status === 'Active' ? undefined : lead.status }))
  const chips: ActiveFilterChip[] = [
    ...(contactFilter ? [{ key: 'contact', label: `Contact: ${contactOptions.find((c) => c.id === contactFilter)?.label ?? 'Unknown'}`, onRemove: () => setContactFilter('') }] : []),
    ...(projectFilter ? [{ key: 'project', label: `Project: ${opportunities.find((o) => o.id === projectFilter)?.projectName ?? 'Unknown'}`, onRemove: () => setProjectFilter('') }] : []),
    ...(statusFilter ? [{ key: 'status', label: `Status: ${statusFilter}`, onRemove: () => setStatusFilter('') }] : []),
    ...(ownerFilter ? [{ key: 'owner', label: `Owner: ${leads.find((l) => l.id === ownerFilter)?.name ?? 'Unknown'}`, onRemove: () => setOwnerFilter('') }] : []),
    ...(typeFilter ? [{ key: 'type', label: `Type: ${typeFilter}`, onRemove: () => setTypeFilter('') }] : []),
    ...(classFilter ? [{ key: 'class', label: classFilter, onRemove: () => setClassFilter('') }] : []),
  ]
  const clearAll = () => {
    setContactFilter('')
    setProjectFilter('')
    setStatusFilter('')
    setOwnerFilter('')
    setTypeFilter('')
    setClassFilter('')
  }
  const page = pageState.key === filterKey ? pageState.page : 1
  const view = paginate(cards, page, pageSize)

  return (
    <PageShell testId="companies-page">
      <PageTitleBar title="Relationships" subtitle="Organizations Newport works with: targets, banks, brokers, carriers and more.">
        <SearchBox value={search} onChange={setSearch} placeholder="Search companies" testId="company-search" width="w-64" />
        <PrimaryButton onClick={() => setCreating(true)} icon={<Plus className="h-4 w-4" />} testId="new-company">
          New Company
        </PrimaryButton>
      </PageTitleBar>
      <PageToolbar
        right={
          <>
            <RecordCount count={cards.length} noun={['company', 'companies']} />
            <FilterChips chips={chips} onClearAll={clearAll} />
            <FilterPopover active={chips.length > 0} testId="company-filter">
              <div>
                <FieldLabel>Contact</FieldLabel>
                <SearchSelect value={contactFilter || null} options={contactOptions} onChange={(v) => setContactFilter(v ?? '')} placeholder="Any contact" emptyText="No matching contact" />
              </div>
              <div>
                <FieldLabel>Project / Linked Opportunity</FieldLabel>
                <SearchSelect value={projectFilter || null} options={projectOptions} onChange={(v) => setProjectFilter(v ?? '')} placeholder="Any project" emptyText="No matching project" />
              </div>
              <div>
                <FieldLabel>Relationship Status</FieldLabel>
                <SearchSelect value={statusFilter || null} options={optionsOf(RELATIONSHIP_STATUSES, 'status')} onChange={(v) => setStatusFilter(v ?? '')} placeholder="All statuses" />
              </div>
              <div>
                <FieldLabel>Relationship Owner</FieldLabel>
                <SearchSelect value={ownerFilter || null} options={ownerOptions} onChange={(v) => setOwnerFilter(v ?? '')} placeholder="Any owner" emptyText="No matching owner" />
              </div>
              <div>
                <FieldLabel>Organization Type</FieldLabel>
                <SearchSelect value={typeFilter || null} options={optionsOf(ORGANIZATION_TYPES, 'organizationType')} onChange={(v) => setTypeFilter(v ?? '')} placeholder="All types" />
              </div>
              <div>
                <FieldLabel>Relationship Classification</FieldLabel>
                <SearchSelect value={classFilter || null} options={optionsOf(RELATIONSHIP_CLASSIFICATIONS, 'classification')} onChange={(v) => setClassFilter(v ?? '')} placeholder="All classifications" />
              </div>
              <button type="button" className="inline-flex items-center gap-1 text-xs font-semibold text-ink-muted hover:text-ink" onClick={clearAll}>
                <X className="h-3.5 w-3.5" /> Clear Filters
              </button>
            </FilterPopover>
          </>
        }
      />
      <ContentCard plain>
        <div
          ref={gridRef}
          className={`custom-scroll grid min-h-0 flex-1 grid-cols-1 gap-3 overflow-y-auto p-1 sm:grid-cols-2 xl:grid-cols-3 ${desktopGrid && cards.length ? '' : 'auto-rows-max'}`}
          style={desktopGrid && cards.length ? { gridTemplateRows: 'repeat(3, minmax(212px, 1fr))' } : undefined}
          data-testid="company-cards"
        >
          {view.rows.map(({ company, deals, people, lastEngagement, attention, metrics }) => (
            <div
              key={company.id}
              role="link"
              tabIndex={0}
              data-card-row
              data-testid={`company-card-${company.id}`}
              onClick={() => navigate(`/companies/${company.id}`, { state: { from: '/companies' } })}
              onKeyDown={(event) => {
                if (event.key === 'Enter') navigate(`/companies/${company.id}`, { state: { from: '/companies' } })
              }}
              className="flex h-full min-h-[212px] cursor-pointer flex-col rounded-xl border border-border bg-surface p-4 text-left shadow-(--shadow-card) transition hover:border-accent-muted hover:shadow-md"
            >
              <span className="flex items-start gap-3">
                <span className="mt-0.5 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-navy-900 text-white">
                  <Building2 className="h-4 w-4" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-brand text-lg leading-tight font-bold text-navy-900" title={company.name}>{company.name}</span>
                  <span className="block truncate text-xs text-ink-muted">{company.organizationType || '—'}</span>
                </span>
                <CompanyAttentionBadge attention={attention} testId={`company-card-attention-${company.id}`} />
              </span>
              <span className="mt-3 flex flex-wrap gap-1.5">
                <span className={`rounded-md px-1.5 py-0.5 text-[11px] font-semibold ${companyStatusChip(company.status)}`}>{company.status}</span>
                <span className="rounded-md bg-accent-soft px-1.5 py-0.5 text-[11px] font-semibold text-navy-900">{company.classification}</span>
              </span>
              <span className="mt-auto grid grid-cols-2 gap-2 pt-3" data-testid={`company-card-financials-${company.id}`}>
                <span className="min-w-0 rounded-lg bg-canvas px-2.5 py-1.5">
                  <span className="block text-[10px] font-semibold tracking-[0.06em] text-ink-subtle uppercase">Linked NWP</span>
                  <span className="block truncate text-sm font-semibold text-navy-900 tabular-nums">{formatCurrency(metrics.nwp)}</span>
                </span>
                <span className="min-w-0 rounded-lg bg-canvas px-2.5 py-1.5">
                  <span className="block text-[10px] font-semibold tracking-[0.06em] text-ink-subtle uppercase">Linked PF EBITDA</span>
                  <span className="block truncate text-sm font-semibold text-navy-900 tabular-nums">{formatCurrency(metrics.pfEbitda)}</span>
                </span>
              </span>
              <span className="mt-3 grid grid-cols-3 gap-2 border-t border-border pt-3 text-xs text-ink-muted">
                <span className="flex items-center gap-1" title="Linked opportunities (all statuses)">
                  <Briefcase className="h-3.5 w-3.5" /> {deals} {deals === 1 ? 'deal' : 'deals'}
                </span>
                <span className="flex items-center gap-1" title="Contacts">
                  <Users className="h-3.5 w-3.5" /> {people} {people === 1 ? 'contact' : 'contacts'}
                </span>
                <span className="flex items-center gap-1 truncate" title="Last engagement">
                  <CalendarClock className="h-3.5 w-3.5 shrink-0" /> {lastEngagement ? formatDate(lastEngagement) : '—'}
                </span>
              </span>
            </div>
          ))}
          {cards.length === 0 && (
            <p className="col-span-full px-2 py-8 text-sm text-ink-muted">
              {search || chips.length ? 'No companies match.' : 'No companies yet. Add one, or create them from existing deals under Settings › Company links.'}
            </p>
          )}
        </div>
        <Pagination {...view} onPage={(next) => setPageState({ key: filterKey, page: next })} noun={cards.length === 1 ? 'company' : 'companies'} testId="companies-pagination" />
      </ContentCard>
      <NewCompanyDrawer open={creating} onClose={() => setCreating(false)} onCreated={(id) => navigate(`/companies/${id}`, { state: { from: '/companies' } })} />
    </PageShell>
  )
}
