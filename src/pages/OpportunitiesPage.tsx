import { useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Plus, X } from 'lucide-react'
import { useData } from '@/data/DataContext'
import { OpportunityEditor, type OpportunityEditorHandle } from '@/components/shared/OpportunityEditor'
import { OpportunityCreateForm } from '@/components/shared/OpportunityCreateForm'
import { WarningTriangle } from '@/components/shared/WarningTriangle'
import { ProfileLinkButton } from '@/components/profile/ProfileLinkButton'
import { SideDrawer } from '@/components/shared/Overlay'
import { ContentCard, FieldLabel, FilterPopover, PageShell, PageTitleBar, PageToolbar, PrimaryButton, RecordCount, SearchBox } from '@/components/shared/PageChrome'
import { SearchSelect } from '@/components/shared/SearchSelect'
import { OpportunityTable, rowWarning } from '@/components/opportunities/OpportunityTable'
import { ACQUISITION_STAGES, OPPORTUNITY_STATUSES } from '@/data/constants'
import { formatCurrency, formatDate } from '@/utils/dashboard'
import { badgeClass, stageBadge, statusBadge } from '@/utils/badges'
import { dealIdFromOpportunity } from '@/lib/dealId'
import { opportunityCompanyName, opportunityHasCompany } from '@/lib/companies'
import { opportunityRowState, sortOpportunityRows, type OpportunitySort } from '@/lib/opportunityOrder'
import { useCompanies } from '@/hooks/useCompanyData'
import { paginate } from '@/lib/paginate'
import { useFitRows } from '@/hooks/useFitRows'
import { useDealLeads } from '@/hooks/useDealLeads'
import { useRestorableSelection, useSessionState } from '@/hooks/useSessionState'
import { Pagination } from '@/components/shared/Pagination'
import { FilterChips, type ActiveFilterChip } from '@/components/shared/FilterChips'
import type { AcquisitionStage, OpportunityStatus } from '@/types'

type StatusChip = 'All' | OpportunityStatus

const KEY = 'opportunities'
const day = (value: string | null | undefined) => String(value ?? '').slice(0, 10)

