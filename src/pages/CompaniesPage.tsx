import { useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Building2, Briefcase, CalendarClock, Plus, Users } from 'lucide-react'
import { paginate } from '@/lib/paginate'
import { useFitRows, useGridColumns } from '@/hooks/useFitRows'
import { Pagination } from '@/components/shared/Pagination'
import { useResource } from '@/hooks/useResource'
import { useData } from '@/data/DataContext'
import { mockContacts, type ContactRecord } from '@/data/mockModules'
import { useCompanies, useEngagements } from '@/hooks/useCompanyData'
import { opportunitiesForCompany } from '@/lib/companies'
import { formatDate } from '@/utils/dashboard'
import { ContentCard, PageShell, PageTitleBar, PageToolbar, PrimaryButton, RecordCount, SearchBox } from '@/components/shared/PageChrome'
import { useSessionState } from '@/hooks/useSessionState'
import { NewCompanyDrawer } from '@/components/companies/NewCompanyDrawer'
import { companyStatusChip } from '@/components/companies/companyStyles'

const KEY = 'companies'

/** Relationships: one card per organization (not per person). Cards open the full Company Profile. */
export function CompaniesPage() {
  const navigate = useNavigate()
  const companies = useCompanies()
  const engagements = useEngagements()
  const contactsApi = useResource<ContactRecord>('contacts', mockContacts)
  const { opportunities } = useData()
  const [search, setSearch] = useSessionState(`${KEY}:search`, '')
  const [pageState, setPageState] = useSessionState(`${KEY}:page`, { key: '', page: 1 })
  const [creating, setCreating] = useState(false)
  const gridRef = useRef<HTMLDivElement>(null)
  const columns = useGridColumns(gridRef, 3)
  const rowsThatFit = useFitRows(gridRef, { rowHeight: 184, headerHeight: 0, gap: 12, min: 1, max: 8, fallback: 3, rowSelector: '[data-card-row]' })
  const pageSize = Math.max(columns, rowsThatFit * columns)

  const cards = useMemo(() => {
    const lastByCompany = new Map<string, string>()
    for (const item of engagements.items) {
      if (!item.companyId || !item.occurredAt) continue
      const prev = lastByCompany.get(item.companyId)
      if (!prev || item.occurredAt > prev) lastByCompany.set(item.companyId, item.occurredAt)
    }
    const q = search.trim().toLowerCase()
    return [...companies.items]
      .filter((company) => {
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
        people: contactsApi.items.filter((contact) => contact.companyId === company.id).length,
        lastEngagement: lastByCompany.get(company.id) ?? null,
      }))
  }, [companies.items, engagements.items, contactsApi.items, opportunities, search])

  const filterKey = search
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
      <PageToolbar right={<RecordCount count={cards.length} noun={['company', 'companies']} />} />
      <ContentCard plain>
        <div ref={gridRef} className="custom-scroll grid min-h-0 flex-1 auto-rows-max grid-cols-1 gap-3 overflow-y-auto p-1 sm:grid-cols-2 xl:grid-cols-3" data-testid="company-cards">
          {view.rows.map(({ company, deals, people, lastEngagement }) => (
            <button
              key={company.id}
              type="button"
              data-card-row
              data-testid={`company-card-${company.id}`}
              onClick={() => navigate(`/companies/${company.id}`, { state: { from: '/companies' } })}
              className="flex min-h-[172px] flex-col rounded-xl border border-border bg-surface p-4 text-left shadow-(--shadow-card) transition hover:border-accent-muted hover:shadow-md"
            >
              <span className="flex items-start gap-3">
                <span className="mt-0.5 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-navy-900 text-white">
                  <Building2 className="h-4 w-4" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-brand text-lg leading-tight font-bold text-navy-900" title={company.name}>{company.name}</span>
                  <span className="block truncate text-xs text-ink-muted">{company.organizationType || '—'}</span>
                </span>
              </span>
              <span className="mt-3 flex flex-wrap gap-1.5">
                <span className={`rounded-md px-1.5 py-0.5 text-[11px] font-semibold ${companyStatusChip(company.status)}`}>{company.status}</span>
                <span className="rounded-md bg-accent-soft px-1.5 py-0.5 text-[11px] font-semibold text-navy-900">{company.classification}</span>
              </span>
              <span className="mt-auto grid grid-cols-3 gap-2 border-t border-border pt-3 text-xs text-ink-muted">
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
            </button>
          ))}
          {cards.length === 0 && (
            <p className="col-span-full px-2 py-8 text-sm text-ink-muted">
              {search ? 'No companies match.' : 'No companies yet. Add one, or create them from existing deals under Settings › Company links.'}
            </p>
          )}
        </div>
        <Pagination {...view} onPage={(next) => setPageState({ key: filterKey, page: next })} noun={cards.length === 1 ? 'company' : 'companies'} testId="companies-pagination" />
      </ContentCard>
      <NewCompanyDrawer open={creating} onClose={() => setCreating(false)} onCreated={(id) => navigate(`/companies/${id}`, { state: { from: '/companies' } })} />
    </PageShell>
  )
}
