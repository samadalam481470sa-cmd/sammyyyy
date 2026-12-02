import { describe, expect, it } from 'vitest'
import type { EngagementRecord } from '@/types/companies'
import { companyMeetings } from './CompanyMeetingsView'
import { emailProjectChoice } from './CompanyEmailsView'

const row = (id: string, type: string, at: string, companyId = 'c1') => ({ id, type, occurredAt: at, companyId, source: { kind: 'manual' } }) as unknown as EngagementRecord

describe('company engagement views', () => {
  it('Meetings lists only meeting records of this company, newest first (not the whole timeline)', () => {
    const rows = [row('n1', 'Note', '2026-11-03'), row('m1', 'Meeting', '2026-11-01'), row('e1', 'Email', '2026-11-04'), row('m2', 'Meeting', '2026-11-05'), row('m3', 'Meeting', '2026-11-06', 'c2'), row('c1', 'Call', '2026-11-02')]
    expect(companyMeetings(rows, 'c1').map((r) => r.id)).toEqual(['m2', 'm1'])
  })
})

describe('Save to Records linked project', () => {
  it('one project is used without asking', () => {
    expect(emailProjectChoice(['p1'], null)).toEqual({ mode: 'single', projectId: 'p1' })
  })
  it('several projects are a choice, nothing preselected', () => {
    expect(emailProjectChoice(['p1', 'p2'], null)).toEqual({ mode: 'choose', projectId: null })
  })
  it('no project saves company-only', () => {
    expect(emailProjectChoice([], null)).toEqual({ mode: 'none', projectId: null })
  })
  it('a thread already saved keeps its project', () => {
    expect(emailProjectChoice(['p1', 'p2'], 'p2')).toEqual({ mode: 'choose', projectId: 'p2' })
  })
})
