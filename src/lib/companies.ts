/**
 * Company-first relationship rules shared by every screen. Pure functions, no storage.
 * Links always use canonical ids; a company can be renamed without orphaning anything.
 */
import type { Opportunity } from '@/types'
import type { CompanyRecord, EngagementRecord } from '@/types/companies'
import { TARGET_ROLE } from '@/types/companies'
import type { ContactRecord, TaskRecord } from '@/data/mockModules'
import { contactProjectIds } from '@/lib/contactProjects'

export const normName = (value: string | null | undefined) => String(value ?? '').trim().replace(/\s+/g, ' ').toLowerCase()

export function companyLinks(opp: Pick<Opportunity, 'companyLinks'> | null | undefined) {
  return Array.isArray(opp?.companyLinks) ? opp!.companyLinks.filter((link) => link?.companyId) : []
}

export function opportunityHasCompany(opp: Pick<Opportunity, 'companyLinks'> | null | undefined, companyId: string): boolean {
  return companyLinks(opp).some((link) => link.companyId === companyId)
}

/** Each underlying deal once, however many links, roles or contacts point at it. */
export function opportunitiesForCompany<T extends Pick<Opportunity, 'id' | 'companyLinks'>>(companyId: string, opportunities: readonly T[]): T[] {
  const seen = new Set<string>()
  const out: T[] = []
  for (const opp of opportunities) {
    if (seen.has(opp.id) || !opportunityHasCompany(opp, companyId)) continue
    seen.add(opp.id)
    out.push(opp)
  }
  return out
}

export interface CompanyMetrics {
  count: number
  nwp: number
  pfEbitda: number
}

/** Context totals for one company (all statuses). Never summed across companies: a deal can sit under several. */
export function companyMetrics(companyId: string, opportunities: readonly Opportunity[]): CompanyMetrics {
  const linked = opportunitiesForCompany(companyId, opportunities)
  return {
    count: linked.length,
    nwp: linked.reduce((sum, opp) => sum + (Number(opp.nwp) || 0), 0),
    pfEbitda: linked.reduce((sum, opp) => sum + (Number(opp.pfEbitda) || 0), 0),
  }
}

/** The company a deal belongs to by default: its Acquisition Target, else its only linked company. */
export function targetCompanyId(opp: Pick<Opportunity, 'companyLinks'> | null | undefined): string | null {
  const links = companyLinks(opp)
  const target = links.filter((link) => link.role === TARGET_ROLE)
  if (target.length === 1) return target[0].companyId
  if (!target.length && links.length === 1) return links[0].companyId
  return null
}

/** A task's company: its own link, or (older tasks) its deal's default company. */
export function taskCompanyId(task: Pick<TaskRecord, 'companyId' | 'opportunityId'>, opportunities: readonly Opportunity[]): string | null {
  if (task.companyId) return task.companyId
  if (!task.opportunityId) return null
  return targetCompanyId(opportunities.find((opp) => opp.id === task.opportunityId))
}

/** Every task of a company: company-only tasks and tasks on any of its projects. */
export function tasksForCompany<T extends Pick<TaskRecord, 'companyId' | 'opportunityId'>>(companyId: string, tasks: readonly T[], opportunities: readonly Opportunity[]): T[] {
  const projects = new Set(opportunitiesForCompany(companyId, opportunities).map((opp) => opp.id))
  return tasks.filter((task) => task.companyId === companyId || (!task.companyId && task.opportunityId != null && projects.has(task.opportunityId)))
}

/** A task/engagement/contact project choice is valid only inside its company. */
export function projectBelongsToCompany(opportunityId: string | null | undefined, companyId: string | null | undefined, opportunities: readonly Opportunity[]): boolean {
  if (!opportunityId) return true
  if (!companyId) return false
  return opportunityHasCompany(opportunities.find((opp) => opp.id === opportunityId), companyId)
}

export function contactsForCompany<T extends Pick<ContactRecord, 'companyId' | 'deletedAt'>>(companyId: string, contacts: readonly T[]): T[] {
  return contacts.filter((contact) => contact.companyId === companyId && !contact.deletedAt)
}

/** Opportunity Profile > Contacts: only people explicitly linked to that deal. */
export function contactsForOpportunity(opportunityId: string, contacts: readonly ContactRecord[]): ContactRecord[] {
  return contacts.filter((contact) => !contact.deletedAt && contactProjectIds(contact).includes(opportunityId))
}

const emailOf = (value: string) => {
  const match = /<([^>]+)>/.exec(value)
  return normName(match ? match[1] : value)
}

