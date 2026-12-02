import { useResource } from '@/hooks/useResource'
import type { CompanyRecord, EngagementRecord, FollowUpRecord } from '@/types/companies'

const NONE: never[] = []

/** Shared company records (synced with every approved user through the workspace). */
export const useCompanies = () => useResource<CompanyRecord>('companies', NONE as CompanyRecord[], { seedOnce: true })
export const useEngagements = () => useResource<EngagementRecord>('engagements', NONE as EngagementRecord[], { seedOnce: true })
export const useFollowUps = () => useResource<FollowUpRecord>('followUps', NONE as FollowUpRecord[], { seedOnce: true })

/** Unique ids for records created together (Date.now alone repeats within one click). */
let seq = 0
export function newRecordId(prefix: string): string {
  seq = (seq + 1) % 1_000_000
  return `${prefix}_${Date.now().toString(36)}_${seq.toString(36)}_${Math.random().toString(36).slice(2, 7)}`
}
