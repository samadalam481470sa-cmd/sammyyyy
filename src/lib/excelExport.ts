/**
 * Excel Export: a readable extract of SHARED CRM records, one .xlsx workbook with a sheet per chosen
 * category. Not a backup (no files, no restore). The data comes from the server snapshot (role checked
 * there), never from anyone's Outlook mailbox, calendar or private meetings: emails appear only when
 * someone saved them to company records, meetings only when saved to a company.
 */
import * as XLSX from 'xlsx'
import type { ActivityItem, Opportunity } from '@/types'
import type { ContactRecord, DocumentRecord, TaskRecord } from '@/data/mockModules'
import type { CompanyRecord, EngagementRecord, FollowUpRecord } from '@/types/companies'
import type { DealLead } from '@/lib/dealLeads'
import { companyMetrics, opportunitiesForCompany, targetCompanyId } from '@/lib/companies'
import { contactProjectIds } from '@/lib/contactProjects'
import { dealIdFromOpportunity } from '@/lib/dealId'
import { buildTrends, countByLead, dealsByStatus, financialGroups, leadFinancials, pipelineByStage, reportKpis, resolvePeriod, scopeDeals } from '@/lib/reports'

export const EXPORT_CATEGORIES = [
  { id: 'companies', label: 'Companies / Relationships', recordPick: true },
  { id: 'opportunities', label: 'Opportunities', recordPick: true },
  { id: 'contacts', label: 'Contacts', recordPick: true },
  { id: 'tasks', label: 'Tasks & Follow-Ups', recordPick: true },
  { id: 'engagements', label: 'Engagements (meetings, calls, notes)', recordPick: true },
  { id: 'emails', label: 'Saved Emails (saved to company records only)', recordPick: true },
  { id: 'meetings', label: 'Company Meetings (transcripts & summaries)', recordPick: true },
  { id: 'documents', label: 'Documents (details and links, no files)', recordPick: true },
  { id: 'dealLeads', label: 'Deal Leads', recordPick: true },
  { id: 'reports', label: 'Reports (all-time summary & monthly trends)', recordPick: false },
  { id: 'activity', label: 'Activity History', recordPick: false },
] as const
export type ExportCategory = (typeof EXPORT_CATEGORIES)[number]['id']

export interface ExportData {
  companies: CompanyRecord[]
  opportunities: Opportunity[]
  contacts: ContactRecord[]
  tasks: TaskRecord[]
  followUps: FollowUpRecord[]
  engagements: EngagementRecord[]
  documents: DocumentRecord[]
  dealLeads: DealLead[]
  activity: ActivityItem[]
  /** Shared-change audit trail; only present for administrators (the server leaves it out otherwise). */
  audit: Record<string, unknown>[] | null
}

/** Per category: null = all records; a list = only these ids. Categories not listed are not exported. */
export type ExportSelection = Partial<Record<ExportCategory, string[] | null>>

export interface ExportOptions {
  /** Only records linked to these companies (applied before choosing rows). Empty = no company filter. */
  companyIds?: string[]
  now?: Date
}

type Cell = string | number | boolean | Date | null
type SheetRow = Record<string, Cell>
export interface ExportSheet {
  name: string
  rows: SheetRow[]
}

const MAX_CELL = 32_000

/** Text that a spreadsheet could treat as a formula is written as plain text. */
export function safeCell(value: unknown): Cell {
  if (value == null || value === '') return null
  if (typeof value === 'number' || typeof value === 'boolean') return value
  if (value instanceof Date) return value
  let text = Array.isArray(value) ? value.join(', ') : String(value)
  if (text.length > MAX_CELL) text = `${text.slice(0, MAX_CELL)}… [cut: Excel cells hold ${MAX_CELL} characters]`
  return /^[=+\-@\t\r]/.test(text) ? `'${text}` : text
}

