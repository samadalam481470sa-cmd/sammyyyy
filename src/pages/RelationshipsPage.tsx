import { useMemo, useRef, useState } from 'react'
import { Mail, Phone, Plus, X } from 'lucide-react'
import { paginate } from '@/lib/paginate'
import { useFitRows, useGridColumns } from '@/hooks/useFitRows'
import { Pagination } from '@/components/shared/Pagination'
import { useResource } from '@/hooks/useResource'
import { useData } from '@/data/DataContext'
import { mockContacts, type ContactRecord } from '@/data/mockModules'
import type { OpportunityEditorHandle } from '@/components/shared/EditorGuardContext'
import { contactProjectIds, RelationshipEditor, RELATIONSHIP_STATUS_CHIP } from '@/components/relationships/RelationshipEditor'
import { NewRelationshipDrawer } from '@/components/relationships/NewRelationshipDrawer'
import { InitialsAvatar, SideDrawer } from '@/components/shared/Overlay'
import { ContentCard, FieldLabel, FilterPopover, PageShell, PageTitleBar, PageToolbar, PrimaryButton, RecordCount, SearchBox } from '@/components/shared/PageChrome'
import { SearchSelect } from '@/components/shared/SearchSelect'
import { FilterChips, type ActiveFilterChip } from '@/components/shared/FilterChips'
import { useCompanies, useEngagements } from '@/hooks/useCompanyData'
import { derivedLastContactDate, lastContactDisplay, opportunityHasCompany } from '@/lib/companies'
import { formatDate } from '@/utils/dashboard'
import { useRestorableSelection, useSessionState } from '@/hooks/useSessionState'

const KEY = 'relationships'
/** Status filter. Deleted contacts appear only under Deleted, where they can be restored. */
const STATUS_OPTIONS = ['Active', 'Inactive', 'Do Not Contact', 'Deleted'] as const

