/**
 * Default order and column sorting shared by every opportunity table (Opportunities page,
 * Company Profile > Opportunities, Dashboard Deals in Pipeline). Sorting never changes stored data.
 */
import type { Opportunity } from '@/types'
import type { TaskRecord } from '@/data/mockModules'
import { ACQUISITION_STAGES } from '@/data/constants'
import { daysOverdue, isAttentionEligible } from '@/lib/attention'
import { isOverdueDate, isWithinNextDays } from '@/lib/calendarDate'
import { resolveNextAction } from '@/lib/nextAction'

export interface OpportunityRowState {
  opp: Opportunity
  nextAction: string | null
  nextActionDate: string | null
  /** Only Active/Pending deals can be urgent. */
  eligible: boolean
  overdue: boolean
  overdueDays: number
  noLead: boolean
  noNextAction: boolean
  dueSoon: boolean
  /** 1 overdue · 2 no deal lead · 3 no next action · 4 due within 7 days · 5 everything else. */
  rank: 1 | 2 | 3 | 4 | 5
}

export function opportunityRowState(opp: Opportunity, tasks: TaskRecord[], now = new Date()): OpportunityRowState {
  const next = resolveNextAction(opp, tasks, now)
  const eligible = isAttentionEligible(opp)
  const overdue = eligible && Boolean(next.taskId) && isOverdueDate(next.nextActionDate, now)
  const noLead = eligible && !opp.dealLead?.trim()
  const noNextAction = eligible && !next.taskId
  const dueSoon = eligible && Boolean(next.taskId) && !overdue && isWithinNextDays(next.nextActionDate, 7, now)
  const rank = overdue ? 1 : noLead ? 2 : noNextAction ? 3 : dueSoon ? 4 : 5
  return {
    opp,
    nextAction: next.nextAction,
    nextActionDate: next.nextActionDate,
    eligible,
    overdue,
    overdueDays: overdue ? daysOverdue(next.nextActionDate, now) : 0,
    noLead,
    noNextAction,
    dueSoon,
    rank,
  }
}

const dealNumber = (opp: Opportunity) => opp.projectNumber ?? Number.MAX_SAFE_INTEGER

const byDealId = (a: OpportunityRowState, b: OpportunityRowState) => dealNumber(a.opp) - dealNumber(b.opp) || a.opp.id.localeCompare(b.opp.id)

/** Highest attention category first; most days overdue first; due-soon by date; then Deal ID. Each deal once. */
export function compareByAttention(a: OpportunityRowState, b: OpportunityRowState): number {
  if (a.rank !== b.rank) return a.rank - b.rank
  if (a.rank === 1 && a.overdueDays !== b.overdueDays) return b.overdueDays - a.overdueDays
  if (a.rank === 4 && a.nextActionDate !== b.nextActionDate) return String(a.nextActionDate).localeCompare(String(b.nextActionDate))
  return byDealId(a, b)
}

export type OpportunitySortKey = 'dealId' | 'projectName' | 'company' | 'status' | 'stage' | 'lead' | 'nextAction' | 'due' | 'nwp' | 'pfEbitda'
export interface OpportunitySort {
  key: OpportunitySortKey
  dir: 'asc' | 'desc'
}

const stageIndex = (stage: string) => {
  const i = (ACQUISITION_STAGES as readonly string[]).indexOf(stage)
  return i === -1 ? ACQUISITION_STAGES.length : i
}

const text = (value: string | null | undefined) => (value ?? '').trim().toLowerCase()

function compareKey(a: OpportunityRowState, b: OpportunityRowState, key: OpportunitySortKey): number {
  switch (key) {
    case 'dealId':
      return byDealId(a, b)
    case 'projectName':
      return text(a.opp.projectName).localeCompare(text(b.opp.projectName))
    case 'company':
      return text(a.opp.entityName).localeCompare(text(b.opp.entityName))
    case 'status':
      return text(a.opp.status).localeCompare(text(b.opp.status))
    case 'stage':
      return stageIndex(a.opp.stage) - stageIndex(b.opp.stage)
    case 'lead':
      return text(a.opp.dealLead).localeCompare(text(b.opp.dealLead))
    case 'nextAction':
      return text(a.nextAction).localeCompare(text(b.nextAction))
    case 'due':
      return String(a.nextActionDate ?? '').localeCompare(String(b.nextActionDate ?? ''))
    case 'nwp':
      return (Number(a.opp.nwp) || 0) - (Number(b.opp.nwp) || 0)
    case 'pfEbitda':
      return (Number(a.opp.pfEbitda) || 0) - (Number(b.opp.pfEbitda) || 0)
  }
}

/** A header sort when one is chosen (stable, ties by Deal ID; blanks last), otherwise the attention order. */
export function sortOpportunityRows(rows: OpportunityRowState[], sort: OpportunitySort | null): OpportunityRowState[] {
  const list = [...rows]
  if (!sort) return list.sort(compareByAttention)
  const blank = (row: OpportunityRowState) =>
    (sort.key === 'due' && !row.nextActionDate) || (sort.key === 'nextAction' && !row.nextAction) || (sort.key === 'lead' && !row.opp.dealLead?.trim())
  return list.sort((a, b) => {
    const blankA = blank(a)
    const blankB = blank(b)
    if (blankA !== blankB) return blankA ? 1 : -1
    const diff = compareKey(a, b, sort.key)
    return (sort.dir === 'asc' ? diff : -diff) || byDealId(a, b)
  })
}

/** Click cycle on a header: ascending → descending → back to the default order. */
export function nextSort(current: OpportunitySort | null, key: OpportunitySortKey): OpportunitySort | null {
  if (!current || current.key !== key) return { key, dir: 'asc' }
  if (current.dir === 'asc') return { key, dir: 'desc' }
  return null
}
