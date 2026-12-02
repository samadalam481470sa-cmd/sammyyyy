import { describe, expect, it } from 'vitest'
import type { CrmMeeting } from '@/types/crmMeeting'
import { emptySummary } from '@/types/crmMeeting'
import type { EngagementRecord, FollowUpRecord } from '@/types/companies'
import { isMessageSaved, meetingEngagementId, meetingIsPublishable, meetingToEngagement, mergeEmailMessages, newFollowUps, savedThreadEngagement } from './engagements'

const NOW = new Date('2026-12-02T18:00:00.000Z')

describe('meeting publishing', () => {
  it('shares only saved, company-linked meetings that have taken place', () => {
    expect(meetingIsPublishable({ companyId: 'c1', start: '2026-11-12T15:00:00.000Z' }, NOW)).toBe(true)
    expect(meetingIsPublishable({ companyId: null, start: '2026-11-12T15:00:00.000Z' }, NOW)).toBe(false)
    expect(meetingIsPublishable({ companyId: 'c1', start: '2026-12-20T15:00:00.000Z' }, NOW)).toBe(false)
  })

  it('one engagement per person and meeting, so saving again updates it', () => {
    expect(meetingEngagementId('owner-a', 'm1')).toBe(meetingEngagementId('owner-a', 'm1'))
    expect(meetingEngagementId('owner-a', 'm1')).not.toBe(meetingEngagementId('owner-b', 'm1'))
    const meeting = { id: 'm1', companyId: 'c1', opportunityId: null, displayTitle: 'Intro', outlookSubject: '', start: '2026-11-12T15:00:00.000Z', attendees: [], contactIds: [], location: '', joinUrl: '', notes: 'n', summary: emptySummary() } as unknown as CrmMeeting
    const eng = meetingToEngagement(meeting, { owner: 'owner-a', ownerName: 'Mahad', transcript: 'hello', existing: null, contactNames: () => null })
    expect(eng).toMatchObject({ companyId: 'c1', type: 'Meeting', occurredAt: '2026-11-12T15:00:00.000Z', source: { kind: 'meeting', meetingId: 'm1' }, transcript: 'hello' })
  })
})

describe('follow-ups', () => {
  it('never adds the same suggestion twice, including dismissed and created ones', () => {
    const eng = { id: 'e1', companyId: 'c1', opportunityId: null }
    let n = 0
    const first = newFollowUps(eng, [{ action: 'Send NDA' }, { action: 'send nda.' }, { action: 'Call Mike', due: '2027-02-01' }], [], () => `f${++n}`)
    expect(first.map((f) => f.action)).toEqual(['Send NDA', 'Call Mike'])
    expect(first[1].dueDate).toBe('2027-02-01')
    const dismissed = [{ ...first[0], status: 'Dismissed' }] as FollowUpRecord[]
    expect(newFollowUps(eng, [{ action: 'Send NDA' }], dismissed, () => 'x')).toEqual([])
  })
})

describe('saved emails', () => {
  const saved = [{ id: 'e1', companyId: 'c1', source: { kind: 'email', threadId: 't1', messageIds: ['m1', 'm2'] } }] as EngagementRecord[]
  it('finds the saved thread and marks only saved messages', () => {
    expect(savedThreadEngagement(saved, 'c1', 't1', 'm3')?.id).toBe('e1')
    expect(savedThreadEngagement(saved, 'c2', 't1', 'm3')).toBeNull()
    expect(isMessageSaved(saved, 'c1', 'm2')).toBe(true)
    expect(isMessageSaved(saved, 'c1', 'm3')).toBe(false)
  })
  it('merging keeps earlier messages and adds only new ones in date order', () => {
    const a = { messageId: 'm1', sentAt: '2026-11-01T00:00:00Z' } as never
    const b = { messageId: 'm2', sentAt: '2026-11-02T00:00:00Z' } as never
    expect(mergeEmailMessages([b], [a, b]).map((m: { messageId: string }) => m.messageId)).toEqual(['m1', 'm2'])
  })
})
