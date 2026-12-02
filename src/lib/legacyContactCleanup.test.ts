import { describe, expect, it } from 'vitest'
import type { ContactRecord } from '@/data/mockModules'
import type { EngagementRecord } from '@/types/companies'
import type { CrmMeeting } from '@/types/crmMeeting'
import { planLegacyContactCleanup } from './legacyContactCleanup'

const c = (id: string, extra: Partial<ContactRecord> = {}) => ({ id, name: id, email: '', company: '', ...extra }) as ContactRecord

describe('legacy sample contact cleanup', () => {
  const contacts = [
    c('rel-seed-opp-a', { name: 'Alex A', email: 'alex.opp-a@fictional-demo.test', company: 'Entity A' }),
    c('con-1', { name: 'Alex Rivera' }),
    c('contact_local_x', { name: 'Old style', email: 'someone@fictional-demo.test' }),
    c('con-demo-001', { name: 'Jordan Ellison', email: 'mahadmemoncrm2@outlook.com', companyId: 'co-demo-a' }),
    c('rel-v2-3', { name: 'Kept on purpose', companyId: 'co-demo-b' }),
    c('contact_local_y', { name: 'Real person', company: 'Entity B' }),
    c('contact_local_z', { name: 'Stephen contact', email: 'x@real.com', company: 'Real Co' }),
  ]
  const plan = planLegacyContactCleanup({
    contacts,
    seedContactIds: new Set(['rel-seed-opp-a', 'con-1', 'rel-v2-3']),
    engagements: [{ id: 'e1', participantContactIds: ['rel-seed-opp-a', 'con-demo-001'] }, { id: 'e2', participantContactIds: ['con-demo-001'] }] as EngagementRecord[],
    meetings: [{ id: 'm1', contactIds: ['con-1'], primaryContactId: 'con-1' }] as CrmMeeting[],
  })

  it('removes only proven seed contacts, keeping new demo, test, re-used and real contacts', () => {
    expect(plan.remove.map((r) => r.id)).toEqual(['rel-seed-opp-a', 'con-1', 'contact_local_x'])
    expect(plan.keep).toBe(4)
    expect(plan.review.map((r) => r.id)).toEqual(['contact_local_y'])
  })

  it('detaches removed contacts from engagements and meetings', () => {
    expect(plan.engagements.map((e) => [e.id, e.participantContactIds])).toEqual([['e1', ['con-demo-001']]])
    expect(plan.meetings[0]).toMatchObject({ contactIds: [], primaryContactId: null })
  })

  it('is idempotent', () => {
    const again = planLegacyContactCleanup({ contacts: contacts.filter((x) => !plan.remove.some((r) => r.id === x.id)), seedContactIds: new Set(['rel-seed-opp-a', 'con-1', 'rel-v2-3']), engagements: [], meetings: [] })
    expect(again.remove).toEqual([])
  })
})