const asDate = (value: unknown): Cell => {
  if (!value || typeof value !== 'string') return null
  const d = /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T12:00:00`) : new Date(value)
  return Number.isNaN(d.getTime()) ? safeCell(value) : d
}

/** Records of each category, as chosen (all, or only the picked ids), after the company filter. */
export function selectRecords(data: ExportData, selection: ExportSelection, options: ExportOptions = {}) {
  const companies = new Set(options.companyIds ?? [])
  const filtered = companies.size > 0
  const oppLinked = (o: Opportunity) => !filtered || (o.companyLinks ?? []).some((l) => companies.has(l.companyId))
  const linkedOpps = new Set(data.opportunities.filter(oppLinked).map((o) => o.id))
  const byCompany = (companyId: string | null | undefined, opportunityId?: string | null) => !filtered || (companyId != null && companies.has(companyId)) || (opportunityId != null && linkedOpps.has(opportunityId))
  const pick = <T extends { id: string }>(category: ExportCategory, rows: T[]): T[] => {
    if (!(category in selection)) return []
    const ids = selection[category]
    return ids == null ? rows : rows.filter((row) => ids.includes(row.id))
  }
  const isEmail = (e: EngagementRecord) => e.type === 'Email' || e.source?.kind === 'email'
  return {
    companies: pick('companies', data.companies.filter((c) => !filtered || companies.has(c.id))),
    opportunities: pick('opportunities', data.opportunities.filter(oppLinked)),
    contacts: pick('contacts', data.contacts.filter((c) => !c.deletedAt && byCompany(c.companyId, null))),
    tasks: pick('tasks', data.tasks.filter((t) => !t.deletedAt && byCompany(t.companyId, t.opportunityId))),
    followUps: 'tasks' in selection ? data.followUps.filter((f) => byCompany(f.companyId, f.opportunityId)) : [],
    engagements: pick('engagements', data.engagements.filter((e) => !isEmail(e) && byCompany(e.companyId, e.opportunityId))),
    emails: pick('emails', data.engagements.filter((e) => isEmail(e) && byCompany(e.companyId, e.opportunityId))),
    meetings: pick('meetings', data.engagements.filter((e) => e.type === 'Meeting' && byCompany(e.companyId, e.opportunityId))),
    documents: pick('documents', data.documents.filter((d) => byCompany(d.companyId, d.opportunityId))),
    dealLeads: pick('dealLeads', data.dealLeads),
    reports: 'reports' in selection,
    activity: 'activity' in selection,
  }
}

export function buildExportSheets(data: ExportData, selection: ExportSelection, options: ExportOptions = {}): ExportSheet[] {
  const now = options.now ?? new Date()
  const picked = selectRecords(data, selection, options)
  const companyName = (id: string | null | undefined) => (id ? (data.companies.find((c) => c.id === id)?.name ?? '') : '')
  const opp = (id: string | null | undefined) => (id ? data.opportunities.find((o) => o.id === id) : undefined)
  const lead = (id: string | null | undefined) => (id ? (data.dealLeads.find((l) => l.id === id)?.name ?? '') : '')
  const contactName = (id: string) => data.contacts.find((c) => c.id === id)?.name ?? id
  const sheets: ExportSheet[] = []
  const add = (name: string, category: ExportCategory, rows: SheetRow[]) => {
    if (category in selection) sheets.push({ name, rows })
  }

  add('Companies', 'companies', picked.companies.map((c) => {
    const m = companyMetrics(c.id, data.opportunities)
    return {
      'Company ID': c.id, Company: safeCell(c.name), 'Organization Type': safeCell(c.organizationType), Classification: safeCell(c.classification), Status: safeCell(c.status),
      'Relationship Owner': safeCell(lead(c.primaryOwnerId)), 'Additional Owners': safeCell((c.additionalOwnerIds ?? []).map(lead).filter(Boolean)),
      Email: safeCell(c.email), Phone: safeCell(c.phone), Website: safeCell(c.website), Address: safeCell(c.address), 'Introduced By': safeCell(c.introducedBy),
      'Linked Deals': opportunitiesForCompany(c.id, data.opportunities).length, 'Linked NWP': m.nwp, 'Linked PF EBITDA': m.pfEbitda,
      'Strategic Notes': safeCell(c.strategicNotes), Created: asDate(c.createdAt),
    }
  }))

  add('Opportunities', 'opportunities', picked.opportunities.map((o) => ({
    'Opportunity ID': o.id, 'Deal ID': dealIdFromOpportunity(o), Project: safeCell(o.projectName), 'Target Company': safeCell(companyName(targetCompanyId(o)) || o.entityName),
    'Linked Companies (role)': safeCell((o.companyLinks ?? []).map((l) => `${companyName(l.companyId) || l.companyId} (${l.role})`)),
    'Linked Company IDs': safeCell((o.companyLinks ?? []).map((l) => l.companyId)),
    Status: safeCell(o.status), Stage: safeCell(o.stage), 'Deal Lead': safeCell(o.dealLead), 'Additional Leads': safeCell((o.additionalLeadIds ?? []).map(lead).filter(Boolean)), Priority: safeCell(o.priority),
    NWP: o.nwp ?? 0, 'Net Revenue': o.netRevenue ?? 0, 'PF EBITDA': o.pfEbitda ?? 0,
    'Next Action': safeCell(o.nextAction), 'Next Action Date': asDate(o.nextActionDate), Specialty: safeCell(o.specialty), Geography: safeCell(o.geography),
    Source: safeCell([o.sourceType, o.sourceName].filter(Boolean).join(': ')), Created: asDate(o.createdAt), Updated: asDate(o.updatedAt),
  })))

  add('Contacts', 'contacts', picked.contacts.map((c) => ({
    'Contact ID': c.id, Name: safeCell(c.name), Title: safeCell(c.title), Company: safeCell(companyName(c.companyId) || c.company), 'Company ID': safeCell(c.companyId),
    Email: safeCell(c.email), Phone: safeCell(c.phone), Category: safeCell(c.category), Status: safeCell(c.status),
    Projects: safeCell(contactProjectIds(c).map((id) => opp(id)?.projectName ?? id)), 'Opportunity IDs': safeCell(contactProjectIds(c)),
    'Last Contact': asDate(c.lastContactOverride || c.lastContactDate), Notes: safeCell(c.notes),
  })))

  const taskState = (t: TaskRecord) => (t.status === 'Done' || t.completedAt ? 'Done' : t.archivedAt ? 'Archived' : t.status)
  add('Tasks', 'tasks', picked.tasks.map((t) => {
    const o = opp(t.opportunityId)
    const companyId = t.companyId ?? (o ? targetCompanyId(o) : null)
    return {
      'Task ID': t.id, Action: safeCell(t.action), Company: safeCell(companyName(companyId)), 'Company ID': safeCell(companyId), Project: safeCell(o?.projectName ?? ''), 'Opportunity ID': safeCell(t.opportunityId),
      Owner: safeCell(t.owner), Priority: safeCell(t.priority), Status: taskState(t), 'Due Date': asDate(t.dueDate), Completed: asDate(t.completedAt), Archived: asDate(t.archivedAt), Created: asDate(t.createdAt), Notes: safeCell(t.notes),
    }
  }))
  if ('tasks' in selection)
    sheets.push({
      name: 'AI Follow-Ups',
      rows: picked.followUps.map((f) => ({
        'Follow-Up ID': f.id, Action: safeCell(f.action), Company: safeCell(companyName(f.companyId)), 'Company ID': f.companyId, Project: safeCell(opp(f.opportunityId)?.projectName ?? ''),
        Status: safeCell(f.status), 'Suggested Due': asDate(f.dueDate), Owner: safeCell(f.owner), 'Created Task ID': safeCell(f.taskId), 'From Engagement ID': safeCell(f.engagementId), Created: asDate(f.createdAt),
      })),
    })

  add('Engagements', 'engagements', picked.engagements.map((e) => ({
    'Engagement ID': e.id, Type: safeCell(e.type), Title: safeCell(e.title), Date: asDate(e.occurredAt), Company: safeCell(companyName(e.companyId)), 'Company ID': e.companyId,
    Project: safeCell(opp(e.opportunityId)?.projectName ?? ''), Participants: safeCell((e.participantContactIds ?? []).map(contactName)), 'Logged By': safeCell(e.createdBy),
    Notes: safeCell(e.notes), 'AI Summary': safeCell(e.ai?.summary || e.meetingSummary), Attachments: safeCell((e.attachments ?? []).map((a) => a.name)),
  })))

  add('Saved Emails', 'emails', picked.emails.flatMap((e) => {
    const messages = e.emailMessages?.length ? e.emailMessages : [null]
    return messages.map((m) => ({
      'Engagement ID': e.id, Thread: safeCell(e.title), Company: safeCell(companyName(e.companyId)), 'Company ID': e.companyId, Project: safeCell(opp(e.opportunityId)?.projectName ?? ''), 'Saved By': safeCell(e.createdBy),
      Subject: safeCell(m?.subject ?? e.title), From: safeCell(m?.from), To: safeCell(m?.to), Sent: asDate(m?.sentAt ?? e.occurredAt), Body: safeCell(m?.bodyText ?? e.notes), Attachments: safeCell((m?.attachments ?? []).map((a) => a.name)),
    }))
  }))

  add('Company Meetings', 'meetings', picked.meetings.map((e) => ({
    'Engagement ID': e.id, Title: safeCell(e.title), Date: asDate(e.occurredAt), Company: safeCell(companyName(e.companyId)), 'Company ID': e.companyId, Project: safeCell(opp(e.opportunityId)?.projectName ?? ''),
    Source: e.source?.kind === 'meeting' ? 'Saved from Meeting History' : 'Company meeting', Participants: safeCell((e.participantContactIds ?? []).map(contactName)),
    'AI Summary': safeCell(e.ai?.summary || e.meetingSummary), 'Key Decisions': safeCell(e.ai?.decisions ?? []), Transcript: safeCell(e.transcript),
  })))

  const stored = (d: DocumentRecord) => (d.storage === 'onedrive' ? 'OneDrive / SharePoint link' : d.storage === 'url' ? 'Link' : d.storage === 'local' ? 'CRM file store' : 'No file yet')
  add('Documents', 'documents', picked.documents.map((d) => ({
    'Document ID': d.id, Name: safeCell(d.name), Scope: d.opportunityId ? 'Opportunity' : 'Company', Company: safeCell(companyName(d.companyId ?? (opp(d.opportunityId) ? targetCompanyId(opp(d.opportunityId)!) : null))),
    Project: safeCell(opp(d.opportunityId)?.projectName ?? ''), 'File Name': safeCell(d.fileName), 'Stored In': stored(d), Link: safeCell(d.shareUrl || d.webUrl || d.link),
    'Due Date': asDate(d.dueDate), Sent: asDate(d.sentAt), Received: asDate(d.receivedAt), 'Fully Executed': asDate(d.executedAt),
    Uploaded: asDate(d.uploadedAt), 'Uploaded By': safeCell(d.uploadedBy), Modified: asDate(d.modifiedAt), 'Modified By': safeCell(d.modifiedBy), 'Earlier Versions': d.versions?.length ?? 0,
  })))

  add('Deal Leads', 'dealLeads', picked.dealLeads.map((l) => ({ 'Lead ID': l.id, Name: safeCell(l.name), Email: safeCell(l.email), Title: safeCell((l as { title?: string }).title), Status: safeCell(l.status) })))

  if (picked.reports) {
    // Same calculations as the Reports page (All Time). Each deal is counted once: company links never add NWP twice.
    const period = resolvePeriod({ kind: 'all' }, now)
    const scoped = scopeDeals(data.opportunities, period, now)
    const kpis = reportKpis(scoped)
    const leads = data.dealLeads.filter((l) => l.status === 'Active').map((l) => l.name)
    const summary: SheetRow[] = [
      ...financialGroups(kpis).map((g) => ({ Section: 'Financials (All Time)', Item: g.category, Count: null, NWP: g.nwp, 'PF EBITDA': g.pfEbitda })),
      { Section: 'Deals', Item: 'Active + Pending', Count: kpis.pipeline.deals, NWP: null, 'PF EBITDA': null },
      { Section: 'Deals', Item: 'Completed (final)', Count: kpis.completed.deals, NWP: null, 'PF EBITDA': null },
      ...dealsByStatus(scoped.allStatuses).map((r) => ({ Section: 'Deals by Status', Item: r.status, Count: r.count, NWP: null, 'PF EBITDA': null })),
      ...pipelineByStage(scoped.pipeline).map((r) => ({ Section: 'Pipeline by Stage', Item: r.stage, Count: r.count, NWP: null, 'PF EBITDA': null })),
      ...countByLead(scoped.pipeline, leads).map((r) => ({ Section: 'Active + Pending by Deal Lead', Item: r.lead, Count: r.count, NWP: null, 'PF EBITDA': null })),
      ...leadFinancials(scoped, leads).flatMap((r) => [
        { Section: 'Lead Financials: Active + Pending', Item: r.lead, Count: null, NWP: r.pipelineNwp, 'PF EBITDA': r.pipelinePfEbitda },
        { Section: 'Lead Financials: Completed', Item: r.lead, Count: null, NWP: r.completedNwp, 'PF EBITDA': r.completedPfEbitda },
      ]),
    ]
    sheets.push({ name: 'Report Summary', rows: summary })
    sheets.push({
      name: 'Report Trends',
      rows: buildTrends(data.opportunities, period, now).points.map((p) => ({ Month: p.label, 'Deals Created': p.created, 'Deals Completed': p.completed, 'Cumulative NWP at Closing': p.cumulativeNwp, 'Cumulative PF EBITDA at Closing': p.cumulativePfEbitda })),
    })
  }
  if (picked.activity) {
    sheets.push({
      name: 'Activity',
      rows: data.activity.map((a) => ({ 'Activity ID': a.id, When: asDate(a.timestamp), Who: safeCell(a.actor), Type: safeCell(a.type), Message: safeCell(a.message), Company: safeCell(companyName(a.companyId)), Project: safeCell(opp(a.projectId)?.projectName ?? '') })),
    })
    if (data.audit) sheets.push({ name: 'Audit Trail', rows: data.audit.map((r) => ({ When: asDate(r.at), Who: safeCell(r.actor), Collection: safeCell(r.collection), 'Record ID': safeCell(r.recordId), Action: safeCell(r.action), 'Changed Fields': safeCell(r.changedFields), Revision: (r.rev as number) ?? null, Batch: safeCell(r.batchId) })) })
  }
  return sheets
}

const MONEY = new Set(['NWP', 'Net Revenue', 'PF EBITDA', 'Linked NWP', 'Linked PF EBITDA', 'Cumulative NWP at Closing', 'Cumulative PF EBITDA at Closing'])

/** One .xlsx workbook: an About sheet (time, who, filters) and one sheet per category. */
export function buildWorkbook(sheets: ExportSheet[], about: { exportedAt: Date; exportedBy: string; filters: string[] }): XLSX.WorkBook {
  const book = XLSX.utils.book_new()
  const info = [
    ['Newport CRM — Excel Export'],
    ['Exported', about.exportedAt.toLocaleString()],
    ['Exported by', about.exportedBy],
    ['Filters applied before export', about.filters.length ? about.filters.join('; ') : 'None (all records of each chosen category)'],
    ['Note', 'A readable extract of shared CRM records. Not a backup: it has no files and cannot restore the CRM. Personal Outlook mail, calendar events and unsaved meetings are never included.'],
    [],
    ['Sheet', 'Rows'],
    ...sheets.map((s) => [s.name, s.rows.length]),
  ]
  XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet(info), 'About')
  for (const sheet of sheets) {
    const ws = sheet.rows.length ? XLSX.utils.json_to_sheet(sheet.rows, { cellDates: true }) : XLSX.utils.aoa_to_sheet([['No records in this category for the chosen selection.']])
    if (sheet.rows.length) {
      const headers = Object.keys(sheet.rows[0])
      ws['!cols'] = headers.map((h) => ({ wch: Math.min(48, Math.max(10, h.length + 2, ...sheet.rows.slice(0, 50).map((r) => String(r[h] ?? '').length + 1))) }))
      const range = XLSX.utils.decode_range(ws['!ref'] ?? 'A1')
      for (let c = range.s.c; c <= range.e.c; c += 1) {
        const header = headers[c]
        for (let r = 1; r <= range.e.r; r += 1) {
          const cell = ws[XLSX.utils.encode_cell({ r, c })]
          if (!cell) continue
          if (cell.t === 'n' && MONEY.has(header)) cell.z = '$#,##0'
          if (cell.t === 'd') cell.z = 'yyyy-mm-dd'
        }
      }
    }
    XLSX.utils.book_append_sheet(book, ws, sheet.name.slice(0, 31))
  }
  return book
}

export function excelExportFilename(now = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `Newport-CRM-Export-${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}.xlsx`
}
