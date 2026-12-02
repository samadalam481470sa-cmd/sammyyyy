/**
 * Demo-only reset (Dec 2026 follow-up sprint).
 *
 * Replaces the FICTIONAL demo data with ~20 companies ("Company A" … "Company T") and the existing
 * ~49 seeded deals. Only records that can be identified as demo data are touched:
 *   - deals with a seeded id (opp-a, opp-b … opp-bj); deals people created (opp_local_…) are never touched
 *   - companies named "Entity X" / "Company X" or with a co-demo- id
 *   - contacts, tasks, documents, engagements and follow-ups with a seeded id or linked to a demo
 *     company / demo deal
 * Everything else is reported in the preview and left alone. The plan is pure and deterministic:
 * the same input gives the same ids, so running it twice never creates duplicates.
 */
import type { Opportunity } from '@/types'
import type { ContactRecord, DocumentRecord, TaskRecord } from '@/data/mockModules'
import type { CompanyRecord, EngagementRecord, FollowUpRecord } from '@/types/companies'
import { TARGET_ROLE } from '@/types/companies'
import type { DealLead } from '@/lib/dealLeads'
import { contactProjectIds } from '@/lib/contactProjects'

/** Authorized Outlook test contact for Company A (the user's own test mailbox). */
export const COMPANY_A_TEST_EMAIL = 'mahadmemoncrm2@outlook.com'
export const DEMO_DEAL_TARGET = 49
const LETTERS = 'ABCDEFGHIJKLMNOPQRST'.split('')

export const demoCompanyId = (letter: string) => `co-demo-${letter.toLowerCase()}`
const isSeedOpportunityId = (id: string) => /^opp-[a-z]{1,2}$/.test(id)
const isDemoCompanyName = (name: string) => /^(entity|company) [a-z]{1,2}$/i.test(name.trim())
const SEED_CONTACT = /^(con-\d+|rel-seed-|rel-v2-|con-demo-)/
const SEED_TASK = /^(task-\d+$|task-v2-|task-sprint-|task-demo-)/
const SEED_DOC = /^doc-\d+$/
const LEGACY_DEMO_EMPLOYER = /^(entity [a-z]{1,2}|fictional .*|sample .*|example .*|demo .*)$/i

export interface DemoResetInput {
  opportunities: readonly Opportunity[]
  contacts: readonly ContactRecord[]
  tasks: readonly TaskRecord[]
  companies: readonly CompanyRecord[]
  engagements: readonly EngagementRecord[]
  followUps: readonly FollowUpRecord[]
  documents: readonly DocumentRecord[]
  /** Active Deal Leads roster. Never changed by the reset. */
  leads: readonly DealLead[]
  now?: Date
}

export interface DemoResetPlan {
  upsert: {
    companies: CompanyRecord[]
    opportunities: Opportunity[]
    contacts: ContactRecord[]
    tasks: TaskRecord[]
    /** Optional: engagements to rewrite (e.g. detaching removed contacts). */
    engagements?: EngagementRecord[]
  }
  remove: {
    companies: string[]
    opportunities: string[]
    contacts: string[]
    tasks: string[]
    engagements: string[]
    followUps: string[]
    documents: string[]
  }
  /** Non-demo records the reset leaves alone, by collection. */
  kept: Record<'opportunities' | 'companies' | 'contacts' | 'tasks' | 'engagements' | 'documents', number>
  /** Things the user should know before applying (e.g. an old demo company still used by real records). */
  warnings: string[]
}

// ——— dates ———
function dayOffset(now: Date, days: number): string {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + days, 12)
  const mm = String(d.getMonth() + 1).padStart(2, '0')
  const dd = String(d.getDate()).padStart(2, '0')
  return `${d.getFullYear()}-${mm}-${dd}`
}
const isoOffset = (now: Date, days: number, hour = 15) => new Date(now.getFullYear(), now.getMonth(), now.getDate() + days, hour).toISOString()