export function RelationshipsPage() {
  const api = useResource<ContactRecord>('contacts', mockContacts)
  const { opportunities } = useData()
  const [selectedId, setSelectedId] = useRestorableSelection(KEY)
  const [creating, setCreating] = useState(false)
  const [search, setSearch] = useSessionState(`${KEY}:search`, '')
  const [status, setStatus] = useSessionState(`${KEY}:statusFilter`, '')
  const [companyFilter, setCompanyFilter] = useSessionState(`${KEY}:company`, '')
  const [projectFilter, setProjectFilter] = useSessionState(`${KEY}:project`, '')
  const companies = useCompanies()
  const engagements = useEngagements()
  const companyOptions = useMemo(() => [...companies.items].sort((a, b) => a.name.localeCompare(b.name)).map((c) => ({ id: c.id, label: c.name })), [companies.items])
  const projectOptions = useMemo(
    () =>
      [...opportunities]
        .filter((o) => o.projectName.trim() && (!companyFilter || opportunityHasCompany(o, companyFilter)))
        .sort((a, b) => (a.projectNumber ?? 0) - (b.projectNumber ?? 0))
        .map((o) => ({ id: o.id, label: o.projectName })),
    [opportunities, companyFilter],
  )
  const [pageState, setPageState] = useSessionState(`${KEY}:page`, { key: '', page: 1 })
  const editorRef = useRef<OpportunityEditorHandle>(null)
  const gridRef = useRef<HTMLDivElement>(null)
  const columns = useGridColumns(gridRef, 3)
  const rowsThatFit = useFitRows(gridRef, { rowHeight: 168, headerHeight: 0, gap: 12, min: 1, max: 8, fallback: 3, rowSelector: '[data-card-row]' })
  const pageSize = Math.max(columns, rowsThatFit * columns)

  const projectNames = (contact: ContactRecord) =>
    contactProjectIds(contact)
      .map((id) => opportunities.find((opp) => opp.id === id))
      .filter((o): o is NonNullable<typeof o> => Boolean(o))
      .sort((a, b) => (a.projectNumber ?? 0) - (b.projectNumber ?? 0))
      .map((o) => o.projectName)

  const lastContact = (contact: ContactRecord) => lastContactDisplay(contact, derivedLastContactDate(contact, engagements.items)).date

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase()
    return api.items
      .filter((item) => {
        if (status === 'Deleted') {
          if (!item.deletedAt) return false
        } else {
          if (item.deletedAt) return false
          if (status && item.status !== status) return false
        }
        if (companyFilter && item.companyId !== companyFilter) return false
        if (projectFilter && !contactProjectIds(item).includes(projectFilter)) return false
        if (!q) return true
        return `${item.name} ${item.company} ${item.title} ${item.email} ${item.phone} ${item.category} ${projectNames(item).join(' ')} ${item.projectName}`.toLowerCase().includes(q)
      })
      .sort((a, b) => a.name.localeCompare(b.name))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api.items, search, status, companyFilter, projectFilter, opportunities])

  const filterKey = JSON.stringify([search, status, companyFilter, projectFilter])
  const companyName = (id: string | null | undefined) => (id ? companies.items.find((c) => c.id === id)?.name : undefined)
  const chips: ActiveFilterChip[] = [
    ...(companyFilter ? [{ key: 'company', label: `Company: ${companyName(companyFilter) ?? 'Unknown'}`, onRemove: () => setCompanyFilter('') }] : []),
    ...(projectFilter ? [{ key: 'project', label: `Project: ${opportunities.find((o) => o.id === projectFilter)?.projectName ?? 'Unknown'}`, onRemove: () => setProjectFilter('') }] : []),
    ...(status ? [{ key: 'status', label: `Status: ${status}`, onRemove: () => setStatus('') }] : []),
  ]
  const clearAll = () => {
    setCompanyFilter('')
    setProjectFilter('')
    setStatus('')
  }
  const page = pageState.key === filterKey ? pageState.page : 1
  const view = paginate(rows, page, pageSize)
  const selected = selectedId ? (api.items.find((item) => item.id === selectedId) ?? null) : null
  const close = () => setSelectedId(null)
  const requestClose = () => (editorRef.current ? editorRef.current.requestLeave(close) : close())

  return (
    <PageShell testId="relationships-page">
      <PageTitleBar title="Contacts" subtitle="People across the book. A contact’s company can differ from the acquisition target.">
        <SearchBox value={search} onChange={setSearch} placeholder="Search contacts" testId="relationship-search" width="w-64" />
        <PrimaryButton onClick={() => setCreating(true)} icon={<Plus className="h-4 w-4" />} testId="new-relationship">
          New Contact
        </PrimaryButton>
      </PageTitleBar>
      <PageToolbar
        right={
          <>
            <RecordCount count={rows.length} noun={['contact', 'contacts']} />
            <FilterChips chips={chips} onClearAll={clearAll} />
            <FilterPopover active={chips.length > 0} testId="relationship-filter">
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
                <FieldLabel>Status</FieldLabel>
                <SearchSelect value={status || null} options={STATUS_OPTIONS.map((st) => ({ id: st, label: st }))} onChange={(v) => setStatus(v ?? '')} placeholder="All (not deleted)" />
              </div>
              <button type="button" className="inline-flex items-center gap-1 text-xs font-semibold text-ink-muted hover:text-ink" onClick={clearAll}>
                <X className="h-3.5 w-3.5" /> Clear Filters
              </button>
            </FilterPopover>
          </>
        }
      />

      <ContentCard plain>
        <div ref={gridRef} className="custom-scroll grid min-h-0 flex-1 auto-rows-max grid-cols-1 content-start gap-3 overflow-y-auto pb-1 md:grid-cols-2 xl:grid-cols-3" data-testid="relationship-cards">
          {view.rows.map((contact) => {
            const projects = projectNames(contact)
            return (
              <button
                key={contact.id}
                type="button"
                data-card-row
                data-testid={`relationship-card-${contact.id}`}
                onClick={() => setSelectedId(contact.id)}
                className={`flex h-[156px] min-w-0 flex-col rounded-xl border bg-surface p-4 text-left shadow-(--shadow-card) transition-shadow hover:shadow-(--shadow-elevated) ${selectedId === contact.id ? 'border-accent ring-2 ring-accent/20' : 'border-border'}`}
              >
                <span className="flex items-start gap-3">
                  <InitialsAvatar name={contact.name} size="md" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold text-navy-900">{contact.name}</span>
                    <span className="block truncate text-xs text-ink-muted">{[contact.title, companyName(contact.companyId) ?? contact.company].filter(Boolean).join(' · ') || '—'}</span>
                  </span>
                  {contact.deletedAt ? (
                    <span className="shrink-0 rounded-full bg-[var(--color-danger-bg)] px-2 py-0.5 text-[10px] font-semibold text-[var(--color-danger)]">Deleted</span>
                  ) : (
                    <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold ${RELATIONSHIP_STATUS_CHIP[contact.status] ?? RELATIONSHIP_STATUS_CHIP.Inactive}`}>{contact.status}</span>
                  )}
                </span>
                <span className="mt-2.5 flex min-w-0 items-center gap-1.5 text-xs text-ink">
                  <Mail className="h-3.5 w-3.5 shrink-0 text-ink-subtle" />
                  <span className="truncate">{contact.email || '—'}</span>
                </span>
                <span className="mt-1 flex min-w-0 items-center gap-1.5 text-xs text-ink">
                  <Phone className="h-3.5 w-3.5 shrink-0 text-ink-subtle" />
                  <span className="truncate">{contact.phone || '—'}</span>
                  <span className="ml-auto shrink-0 text-[11px] text-ink-muted" title="Last contact">
                    {lastContact(contact) ? `Last contact ${formatDate(lastContact(contact))}` : ''}
                  </span>
                </span>
                <span className="mt-auto flex min-w-0 flex-wrap gap-1 overflow-hidden pt-2" style={{ maxHeight: 30 }}>
                  {projects.length ? (
                    <>
                      {projects.slice(0, 3).map((name) => (
                        <span key={name} className="rounded-md border border-border bg-canvas px-1.5 py-0.5 text-[10px] font-semibold text-navy-900">
                          {name}
                        </span>
                      ))}
                      {projects.length > 3 && <span className="rounded-md px-1 py-0.5 text-[10px] font-semibold text-ink-muted">+{projects.length - 3}</span>}
                    </>
                  ) : (
                    <span className="text-[11px] text-ink-subtle">No linked projects</span>
                  )}
                </span>
              </button>
            )
          })}
          {rows.length === 0 && <p className="col-span-full px-2 py-8 text-sm text-ink-muted">No contacts match.</p>}
        </div>
        <div className="mt-3 overflow-hidden rounded-xl border border-border">
          <Pagination {...view} onPage={(next) => setPageState({ key: filterKey, page: next })} noun={rows.length === 1 ? 'contact' : 'contacts'} testId="relationships-pagination" />
        </div>
      </ContentCard>

      <SideDrawer open={Boolean(selected)} onRequestClose={requestClose} label="Edit contact" testId="relationship-drawer">
        {selected && <RelationshipEditor ref={editorRef} api={api} contact={selected} onClose={close} onDeleted={close} />}
      </SideDrawer>

      <NewRelationshipDrawer open={creating} api={api} onClose={() => setCreating(false)} onCreated={(created) => setSelectedId(created.id)} />
    </PageShell>
  )
}
