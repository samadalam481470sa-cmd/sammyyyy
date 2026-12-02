/**
 * Removes the OLD sample contacts (from before the Company A–T refresh) and nothing else.
 *
 * A contact is removed only when it can be proven to come from the old bundled seed:
 *   - its id is one of the bundled seed contact ids (con-1…, rel-seed-…, rel-v2-…), or
 *   - its email is on the old sample domain fictional-demo.test
 * and it has not since been moved onto one of the new demo companies (co-demo-…), which would mean
 * someone kept using it on purpose. New demo contacts (con-demo-…) and the Company A Outlook test
 * contact are always kept. Anything else that merely looks old (an "Entity" employer on a contact
 * people created) is listed as "needs review" and never removed.
 *
 * References are detached, not deleted: removed ids are taken off shared engagements' participants
 * and off this person's own Meeting History entries.
 */
import type { ContactRecord } from '@/data/mockModules'
import type { EngagementRecord } from '@/types/companies'
import type { CrmMeeting } from '@/types/crmMeeting'
import { COMPANY_A_TEST_EMAIL } from '@/lib/demoReset'

const OLD_SAMPLE_DOMAIN = /@fictional-demo\.test$/i

export interface LegacyContactRow {
  id: string
  name: string
  email: string
  company: string
}

export interface LegacyContactPlan {
  remove: LegacyContactRow[]
  /** Look old but cannot be proven to be seed data: never removed. */
  review: LegacyContactRow[]
  keep: number
  engagements: EngagementRecord[]
  meetings: CrmMeeting[]
}

const row = (c: ContactRecord): LegacyContactRow => ({ id: c.id, name: c.name, email: c.email ?? '', company: c.company ?? '' })

export function planLegacyContactCleanup(input: { contacts: readonly ContactRecord[]; seedContactIds: ReadonlySet<string>; engagements: readonly EngagementRecord[]; meetings: readonly CrmMeeting[] }): LegacyContactPlan {
  const remove: ContactRecord[] = []
  const review: ContactRecord[] = []
  for (const contact of input.contacts) {
    const protectedContact = contact.id.startsWith('con-demo-') || (contact.email ?? '').trim().toLowerCase() === COMPANY_A_TEST_EMAIL || Boolean(contact.companyId?.startsWith('co-demo-'))
    const provenSeed = input.seedContactIds.has(contact.id) || OLD_SAMPLE_DOMAIN.test((contact.email ?? '').trim())
    if (provenSeed && !protectedContact) remove.push(contact)
    else if (!protectedContact && /^(entity [a-z]{1,2}|fictional advisory llp)$/i.test((contact.company ?? '').trim())) review.push(contact)
  }
  const gone = new Set(remove.map((c) => c.id))
  const engagements = input.engagements
    .filter((e) => e.participantContactIds.some((id) => gone.has(id)))
    .map((e) => ({ ...e, participantContactIds: e.participantContactIds.filter((id) => !gone.has(id)), updatedAt: new Date().toISOString() }))
  const meetings = input.meetings
    .filter((m) => m.contactIds.some((id) => gone.has(id)) || (m.primaryContactId != null && gone.has(m.primaryContactId)))
    .map((m) => ({ ...m, contactIds: m.contactIds.filter((id) => !gone.has(id)), primaryContactId: m.primaryContactId && gone.has(m.primaryContactId) ? null : m.primaryContactId }))
  return { remove: remove.map(row), review: review.map(row), keep: input.contacts.length - remove.length, engagements, meetings }
}