// ——— fictional company profiles ———
type CompanyProfile = { suffix: string; type: string; classification: string; status?: string; city: string; specialty: string }
const PROFILES: CompanyProfile[] = [
  { suffix: 'Specialty Underwriters', type: 'MGA/MGU', classification: 'Prospect', city: 'Charlotte, NC', specialty: 'Specialty casualty' },
  { suffix: 'Program Managers', type: 'Program Administrator', classification: 'Prospect', city: 'Scottsdale, AZ', specialty: 'Transportation programs' },
  { suffix: 'Risk Partners', type: 'MGA/MGU', classification: 'Client', city: 'Atlanta, GA', specialty: 'Professional liability' },
  { suffix: 'Insurance Services', type: 'MGA/MGU', classification: 'Prospect', city: 'Dallas, TX', specialty: 'Contractors GL' },
  { suffix: 'Underwriting Group', type: 'MGA/MGU', classification: 'Customer', city: 'Columbus, OH', specialty: 'Inland marine' },
  { suffix: 'Holdings', type: 'Aggregator', classification: 'Prospect', city: 'Tampa, FL', specialty: 'Habitational property' },
  { suffix: 'Specialty Programs', type: 'Program Administrator', classification: 'Prospect', city: 'Denver, CO', specialty: 'Cyber' },
  { suffix: 'Excess & Surplus', type: 'MGA/MGU', classification: 'Client', city: 'Nashville, TN', specialty: 'Excess casualty' },
  { suffix: 'Marine Underwriters', type: 'MGA/MGU', classification: 'Prospect', city: 'Houston, TX', specialty: 'Ocean marine' },
  { suffix: 'Agency Partners', type: 'MGA/MGU', classification: 'Prospect', city: 'Minneapolis, MN', specialty: 'Workers compensation' },
  { suffix: 'Risk Solutions', type: 'MGA/MGU', classification: 'Customer', city: 'Boston, MA', specialty: 'Environmental liability' },
  { suffix: 'Program Underwriters', type: 'Program Administrator', classification: 'Prospect', status: 'Inactive', city: 'Portland, OR', specialty: 'Crop and farm' },
  { suffix: 'Specialty Group', type: 'MGA/MGU', classification: 'Prospect', city: 'Raleigh, NC', specialty: 'Public entity' },
  { suffix: 'Underwriting Managers', type: 'MGA/MGU', classification: 'Prospect', city: 'Chicago, IL', specialty: 'Aviation' },
  { suffix: 'Insurance Group', type: 'Aggregator', classification: 'Client', city: 'Kansas City, MO', specialty: 'Commercial auto' },
  { suffix: 'Risk Managers', type: 'MGA/MGU', classification: 'Prospect', status: 'Do Not Contact', city: 'Sacramento, CA', specialty: 'Earthquake' },
  // Q–T: intermediaries and capacity partners, linked to deals they introduce or support.
  { suffix: 'Reinsurance Brokers', type: 'Reinsurance Broker', classification: 'Customer', city: 'New York, NY', specialty: 'Treaty placement' },
  { suffix: 'Capital Advisors', type: 'Investment Banker', classification: 'Client', city: 'New York, NY', specialty: 'M&A advisory' },
  { suffix: 'Securities', type: 'Investment Banker', classification: 'Client', city: 'Chicago, IL', specialty: 'Insurance M&A' },
  { suffix: 'Mutual Insurance', type: 'Carrier', classification: 'Customer', city: 'Hartford, CT', specialty: 'Capacity partner' },
]
/** Acquisition-target deals per company B…P (Company A always gets five). */
const TARGET_CAPACITY = [4, 4, 4, 4, 3, 3, 3, 3, 3, 3, 2, 2, 2, 2, 2]
const INTERMEDIARY_ROLE: Record<string, string> = { Q: 'Introducing Broker', R: 'Investment Banker', S: 'Investment Banker', T: 'Other' }

