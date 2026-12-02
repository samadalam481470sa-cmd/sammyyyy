/**
 * Company-level Needs Attention (Dec 2026 follow-up). One rule set, used by the Relationships card
 * badge and the Company Profile header pill.
 *
 *  red   — an overdue open company task, or an overdue next action on a linked Active/Pending deal
 *  amber — a linked Active/Pending deal with no Deal Lead
 *  amber — a linked Active/Pending deal with no Next Action
 *  blue  — something due within the next 7 days (company task or linked Active/Pending deal)
 *
 * A company with no deals and no tasks is healthy: it is never flagged just for existing, and a
 * company is never flagged for having no company-only task. Done and archived tasks never count.
 */
import type { Opportunity } from '@/types'
import type { TaskRecord } from '@/data/mockModules'
import { opportunitiesForCompany, tasksForCompany } from '@/lib/companies'
import { opportunityRowState } from '@/lib/opportunityOrder'
import { isWorkingTask } from '@/lib/taskLifecycle'
import { daysOverdue } from '@/lib/attention'
import { isOverdueDate, isWithinNextDays } from '@/lib/calendarDate'

export type AttentionLevel = 'red' | 'amber' | 'blue'

export interface CompanyAttentionItem {
  level: AttentionLevel
  kind: 'overdue' | 'noLead' | 'noNextAction' | 'dueSoon'
  /** Short pill text, e.g. "3 overdue". */
  label: string
  /** One sentence for the expanded detail. */
  detail: string
  /** Projects or tasks behind this item, for the expanded list. */
  names: string[]
}

