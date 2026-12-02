import type { TaskRecord } from '@/data/mockModules'
import { daysOverdue } from '@/lib/attention'
import { isOverdueDate } from '@/lib/calendarDate'
import { isUnfinishedTask } from '@/lib/taskLifecycle'
import { formatDate } from '@/utils/dashboard'

/** Due date of a task: an unfinished overdue task shows a red date with "N days overdue" under it. */
export function TaskDueCell({ task, now = new Date() }: { task: Pick<TaskRecord, 'dueDate' | 'status' | 'deletedAt' | 'archivedAt'>; now?: Date }) {
  if (!task.dueDate) return <span className="text-ink-subtle">—</span>
  const overdue = isUnfinishedTask(task as TaskRecord) && isOverdueDate(task.dueDate, now)
  if (!overdue) return <span className="text-ink-muted">{formatDate(task.dueDate)}</span>
  const days = Math.max(1, daysOverdue(task.dueDate, now))
  return (
    <span className="block leading-tight" data-testid="task-due-overdue">
      <span className="block font-semibold text-[var(--color-danger)]">{formatDate(task.dueDate)}</span>
      <span className="block text-[11px] text-[var(--color-danger)]">{days === 1 ? '1 day overdue' : `${days} days overdue`}</span>
    </span>
  )
}