// ——— fictional people ———
const FIRST = ['Jordan', 'Priya', 'Marcus', 'Elena', 'Darnell', 'Sofia', 'Nathan', 'Grace', 'Victor', 'Hannah', 'Owen', 'Lucia', 'Reggie', 'Mei', 'Caleb', 'Amara', 'Trevor', 'Isabel', 'Desmond', 'Naomi', 'Elliot', 'Farah', 'Gavin', 'Rosa', 'Malik', 'Tessa', 'Brandon', 'Yuki', 'Simon', 'Leah', 'Rafael', 'Monica', 'Andre', 'Claire', 'Theo', 'Imani', 'Garrett', 'Nadia', 'Colin', 'Vanessa', 'Hugo', 'Bianca', 'Dominic', 'Keisha', 'Spencer', 'Lena', 'Wesley', 'Carmen', 'Julian', 'Paige', 'Ivan', 'Daphne', 'Rohan', 'Felicia', 'Miles', 'Alana', 'Preston', 'Helena', 'Tobias', 'Renee']
const LAST = ['Ellison', 'Raman', 'Whitaker', 'Moreno', 'Hayes', 'Castillo', 'Brooks', 'Lindgren', 'Okoro', 'Pierce', 'Gallagher', 'Ferreira', 'Thornton', 'Chen', 'Mercer', 'Adeyemi', 'Holloway', 'Navarro', 'Prescott', 'Bishop', 'Vaughn', 'Siddiqui', 'Kerr', 'Delgado', 'Jefferson', 'Albright', 'Coleman', 'Tanaka', 'Fitzgerald', 'Novak', 'Barros', 'Sterling', 'Dupree', 'Hartman', 'Quinlan', 'Mensah', 'Rhodes', 'Petrova', 'Ashby', 'Montgomery', 'Laurent', 'Rinaldi', 'Archer', 'Bowman', 'Calloway', 'Strand', 'Langley', 'Ortega', 'Wexler', 'Dorsey', 'Volkov', 'Kingsley', 'Mehta', 'Garner', 'Rowe', 'Kapoor', 'Sinclair', 'Haldane', 'Brandt', 'Duval']
const TARGET_ROLES = [
  { title: 'Chief Executive Officer', category: 'Management' },
  { title: 'Chief Financial Officer', category: 'Management' },
  { title: 'Chief Underwriting Officer', category: 'Management' },
  { title: 'Head of Distribution', category: 'Management' },
  { title: 'General Counsel', category: 'Lawyer' },
]
const INTERMEDIARY_ROLES = [
  { title: 'Managing Director', category: 'Investment Banker' },
  { title: 'Vice President', category: 'Investment Banker' },
  { title: 'Senior Broker', category: 'Broker' },
]
const AREA = ['704', '480', '404', '214', '614', '813', '303', '615', '713', '612', '617', '503', '919', '312', '816', '916', '212', '646', '773', '860']

// ——— task wording ———
const OPEN_ACTIONS = [
  'Send updated data request list',
  'Review sample loss runs',
  'Schedule management presentation',
  'Confirm NDA signature',
  'Draft IOI summary for investment committee',
  'Request carrier capacity letters',
  'Follow up on producer roster',
  'Review draft quality-of-earnings scope',
  'Prepare purchase price bridge',
  'Book on-site diligence visit',
  'Collect three-year financials',
  'Align on exclusivity timeline',
  'Share term sheet comments',
  'Review program loss ratios',
  'Call banker re: process timeline',
]
const DONE_ACTIONS = ['Intro call with management', 'Sign mutual NDA', 'Receive teaser and CIM', 'Initial screening memo', 'Reference call with carrier partner']

/** Days from today for open tasks: a few overdue, several within 7 days, the rest later. */
const DUE_PATTERN = [-9, 3, 21, -4, 6, 35, 2, 14, 48, -2, 5, 28, 10, 60, 4, 17, 42, 1, 25, 33, 7, 55, 12, 40]

export function isDemoCompany(company: Pick<CompanyRecord, 'id' | 'name'>): boolean {
  return company.id.startsWith('co-demo-') || isDemoCompanyName(company.name)
}

