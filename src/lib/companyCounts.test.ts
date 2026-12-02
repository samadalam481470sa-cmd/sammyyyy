import { describe, expect, it } from 'vitest'
import type { Opportunity } from '@/types'
import type { DocumentRecord, TaskRecord } from '@/data/mockModules'
import type { EngagementRecord, FollowUpRecord } from '@/types/companies'
import { companyTabCounts } from './companyCounts'

const opps = [
  { id: 'd1', status: 'Active', companyLinks: [{ companyId: 'c1', role: 'Acquisition Target' }, { companyId: 'c1', role: 'Other' }] },
  { id: 'd2', status: 'Active', companyLinks: [{ companyId: 'c2', role: 'Acquisition Target' }, { companyId: 'c1', role: 'Investment Banker' }] },
] as unknown as Opportunity[]
const eng = (id: string, type: string, kind = 'manual', companyId = 'c1') => ({ id, type, companyId, occurredAt: '2026-11-01', source: { kind } }) as unknown as EngagementRecord

describe('company tab counts', () => {
  const counts = companyTabCounts('c1', {
    opportunities: opps,
    engagements: [eng('m1', 'Meeting', 'meeting'), eng('m1', 'Meeting', 'meeting'), eng('e1', 'Email', 'email'), eng('n1', 'Note'), eng('x', 'Note', 'manual', 'c2')],
    contactCount: 3,
    tasks: [
      { id: 't1', status: 'Open', companyId: 'c1', opportunityId: null },
      { id: 't2', status: 'In Progress', companyId: null, opportunityId: 'd1' },
      { id: 't3', status: 'Done', companyId: 'c1', opportunityId: null, completedAt: '2026-11-01' },
      { id: 't4', status: 'Open', companyId: 'c1', opportunityId: null, deletedAt: '2026-11-01' },
    ] as TaskRecord[],
    documents: [{ id: 'doc1', companyId: 'c1', opportunityId: null }, { id: 'doc2', companyId: 'c1', opportunityId: 'd1' }, { id: 'doc3', companyId: null, opportunityId: 'd1' }] as DocumentRecord[],
    followUps: [{ id: 'f1', companyId: 'c1', status: 'Suggested' }, { id: 'f2', companyId: 'c1', status: 'Dismissed' }] as FollowUpRecord[],
  })
  it('counts each record once, by id', () => {
    expect(counts).toEqual({ opportunities: 2, engagement: 3, contacts: 3, tasks: 2, documents: 1, meetings: 1, emails: 1, followUps: 1 })
  })
})