export function OpportunitiesPage() {
  const { opportunities, tasks, loading, saveOpportunity } = useData()
  const companies = useCompanies()
  const [params, setParams] = useSearchParams()
  const [selectedId, setSelectedId] = useRestorableSelection(KEY)
  const [search, setSearch] = useSessionState(`${KEY}:search`, '')
  const [statusFilter, setStatusFilter] = useSessionState<StatusChip>(`${KEY}:status`, 'All')
  const [stageFilter, setStageFilter] = useSessionState<AcquisitionStage | ''>(`${KEY}:stage`, '')
  const [ownerFilter, setOwnerFilter] = useSessionState(`${KEY}:owner`, '')
  const [needsAttentionOnly, setNeedsAttentionOnly] = useSessionState(`${KEY}:attention`, false)
  const [companyFilter, setCompanyFilter] = useSessionState(`${KEY}:company`, '')
  const [projectFilter, setProjectFilter] = useSessionState(`${KEY}:project`, '')
  const [dueFrom, setDueFrom] = useSessionState(`${KEY}:dueFrom`, '')
  const [dueTo, setDueTo] = useSessionState(`${KEY}:dueTo`, '')
  const [sort, setSort] = useSessionState<OpportunitySort | null>(`${KEY}:sort`, null)
  const [pageState, setPageState] = useSessionState(`${KEY}:page`, { key: '', page: 1 })
  const [createOpen, setCreateOpen] = useState(false)
  const editorRef = useRef<OpportunityEditorHandle>(null)
  const tableRef = useRef<HTMLDivElement>(null)
  const pageSize = useFitRows(tableRef, { rowHeight: 50, min: 4, stretchedRows: true })
  const { leads } = useDealLeads()

  useEffect(() => {
    const attention = params.get('attention') === '1'
    const select = params.get('select')
    if (attention) setNeedsAttentionOnly(true)
    if (select) setSelectedId(select)
    if (select) {
      const next = new URLSearchParams(params)
      next.delete('select')
      setParams(next, { replace: true })
    }
    // Apply inbound query once on mount / URL change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params.get('attention'), params.get('select')])

  const dealOwners = useMemo(() => {
    // The roster, plus any older name still on a deal. Sign-ins are not listed here.
    const names = new Set<string>()
    leads.filter((l) => l.status === 'Active').forEach((l) => names.add(l.name))
    opportunities.forEach((o) => {
      if (o.dealLead?.trim()) names.add(o.dealLead)
    })
    return [...names].sort()
  }, [leads, opportunities])
  const companyOptions = useMemo(() => [...companies.items].sort((a, b) => a.name.localeCompare(b.name)).map((c) => ({ id: c.id, label: c.name })), [companies.items])
  const projectOptions = useMemo(
    () =>
      [...opportunities]
        .filter((o) => o.projectName.trim() && (!companyFilter || opportunityHasCompany(o, companyFilter)))
        .sort((a, b) => (a.projectNumber ?? 0) - (b.projectNumber ?? 0))
        .map((o) => ({ id: o.id, label: `${o.projectName} (${dealIdFromOpportunity(o)})` })),
    [opportunities, companyFilter],
  )

  const rows = useMemo(() => opportunities.map((o) => opportunityRowState(o, tasks)), [opportunities, tasks])

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    const list = rows.filter((row) => {
      const o = row.opp
      if (statusFilter !== 'All' && o.status !== statusFilter) return false
      if (stageFilter && o.stage !== stageFilter) return false
      if (ownerFilter === '__unassigned' ? Boolean(o.dealLead?.trim()) : ownerFilter && o.dealLead !== ownerFilter) return false
      if (needsAttentionOnly && !o.needsAttention) return false
      if (companyFilter && !opportunityHasCompany(o, companyFilter)) return false
      if (projectFilter && o.id !== projectFilter) return false
      if (dueFrom && (!row.nextActionDate || day(row.nextActionDate) < dueFrom)) return false
      if (dueTo && (!row.nextActionDate || day(row.nextActionDate) > dueTo)) return false
      if (q) {
        const hay = `${dealIdFromOpportunity(o)} ${o.projectName} ${o.entityName} ${o.dealLead || 'unassigned'} ${row.nextAction ?? ''}`.toLowerCase()
        if (!hay.includes(q)) return false
      }
      return true
    })
    return sortOpportunityRows(list, sort)
  }, [rows, search, statusFilter, stageFilter, ownerFilter, needsAttentionOnly, companyFilter, projectFilter, dueFrom, dueTo, sort])

  // Filters apply before paging; a filter change returns to page 1, Back keeps the page.
  const filterKey = JSON.stringify([search, statusFilter, stageFilter, ownerFilter, needsAttentionOnly, companyFilter, projectFilter, dueFrom, dueTo, sort])
  const page = pageState.key === filterKey ? pageState.page : 1
  const view = paginate(filtered, page, pageSize)
  const setPage = (next: number) => setPageState({ key: filterKey, page: next })

  const selected = selectedId ? (opportunities.find((o) => o.id === selectedId) ?? null) : null
  const closeEditor = () => setSelectedId(null)

  useEffect(() => {
    if (selectedId && !loading && opportunities.length && !opportunities.some((o) => o.id === selectedId)) setSelectedId(null)
  }, [opportunities, selectedId, loading, setSelectedId])

  const clearAttention = () => {
    setNeedsAttentionOnly(false)
    if (params.get('attention') === '1') {
      const next = new URLSearchParams(params)
      next.delete('attention')
      setParams(next, { replace: true })
    }
  }
  const companyLabel = companyOptions.find((c) => c.id === companyFilter)?.label ?? 'Unknown'
  const projectLabel = opportunities.find((o) => o.id === projectFilter)?.projectName ?? 'Unknown'
  const dueLabel = dueFrom && dueTo ? `${formatDate(dueFrom)} – ${formatDate(dueTo)}` : dueFrom ? `from ${formatDate(dueFrom)}` : `until ${formatDate(dueTo)}`
  const chips: ActiveFilterChip[] = [
    ...(statusFilter !== 'All' ? [{ key: 'status', label: `Status: ${statusFilter}`, onRemove: () => setStatusFilter('All') }] : []),
    ...(stageFilter ? [{ key: 'stage', label: `Stage: ${stageFilter}`, onRemove: () => setStageFilter('') }] : []),
    ...(ownerFilter ? [{ key: 'owner', label: `Deal Lead: ${ownerFilter === '__unassigned' ? 'Unassigned' : ownerFilter}`, onRemove: () => setOwnerFilter('') }] : []),
    ...(needsAttentionOnly ? [{ key: 'attention', label: 'Needs Attention', tone: 'attention' as const, onRemove: clearAttention }] : []),
    ...(companyFilter ? [{ key: 'company', label: `Company: ${companyLabel}`, onRemove: () => setCompanyFilter('') }] : []),
    ...(projectFilter ? [{ key: 'project', label: `Project: ${projectLabel}`, onRemove: () => setProjectFilter('') }] : []),
    ...(dueFrom || dueTo ? [{ key: 'due', label: `Due ${dueLabel}`, onRemove: () => { setDueFrom(''); setDueTo('') } }] : []),
  ]
  const clearAll = () => {
    setStatusFilter('All')
    setStageFilter('')
    setOwnerFilter('')
    setCompanyFilter('')
    setProjectFilter('')
    setDueFrom('')
    setDueTo('')
    clearAttention()
  }
  const anyFilter = Boolean(statusFilter !== 'All' || stageFilter || ownerFilter || needsAttentionOnly || companyFilter || projectFilter || dueFrom || dueTo)

  const requestClose = () => (editorRef.current ? editorRef.current.requestLeave(closeEditor) : closeEditor())
  const dateInput = 'h-9 w-full rounded-lg border border-border bg-surface px-2 text-sm text-ink outline-none focus:ring-2 focus:ring-accent/30'

  return (
    <PageShell testId="opportunities-page">
      <PageTitleBar title="Opportunities" subtitle="Every acquisition deal, its status, stage, lead and next action.">
        <SearchBox value={search} onChange={setSearch} placeholder="Search opportunities" testId="opportunity-search" width="w-72" />
        <PrimaryButton onClick={() => setCreateOpen(true)} icon={<Plus className="h-4 w-4" />} testId="new-opportunity">
          New Opportunity
        </PrimaryButton>
      </PageTitleBar>

      <PageToolbar
        right={
          <>
            <RecordCount count={filtered.length} noun={['Opportunity', 'Opportunities']} />
            <FilterChips chips={chips} onClearAll={clearAll} />
            <FilterPopover active={anyFilter} testId="opportunity-filter">
              <div>
                <FieldLabel>Status</FieldLabel>
                <SearchSelect value={statusFilter === 'All' ? null : statusFilter} options={OPPORTUNITY_STATUSES.map((st) => ({ id: st, label: st }))} onChange={(v) => setStatusFilter((v ?? 'All') as StatusChip)} placeholder="All statuses" />
              </div>
              <div>
                <FieldLabel>Acquisition Stage</FieldLabel>
                <SearchSelect value={stageFilter || null} options={ACQUISITION_STAGES.map((st) => ({ id: st, label: st }))} onChange={(v) => setStageFilter((v ?? '') as AcquisitionStage | '')} placeholder="All stages" />
              </div>
              <div>
                <FieldLabel>Deal Lead</FieldLabel>
                <SearchSelect value={ownerFilter || null} options={[...dealOwners.map((n) => ({ id: n, label: n })), { id: '__unassigned', label: 'Unassigned' }]} onChange={(v) => setOwnerFilter(v ?? '')} placeholder="All deal leads" />
              </div>
              <label className="flex items-center gap-2 text-sm text-ink">
                <input type="checkbox" checked={needsAttentionOnly} onChange={(e) => (e.target.checked ? setNeedsAttentionOnly(true) : clearAttention())} data-testid="opportunity-filter-attention" />
                Needs Attention only
              </label>
              <div>
                <FieldLabel>Company</FieldLabel>
                <SearchSelect
                  value={companyFilter || null}
                  options={companyOptions}
                  onChange={(v) => {
                    setCompanyFilter(v ?? '')
                    const project = opportunities.find((o) => o.id === projectFilter)
                    if (v && project && !opportunityHasCompany(project, v)) setProjectFilter('')
                  }}
                  placeholder="All companies"
                  emptyText="No matching company"
                />
              </div>
              <div>
                <FieldLabel>Project</FieldLabel>
                <SearchSelect value={projectFilter || null} options={projectOptions} onChange={(v) => setProjectFilter(v ?? '')} placeholder="All projects" emptyText="No matching project" />
              </div>
              <div>
                <FieldLabel>Next Action Due</FieldLabel>
                <div className="flex items-center gap-1.5">
                  <input type="date" aria-label="Due from" value={dueFrom} onChange={(e) => setDueFrom(e.target.value)} className={dateInput} />
                  <span className="text-xs text-ink-muted">to</span>
                  <input type="date" aria-label="Due to" value={dueTo} onChange={(e) => setDueTo(e.target.value)} className={dateInput} />
                </div>
              </div>
              <button type="button" className="inline-flex items-center gap-1 text-xs font-semibold text-ink-muted hover:text-ink" onClick={clearAll}>
                <X className="h-3.5 w-3.5" /> Clear Filters
              </button>
            </FilterPopover>
          </>
        }
      />

      <ContentCard>
        <div ref={tableRef} className="custom-scroll min-h-0 w-full flex-1 overflow-auto">
          {loading && <p className="px-6 py-8 text-sm text-ink-muted">Loading records…</p>}
          <ul className="divide-y divide-border sm:hidden" aria-label="Opportunities">
            {view.rows.map((row) => {
              const opp = row.opp
              return (
                <li key={opp.id} data-card-row>
                  <button type="button" onClick={() => setSelectedId(opp.id)} className="w-full px-4 py-3 text-left">
                    <span className="flex items-center justify-between gap-2">
                      <span className="flex min-w-0 items-center gap-1.5 text-sm font-semibold text-navy-900">
                        <span className="truncate">{opp.projectName}</span>
                        <WarningTriangle warning={rowWarning(row)} />
                      </span>
                      <span className="shrink-0 text-sm tabular-nums">{formatCurrency(opp.nwp)}</span>
                    </span>
                    <span className="block truncate text-xs text-ink-muted">
                      {dealIdFromOpportunity(opp)} · {opportunityCompanyName(opp, companies.items)} · {opp.dealLead || 'No deal lead'}
                    </span>
                    <span className="mt-1 flex flex-wrap gap-1">
                      <span className={badgeClass(statusBadge(opp.status))}>{opp.status}</span>
                      <span className={badgeClass(stageBadge(opp.stage))}>{opp.stage}</span>
                    </span>
                  </button>
                </li>
              )
            })}
          </ul>
          <div className="hidden h-full sm:block">
            <OpportunityTable rows={view.rows} sort={sort} onSort={setSort} onOpen={setSelectedId} selectedId={selected?.id ?? null} fill={view.rows.length >= pageSize} />
          </div>
          {!loading && filtered.length === 0 && <p className="px-6 py-8 text-sm text-ink-muted">No opportunities match these filters.</p>}
        </div>
        <Pagination {...view} onPage={setPage} noun={filtered.length === 1 ? 'opportunity' : 'opportunities'} testId="opportunities-pagination" />
      </ContentCard>

      <SideDrawer open={Boolean(selected)} onRequestClose={requestClose} label="Edit opportunity" testId="opportunity-drawer">
        {selected && (
          <OpportunityEditor
            ref={editorRef}
            opportunity={selected}
            onClose={closeEditor}
            onDeleted={closeEditor}
            onSave={(patch) => saveOpportunity(selected.id, patch).then(() => undefined)}
            footerExtra={<ProfileLinkButton opportunityId={selected.id} />}
          />
        )}
      </SideDrawer>

      <OpportunityCreateForm open={createOpen} onClose={() => setCreateOpen(false)} onCreated={() => setCreateOpen(false)} />
    </PageShell>
  )
}
