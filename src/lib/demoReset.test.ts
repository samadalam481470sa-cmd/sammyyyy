import { describe, expect, it } from 'vitest'
import type { Opportunity } from '@/types'
import type { ContactRecord, TaskRecord } from '@/data/mockModules'
import type { CompanyRecord } from '@/types/companies'
import { indexToLetterCode } from '@/lib/demoAliases'
import { COMPANY_A_TEST_EMAIL, demoCompanyId, planDemoReset, type DemoResetInput } from './demoReset'
import { companyMetrics, opportunitiesForCompany, targetCompanyId } from './companies'
import { opportunityRowState } from './opportunityOrder'

const STATUSES = ['Active', 'Active', 'Pending', 'Completed', 'Declined', 'Active', 'Inactive', 'Pending', 'Withdrew', 'Closed'] as const
const now = new Date(2026, 11, 2, 9)

function seedDeals(count: number): Opportunity[] {
  return Array.from({ length: count }, (_, i) => {
    const code = indexToLetterCode(i)
    return {
      id: `opp-${code.toLowerCase()}`,
      projectNumber: i + 1,
      projectName: `Project ${code}`,
      entityName: `Entity ${code}`,
      status: STATUSES[i % STATUSES.length],
      stage: 'NDA',
      nwp: 1_000_000 + i,
      pfEbitda: 100_000,
      netRevenue: 0,
      priority: 'B',
      nextAction: 'Old manual action',
      nextActionDate: '2026-09-01',
      companyLinks: [{ companyId: `company_old_${i}`, role: 'Acquisition Target' }],
    } as unknown as Opportunity
  })
}

function baseInput(): DemoResetInput {
  const opportunities = [...seedDeals(55), { id: 'opp_local_123', projectName: 'Real deal', entityName: 'Real Co', status: 'Active', companyLinks: [{ companyId: 'company_real', role: 'Acquisition Target' }] } as unknown as Opportunity]
  const companies = [
    ...Array.from({ length: 55 }, (_, i) => ({ id: `company_old_${i}`, name: `Entity ${indexToLetterCode(i)}` }) as CompanyRecord),
    { id: 'company_real', name: 'Real Co' } as CompanyRecord,
  ]
  const contacts = [
    { id: 'rel-seed-opp-a', name: 'Alex A', company: 'Entity A', companyId: 'company_old_0', opportunityId: 'opp-a', opportunityIds: ['opp-a'] },
    { id: 'contact_local_9', name: 'Real Person', company: 'Real Co', companyId: 'company_real', opportunityId: 'opp_local_123' },
  ] as ContactRecord[]
  const tasks = [
    { id: 'task-v2-01', opportunityId: 'opp-b', status: 'Open' },
    { id: 'task_local_1', opportunityId: 'opp_local_123', companyId: 'company_real', status: 'Open' },
  ] as TaskRecord[]
  return {
    opportunities,
    companies,
    contacts,
    tasks,
    engagements: [{ id: 'eng_1', companyId: 'company_old_3' }, { id: 'eng_real', companyId: 'company_real' }] as never,
    followUps: [],
    documents: [],
    leads: [
      { id: 'lead-mary', name: 'Mary Sbaschnig', status: 'Active' },
      { id: 'lead-dennis', name: 'Dennis DiCapua', status: 'Active' },
    ] as never,
    now,
  }
}

