import { useMemo, useRef, useState } from 'react'
import { useData } from '@/data/DataContext'
import type { TaskRecord } from '@/data/mockModules'
import { tasksForCompany } from '@/lib/companies'
import { isDeletedTask, isHistoryTask, isUnfinishedTask } from '@/lib/taskLifecycle'
import { sortVisibleTasks } from '@/lib/taskSort'
import { pickMostUrgentTask } from '@/lib/nextAction'
import { SideDrawer } from '@/components/shared/Overlay'
import type { OpportunityEditorHandle } from '@/components/shared/EditorGuardContext'
import { TaskEditor } from '@/components/tasks/TaskEditor'
import { NewTaskDrawer } from '@/components/tasks/NewTaskDrawer'
import { TaskSections } from '@/components/tasks/TaskSections'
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

  return (
    <>
      <TaskSections next={next} open={open} done={done} showProject projectName={projectName} selectedId={openId} onOpen={setOpenId} onNew={() => setCreating(true)} newTestId="company-new-task" testId="company-tasks" />
      <SideDrawer open={Boolean(selected)} onRequestClose={close} label="Edit task" testId="company-task-drawer">
        {selected && <TaskEditor ref={editor} mode="existing" task={selected} lockCompanyId={company.id} onClose={() => setOpenId(null)} onDeleted={() => setOpenId(null)} />}
      </SideDrawer>
      <NewTaskDrawer open={creating} onClose={() => setCreating(false)} lockCompanyId={company.id} />
    </>
  )
}
