import { mockContacts, type ContactRecord } from '@/data/mockModules'
import { useResource } from '@/hooks/useResource'

/**
 * The shared contacts collection. The bundled sample contacts are used only for a browser that has
 * no contacts stored yet; they are never merged back in. (Merging them on every load is what
 * brought deleted "Alex …" sample contacts back after the Dec 2026 demo reset.)
 */
export function useContacts() {
  return useResource<ContactRecord>('contacts', mockContacts, { seedOnce: true })
}