export function planDemoReset(input: DemoResetInput): DemoResetPlan {
  const now = input.now ?? new Date()
  const stamp = now.toISOString()
  const warnings: string[] = []
  const leads = input.leads.filter((lead) => lead.status === 'Active')
  if (!leads.length) warnings.push('No active Deal Leads on the roster: demo deals will have no deal lead.')

  // ——— which existing records are demo ———
  const demoOpps = input.opportunities.filter((opp) => isSeedOpportunityId(opp.id)).sort((a, b) => (a.projectNumber ?? 0) - (b.projectNumber ?? 0) || a.id.localeCompare(b.id))
  const retained = demoOpps.slice(0, DEMO_DEAL_TARGET)
  const removedOpps = demoOpps.slice(DEMO_DEAL_TARGET).map((opp) => opp.id)
  const demoOppIds = new Set(demoOpps.map((opp) => opp.id))
  if (retained.length < DEMO_DEAL_TARGET) warnings.push(`Only ${retained.length} seeded demo deals exist; all of them are used.`)

  const oldDemoCompanies = input.companies.filter((company) => isDemoCompany(company))
  // Records hanging off the OLD demo companies are demo data. Anything a person later adds to the new
  // Company A…T (meetings, emails, documents, contacts, tasks) is theirs, so a re-run never removes it.
  const demoCompanyIds = new Set(oldDemoCompanies.filter((company) => !company.id.startsWith('co-demo-')).map((company) => company.id))
  const alreadyReset = (opp: Opportunity | undefined) => Boolean(opp?.companyLinks?.some((link) => link.companyId.startsWith('co-demo-')))
  const notYetReset = new Set(demoOpps.filter((opp) => !alreadyReset(opp)).map((opp) => opp.id))

  const contactIsDemo = (c: ContactRecord) =>
    SEED_CONTACT.test(c.id) ||
    (c.companyId ? demoCompanyIds.has(c.companyId) : LEGACY_DEMO_EMPLOYER.test((c.company ?? '').trim()) || (contactProjectIds(c).length > 0 && contactProjectIds(c).every((id) => notYetReset.has(id)) && !(c.company ?? '').trim()))
  const taskIsDemo = (t: TaskRecord) =>
    SEED_TASK.test(t.id) || (t.opportunityId != null && (notYetReset.has(t.opportunityId) || removedOpps.includes(t.opportunityId))) || (t.companyId != null && demoCompanyIds.has(t.companyId))
  const removedOppSet = new Set(removedOpps)
  const docIsDemo = (d: DocumentRecord) => (d.opportunityId != null && removedOppSet.has(d.opportunityId)) || (!d.opportunityId && d.companyId != null && demoCompanyIds.has(d.companyId)) || (SEED_DOC.test(d.id) && d.opportunityId != null && removedOppSet.has(d.opportunityId))

  const removeContacts = input.contacts.filter(contactIsDemo).map((c) => c.id)
  const removeTasks = input.tasks.filter(taskIsDemo).map((t) => t.id)
  const removeEngagements = input.engagements.filter((e) => demoCompanyIds.has(e.companyId)).map((e) => e.id)
  const removeFollowUps = input.followUps.filter((f) => demoCompanyIds.has(f.companyId)).map((f) => f.id)
  const removeDocs = input.documents.filter(docIsDemo).map((d) => d.id)

  // Records outside the demo scope that still point at an old demo company keep it alive.
  const keptOpps = input.opportunities.filter((opp) => !demoOppIds.has(opp.id))
  const keptContacts = input.contacts.filter((c) => !contactIsDemo(c))
  const keptTasks = input.tasks.filter((t) => !taskIsDemo(t))
  const keptDocs = input.documents.filter((d) => !docIsDemo(d))
  const stillUsed = new Set<string>([
    ...keptOpps.flatMap((opp) => (opp.companyLinks ?? []).map((link) => link.companyId)),
    ...keptContacts.map((c) => c.companyId ?? ''),
    ...keptTasks.map((t) => t.companyId ?? ''),
    ...keptDocs.map((d) => d.companyId ?? ''),
  ])
  const newIds = new Set(LETTERS.map(demoCompanyId))
  const removeCompanies: string[] = []
  for (const company of oldDemoCompanies) {
    if (newIds.has(company.id)) continue
    if (stillUsed.has(company.id)) warnings.push(`"${company.name}" is kept: records outside the demo data still link to it.`)
    else removeCompanies.push(company.id)
  }
  const danglingContacts = keptContacts.filter((c) => contactProjectIds(c).some((id) => removedOppSet.has(id))).length
  if (danglingContacts) warnings.push(`${danglingContacts} non-demo contact(s) link to a demo deal being removed; their other details are left unchanged.`)
  const keptNamedEntity = keptOpps.filter((opp) => /^entity [a-z]{1,2}$/i.test(opp.entityName ?? '')).length
  if (keptNamedEntity) warnings.push(`${keptNamedEntity} deal(s) created by users still show an "Entity" company name. They are not demo records, so they are left as they are.`)

  // ——— new companies ———
  const leadAt = (i: number) => (leads.length ? leads[i % leads.length] : null)
  const companies: CompanyRecord[] = LETTERS.map((letter, i) => {
    const p = PROFILES[i]
    const owner = leadAt(i)
    const extra = leads.length > 1 && i % 4 === 0 ? [leads[(i + 1) % leads.length].id] : []
    const slug = `company-${letter.toLowerCase()}`
    return {
      id: demoCompanyId(letter),
      name: `Company ${letter}`,
      organizationType: p.type,
      classification: p.classification,
      status: p.status ?? 'Active',
      primaryOwnerId: owner?.id ?? null,
      additionalOwnerIds: extra.filter((id) => id !== owner?.id),
      email: `info@${slug}.example`,
      phone: `(${AREA[i]}) 555-01${String(i).padStart(2, '0')}`,
      website: `https://www.${slug}.example`,
      address: p.city,
      introducedBy: i >= 16 ? '' : i % 3 === 0 ? `Company ${LETTERS[17 + (i % 2)]}` : 'Direct outreach',
      strategicNotes: `Fictional demo company. ${p.specialty} focus. Not a real Newport relationship.`,
      createdAt: isoOffset(now, -(240 - i * 9), 12),
      recordCreatedAt: stamp,
      updatedAt: stamp,
      endedAt: null,
    }
  })

  // ——— deal → company assignment ———
  const isLive = (opp: Opportunity) => opp.status === 'Active' || opp.status === 'Pending'
  const pickFor = (pool: Opportunity[], test: (o: Opportunity) => boolean, count: number) => {
    const picked: Opportunity[] = []
    for (const opp of pool) {
      if (picked.length >= count) break
      if (test(opp)) picked.push(opp)
    }
    return picked
  }
  const pool = [...retained]
  const take = (list: Opportunity[]) => {
    for (const opp of list) pool.splice(pool.indexOf(opp), 1)
    return list
  }
  // Company A: three live deals, one completed, one closed-out, then anything left to make five.
  const companyA = [
    ...take(pickFor(pool, isLive, 3)),
    ...take(pickFor(pool, (o) => o.status === 'Completed', 1)),
    ...take(pickFor(pool, (o) => ['Declined', 'Inactive', 'Withdrew', 'Closed'].includes(o.status), 1)),
  ]
  if (companyA.length < 5) companyA.push(...take(pool.slice(0, 5 - companyA.length)))
  const target = new Map<string, string>()
  companyA.forEach((opp) => target.set(opp.id, demoCompanyId('A')))
  let slot = 0
  let used = 0
  for (const opp of pool) {
    while (slot < TARGET_CAPACITY.length && used >= TARGET_CAPACITY[slot]) {
      slot += 1
      used = 0
    }
    const letter = slot < TARGET_CAPACITY.length ? LETTERS[slot + 1] : LETTERS[1 + (target.size % 15)]
    target.set(opp.id, demoCompanyId(letter))
    used += 1
  }

  // Intermediaries on a spread of deals (never counted as a second target).
  const ordered = [...companyA, ...pool]
  const intermediaries = new Map<string, { companyId: string; role: string }[]>()
  const addIntermediary = (oppIndex: number, letter: string) => {
    const opp = ordered[oppIndex]
    if (!opp) return
    const list = intermediaries.get(opp.id) ?? []
    list.push({ companyId: demoCompanyId(letter), role: INTERMEDIARY_ROLE[letter] })
    intermediaries.set(opp.id, list)
  }
  ;[0, 9, 21, 33].forEach((i) => addIntermediary(i, 'R'))
  ;[2, 14, 27].forEach((i) => addIntermediary(i, 'S'))
  ;[6, 38].forEach((i) => addIntermediary(i, 'Q'))
  ;[12, 44].forEach((i) => addIntermediary(i, 'T'))

  // ——— attention mix ———
  const liveOrdered = ordered.filter(isLive)
  // Intentional gaps so every warning style stays demonstrable: two deals with no lead, three with no next action.
  const noLead = new Set(liveOrdered.filter((_, i) => i === 7 || i === 16).map((o) => o.id))
  const noNextAction = new Set([companyA.find((o, i) => i === 2 && isLive(o))?.id, ...liveOrdered.filter((_, i) => i === 11 || i === 19).map((o) => o.id)].filter(Boolean) as string[])

  const companyName = (id: string) => companies.find((c) => c.id === id)?.name ?? ''
  const opportunities: Opportunity[] = ordered.map((opp, i) => {
    const targetId = target.get(opp.id)!
    const lead = noLead.has(opp.id) ? null : leadAt(i)
    const additional = lead && leads.length > 1 && i % 5 === 1 ? [leads[(i + 1) % leads.length].id].filter((id) => id !== lead.id) : []
    return {
      ...opp,
      entityName: companyName(targetId),
      companyLinks: [{ companyId: targetId, role: TARGET_ROLE }, ...(intermediaries.get(opp.id) ?? [])],
      dealLead: lead?.name ?? '',
      primaryLeadId: lead?.id ?? null,
      additionalLeadIds: additional,
      // Tasks drive the next action; nothing manual is left behind.
      nextAction: null,
      nextActionDate: null,
      nextActionManual: null,
      nextActionDateManual: null,
      nextActionTaskId: null,
      priorityManual: opp.priority,
      needsAttention: false,
      attentionReasons: [],
      updatedAt: stamp,
    }
  })

  // ——— contacts ———
  const contacts: ContactRecord[] = []
  let person = 0
  const dealsOf = (companyId: string) => opportunities.filter((o) => o.companyLinks?.some((l) => l.companyId === companyId))
  companies.forEach((company, ci) => {
    const isIntermediary = ci >= 16
    const count = ci === 0 ? 5 : isIntermediary ? 2 : 2 + (ci % 2)
    const deals = dealsOf(company.id)
    for (let k = 0; k < count; k += 1) {
      const first = FIRST[person % FIRST.length]
      const last = LAST[(person * 7 + 3) % LAST.length]
      const role = isIntermediary ? INTERMEDIARY_ROLES[k % INTERMEDIARY_ROLES.length] : TARGET_ROLES[k % TARGET_ROLES.length]
      const linked = deals.length ? [deals[k % deals.length].id, ...(k === 0 && deals.length > 1 ? [deals[1].id] : [])] : []
      const testContact = ci === 0 && k === 1
      contacts.push({
        id: `con-demo-${String(person + 1).padStart(3, '0')}`,
        name: testContact ? 'Jordan Ellison' : `${first} ${last}`,
        title: testContact ? 'Chief Operating Officer' : role.title,
        company: company.name,
        companyId: company.id,
        category: testContact ? 'Management' : role.category,
        email: testContact ? COMPANY_A_TEST_EMAIL : `${first.toLowerCase()}.${last.toLowerCase()}@${company.website.replace('https://www.', '')}`,
        phone: `(${AREA[ci]}) 555-${String(200 + person).padStart(4, '0')}`,
        opportunityId: linked[0] ?? null,
        opportunityIds: [...new Set(linked)],
        projectName: opportunities.find((o) => o.id === linked[0])?.projectName ?? '',
        status: company.status === 'Active' ? (k === count - 1 && ci % 5 === 4 ? 'Inactive' : 'Active') : company.status === 'Do Not Contact' ? 'Do Not Contact' : 'Inactive',
        lastContactDate: dayOffset(now, -(4 + ((person * 5) % 60))),
        lastContactOverride: null,
        notes: testContact ? 'Fictional name. This address is the authorized Outlook test mailbox for email/meeting association testing.' : 'Fictional demo contact.',
        deletedAt: null,
        deletedBy: null,
      })
      person += 1
    }
  })

  // ——— tasks ———
  const tasks: TaskRecord[] = []
  let n = 0
  const ownerFor = (opp: Opportunity | null, i: number) => {
    const lead = (opp?.primaryLeadId && leads.find((l) => l.id === opp.primaryLeadId)) || leadAt(i)
    return { owner: lead?.name ?? '', ownerId: lead?.id ?? null }
  }
  const push = (task: Omit<TaskRecord, 'id' | 'notes' | 'createdAt' | 'updatedAt' | 'initialDueDate' | 'dueDateHistory' | 'deletedAt'> & { createdDays: number }) => {
    n += 1
    const { createdDays, ...rest } = task
    const createdAt = isoOffset(now, createdDays)
    tasks.push({
      ...rest,
      id: `task-demo-${String(n).padStart(3, '0')}`,
      notes: 'Fictional demo task.',
      initialDueDate: rest.dueDate,
      dueDateHistory: [],
      deletedAt: null,
      createdAt,
      updatedAt: rest.completedAt ?? createdAt,
    })
  }
  let due = 0
  opportunities.forEach((opp, i) => {
    const owner = ownerFor(opp, i)
    const companyId = target.get(opp.id)!
    const base = { companyId, opportunityId: opp.id, projectName: opp.projectName, ...owner, archivedAt: null }
    if (isLive(opp) && !noNextAction.has(opp.id)) {
      const opens = companyId === demoCompanyId('A') ? 2 : i % 3 === 0 ? 2 : 1
      for (let k = 0; k < opens; k += 1) {
        const days = DUE_PATTERN[due % DUE_PATTERN.length]
        due += 1
        push({ ...base, priority: (['A', 'B', 'C'] as const)[(i + k) % 3], action: OPEN_ACTIONS[(i * 2 + k) % OPEN_ACTIONS.length], dueDate: dayOffset(now, days), status: k === 0 && i % 4 === 1 ? 'In Progress' : 'Open', completedAt: null, createdDays: Math.min(days, 0) - 12 - k })
      }
    }
    // History: completed work on about half the deals.
    if (i % 2 === 0 || companyId === demoCompanyId('A')) {
      const doneDays = -(15 + (i % 20))
      push({ ...base, priority: 'B', action: DONE_ACTIONS[i % DONE_ACTIONS.length], dueDate: dayOffset(now, doneDays), status: 'Done', completedAt: isoOffset(now, doneDays + 1, 17), createdDays: doneDays - 10 })
    }
  })
  // Company A: company-only work (no project) plus an archived item, so every Tasks section has rows.
  const aOwner = ownerFor(null, 0)
  const aBase = { companyId: demoCompanyId('A'), opportunityId: null, projectName: '', ...aOwner }
  push({ ...aBase, priority: 'A', action: 'Quarterly relationship review with Company A leadership', dueDate: dayOffset(now, 4), status: 'Open', completedAt: null, archivedAt: null, createdDays: -10 })
  push({ ...aBase, priority: 'C', action: 'Update Company A org chart and key contacts', dueDate: dayOffset(now, 19), status: 'Open', completedAt: null, archivedAt: null, createdDays: -6 })
  push({ ...aBase, priority: 'B', action: 'Send holiday note to Company A management', dueDate: dayOffset(now, -30), status: 'Done', completedAt: isoOffset(now, -31, 16), archivedAt: isoOffset(now, -24, 16), createdDays: -40 })
  // One company-only task elsewhere, so company-only tasks show up outside Company A too.
  push({ companyId: demoCompanyId('R'), opportunityId: null, projectName: '', ...ownerFor(null, 1), priority: 'B', action: 'Annual coverage review with Company R bankers', dueDate: dayOffset(now, 9), status: 'Open', completedAt: null, archivedAt: null, createdDays: -5 })

  const removeTaskSet = new Set(removeTasks)
  const newTaskIds = new Set(tasks.map((t) => t.id))
  const newContactIds = new Set(contacts.map((c) => c.id))
  return {
    upsert: { companies, opportunities, contacts, tasks },
    remove: {
      companies: removeCompanies,
      opportunities: removedOpps,
      contacts: removeContacts.filter((id) => !newContactIds.has(id)),
      tasks: [...removeTaskSet].filter((id) => !newTaskIds.has(id)),
      engagements: removeEngagements,
      followUps: removeFollowUps,
      documents: removeDocs,
    },
    kept: {
      opportunities: keptOpps.length,
      companies: input.companies.filter((c) => !isDemoCompany(c)).length,
      contacts: keptContacts.length,
      tasks: keptTasks.length,
      engagements: input.engagements.length - removeEngagements.length,
      documents: keptDocs.length,
    },
    warnings,
  }
}
