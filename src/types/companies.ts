/**
 * Company-first relationship records. A company is an organization Newport works with
 * (target MGA, investment bank, broker, carrier…). It is never an acquisition deal and has no Deal ID.
 */

/** Built-in organization types. Records may hold any other string, so the list can grow without a migration. */
export const ORGANIZATION_TYPES = [
  'Investment Banker',
  'MGA/MGU',
  'Reinsurance Broker',
  'Carrier',
  'Aggregator',
  'Program Administrator',
  'Other',
] as const

export const RELATIONSHIP_CLASSIFICATIONS = ['Client', 'Customer', 'Prospect'] as const
export const RELATIONSHIP_STATUSES = ['Active', 'Inactive', 'Do Not Contact'] as const

/** Role of a company on one opportunity. Extensible: any string is kept. */
export const COMPANY_ROLES = ['Acquisition Target', 'Introducing Broker', 'Investment Banker', 'Other'] as const
export const TARGET_ROLE = 'Acquisition Target'

export interface CompanyRecord {
  id: string
  name: string
  organizationType: string
  classification: string
  status: string
  /** Deal Leads roster id. */
  primaryOwnerId: string | null
  additionalOwnerIds: string[]
  email: string
  phone: string
  website: string
  address: string
  /** Introduced by / referral source / network connections, kept deliberately lightweight. */
  introducedBy: string
  strategicNotes: string
  /** Business created date; editable, stored at local noon like opportunities. */
  createdAt: string
  /** Machine insert time, never edited. */
  recordCreatedAt?: string
  updatedAt?: string
  endedAt?: string | null
}

export interface CompanyLink {
  companyId: string
  role: string
}

export const ENGAGEMENT_TYPES = ['Meeting', 'Call', 'Note', 'Email', 'Other'] as const

export interface EngagementAttachment {
  /** Key in the shared file store. */
  fileId: string
  name: string
  size: number
  contentType: string
  uploadedAt: string
  uploadedBy: string
}

export interface EmailMessageSnapshot {
  messageId: string
  from: string
  to: string[]
  cc: string[]
  sentAt: string
  subject: string
  bodyText: string
  attachments: { name: string; size: number }[]
}

export interface EngagementAiSummary {
  summary: string
  decisions: string[]
  generatedAt: string
  sourceName: string
}

export interface EngagementRecord {
  id: string
  companyId: string
  opportunityId: string | null
  type: string
  title: string
  /** Actual date/time of the interaction (ISO). */
  occurredAt: string
  participantContactIds: string[]
  /** Extra participants who are not saved contacts (names or email addresses). */
  otherParticipants: string[]
  location: string
  notes: string
  outcomes: string
  nextActions: string
  attachments: EngagementAttachment[]
  ai?: EngagementAiSummary | null
  /** Where the record came from. Email and meeting records keep provider ids for de-duplication. */
  source: {
    kind: 'manual' | 'meeting' | 'email'
    meetingId?: string
    threadId?: string
    messageIds?: string[]
  }
  /** Saved email thread messages, up to the point the user saved them. */
  emailMessages?: EmailMessageSnapshot[]
  /** Published Meeting History content (only for kind 'meeting'). */
  transcript?: string
  meetingSummary?: string
  createdAt: string
  createdBy: string
  updatedAt?: string
}

export const FOLLOW_UP_STATUSES = ['Suggested', 'Task Created', 'Dismissed'] as const
export type FollowUpStatus = (typeof FOLLOW_UP_STATUSES)[number]

export interface FollowUpRecord {
  id: string
  companyId: string
  engagementId: string
  opportunityId: string | null
  action: string
  dueDate: string | null
  owner: string | null
  ownerId: string | null
  status: FollowUpStatus
  taskId: string | null
  /** Normalized action text + source; repeated AI runs never add the same suggestion twice. */
  fingerprint: string
  createdAt: string
  updatedAt?: string
}
