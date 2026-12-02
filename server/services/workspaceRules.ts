/**
 * Rules the server enforces on shared records. Keeping them here means the browser can never
 * talk its way past them, even with a stale screen or a hand-written request.
 */

type Row = Record<string, unknown>

const norm = (value: unknown) => String(value ?? '').trim().toLowerCase()

export interface LeadDependencies {
  primary: number
  additional: number
  taskOwner: number
  /** Deals that still carry this lead's name without an id, kept for reporting. */
  legacyName: number
  total: number
}

/** Everything that still points at a lead. A lead with any of these cannot be deleted. */
export function leadDependencies(lead: Row, opportunities: readonly Row[], tasks: readonly Row[]): LeadDependencies {
  const id = String(lead.id ?? '')
  const name = norm(lead.name)
  let primary = 0
  let additional = 0
  let legacyName = 0
  for (const opp of opportunities) {
    if (opp.primaryLeadId === id) primary += 1
    else if (name && !opp.primaryLeadId && norm(opp.dealLead) === name) legacyName += 1
    if (Array.isArray(opp.additionalLeadIds) && opp.additionalLeadIds.includes(id)) additional += 1
  }
  let taskOwner = 0
  for (const task of tasks) {
    if (task.deletedAt) continue
    if (task.ownerId === id || (name && norm(task.owner) === name)) taskOwner += 1
  }
  return { primary, additional, taskOwner, legacyName, total: primary + additional + taskOwner + legacyName }
}

/**
 * Any signed-in person may edit a lead, but the Microsoft account link does not follow those edits.
 * It can only be set from empty to the person's own account, and it never moves after that.
 */
export function protectLeadIdentity(incoming: Row, existing: Row | null, subject: string | null): Row {
  const current = (existing?.authAccountId as string | null | undefined) ?? null
  const asked = (incoming.authAccountId as string | null | undefined) ?? null
  const authAccountId = current ?? (asked && asked === subject ? asked : null)
  return { ...incoming, authAccountId }
}

/** Lead ids this change newly adds to a deal or task. Existing references are history and stay valid. */
export function deadLeadReferences(collection: 'opportunities' | 'tasks', incoming: Row, existing: Row | null): string[] {
  const refs = (row: Row | null): string[] => {
    if (!row) return []
    if (collection === 'tasks') return row.ownerId ? [String(row.ownerId)] : []
    const extra = Array.isArray(row.additionalLeadIds) ? row.additionalLeadIds.map(String) : []
    return row.primaryLeadId ? [String(row.primaryLeadId), ...extra] : extra
  }
  const before = new Set(refs(existing))
  return refs(incoming).filter((id) => !before.has(id))
}

/** Top-level field names that differ, for the audit trail. Values are never logged. */
export function changedFields(before: Row | null, after: Row | null): string[] {
  if (!before || !after) return []
  const keys = new Set([...Object.keys(before), ...Object.keys(after)])
  return [...keys].filter((key) => key !== 'id' && JSON.stringify(before[key]) !== JSON.stringify(after[key])).sort()
}

// ── Company links ───────────────────────────────────────────────────────────

/** Reads a live (not deleted) shared record, or null. */
export type LiveRecord = (collection: string, id: string) => Row | null

const str = (value: unknown) => (typeof value === 'string' && value.trim() ? value : null)
const ids = (value: unknown): string[] => (Array.isArray(value) ? value.map(String).filter(Boolean) : [])
const linkIds = (row: Row | null): string[] =>
  Array.isArray(row?.companyLinks) ? (row!.companyLinks as Row[]).map((link) => String(link?.companyId ?? '')).filter(Boolean) : []

/** The opportunity lists this company among its links. */
export function opportunityLinksCompany(opportunity: Row | null, companyId: string): boolean {
  return linkIds(opportunity).includes(companyId)
}

/**
 * Company/project consistency the server enforces. Only references a change adds are checked, so
 * older records keep loading and saving while they still carry legacy links.
 * Returns a plain-language reason when the change must be refused.
 */
export function companyLinkProblem(collection: string, incoming: Row | null, existing: Row | null, live: LiveRecord): string | null {
  if (!incoming) return null
  const missingCompany = (id: string | null) => Boolean(id) && !live('companies', id!)
  const changed = (field: string) => !existing || JSON.stringify(existing[field] ?? null) !== JSON.stringify(incoming[field] ?? null)

  if (collection === 'opportunities') {
    const before = new Set(linkIds(existing))
    if (linkIds(incoming).some((id) => !before.has(id) && missingCompany(id))) return 'That company no longer exists. Refresh and choose another company.'
    return null
  }
  if (collection === 'contacts') {
    const companyId = str(incoming.companyId)
    if (changed('companyId') && missingCompany(companyId)) return 'That company no longer exists. Refresh and choose another company.'
    if (!companyId) return null
    const before = new Set([...ids(existing?.opportunityIds), ...(existing?.opportunityId ? [String(existing.opportunityId)] : [])])
    const companyChanged = changed('companyId')
    const after = [...ids(incoming.opportunityIds), ...(incoming.opportunityId ? [String(incoming.opportunityId)] : [])]
    const bad = after.filter((id) => (companyChanged || !before.has(id)) && !opportunityLinksCompany(live('opportunities', id), companyId))
    return bad.length ? 'A contact can only be linked to projects of its own company.' : null
  }
  if (collection === 'tasks' || collection === 'engagements' || collection === 'followUps') {
    const companyId = str(incoming.companyId)
    if (collection !== 'tasks' && !companyId) return 'Choose a company.'
    if (changed('companyId') && missingCompany(companyId)) return 'That company no longer exists. Refresh and choose another company.'
    const opportunityId = str(incoming.opportunityId)
    if (companyId && opportunityId && (changed('companyId') || changed('opportunityId')) && !opportunityLinksCompany(live('opportunities', opportunityId), companyId)) {
      return 'The linked project must belong to the selected company.'
    }
    if (collection === 'followUps' && changed('engagementId') && !live('engagements', String(incoming.engagementId ?? ''))) return 'That engagement no longer exists.'
    return null
  }
  if (collection === 'documents') {
    const companyId = str(incoming.companyId)
    return changed('companyId') && missingCompany(companyId) ? 'That company no longer exists. Refresh and choose another company.' : null
  }
  return null
}

/** Records that still point at a company. A company with any of these cannot be deleted. */
export function companyDependencies(companyId: string, rows: { opportunities: Row[]; contacts: Row[]; tasks: Row[]; engagements: Row[]; documents: Row[] }): number {
  let total = rows.opportunities.filter((opp) => opportunityLinksCompany(opp, companyId)).length
  for (const key of ['contacts', 'tasks', 'engagements', 'documents'] as const) {
    total += rows[key].filter((row) => row.companyId === companyId && !row.deletedAt).length
  }
  return total
}

/** A company must always have a name, whatever the screen sent (Dec 2026 follow-up). */
export function companyRecordProblem(collection: string, incoming: Record<string, unknown> | null): string | null {
  if (collection !== 'companies' || !incoming) return null
  return String(incoming.name ?? '').trim() ? null : 'Company Name is required.'
}
