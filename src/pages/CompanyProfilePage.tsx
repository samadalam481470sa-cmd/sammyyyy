import { useMemo, useRef } from 'react'
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { ArrowLeft } from 'lucide-react'
import { useData } from '@/data/DataContext'
import { useCompanies, useEngagements, useFollowUps } from '@/hooks/useCompanyData'
import { useDealLeads } from '@/hooks/useDealLeads'
import { companyMetrics, contactsForCompany, opportunityHasCompany } from '@/lib/companies'
import { formatCurrency, formatDate } from '@/utils/dashboard'
import type { OpportunityEditorHandle } from '@/components/shared/EditorGuardContext'
import { CompanyAttentionBadge } from '@/components/companies/CompanyAttentionBadge'
import { companyAttention } from '@/lib/companyAttention'
import { companyTabCounts } from '@/lib/companyCounts'
import { companyStatusChip } from '@/components/companies/companyStyles'
import { CompanyOverviewTab } from '@/components/companies/CompanyOverviewTab'
import { CompanyOpportunitiesTab } from '@/components/companies/CompanyOpportunitiesTab'
import { CompanyEngagementTab } from '@/components/companies/CompanyEngagementTab'
import { CompanyContactsTab } from '@/components/companies/CompanyContactsTab'
import { CompanyTasksTab } from '@/components/companies/CompanyTasksTab'
import { CompanyDocumentsTab } from '@/components/companies/CompanyDocumentsTab'
import { CompanyActivityTab } from '@/components/companies/CompanyActivityTab'
import { useContacts } from '@/hooks/useContacts'

const TABS = [
  { id: 'overview', label: 'Overview' },
  { id: 'opportunities', label: 'Opportunities' },
  { id: 'engagement', label: 'Engagement' },
  { id: 'contacts', label: 'Contacts' },
  { id: 'tasks', label: 'Tasks' },
  { id: 'documents', label: 'Documents' },
  { id: 'activity', label: 'Activity' },
] as const
type TabId = (typeof TABS)[number]['id']