/**
 * Latest actual date this person was engaged: a logged engagement they took part in, or a saved
 * email they sent or received. Uses the interaction's own date, never the date it was saved.
 */
export function derivedLastContactDate(contact: Pick<ContactRecord, 'id' | 'email'>, engagements: readonly EngagementRecord[]): string | null {
  const email = normName(contact.email)
  let latest: string | null = null
  const consider = (iso: string | null | undefined) => {
    if (iso && (!latest || iso > latest)) latest = iso
  }
  for (const item of engagements) {
    if (item.participantContactIds?.includes(contact.id)) consider(item.occurredAt)
    if (email) {
      for (const message of item.emailMessages ?? []) {
        const people = [message.from, ...(message.to ?? []), ...(message.cc ?? [])].map(emailOf)
        if (people.includes(email)) consider(message.sentAt)
      }
    }
  }
  return latest
}

/** What the screen shows: a manual override wins; otherwise the derived date; otherwise the older stored value. */
export function lastContactDisplay(contact: Pick<ContactRecord, 'lastContactOverride' | 'lastContactDate'>, derived: string | null) {
  if (contact.lastContactOverride) return { date: contact.lastContactOverride, source: 'manual' as const }
  if (derived) return { date: derived, source: 'derived' as const }
  if (contact.lastContactDate) return { date: contact.lastContactDate, source: 'legacy' as const }
  return { date: null, source: 'none' as const }
}

/** Companies a person could belong to by email domain or name, used to require a choice when ambiguous. */
export function companiesForEmail(email: string, contacts: readonly ContactRecord[]): string[] {
  const target = normName(email)
  if (!target) return []
  return [...new Set(contacts.filter((c) => !c.deletedAt && normName(c.email) === target && c.companyId).map((c) => c.companyId as string))]
}

export interface CompanyBackfillPlan {
  newCompanies: CompanyRecord[]
  opportunityLinks: { opportunityId: string; companyId: string; role: string }[]
  contactCompanies: { contactId: string; companyId: string }[]
}

/**
 * Grounded links from existing data only: each deal's Entity name becomes its Acquisition Target
 * company, and a contact whose Company text exactly matches a company name joins it. Nothing is guessed:
 * blank names are skipped, and existing links are never changed.
 */
export function planCompanyBackfill(
  opportunities: readonly Opportunity[],
  contacts: readonly ContactRecord[],
  existing: readonly CompanyRecord[],
  makeId: () => string,
  now: string,
): CompanyBackfillPlan {
  const byName = new Map(existing.map((company) => [normName(company.name), company.id]))
  const newCompanies: CompanyRecord[] = []
  const ensure = (name: string, createdAt: string) => {
    const key = normName(name)
    if (!key) return null
    const found = byName.get(key)
    if (found) return found
    const id = makeId()
    byName.set(key, id)
    newCompanies.push({
      id,
      name: name.trim(),
      organizationType: 'MGA/MGU',
      classification: 'Prospect',
      status: 'Active',
      primaryOwnerId: null,
      additionalOwnerIds: [],
      email: '',
      phone: '',
      website: '',
      address: '',
      introducedBy: '',
      strategicNotes: '',
      createdAt,
      recordCreatedAt: now,
      updatedAt: now,
    })
    return id
  }
  const opportunityLinks: CompanyBackfillPlan['opportunityLinks'] = []
  const ordered = [...opportunities].sort((a, b) => (a.createdAt ?? '').localeCompare(b.createdAt ?? '') || (a.projectNumber ?? 0) - (b.projectNumber ?? 0))
  for (const opp of ordered) {
    if (companyLinks(opp).length) continue
    const companyId = ensure(opp.entityName, opp.createdAt ?? now)
    if (companyId) opportunityLinks.push({ opportunityId: opp.id, companyId, role: TARGET_ROLE })
  }
  const contactCompanies: CompanyBackfillPlan['contactCompanies'] = []
  for (const contact of contacts) {
    if (contact.companyId) continue
    const companyId = byName.get(normName(contact.company))
    if (companyId) contactCompanies.push({ contactId: contact.id, companyId })
  }
  return { newCompanies, opportunityLinks, contactCompanies }
}

/** Name shown in Company columns: the deal's target company, else the older free-text name. */
export function opportunityCompanyName(opp: Pick<Opportunity, 'companyLinks' | 'entityName'>, companies: readonly Pick<CompanyRecord, 'id' | 'name'>[]): string {
  const id = targetCompanyId(opp) ?? companyLinks(opp)[0]?.companyId ?? null
  return (id && companies.find((company) => company.id === id)?.name) || opp.entityName || ''
}