export interface CompanyAttention {
  items: CompanyAttentionItem[]
  top: CompanyAttentionItem | null
  /** Days overdue of the oldest overdue item (0 when nothing is overdue). */
  maxOverdueDays: number
  /** Earliest due date among items due within 7 days (null when none). */
  soonestDue: string | null
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

export function companyAttention(companyId: string, opportunities: readonly Opportunity[], tasks: readonly TaskRecord[], now = new Date()): CompanyAttention {
  const deals = opportunitiesForCompany(companyId, opportunities).filter((opp) => opp.status === 'Active' || opp.status === 'Pending')
  const rows = deals.map((opp) => opportunityRowState(opp, tasks as TaskRecord[], now))
  // Open work on this company that is still live: company-only tasks and tasks of Active/Pending deals.
  const open = tasksForCompany(companyId, tasks, opportunities).filter((task) => isWorkingTask(task, opportunities))
  const items: CompanyAttentionItem[] = []

  // Overdue: count each piece of work once (a deal's next action is usually one of its tasks).
  const overdue = new Map<string, { name: string; days: number }>()
  for (const task of open) {
    if (!isOverdueDate(task.dueDate, now)) continue
    overdue.set(`task:${task.id}`, { name: task.action, days: daysOverdue(task.dueDate, now) })
  }
  for (const row of rows) {
    if (!row.overdue) continue
    const taskId = row.opp.nextActionTaskId
    if (taskId && overdue.has(`task:${taskId}`)) continue
    if (open.some((task) => task.opportunityId === row.opp.id && overdue.has(`task:${task.id}`))) continue
    overdue.set(`opp:${row.opp.id}`, { name: `${row.opp.projectName}: ${row.nextAction ?? 'next action'}`, days: row.overdueDays })
  }
  if (overdue.size) {
    const oldest = Math.max(...[...overdue.values()].map((row) => row.days))
    items.push({
      level: 'red',
      kind: 'overdue',
      label: `${overdue.size} overdue`,
      detail: `${plural(overdue.size, 'item')} overdue; the oldest is ${plural(Math.max(1, oldest), 'day')} overdue.`,
      names: [...overdue.values()].sort((a, b) => b.days - a.days).map((row) => `${row.name} (${plural(Math.max(1, row.days), 'day')} overdue)`),
    })
  }

  const noLead = rows.filter((row) => row.noLead)
  if (noLead.length) items.push({ level: 'amber', kind: 'noLead', label: noLead.length === 1 ? 'No deal lead' : `${noLead.length} without deal lead`, detail: `${plural(noLead.length, 'active or pending deal')} ${noLead.length === 1 ? 'has' : 'have'} no Deal Lead.`, names: noLead.map((row) => row.opp.projectName) })

  const noNext = rows.filter((row) => row.noNextAction)
  if (noNext.length) items.push({ level: 'amber', kind: 'noNextAction', label: noNext.length === 1 ? 'No next action' : `${noNext.length} without next action`, detail: `${plural(noNext.length, 'active or pending deal')} ${noNext.length === 1 ? 'has' : 'have'} no Next Action.`, names: noNext.map((row) => row.opp.projectName) })

  const soon = new Map<string, string>()
  const soonDates: string[] = []
  for (const task of open)
    if (!isOverdueDate(task.dueDate, now) && isWithinNextDays(task.dueDate, 7, now)) {
      soon.set(`task:${task.id}`, task.action)
      if (task.dueDate) soonDates.push(String(task.dueDate).slice(0, 10))
    }
  for (const row of rows) {
    if (!row.dueSoon) continue
    if (open.some((task) => task.opportunityId === row.opp.id && soon.has(`task:${task.id}`))) continue
    soon.set(`opp:${row.opp.id}`, `${row.opp.projectName}: ${row.nextAction ?? 'next action'}`)
    if (row.nextActionDate) soonDates.push(String(row.nextActionDate).slice(0, 10))
  }
  if (soon.size) items.push({ level: 'blue', kind: 'dueSoon', label: `${soon.size} due soon`, detail: `${plural(soon.size, 'item')} due within the next 7 days.`, names: [...soon.values()] })

  const maxOverdueDays = overdue.size ? Math.max(...[...overdue.values()].map((row) => row.days)) : 0
  return { items, top: items[0] ?? null, maxOverdueDays, soonestDue: soonDates.sort()[0] ?? null }
}

const NO_ATTENTION: CompanyAttention = { items: [], top: null, maxOverdueDays: 0, soonestDue: null }

/** Only Active companies carry a pill; Inactive and Do Not Contact companies are never escalated. */
export function visibleCompanyAttention(company: { status: string }, attention: CompanyAttention): CompanyAttention {
  return company.status === 'Active' ? attention : NO_ATTENTION
}

const GROUP: Record<CompanyAttentionItem['kind'], number> = { overdue: 0, noLead: 1, noNextAction: 2, dueSoon: 3 }

/**
 * Default Relationships order: overdue (most overdue first), no deal lead, no next action, due soon
 * (earliest first), healthy, then Inactive / Do Not Contact. Ties go oldest-created first, then id,
 * so the order is stable. A company appears once, in the group of its strongest issue.
 */
export function compareCompaniesByAttention(
  a: { company: { id: string; status: string; createdAt?: string | null }; attention: CompanyAttention },
  b: { company: { id: string; status: string; createdAt?: string | null }; attention: CompanyAttention },
): number {
  const group = (row: typeof a) => (row.company.status !== 'Active' ? 5 : row.attention.top ? GROUP[row.attention.top.kind] : 4)
  const ga = group(a)
  const gb = group(b)
  if (ga !== gb) return ga - gb
  if (ga === 0 && a.attention.maxOverdueDays !== b.attention.maxOverdueDays) return b.attention.maxOverdueDays - a.attention.maxOverdueDays
  if (ga === 3 && a.attention.soonestDue !== b.attention.soonestDue) return String(a.attention.soonestDue ?? '9999').localeCompare(String(b.attention.soonestDue ?? '9999'))
  return String(a.company.createdAt ?? '').localeCompare(String(b.company.createdAt ?? '')) || a.company.id.localeCompare(b.company.id)
}