/** Full Company Profile. A company is not a deal: it has no Deal ID, stage or closing date. */
export function CompanyProfilePage() {
  const { companyId = '' } = useParams()
  const navigate = useNavigate()
  const location = useLocation()
  const [params, setParams] = useSearchParams()
  const { opportunities, tasks, documents } = useData()
  const companies = useCompanies()
  const engagements = useEngagements()
  const contactsApi = useContacts()
  const { leads } = useDealLeads()
  const overview = useRef<OpportunityEditorHandle>(null)
  const company = companies.items.find((row) => row.id === companyId) ?? null
  const tabParam = params.get('tab')
  const tab: TabId = TABS.some((row) => row.id === tabParam) ? (tabParam as TabId) : 'overview'
  const from = (location.state as { from?: string } | null)?.from

  const metrics = useMemo(() => companyMetrics(companyId, opportunities), [companyId, opportunities])
  const people = useMemo(() => contactsForCompany(companyId, contactsApi.items), [companyId, contactsApi.items])
  const followUps = useFollowUps()
  const counts = useMemo(
    () => companyTabCounts(companyId, { opportunities, engagements: engagements.items, contactCount: people.length, tasks, documents, followUps: followUps.items }),
    [companyId, opportunities, engagements.items, people.length, tasks, documents, followUps.items],
  )
  const lastEngagement = useMemo(
    () => engagements.items.filter((row) => row.companyId === companyId).reduce<string | null>((latest, row) => (!latest || row.occurredAt > latest ? row.occurredAt : latest), null),
    [engagements.items, companyId],
  )
  const dependencyCount = useMemo(
    () =>
      opportunities.filter((opp) => opportunityHasCompany(opp, companyId)).length +
      // Deleted contacts still point at the company until removed permanently, so they count too.
      contactsApi.items.filter((contact) => contact.companyId === companyId).length +
      tasks.filter((task) => task.companyId === companyId && !task.deletedAt).length +
      engagements.items.filter((row) => row.companyId === companyId).length +
      documents.filter((doc) => doc.companyId === companyId).length,
    [opportunities, contactsApi.items, tasks, engagements.items, documents, companyId],
  )

  const guarded = (run: () => void) => (tab === 'overview' && overview.current ? overview.current.requestLeave(run) : run())
  const setTab = (next: TabId) =>
    guarded(() => {
      const nextParams = new URLSearchParams(params)
      if (next === 'overview') nextParams.delete('tab')
      else nextParams.set('tab', next)
      setParams(nextParams, { replace: true, state: location.state })
    })
  const goBack = () => guarded(() => (from ? navigate(from, { state: { restore: true } }) : navigate('/companies')))

  if (!company) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center px-6 py-16 text-center" data-testid="company-missing">
        <p className="font-brand text-2xl font-bold text-navy-900">{companies.loading ? 'Loading company…' : 'Company not found'}</p>
        {!companies.loading && <p className="mt-2 text-sm text-ink-muted">It may have been deleted, or the link is out of date.</p>}
        <button type="button" onClick={() => navigate('/companies')} className="mt-5 inline-flex h-10 items-center gap-1.5 rounded-lg border border-border bg-surface px-4 text-sm font-semibold text-ink hover:bg-canvas">
          <ArrowLeft className="h-4 w-4" /> Go to Relationships
        </button>
      </div>
    )
  }

  const attention = companyAttention(company.id, opportunities, tasks)
  const owner = leads.find((lead) => lead.id === company.primaryOwnerId)?.name
  const extraOwners = company.additionalOwnerIds.map((id) => leads.find((lead) => lead.id === id)?.name).filter(Boolean) as string[]
  const summary: [string, string][] = [
    ['Linked opportunities', String(metrics.count)],
    ['Linked NWP', formatCurrency(metrics.nwp)],
    ['Linked PF EBITDA', formatCurrency(metrics.pfEbitda)],
    ['Contacts', String(people.length)],
    ['Last engagement', lastEngagement ? formatDate(lastEngagement) : '—'],
    ['Organization type', company.organizationType || '—'],
    ['Website', company.website || '—'],
  ]

  return (
    <div className="flex h-dvh max-h-dvh min-h-0 flex-none flex-col overflow-y-auto bg-canvas lg:overflow-hidden" data-testid="company-profile">
      <header className="shrink-0 border-b border-border bg-surface px-6 pt-3 lg:px-8">
        <button type="button" onClick={goBack} className="mb-1.5 inline-flex items-center gap-1.5 text-xs font-semibold text-ink-muted hover:text-ink" data-testid="company-back">
          <ArrowLeft className="h-3.5 w-3.5" /> Back
        </button>
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold tracking-[0.12em] text-accent uppercase">Company</p>
            <h1 className="truncate font-brand text-2xl leading-tight font-bold text-navy-900" title={company.name}>{company.name}</h1>
          </div>
          <div className="pt-4">
            <CompanyAttentionBadge attention={attention} heading testId="company-profile-attention" />
          </div>
        </div>
        <div className="mt-1.5 flex flex-wrap items-center gap-2">
          <span className={`rounded-md px-1.5 py-0.5 text-[11px] font-semibold ${companyStatusChip(company.status)}`}>{company.status}</span>
          <span className="rounded-md bg-accent-soft px-1.5 py-0.5 text-[11px] font-semibold text-navy-900">{company.classification}</span>
          <span className="text-xs text-ink-muted">
            Owner: <span className={`font-semibold ${owner ? 'text-ink' : 'text-ink-muted'}`}>{owner || 'Not assigned'}</span>
            {extraOwners.length > 0 && <span> · + {extraOwners.join(', ')}</span>}
          </span>
        </div>
        <p className="mt-1 text-[11px] text-ink-subtle">
          Created {formatDate(company.createdAt)} · Updated {formatDate(company.updatedAt ?? company.createdAt)}
          {company.endedAt ? ` · Relationship ended ${formatDate(company.endedAt)}` : ''}
        </p>
        <dl className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7" data-testid="company-summary">
          {summary.map(([term, value]) => (
            <div key={term} className="rounded-lg border border-border bg-canvas px-2.5 py-1.5">
              <dt className="text-[10px] font-semibold tracking-[0.06em] text-ink-subtle uppercase">{term}</dt>
              <dd className="truncate text-sm font-semibold text-ink" title={value}>{value}</dd>
            </div>
          ))}
        </dl>
        <nav className="mt-4 flex flex-wrap gap-1" aria-label="Company sections">
          {TABS.map((row) => (
            <button
              key={row.id}
              type="button"
              data-testid={`company-tab-${row.id}`}
              aria-current={tab === row.id ? 'page' : undefined}
              onClick={() => setTab(row.id)}
              className={`border-b-2 px-3.5 py-2 text-sm font-semibold ${tab === row.id ? 'border-navy-900 text-navy-900' : 'border-transparent text-ink-muted hover:text-ink'}`}
            >
              {row.label}
              {row.id !== 'activity' && row.id !== 'overview' && counts[row.id] > 0 && (
                <span className="ml-1.5 rounded-full bg-canvas px-1.5 text-xs" data-testid={`company-tab-count-${row.id}`}>
                  {counts[row.id]}
                </span>
              )}
            </button>
          ))}
        </nav>
      </header>
      <main className="flex min-h-[420px] flex-1 flex-col px-6 py-4 lg:min-h-0 lg:px-8">
        {tab === 'overview' && <CompanyOverviewTab ref={overview} company={company} api={companies} dependencyCount={dependencyCount} onDeleted={() => navigate('/companies')} />}
        {tab === 'opportunities' && <CompanyOpportunitiesTab company={company} />}
        {tab === 'engagement' && <CompanyEngagementTab company={company} />}
        {tab === 'contacts' && <CompanyContactsTab company={company} contactsApi={contactsApi} />}
        {tab === 'tasks' && <CompanyTasksTab company={company} />}
        {tab === 'documents' && <CompanyDocumentsTab company={company} focusId={params.get('doc')} />}
        {tab === 'activity' && <CompanyActivityTab company={company} />}
      </main>
    </div>
  )
}
