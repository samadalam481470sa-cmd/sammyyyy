import { useMemo, useRef, useState, type ReactNode } from 'react'
import { Plus } from 'lucide-react'
import { useData } from '@/data/DataContext'
import type { TaskRecord } from '@/data/mockModules'
import { tasksForCompany } from '@/lib/companies'
import { isDeletedTask, isHistoryTask, isUnfinishedTask } from '@/lib/taskLifecycle'
import { sortVisibleTasks } from '@/lib/taskSort'
import { pickMostUrgentTask } from '@/lib/nextAction'
import { taskWarning } from '@/lib/taskWarning'
import { priorityChipClass } from '@/lib/priorityStyles'
import { formatDate } from '@/utils/dashboard'
import { WarningTriangle } from '@/components/shared/WarningTriangle'
import { SideDrawer } from '@/components/shared/Overlay'
import type { OpportunityEditorHandle } from '@/components/shared/EditorGuardContext'
import { TaskEditor } from '@/components/tasks/TaskEditor'
import { NewTaskDrawer } from '@/components/tasks/NewTaskDrawer'
import { TaskDueCell } from '@/components/tasks/TaskDueCell'
import type { CompanyRecord } from '@/types/companies'

/** Split of a company's tasks into the three sections of the Tasks tab. */
export function companyTaskSections(companyId: string, tasks: readonly TaskRecord[], opportunities: Parameters<typeof tasksForCompany>[2], now = new Date()) {
  const mine = tasksForCompany(companyId, tasks, opportunities).filter((task) => !isDeletedTask(task))
  const open = sortVisibleTasks(mine.filter((task) => isUnfinishedTask(task)), now)
  const done = mine
    .filter((task) => isHistoryTask(task))
    .sort((a, b) => String(b.completedAt ?? b.archivedAt ?? b.updatedAt ?? '').localeCompare(String(a.completedAt ?? a.archivedAt ?? a.updatedAt ?? '')))
  return { next: pickMostUrgentTask(open, now), open, done }
}

function Section({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="overflow-hidden rounded-xl border border-border bg-surface shadow-(--shadow-card)">
      <div className="flex items-center justify-between gap-3 border-b border-border px-5 py-3">
        <h2 className="font-brand text-base font-bold text-navy-900">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  )
}

/** Every task of the company: company-only tasks and tasks of its projects. */
export function CompanyTasksTab({ company }: { company: CompanyRecord }) {
  const { tasks, opportunities } = useData()
  const [openId, setOpenId] = useState<string | null>(null)
  const [creating, setCreating] = useState(false)
  const editor = useRef<OpportunityEditorHandle>(null)
  const { next, open, done } = useMemo(() => companyTaskSections(company.id, tasks, opportunities), [company.id, tasks, opportunities])
  const selected = openId ? (tasks.find((task) => task.id === openId) ?? null) : null
  const close = () => (editor.current ? editor.current.requestLeave(() => setOpenId(null)) : setOpenId(null))
  const projectName = (task: TaskRecord) => (task.opportunityId ? opportunities.find((o) => o.id === task.opportunityId)?.projectName || task.projectName || '—' : '—')

  const table = (rows: TaskRecord[], empty: string, history = false) =>
    rows.length ? (
      <table className="w-full min-w-[760px] table-fixed text-left text-sm">
        <colgroup>
          <col className="w-[76px]" />
          <col />
          <col className="w-[20%]" />
          <col className="w-[15%]" />
          <col className="w-[120px]" />
          <col className="w-[120px]" />
        </colgroup>
        <thead className="bg-canvas text-[11px] tracking-[0.06em] text-ink-subtle uppercase">
          <tr className="border-b border-border">
            <th className="py-3 pl-5 font-semibold">Priority</th>
            <th className="px-3 py-3 font-semibold">Action</th>
            <th className="px-3 py-3 font-semibold">Project</th>
            <th className="px-3 py-3 font-semibold">Owner</th>
            <th className="px-3 py-3 font-semibold">{history ? 'Completed' : 'Due Date'}</th>
            <th className="py-3 pr-5 pl-3 font-semibold">Status</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((task) => (
            <tr
              key={task.id}
              tabIndex={0}
              onClick={() => setOpenId(task.id)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') setOpenId(task.id)
              }}
              className={`cursor-pointer border-b border-border/70 ${openId === task.id ? 'bg-accent-soft/60' : 'hover:bg-accent-soft/30'}`}
              data-testid={`company-task-${task.id}`}
            >
              <td className="py-2.5 pl-5">
                <span className={priorityChipClass(task.priority)}>{task.priority}</span>
              </td>
              <td className="px-3 py-2.5 font-medium">
                <span className="flex items-center gap-1.5">
                  <span className="truncate" title={task.action}>{task.action}</span>
                  {!history && <WarningTriangle warning={taskWarning(task)} />}
                </span>
              </td>
              <td className="truncate px-3 py-2.5 text-ink-muted">{projectName(task)}</td>
              <td className="truncate px-3 py-2.5 text-ink-muted">{task.owner || '—'}</td>
              <td className="px-3 py-1.5 whitespace-nowrap">{history ? <span className="text-ink-muted">{formatDate(task.completedAt ?? task.archivedAt ?? null)}</span> : <TaskDueCell task={task} />}</td>
              <td className="py-2.5 pr-5 pl-3 text-ink-muted">{task.archivedAt && task.status !== 'Done' ? 'Archived' : task.status}</td>
            </tr>
          ))}
        </tbody>
      </table>
    ) : (
      <p className="px-5 py-6 text-sm text-ink-muted">{empty}</p>
    )

  return (
    <div className="custom-scroll min-h-0 flex-1 space-y-4 overflow-y-auto" data-testid="company-tasks">
      <Section title="Next Action">
        <div className="px-5 py-3 text-sm" data-testid="company-next-action">
          {next ? (
            <button type="button" onClick={() => setOpenId(next.id)} className="flex flex-wrap items-center gap-x-2 gap-y-1 text-left">
              <span className={priorityChipClass(next.priority)}>{next.priority}</span>
              <span className="font-semibold text-ink">{next.action}</span>
              <span className="text-ink-muted">· {projectName(next) === '—' ? 'Company task' : projectName(next)} · {next.owner || 'Unassigned'} ·</span>
              <TaskDueCell task={next} />
            </button>
          ) : (
            <p className="text-ink-muted">No open tasks. The earliest-due open task becomes the Next Action.</p>
          )}
        </div>
      </Section>
      <Section
        title={`Open Tasks (${open.length})`}
        action={
          <button type="button" onClick={() => setCreating(true)} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-navy-900 px-3 text-sm font-semibold text-white hover:bg-navy-800" data-testid="company-new-task">
            <Plus className="h-4 w-4" /> New Task
          </button>
        }
      >
        <div className="overflow-x-auto">{table(open, 'No open tasks for this company.')}</div>
      </Section>
      <Section title={`Completed / Archived (${done.length})`}>
        <div className="overflow-x-auto">{table(done, 'No completed tasks yet.', true)}</div>
      </Section>

      <SideDrawer open={Boolean(selected)} onRequestClose={close} label="Edit task" testId="company-task-drawer">
        {selected && <TaskEditor ref={editor} mode="existing" task={selected} lockCompanyId={company.id} onClose={() => setOpenId(null)} onDeleted={() => setOpenId(null)} />}
      </SideDrawer>
      <NewTaskDrawer open={creating} onClose={() => setCreating(false)} lockCompanyId={company.id} />
    </div>
  )
}
