import { describe, expect, it } from 'vitest'
import type { Opportunity } from '@/types'
import type { ContactRecord, TaskRecord } from '@/data/mockModules'
import type { EngagementRecord } from '@/types/companies'
import {
  companyMetrics,
  contactsForCompany,
  contactsForOpportunity,
  derivedLastContactDate,
  lastContactDisplay,
  opportunitiesForCompany,
  planCompanyBackfill,
  projectBelongsToCompany,
  targetCompanyId,
  tasksForCompany,
} from './companies'

const opp = (id: string, links: { companyId: string; role: string }[], extra: Partial<Opportunity> = {}) =>
  ({ id, projectName: id, entityName: '', nwp: 10, pfEbitda: 1, companyLinks: links, ...extra }) as Opportunity

describe('company metrics', () => {
  it('counts each deal once per company even with two links to it, across all statuses', () => {
    const deals = [
      opp('a', [{ companyId: 'c1', role: 'Acquisition Target' }, { companyId: 'c1', role: 'Other' }], { status: 'Completed' }),
      opp('b', [{ companyId: 'c1', role: 'Investment Banker' }, { companyId: 'c2', role: 'Acquisition Target' }]),
      opp('a', [{ companyId: 'c1', role: 'Other' }]),
    ]
    expect(opportunitiesForCompany('c1', deals).map((o) => o.id)).toEqual(['a', 'b'])
    expect(companyMetrics('c1', deals)).toEqual({ count: 2, nwp: 20, pfEbitda: 2 })
    expect(companyMetrics('c3', deals)).toEqual({ count: 0, nwp: 0, pfEbitda: 0 })
  })

  it('a deal linked to two companies counts in each company, once each', () => {
    const deals = [opp('x', [{ companyId: 'c1', role: 'Acquisition Target' }, { companyId: 'c2', role: 'Investment Banker' }])]
    expect(companyMetrics('c1', deals).count).toBe(1)
    expect(companyMetrics('c2', deals).count).toBe(1)
  })
})

describe('task and project links', () => {
  const deals = [opp('d1', [{ companyId: 'c1', role: 'Acquisition Target' }, { companyId: 'c2', role: 'Investment Banker' }]), opp('d2', [{ companyId: 'c2', role: 'Other' }])]

  it('the target company is the default; a single link also counts', () => {
    expect(targetCompanyId(deals[0])).toBe('c1')
    expect(targetCompanyId(deals[1])).toBe('c2')
    expect(targetCompanyId(opp('d3', []))).toBeNull()
  })

  it('a project must belong to the chosen company', () => {
    expect(projectBelongsToCompany('d2', 'c1', deals)).toBe(false)
    expect(projectBelongsToCompany('d1', 'c2', deals)).toBe(true)
    expect(projectBelongsToCompany(null, 'c1', deals)).toBe(true)
  })

  it('deleted contacts are hidden from company and opportunity contact lists', () => {
    const people = [
      { id: 'p1', companyId: 'c1', opportunityId: 'd1' },
      { id: 'p2', companyId: 'c1', opportunityId: 'd1', deletedAt: '2026-12-01T00:00:00.000Z' },
      { id: 'p3', companyId: 'c1', opportunityId: null },
    ] as ContactRecord[]
    expect(contactsForCompany('c1', people).map((p) => p.id)).toEqual(['p1', 'p3'])
    expect(contactsForOpportunity('d1', people).map((p) => p.id)).toEqual(['p1'])
  })

  it('company tasks include company-only tasks and tasks on its projects', () => {
    const tasks = [
      { id: 't1', companyId: 'c1', opportunityId: null },
      { id: 't2', companyId: null, opportunityId: 'd1' },
      { id: 't3', companyId: 'c2', opportunityId: 'd1' },
    ] as TaskRecord[]
    expect(tasksForCompany('c1', tasks, deals).map((t) => t.id)).toEqual(['t1', 't2'])
  })
})

describe('last contact date', () => {
  const contact = { id: 'p1', email: 'alex@acme.test' } as ContactRecord
  const engagements = [
    { participantContactIds: ['p1'], occurredAt: '2026-11-12T15:00:00.000Z' },
    { participantContactIds: [], occurredAt: '2026-12-01T15:00:00.000Z', emailMessages: [{ from: 'Alex <alex@acme.test>', to: [], cc: [], sentAt: '2026-10-01T10:00:00.000Z' }] },
  ] as unknown as EngagementRecord[]

  it('uses the interaction date, not the date an old email was saved', () => {
    expect(derivedLastContactDate(contact, engagements)).toBe('2026-11-12T15:00:00.000Z')
  })

  it('a manual override wins and is reported as manual', () => {
    expect(lastContactDisplay({ lastContactOverride: '2026-12-01', lastContactDate: null }, '2026-11-12')).toEqual({ date: '2026-12-01', source: 'manual' })
    expect(lastContactDisplay({ lastContactOverride: null, lastContactDate: '2026-01-01' }, null)).toEqual({ date: '2026-01-01', source: 'legacy' })
  })
})

describe('company backfill', () => {
  it('turns each Entity into its Acquisition Target once, links exact-name contacts, and guesses nothing', () => {
    let n = 0
    const deals = [opp('d1', [], { entityName: 'Acme MGA' }), opp('d2', [], { entityName: ' acme  mga ' }), opp('d3', [], { entityName: '' }), opp('d4', [{ companyId: 'kept', role: 'Other' }], { entityName: 'Other Co' })]
    const contacts = [{ id: 'p1', company: 'ACME MGA' }, { id: 'p2', company: 'Acme' }] as ContactRecord[]
    const plan = planCompanyBackfill(deals, contacts, [], () => `co-${++n}`, '2026-12-02T00:00:00.000Z')
    expect(plan.newCompanies.map((c) => c.name)).toEqual(['Acme MGA'])
    expect(plan.opportunityLinks).toEqual([
      { opportunityId: 'd1', companyId: 'co-1', role: 'Acquisition Target' },
      { opportunityId: 'd2', companyId: 'co-1', role: 'Acquisition Target' },
    ])
    expect(plan.contactCompanies).toEqual([{ contactId: 'p1', companyId: 'co-1' }])
  })
})
