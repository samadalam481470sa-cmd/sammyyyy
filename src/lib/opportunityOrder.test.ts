import { describe, expect, it } from 'vitest'
import type { Opportunity } from '@/types'
import type { TaskRecord } from '@/data/mockModules'
import { nextSort, opportunityRowState, sortOpportunityRows } from './opportunityOrder'

const NOW = new Date(2026, 11, 2, 9)
const opp = (n: number, extra: Partial<Opportunity> = {}) =>
  ({ id: `o${n}`, projectNumber: n, projectName: `P${n}`, entityName: '', status: 'Active', stage: 'NDA', dealLead: 'Lead', nwp: n, pfEbitda: n, priority: 'B', attentionReasons: [], ...extra }) as Opportunity
const task = (oppId: string, due: string) => ({ id: `t-${oppId}`, opportunityId: oppId, action: 'Do', dueDate: due, status: 'Open', priority: 'B' }) as TaskRecord

describe('default attention order', () => {
  it('overdue (most days first) → no lead → no next action → due soon → Deal ID', () => {
    const deals = [opp(1), opp(2), opp(3, { dealLead: '' }), opp(4), opp(5), opp(6, { status: 'Completed' }), opp(7)]
    const tasks = [task('o2', '2026-11-30'), task('o4', '2026-11-20'), task('o3', '2026-12-20'), task('o5', '2026-12-05'), task('o6', '2026-10-01'), task('o7', '2026-12-30')]
    const rows = sortOpportunityRows(deals.map((d) => opportunityRowState(d, tasks, NOW)), null)
    expect(rows.map((r) => r.opp.id)).toEqual(['o4', 'o2', 'o3', 'o1', 'o5', 'o6', 'o7'])
    expect(rows[0].overdueDays).toBe(12)
    // A Completed deal with an old date is never urgent.
    expect(rows.find((r) => r.opp.id === 'o6')!.rank).toBe(5)
  })
})

describe('header sort', () => {
  it('sorts stably, keeps blanks last, and cycles asc → desc → default', () => {
    const deals = [opp(1, { nwp: 5 }), opp(2, { nwp: 9 }), opp(3, { nwp: 5 })]
    const rows = deals.map((d) => opportunityRowState(d, [], NOW))
    expect(sortOpportunityRows(rows, { key: 'nwp', dir: 'desc' }).map((r) => r.opp.id)).toEqual(['o2', 'o1', 'o3'])
    expect(sortOpportunityRows(rows, { key: 'due', dir: 'asc' }).map((r) => r.opp.id)).toEqual(['o1', 'o2', 'o3'])
    expect(nextSort(null, 'nwp')).toEqual({ key: 'nwp', dir: 'asc' })
    expect(nextSort({ key: 'nwp', dir: 'asc' }, 'nwp')).toEqual({ key: 'nwp', dir: 'desc' })
    expect(nextSort({ key: 'nwp', dir: 'desc' }, 'nwp')).toBeNull()
  })
})
