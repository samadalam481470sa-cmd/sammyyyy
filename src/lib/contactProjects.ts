import type { ContactRecord } from '@/data/mockModules'

/** Every project a contact is linked to (the older single link first). */
export function contactProjectIds(contact: Pick<ContactRecord, 'opportunityId' | 'opportunityIds'>): string[] {
  const ids = [...(contact.opportunityIds ?? [])]
  if (contact.opportunityId && !ids.includes(contact.opportunityId)) ids.unshift(contact.opportunityId)
  return ids
}
