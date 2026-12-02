import { useEffect, useMemo, useRef, useState } from 'react'
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { CalendarDays, Mail, MessageSquare, NotebookPen, Phone, Plus, Sparkles } from 'lucide-react'
import { useResource } from '@/hooks/useResource'
import { mockContacts, type ContactRecord } from '@/data/mockModules'
import { useData } from '@/data/DataContext'
import { useEngagements, useFollowUps } from '@/hooks/useCompanyData'
import { CenteredModal, SideDrawer } from '@/components/shared/Overlay'
import type { OpportunityEditorHandle } from '@/components/shared/EditorGuardContext'
import { EngagementDrawer } from '@/components/companies/EngagementDrawer'
import { CompanyEmailsView } from '@/components/companies/CompanyEmailsView'
import { FollowUpsView } from '@/components/companies/FollowUpsView'
import { formatDate } from '@/utils/dashboard'
import type { CompanyRecord, EngagementRecord } from '@/types/companies'

const VIEWS = [
  { id: 'all', label: 'All Engagements' },
  { id: 'meetings', label: 'Meetings & Notes' },
  { id: 'emails', label: 'Emails' },
  { id: 'followups', label: 'Follow-Ups' },
] as const
type View = (typeof VIEWS)[number]['id']

export const engagementIcon = (type: string) => {
  const cls = 'h-4 w-4'
  if (type === 'Email') return <Mail className={cls} />
  if (type === 'Call') return <Phone className={cls} />
  if (type === 'Note') return <NotebookPen className={cls} />
  if (type === 'Meeting') return <CalendarDays className={cls} />
  return <MessageSquare className={cls} />
}

