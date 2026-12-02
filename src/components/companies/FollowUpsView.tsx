import { useMemo, useState } from 'react'
import { Sparkles } from 'lucide-react'
import { useData } from '@/data/DataContext'
import { useDealLeads } from '@/hooks/useDealLeads'
import { useEngagements, useFollowUps } from '@/hooks/useCompanyData'
import { NewTaskDrawer } from '@/components/tasks/NewTaskDrawer'
import { formatDate } from '@/utils/dashboard'
import type { CompanyRecord, FollowUpRecord } from '@/types/companies'

const STATUS_CHIP: Record<string, string> = {
  Suggested: 'bg-accent-soft text-navy-900',
  'Task Created': 'bg-[#e6f4ec] text-[#1f6b4a]',
  Dismissed: 'bg-canvas text-ink-muted',
}

/** AI suggestions from saved meetings and engagement notes. A task is created only when someone approves one. */
export function FollowUpsView({ company, onOpenEngagement }: { company: CompanyRecord; onOpenEngagement: (id: string) => void }) {
  const { tasks, opportunities, logCompanyActivity } = useData()
  const { leads } = useDealLeads()
  const followUps = useFollowUps()
  const engagements = useEngagements()
  const [creating, setCreating] = useState<FollowUpRecord | null>(null)
  const rows = useMemo(
    () =>
      followUps.items
        .filter((row) => row.companyId === company.id)
        .sort((a, b) => (a.status === 'Suggested' ? 0 : 1) - (b.status === 'Suggested' ? 0 : 1) || b.createdAt.localeCompare(a.createdAt)),
    [followUps.items, company.id],
  )
  const update = (row: FollowUpRecord, patch: Partial<FollowUpRecord>) => followUps.upsertMany([{ ...row, ...patch, updatedAt: new Date().toISOString() }])
  const sourceOf = (id: string) => engagements.items.find((e) => e.id === id)
  const ownerOptions = leads.filter((l) => l.status === 'Active')

  if (!rows.length) {
    return (
      <p className="px-6 py-10 text-center text-sm text-ink-muted">
        No follow-ups yet. Use <Sparkles className="inline h-3.5 w-3.5" /> Summarize with AI on an engagement, or summarize a saved company meeting, to get suggested next steps here.
      </p>
    )
  }
  return (
    <>
      <table className="w-full min-w-[900px] table-fixed text-left text-sm" data-testid="followups-table">
        <colgroup>
          <col />
          <col className="w-[20%]" />
          <col className="w-[130px]" />
          <col className="w-[150px]" />
          <col className="w-[110px]" />
          <col className="w-[190px]" />
        </colgroup>
        <thead className="sticky top-0 bg-surface text-[11px] tracking-[0.06em] text-ink-subtle uppercase shadow-[inset_0_-1px_0_var(--color-border)]">
          <tr>
            <th className="py-2.5 pr-2 pl-5 font-semibold">Suggested Action</th>
            <th className="px-2 py-2.5 font-semibold">Source</th>
            <th className="px-2 py-2.5 font-semibold">Due Date</th>
            <th className="px-2 py-2.5 font-semibold">Owner</th>
            <th className="px-2 py-2.5 font-semibold">Status</th>
            <th className="py-2.5 pr-5 pl-2 font-semibold" />
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const source = sourceOf(row.engagementId)
            const task = row.taskId ? tasks.find((t) => t.id === row.taskId) : null
            const editable = row.status === 'Suggested'
            return (
              <tr key={row.id} className="border-b border-border/70 align-top" data-testid={`followup-${row.id}`}>
                <td className="py-2 pr-2 pl-5">
                  {editable ? (
                    <input className="h-8 w-full rounded border border-border px-2 text-sm" value={row.action} onChange={(e) => update(row, { action: e.target.value })} aria-label="Suggested action" />
                  ) : (
                    <span className={row.status === 'Dismissed' ? 'text-ink-subtle line-through' : 'text-ink'}>{row.action}</span>
                  )}
                  {task && <span className="mt-0.5 block text-[11px] text-ink-muted">Task: {task.action} · {task.status}{task.archivedAt ? ' (history)' : ''}</span>}
                </td>
                <td className="px-2 py-2">
                  {source ? (
                    <button type="button" className="truncate text-left text-xs font-semibold text-navy-900 hover:underline" onClick={() => onOpenEngagement(source.id)} title={source.title}>
                      {source.type}: {source.title}
                    </button>
                  ) : (
                    <span className="text-xs text-ink-subtle">Removed</span>
                  )}
                  {source && <span className="block text-[11px] text-ink-subtle">{formatDate(source.occurredAt)}</span>}
                </td>
                <td className="px-2 py-2">
                  {editable ? (
                    <input type="date" className="h-8 w-full rounded border border-border px-1.5 text-xs" value={row.dueDate ?? ''} onChange={(e) => update(row, { dueDate: e.target.value || null })} aria-label="Due date" />
                  ) : (
                    <span className="text-xs text-ink-muted">{row.dueDate ? formatDate(row.dueDate) : '—'}</span>
                  )}
                </td>
                <td className="px-2 py-2">
                  {editable ? (
                    <select className="h-8 w-full rounded border border-border px-1 text-xs" value={row.ownerId ?? ''} onChange={(e) => update(row, { ownerId: e.target.value || null, owner: ownerOptions.find((l) => l.id === e.target.value)?.name ?? row.owner })} aria-label="Owner">
                      <option value="">{row.owner ? `${row.owner} (from AI)` : 'Unassigned'}</option>
                      {ownerOptions.map((l) => (
                        <option key={l.id} value={l.id}>{l.name}</option>
                      ))}
                    </select>
                  ) : (
                    <span className="text-xs text-ink-muted">{row.owner || '—'}</span>
                  )}
                </td>
                <td className="px-2 py-2">
                  <span className={`rounded-md px-1.5 py-0.5 text-[11px] font-semibold ${STATUS_CHIP[row.status]}`}>{row.status}</span>
                </td>
                <td className="py-2 pr-5 pl-2 text-right">
                  {row.status === 'Suggested' && (
                    <span className="inline-flex gap-1.5">
                      <button type="button" className="h-8 rounded-lg bg-navy-900 px-2.5 text-xs font-semibold text-white hover:bg-navy-800" onClick={() => setCreating(row)} data-testid="followup-create-task">Create Task</button>
                      <button type="button" className="h-8 rounded-lg border border-border px-2.5 text-xs font-semibold text-ink-muted hover:bg-canvas" onClick={() => update(row, { status: 'Dismissed' })} data-testid="followup-dismiss">Dismiss</button>
                    </span>
                  )}
                  {row.status === 'Dismissed' && (
                    <button type="button" className="text-xs font-semibold text-navy-900 hover:underline" onClick={() => update(row, { status: 'Suggested' })}>Restore</button>
                  )}
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
      <NewTaskDrawer
        open={creating != null}
        onClose={() => setCreating(null)}
        lockCompanyId={company.id}
        seed={
          creating
            ? {
                action: creating.action,
                companyId: company.id,
                opportunityId: creating.opportunityId && opportunities.some((o) => o.id === creating.opportunityId) ? creating.opportunityId : null,
                ownerId: creating.ownerId,
                dueDate: creating.dueDate ?? '',
                notes: `Follow-up from ${sourceOf(creating.engagementId)?.type.toLowerCase() ?? 'engagement'} “${sourceOf(creating.engagementId)?.title ?? ''}”.`,
              }
            : undefined
        }
        onCreated={(task) => {
          if (!creating) return
          update(creating, { status: 'Task Created', taskId: task.id })
          logCompanyActivity({ message: `Created task “${task.action}” from a follow-up suggestion`, companyId: company.id, companyName: company.name, targetType: 'task', targetId: task.id, projectId: task.opportunityId ?? undefined, type: 'create' })
          setCreating(null)
        }}
      />
    </>
  )
}
