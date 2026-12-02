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

import { compareCompaniesByAttention, visibleCompanyAttention, type CompanyAttention } from './companyAttention'

describe('Relationships default order', () => {
  const att = (kind: 'overdue' | 'noLead' | 'noNextAction' | 'dueSoon' | null, extra: Partial<CompanyAttention> = {}): CompanyAttention => {
    const item = kind ? { level: 'red' as const, kind, label: kind, detail: '', names: [] } : null
    return { items: item ? [item] : [], top: item, maxOverdueDays: 0, soonestDue: null, ...extra }
  }
  const row = (id: string, status: string, createdAt: string, attention: CompanyAttention) => ({ company: { id, status, createdAt }, attention: visibleCompanyAttention({ status }, attention) })
  it('orders by strongest issue, most overdue first, then due soonest, then oldest created; inactive last', () => {
    const rows = [
      row('healthy-old', 'Active', '2026-01-01', att(null)),
      row('inactive-overdue', 'Inactive', '2025-01-01', att('overdue', { maxOverdueDays: 40 })),
      row('soon-late', 'Active', '2026-01-01', att('dueSoon', { soonestDue: '2026-12-08' })),
      row('overdue-3', 'Active', '2026-03-01', att('overdue', { maxOverdueDays: 3 })),
      row('nolead', 'Active', '2026-02-01', att('noLead')),
      row('overdue-12', 'Active', '2026-05-01', att('overdue', { maxOverdueDays: 12 })),
      row('soon-early', 'Active', '2026-06-01', att('dueSoon', { soonestDue: '2026-12-04' })),
      row('nonext', 'Active', '2026-01-01', att('noNextAction')),
      row('dnc', 'Do Not Contact', '2024-01-01', att(null)),
      row('healthy-new', 'Active', '2026-09-01', att(null)),
    ]
    expect([...rows].sort(compareCompaniesByAttention).map((r) => r.company.id)).toEqual(['overdue-12', 'overdue-3', 'nolead', 'nonext', 'soon-early', 'soon-late', 'healthy-old', 'healthy-new', 'dnc', 'inactive-overdue'])
    expect(rows[1].attention.top).toBeNull()
  })
})
