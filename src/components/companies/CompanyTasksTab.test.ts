import { describe, expect, it } from 'vitest'
import type { Opportunity } from '@/types'
import type { TaskRecord } from '@/data/mockModules'
import { companyTaskSections } from './CompanyTasksTab'

const deals = [{ id: 'd1', status: 'Active', companyLinks: [{ companyId: 'c1', role: 'Acquisition Target' }] }] as unknown as Opportunity[]
const task = (id: string, extra: Partial<TaskRecord>) => ({ id, action: id, priority: 'B', status: 'Open', companyId: 'c1', opportunityId: null, dueDate: null, ...extra }) as TaskRecord

describe('company task sections', () => {
  it('splits open and completed tasks and picks the earliest-due open task as the next action', () => {
    const now = new Date(2026, 11, 2, 12)
    const tasks = [
      task('later', { dueDate: '2026-12-20' }),
      task('soon', { dueDate: '2026-12-05', opportunityId: 'd1', companyId: null }),
      task('done', { status: 'Done', completedAt: '2026-11-30T12:00:00.000Z', archivedAt: '2026-11-30T12:00:00.000Z' }),
      task('gone', { deletedAt: '2026-11-30T12:00:00.000Z' }),
      task('other', { companyId: 'c2' }),
    ]
    const out = companyTaskSections('c1', tasks, deals, now)
    expect(out.open.map((t) => t.id)).toEqual(['soon', 'later'])
    expect(out.done.map((t) => t.id)).toEqual(['done'])
    expect(out.next?.id).toBe('soon')
  })
})

import { taskStateLabel } from '@/components/tasks/TaskSections'

describe('task state label (same on company and opportunity profiles)', () => {
  it('Done stays Done after it moves to history; unfinished archived work says Archived', () => {
    expect(taskStateLabel({ status: 'Done', archivedAt: '2026-11-01', completedAt: '2026-11-01' })).toBe('Done')
    expect(taskStateLabel({ status: 'Open', archivedAt: '2026-11-01', completedAt: null })).toBe('Archived')
    expect(taskStateLabel({ status: 'In Progress', archivedAt: null, completedAt: null })).toBe('In Progress')
  })
})
