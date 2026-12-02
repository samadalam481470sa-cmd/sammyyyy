import type { Opportunity } from '@/types'
import type { DocumentRecord, TaskRecord } from '@/data/mockModules'
import type { EngagementRecord, FollowUpRecord } from '@/types/companies'
import { opportunitiesForCompany } from '@/lib/companies'
import { documentsForScope } from '@/lib/documentEntries'
import { companyTaskSections } from '@/components/companies/CompanyTasksTab'
import { companyMeetings } from '@/components/companies/CompanyMeetingsView'

export interface CompanyTabCounts {
  opportunities: number
  engagement: number
  contacts: number
  /** Open and In Progress only (company-only tasks and tasks of linked deals, each counted once). */
  tasks: number
  /** Entries belonging to the company itself, with or without a file. Opportunity documents are not counted. */
  documents: number
  meetings: number
  /** Saved company emails (shared records), never the private My Outlook list. */
  emails: number
  /** Suggested follow-ups still waiting for a decision. */
  followUps: number
}

const isEmail = (row: EngagementRecord) => row.type === 'Email' || row.source.kind === 'email'

/** Badge counts for Company Profile tabs and Engagement views. Each record is counted once by id. */
export function companyTabCounts(
  companyId: string,
  input: { opportunities: readonly Opportunity[]; engagements: readonly EngagementRecord[]; contactCount: number; tasks: readonly TaskRecord[]; documents: readonly DocumentRecord[]; followUps: readonly FollowUpRecord[] },
): CompanyTabCounts {
  const engagementRows = [...new Map(input.engagements.filter((row) => row.companyId === companyId).map((row) => [row.id, row])).values()]
  return {
    opportunities: opportunitiesForCompany(companyId, input.opportunities).length,
    engagement: engagementRows.length,
    contacts: input.contactCount,
    tasks: new Set(companyTaskSections(companyId, input.tasks, input.opportunities).open.map((task) => task.id)).size,
    documents: documentsForScope(input.documents, { kind: 'company', id: companyId }).length,
    meetings: companyMeetings(engagementRows, companyId).length,
    emails: engagementRows.filter(isEmail).length,
    followUps: input.followUps.filter((row) => row.companyId === companyId && row.status === 'Suggested').length,
  }
}
