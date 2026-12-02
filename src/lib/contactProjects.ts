import type { ContactRecord } from '@/data/mockModules'

/** Every project a contact is linked to (the older single link first). */
export function contactProjectIds(contact: Pick<ContactRecord, 'opportunityId' | 'opportunityIds'>): string[] {
  const ids = [...(contact.opportunityIds ?? [])]
  if (contact.opportunityId && !ids.includes(contact.opportunityId)) ids.unshift(contact.opportunityId)
  return ids
}

/** A soft-deleted contact (Contacts > Deleted). Hidden from every other list and picker. */
export function isDeletedContact(contact: Pick<ContactRecord, 'deletedAt'>): boolean {
  return Boolean(contact.deletedAt)
}

export function liveContacts<T extends Pick<ContactRecord, 'deletedAt'>>(contacts: readonly T[]): T[] {
  return contacts.filter((contact) => !contact.deletedAt)
}
