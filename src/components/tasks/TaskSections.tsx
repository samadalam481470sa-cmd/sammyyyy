import type { ReactNode } from 'react'
import { Plus } from 'lucide-react'
import type { TaskRecord } from '@/data/mockModules'
import { isUnfinishedTask } from '@/lib/taskLifecycle'
import { taskWarning } from '@/lib/taskWarning'
import { priorityChipClass } from '@/lib/priorityStyles'
import { formatDate } from '@/utils/dashboard'
import { WarningTriangle } from '@/components/shared/WarningTriangle'
import { TaskDueCell } from '@/components/tasks/TaskDueCell'

/**
 * One label for a task's state, the same on every profile: Done for completed work (even once it is
 * moved to history), Archived for work put away unfinished, otherwise the task's own status.
 */
export function taskStateLabel(task: Pick<TaskRecord, 'status' | 'archivedAt' | 'completedAt'>): string {
  if (task.status === 'Done' || task.completedAt) return 'Done'
  if (task.archivedAt) return 'Archived'
  return task.status
}

function Section({ title, action, children, testId }: { title: string; action?: ReactNode; children: ReactNode; testId?: string }) {
  return (
    <section className="overflow-hidden rounded-xl border border-border bg-surface shadow-(--shadow-card)" data-testid={testId}>
      <div className="flex items-center justify-between gap-3 border-b border-border px-5 py-3">
        <h2 className="font-brand text-base font-bold text-navy-900">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  )
}

const NextChip = () => (
  <span className="shrink-0 rounded bg-navy-900 px-1.5 py-0.5 text-[10px] font-semibold text-white" title="Earliest-due open task: this is the Next Action" data-testid="driving-task">
    Next action
  </span>
)

interface TaskSectionsProps {
  next: TaskRecord | null
  open: TaskRecord[]
  done: TaskRecord[]
  /** Company profiles show the Project column; opportunity profiles do not need it. */
  showProject?: boolean
  projectName?: (task: TaskRecord) => string
  selectedId: string | null
  onOpen: (id: string) => void
  onNew: () => void
  newTestId?: string
  /** The deal is not Active/Pending: unfinished tasks are paused (no warnings, a Paused badge). */
  paused?: boolean
  openNote?: ReactNode
  emptyNext?: string
  testId?: string
}

/** Next Action, Open Tasks and Completed / Archived: the shared layout of both profile Tasks tabs. */
export function TaskSections({ next, open, done, showProject = false, projectName = () => '—', selectedId, onOpen, onNew, newTestId = 'new-task', paused = false, openNote, emptyNext, testId }: TaskSectionsProps) {
  const table = (rows: TaskRecord[], empty: string, history: boolean) =>
    rows.length ? (
      <div className="overflow-x-auto">
        <table className={`w-full table-fixed text-left text-sm ${showProject ? 'min-w-[760px]' : 'min-w-[640px]'}`}>
          <colgroup>
            <col className="w-[76px]" />
            <col />
            {showProject && <col className="w-[20%]" />}
            <col className="w-[15%]" />
            <col className="w-[120px]" />
            <col className="w-[120px]" />
          </colgroup>
          <thead className="bg-canvas text-[11px] tracking-[0.06em] text-ink-subtle uppercase">
            <tr className="border-b border-border">
              <th className="py-3 pl-5 font-semibold">Priority</th>
              <th className="px-3 py-3 font-semibold">Action</th>
              {showProject && <th className="px-3 py-3 font-semibold">Project</th>}
              <th className="px-3 py-3 font-semibold">Owner</th>
              <th className="px-3 py-3 font-semibold">{history ? 'Completed' : 'Due Date'}</th>
              <th className="py-3 pr-5 pl-3 font-semibold">Status</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((task) => {
              const isPaused = paused && isUnfinishedTask(task)
              return (
                <tr
                  key={task.id}
                  tabIndex={0}
                  aria-selected={selectedId === task.id}
                  data-focused-row={selectedId === task.id ? 'true' : undefined}
                  onClick={() => onOpen(task.id)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') onOpen(task.id)
                  }}
                  className={`cursor-pointer border-b border-border/70 ${selectedId === task.id ? 'bg-accent-soft/60' : 'hover:bg-accent-soft/30'}`}
                  data-testid={`task-row-${task.id}`}
                >
                  <td className="py-2.5 pl-5">
                    <span className={priorityChipClass(task.priority)}>{task.priority}</span>
                  </td>
                  <td className="px-3 py-2.5 font-medium">
                    <span className="flex min-w-0 items-center gap-1.5 leading-5">
                      <span className="min-w-0 truncate" title={task.action}>{task.action}</span>
                      {!history && !isPaused && <WarningTriangle warning={taskWarning(task)} className="self-center" />}
                      {!history && !isPaused && next?.id === task.id && <NextChip />}
                      {isPaused && (
                        <span className="shrink-0 rounded bg-[#eef0f3] px-1.5 py-0.5 text-[10px] font-semibold text-ink-muted" title="Parent deal is not Active or Pending" data-testid="paused-badge">
                          Paused
                        </span>
                      )}
                    </span>
                  </td>
                  {showProject && <td className="truncate px-3 py-2.5 text-ink-muted">{projectName(task)}</td>}
                  <td className="truncate px-3 py-2.5 text-ink-muted">{task.owner || '—'}</td>
                  <td className="px-3 py-1.5 whitespace-nowrap">
                    {history ? <span className="text-ink-muted">{formatDate(task.completedAt ?? task.archivedAt ?? null)}</span> : isPaused ? <span className="text-ink-muted">{formatDate(task.dueDate)}</span> : <TaskDueCell task={task} />}
                  </td>
                  <td className="py-2.5 pr-5 pl-3 text-ink-muted">{isPaused ? `${task.status} · Paused` : taskStateLabel(task)}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    ) : (
      <p className="px-5 py-6 text-sm text-ink-muted">{empty}</p>
    )

  return (
    <div className="custom-scroll min-h-0 flex-1 space-y-4 overflow-y-auto" data-testid={testId}>
      <Section title="Next Action">
        <div className="px-5 py-3 text-sm" data-testid="tasks-next-action">
          {next && !paused ? (
            <button type="button" onClick={() => onOpen(next.id)} className="flex flex-wrap items-center gap-x-2 gap-y-1 text-left">
              <span className={priorityChipClass(next.priority)}>{next.priority}</span>
              <span className="font-semibold text-ink">{next.action}</span>
              <span className="text-ink-muted">
                · {showProject ? `${projectName(next) === '—' ? 'Company task' : projectName(next)} · ` : ''}
                {next.owner || 'Unassigned'} ·
              </span>
              <TaskDueCell task={next} />
            </button>
          ) : (
            <p className="text-ink-muted">{emptyNext ?? 'No open tasks. The earliest-due open task becomes the Next Action.'}</p>
          )}
        </div>
      </Section>
      <Section
        title={`Open Tasks (${open.length})`}
        action={
          <button type="button" onClick={onNew} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-navy-900 px-3 text-sm font-semibold text-white hover:bg-navy-800" data-testid={newTestId}>
            <Plus className="h-4 w-4" /> New Task
          </button>
        }
      >
        {openNote}
        {table(open, 'No open tasks.', false)}
      </Section>
      <Section title={`Completed / Archived (${done.length})`}>{table(done, 'No completed tasks yet.', true)}</Section>
    </div>
  )
}
