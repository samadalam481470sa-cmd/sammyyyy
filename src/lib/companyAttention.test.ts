import { describe, expect, it } from 'vitest'
import type { Opportunity } from '@/types'
import type { TaskRecord } from '@/data/mockModules'
import { companyAttention } from './companyAttention'

const now = new Date(2026, 11, 2, 9)
const deal = (id: string, extra: Partial<Opportunity> = {}) =>
  ({ id, projectName: `Project ${id}`, status: 'Active', dealLead: 'Mary', priority: 'B', companyLinks: [{ companyId: 'c1', role: 'Acquisition Target' }], ...extra }) as unknown as Opportunity
const task = (id: string, extra: Partial<TaskRecord>) => ({ id, action: id, status: 'Open', priority: 'B', companyId: 'c1', opportunityId: null, ...extra }) as TaskRecord

describe('company attention', () => {
  it('a company with no deals and no tasks is healthy', () => {
    expect(companyAttention('c1', [], []).items).toEqual([])
  })

  it('a healthy company with only future work shows nothing; no company-only task is not a warning', () => {
    const out = companyAttention('c1', [deal('d1')], [task('t1', { opportunityId: 'd1', companyId: null, dueDate: '2026-12-30' })], now)
    expect(out.items).toEqual([])
  })

  it('orders red, amber, blue and counts an overdue next-action task once', () => {
    const opps = [deal('d1'), deal('d2', { dealLead: '' }), deal('d3'), deal('d4', { status: 'Completed' })]
    const tasks = [
      task('late', { opportunityId: 'd1', companyId: null, dueDate: '2026-11-25' }),
      task('soon', { dueDate: '2026-12-05' }),
      task('later', { opportunityId: 'd2', dueDate: '2027-01-20' }),
      task('done-late', { opportunityId: 'd1', dueDate: '2026-10-01', status: 'Done', completedAt: '2026-10-02T00:00:00.000Z' }),
      task('paused-late', { opportunityId: 'd4', dueDate: '2026-10-01' }),
    ]
    const out = companyAttention('c1', opps, tasks, now)
    expect(out.items.map((i) => i.kind)).toEqual(['overdue', 'noLead', 'noNextAction', 'dueSoon'])
    expect(out.top?.label).toBe('1 overdue')
    expect(out.items[0].detail).toMatch(/7 days overdue/)
    expect(out.items[2].names).toEqual(['Project d3'])
  })
})
