import type { CompanyRecord } from '@/types/companies'

export function CompanyDocumentsTab({ company }: { company: CompanyRecord }) {
  return <section className="rounded-xl border border-border bg-surface p-6 text-sm text-ink-muted" data-testid="company-documents">{company.name}</section>
}
