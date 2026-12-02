import type { CompanyRecord } from '@/types/companies'

export function CompanyEngagementTab({ company }: { company: CompanyRecord }) {
  return <section className="rounded-xl border border-border bg-surface p-6 text-sm text-ink-muted" data-testid="company-engagement">{company.name}</section>
}