/** Chronological relationship history: meetings, calls, notes, saved emails and follow-ups. */
export function CompanyEngagementTab({ company }: { company: CompanyRecord }) {
  const [params, setParams] = useSearchParams()
  const location = useLocation()
  const navigate = useNavigate()
  const { opportunities } = useData()
  const engagements = useEngagements()
  const followUps = useFollowUps()
  const contactsApi = useResource<ContactRecord>('contacts', mockContacts)
  const view: View = (VIEWS.some((v) => v.id === params.get('view')) ? params.get('view') : 'all') as View
  const [openId, setOpenId] = useState<string | null>(() => params.get('engagement'))
  const [creating, setCreating] = useState(false)
  const editor = useRef<OpportunityEditorHandle>(null)
  const rows = useMemo(() => engagements.items.filter((row) => row.companyId === company.id).sort((a, b) => b.occurredAt.localeCompare(a.occurredAt)), [engagements.items, company.id])
  const shown = view === 'meetings' ? rows.filter((row) => row.type !== 'Email') : rows
  const selected = openId ? (rows.find((row) => row.id === openId) ?? null) : null
  const pendingFollowUps = followUps.items.filter((row) => row.companyId === company.id && row.status === 'Suggested').length
  useEffect(() => {
    if (openId && !engagements.loading && !rows.some((row) => row.id === openId)) setOpenId(null)
  }, [openId, rows, engagements.loading])

  const setView = (next: View) => {
    const nextParams = new URLSearchParams(params)
    nextParams.set('view', next)
    nextParams.delete('engagement')
    setParams(nextParams, { replace: true, state: location.state })
  }
  const close = () => (editor.current ? editor.current.requestLeave(() => setOpenId(null)) : setOpenId(null))
  const nameOf = (id: string) => contactsApi.items.find((c) => c.id === id)?.name
  const projectOf = (id: string | null) => (id ? opportunities.find((o) => o.id === id)?.projectName : null)

  return (
    <section className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-border bg-surface shadow-(--shadow-card)" data-testid="company-engagement">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-3">
        <div className="flex flex-wrap gap-1" role="tablist" aria-label="Engagement views">
          {VIEWS.map((v) => (
            <button
              key={v.id}
              type="button"
              role="tab"
              aria-selected={view === v.id}
              onClick={() => setView(v.id)}
              className={`rounded-lg px-3 py-1.5 text-sm font-semibold ${view === v.id ? 'bg-navy-900 text-white' : 'text-ink-muted hover:bg-canvas hover:text-ink'}`}
              data-testid={`engagement-view-${v.id}`}
            >
              {v.label}
              {v.id === 'followups' && pendingFollowUps > 0 && <span className={`ml-1.5 rounded-full px-1.5 text-xs ${view === v.id ? 'bg-white/20' : 'bg-accent-soft text-navy-900'}`}>{pendingFollowUps}</span>}
            </button>
          ))}
        </div>
        {(view === 'all' || view === 'meetings') && (
          <button type="button" onClick={() => setCreating(true)} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-navy-900 px-3 text-sm font-semibold text-white hover:bg-navy-800" data-testid="new-engagement">
            <Plus className="h-4 w-4" /> New Engagement
          </button>
        )}
      </div>
      <div className="custom-scroll min-h-0 flex-1 overflow-y-auto">
        {(view === 'all' || view === 'meetings') && (
          <ol className="divide-y divide-border" data-testid="engagement-timeline">
            {shown.map((row) => (
              <TimelineRow key={row.id} row={row} names={row.participantContactIds.map(nameOf).filter(Boolean) as string[]} project={projectOf(row.opportunityId)} onOpen={() => setOpenId(row.id)} />
            ))}
            {!shown.length && (
              <li className="px-6 py-10 text-center text-sm text-ink-muted">
                {view === 'meetings' ? 'No meetings or notes yet. Log one, or save a Meeting History entry with this company as its Linked Company.' : `No engagement with ${company.name} recorded yet.`}
              </li>
            )}
          </ol>
        )}
        {view === 'emails' && <CompanyEmailsView company={company} contacts={contactsApi.items} onOpenSaved={(id) => setOpenId(id)} navigate={navigate} />}
        {view === 'followups' && <FollowUpsView company={company} onOpenEngagement={(id) => setOpenId(id)} />}
      </div>
      <SideDrawer open={Boolean(selected)} onRequestClose={close} label="Engagement" testId="engagement-detail">
        {selected && <EngagementDrawer ref={editor} company={company} engagement={selected} contacts={contactsApi.items} onClose={() => setOpenId(null)} />}
      </SideDrawer>
      <CenteredModal open={creating} onRequestClose={() => (editor.current ? editor.current.requestLeave(() => setCreating(false)) : setCreating(false))} label="New Engagement" width="max-w-2xl" testId="new-engagement-modal">
        {creating && (
          <div className="flex max-h-[85vh] flex-col">
            <EngagementDrawer ref={editor} company={company} engagement={null} contacts={contactsApi.items} onClose={() => setCreating(false)} onSaved={(row) => {
              setCreating(false)
              setOpenId(row.id)
            }} />
          </div>
        )}
      </CenteredModal>
    </section>
  )
}

function TimelineRow({ row, names, project, onOpen }: { row: EngagementRecord; names: string[]; project: string | null | undefined; onOpen: () => void }) {
  const people = [...names, ...row.otherParticipants]
  const summary = row.outcomes || row.ai?.summary || row.meetingSummary || row.notes || row.emailMessages?.[row.emailMessages.length - 1]?.bodyText || ''
  return (
    <li>
      <button type="button" onClick={onOpen} className="flex w-full items-start gap-3 px-5 py-3 text-left hover:bg-accent-soft/30" data-testid={`engagement-row-${row.id}`}>
        <span className="mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-accent-soft text-navy-900" title={row.type}>
          {engagementIcon(row.type)}
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-baseline gap-x-2">
            <span className="truncate font-semibold text-navy-900">{row.title || row.type}</span>
            <span className="text-xs text-ink-muted">{row.type} · {formatDate(row.occurredAt)} {new Date(row.occurredAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</span>
            {project && <span className="rounded bg-canvas px-1.5 text-[11px] text-ink-muted">{project}</span>}
            {row.ai && <Sparkles className="h-3.5 w-3.5 text-accent" aria-label="AI summary" />}
            {row.attachments.length > 0 && <span className="text-[11px] text-ink-subtle">{row.attachments.length} file{row.attachments.length === 1 ? '' : 's'}</span>}
          </span>
          {people.length > 0 && <span className="block truncate text-xs text-ink-muted">With {people.join(', ')}</span>}
          {summary && <span className="mt-0.5 line-clamp-2 block text-sm text-ink">{summary}</span>}
        </span>
      </button>
    </li>
  )
}