describe('demo reset plan', () => {
  const input = baseInput()
  const plan = planDemoReset(input)

  it('builds Company A…T and keeps 49 seeded deals', () => {
    expect(plan.upsert.companies.map((c) => c.name)).toEqual('ABCDEFGHIJKLMNOPQRST'.split('').map((l) => `Company ${l}`))
    expect(plan.upsert.opportunities).toHaveLength(49)
    expect(plan.remove.opportunities).toHaveLength(6)
    expect(plan.upsert.opportunities.every((o) => !/entity/i.test(o.entityName))).toBe(true)
  })

  it('gives Company A five target deals with a status mix', () => {
    const a = plan.upsert.opportunities.filter((o) => targetCompanyId(o) === demoCompanyId('A'))
    expect(a).toHaveLength(5)
    expect(new Set(a.map((o) => o.status)).size).toBeGreaterThanOrEqual(3)
  })

  it('every deal has exactly one target and only valid company ids; totals are not double counted', () => {
    const ids = new Set(plan.upsert.companies.map((c) => c.id))
    for (const opp of plan.upsert.opportunities) {
      expect(opp.companyLinks?.filter((l) => l.role === 'Acquisition Target')).toHaveLength(1)
      expect(opp.companyLinks?.every((l) => ids.has(l.companyId))).toBe(true)
    }
    const targetTotal = plan.upsert.companies.slice(0, 16).reduce((sum, c) => sum + companyMetrics(c.id, plan.upsert.opportunities).count, 0)
    expect(targetTotal).toBe(49)
    expect(opportunitiesForCompany(demoCompanyId('R'), plan.upsert.opportunities).length).toBeGreaterThan(1)
  })

  it('contacts are unique, include the Outlook test contact on Company A, and link inside their company', () => {
    const emails = plan.upsert.contacts.map((c) => c.email)
    expect(new Set(emails).size).toBe(emails.length)
    expect(new Set(plan.upsert.contacts.map((c) => c.name)).size).toBe(plan.upsert.contacts.length)
    expect(new Set(plan.upsert.contacts.map((c) => c.phone)).size).toBe(plan.upsert.contacts.length)
    const test = plan.upsert.contacts.find((c) => c.email === COMPANY_A_TEST_EMAIL)
    expect(test?.companyId).toBe(demoCompanyId('A'))
    for (const c of plan.upsert.contacts) {
      for (const id of c.opportunityIds ?? []) expect(plan.upsert.opportunities.find((o) => o.id === id)?.companyLinks?.some((l) => l.companyId === c.companyId)).toBe(true)
    }
  })

  it('mixes attention states using the real date', () => {
    const rows = plan.upsert.opportunities.filter((o) => o.status === 'Active' || o.status === 'Pending').map((o) => opportunityRowState(o, plan.upsert.tasks, now))
    const ranks = rows.map((r) => r.rank)
    for (const rank of [1, 2, 3, 4, 5]) expect(ranks).toContain(rank)
    expect(ranks.filter((r) => r === 3).length).toBeLessThanOrEqual(4)
    expect(plan.upsert.tasks.some((t) => t.companyId === demoCompanyId('A') && !t.opportunityId)).toBe(true)
  })

  it('removes demo records and leaves non-demo records alone', () => {
    expect(plan.remove.contacts).toContain('rel-seed-opp-a')
    expect(plan.remove.contacts).not.toContain('contact_local_9')
    expect(plan.remove.tasks).toContain('task-v2-01')
    expect(plan.remove.tasks).not.toContain('task_local_1')
    expect(plan.remove.engagements).toEqual(['eng_1'])
    expect(plan.remove.companies).not.toContain('company_real')
    expect(plan.remove.companies).toHaveLength(55)
    expect(plan.upsert.opportunities.some((o) => o.id === 'opp_local_123')).toBe(false)
  })

  it('is idempotent: running on its own result changes no ids and removes nothing new', () => {
    const after: DemoResetInput = {
      ...input,
      opportunities: [...plan.upsert.opportunities, input.opportunities[55]],
      companies: [...plan.upsert.companies, input.companies[55]],
      contacts: [...plan.upsert.contacts, input.contacts[1], { id: 'contact_later', name: 'Added later', companyId: demoCompanyId('A') } as ContactRecord],
      tasks: [...plan.upsert.tasks, input.tasks[1], { id: 'task_later', companyId: demoCompanyId('A'), opportunityId: plan.upsert.opportunities[0].id, status: 'Open' } as TaskRecord],
      engagements: [{ id: 'eng_later', companyId: demoCompanyId('A') }] as never,
    }
    const again = planDemoReset(after)
    expect(again.upsert.opportunities.map((o) => o.id)).toEqual(plan.upsert.opportunities.map((o) => o.id))
    expect(again.upsert.tasks.map((t) => t.id)).toEqual(plan.upsert.tasks.map((t) => t.id))
    expect(again.remove).toEqual({ companies: [], opportunities: [], contacts: [], tasks: [], engagements: [], followUps: [], documents: [] })
  })
})
