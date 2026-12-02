export type OpportunityStatus =
  | 'Active'
  | 'Pending'
  | 'Inactive'
  | 'Closed'
  | 'Declined'
  | 'Withdrew'
  | 'Completed'

export type AcquisitionStage =
  | 'Target Identified'
  | 'Initial Outreach'
  | 'Preliminary Discussion'
  | 'NDA'
  | 'Initial Review'
  | 'IOI / LOI'
  | 'Exclusivity'
  | 'Due Diligence'
  | 'Closing'

export type OpportunityType =
  | 'Platform Acquisition'
  | 'Add-on Acquisition'
  | 'Organic Growth Initiative'
  | 'Carrier Capacity'

export type SourceType =
  | 'Investment Banker'
  | 'Intermediary'
  | 'Direct MGA Relationship'
  | 'Carrier Partner'
  | 'Other'

export type TaskPriority = 'A' | 'B' | 'C'

export type AttentionReason =
  | 'Next action overdue'
  | 'No next action assigned'
  | 'No activity in 30+ days'
  | 'Upcoming deadline within 7 days'
  | 'No deal owner assigned'

export interface Opportunity {
  id: string
  projectNumber?: number
  projectName: string
  entityName: string
  type: OpportunityType
  status: OpportunityStatus
  stage: AcquisitionStage
  /** Display name of the primary lead (or a legacy name not on the roster). Read by older screens and reports. */
  dealLead: string
  /** Roster id of the primary lead; null when unassigned or still a legacy name. */
  primaryLeadId?: string | null
  /** Roster ids of additional leads. Never includes the primary. */
  additionalLeadIds?: string[]
  sourceType: SourceType
  sourceName: string
  specialty: string
  geography: string
  nwp: number
  netRevenue: number
  pfEbitda: number
  nextAction: string | null
  nextActionDate: string | null
  priority: TaskPriority
  /** Preserved manual next-action when linked tasks are driving the summary. */
  nextActionManual?: string | null
  nextActionDateManual?: string | null
  priorityManual?: TaskPriority
  nextActionTaskId?: string | null
  lastActivityDate: string
  needsAttention: boolean
  attentionReasons: AttentionReason[]
  outstandingItems?: string[]
  diligenceNotes?: string
  /**
   * Business creation date used by reports. Starts as the insert time; a user can correct it to the
   * real date the opportunity began (stored at local noon so it never shifts a day by time zone).
   */
  createdAt?: string
  /** The original machine insert time, kept the first time a user corrects createdAt. Never edited. */
  recordCreatedAt?: string
  /** First transition into Completed. Stays set if the deal is later reversed (see statusHistory). */
  completedAt?: string | null
  /** Recorded status changes, oldest first. Only real saved transitions are written here. */
  statusHistory?: StatusChange[]
  /** Legal closing date (YYYY-MM-DD) confirmed by the user when the deal was set to Completed. */
  closedAt?: string | null
  /** When the user confirmed the current Completed status. Completion reports wait 24 hours from this. */
  completionConfirmedAt?: string | null
  /** NWP / PF EBITDA at the confirmed legal closing, used by completion reports. */
  closingSnapshot?: ClosingSnapshot | null
  /** Every confirmation and reversal of Completed, oldest first. Never rewritten. */
  completionCorrections?: CompletionCorrection[]
  /** True when createdAt / closedAt were filled in deterministically for fictional seed data. */
  seedDates?: boolean
  /** Last saved change to this record (ISO). */
  updatedAt?: string
  /** Companies linked to this deal (target, introducing broker, bank…). Canonical company ids. */
  companyLinks?: { companyId: string; role: string }[]
}

export interface ClosingSnapshot {
  nwp: number
  pfEbitda: number
  netRevenue: number
}

export interface CompletionCorrection {
  action: 'confirmed' | 'reversed'
  at: string
  closedAt: string | null
  toStatus: OpportunityStatus
}

export interface StatusChange {
  from: OpportunityStatus | null
  to: OpportunityStatus
  at: string
}

export interface PriorityTask {
  id: string
  priority: TaskPriority
  action: string
  projectId: string
  projectName: string
  owner: string
  dueDate: string
}

export type ActivityType =
  | 'stage_change'
  | 'status_change'
  | 'note'
  | 'document'
  | 'update'
  | 'create'
  | 'task'
  | 'delete'

export interface ActivityItem {
  id: string
  actor: string | null
  message: string
  projectName: string
  projectId?: string
  timestamp: string
  type: ActivityType
  targetType?: 'opportunity' | 'task' | 'document' | 'company' | 'engagement' | 'contact'
  targetId?: string
  /** Company this change belongs to (Company Profile > Activity). */
  companyId?: string
}

export interface AttentionAlert {
  id: string
  reason: AttentionReason
  projectId: string
  projectName: string
  detail: string
}

export interface DashboardFilters {
  status: OpportunityStatus | 'All Deals' | 'Needs Attention'
  stage: AcquisitionStage | null
  search: string
}

export interface AuthUser {
  id: string
  email: string
  name: string
  role: string
  initials: string
  /** How the session was established */
  authMethod?: 'demo' | 'api_key' | 'manager_key' | 'password' | 'microsoft'
  apiKeyId?: string | null
  apiKeySlot?: number | null
  apiKeyLabel?: string | null
  /** True only for the single managerial master key holder */
  isManager?: boolean
}

export type OpportunityUpdate = Partial<
  Pick<
    Opportunity,
    | 'projectName'
    | 'entityName'
    | 'type'
    | 'status'
    | 'stage'
    | 'dealLead'
    | 'primaryLeadId'
    | 'additionalLeadIds'
    | 'sourceType'
    | 'sourceName'
    | 'specialty'
    | 'geography'
    | 'nwp'
    | 'netRevenue'
    | 'pfEbitda'
    | 'nextAction'
    | 'nextActionDate'
    | 'priority'
    | 'createdAt'
    | 'recordCreatedAt'
    | 'needsAttention'
    | 'attentionReasons'
    | 'outstandingItems'
    | 'diligenceNotes'
    | 'nextActionManual'
    | 'nextActionDateManual'
    | 'priorityManual'
    | 'nextActionTaskId'
    | 'lastActivityDate'
    | 'completedAt'
    | 'statusHistory'
    | 'closedAt'
    | 'completionConfirmedAt'
    | 'closingSnapshot'
    | 'completionCorrections'
    | 'updatedAt'
    | 'companyLinks'
  >
>
