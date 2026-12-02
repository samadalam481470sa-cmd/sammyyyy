import { Plus, X } from 'lucide-react'
import { SearchSelect } from '@/components/shared/SearchSelect'
import { useCompanies } from '@/hooks/useCompanyData'
import { COMPANY_ROLES, type CompanyLink } from '@/types/companies'

/**
 * Companies linked to one deal, each with a role (target, introducing broker, bank…).
 * A company appears at most once; removing a link never deletes the company.
 */
export function CompanyLinksField({ value, onChange }: { value: CompanyLink[]; onChange: (next: CompanyLink[]) => void }) {
  const companies = useCompanies()
  const used = new Set(value.map((link) => link.companyId))
  const options = (current: string) =>
    [...companies.items]
      .filter((company) => company.id === current || !used.has(company.id))
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((company) => ({ id: company.id, label: company.name, detail: company.organizationType || undefined }))
  const update = (index: number, patch: Partial<CompanyLink>) => onChange(value.map((link, i) => (i === index ? { ...link, ...patch } : link)))
  const roles = (current: string) => (current && !(COMPANY_ROLES as readonly string[]).includes(current) ? [...COMPANY_ROLES, current] : [...COMPANY_ROLES])
  return (
    <div data-testid="company-links-field">
      <span className="text-[11px] font-semibold tracking-[0.06em] text-ink-muted uppercase">Linked Companies</span>
      <div className="mt-1.5 space-y-2">
        {value.map((link, index) => (
          <div key={`${link.companyId}-${index}`} className="grid grid-cols-[minmax(0,1fr)_170px_auto] items-center gap-2">
            <SearchSelect value={link.companyId || null} options={options(link.companyId)} onChange={(id) => update(index, { companyId: id ?? '' })} placeholder="Search companies" emptyText="No matching companies" />
            <select className="h-10 rounded-lg border border-border bg-surface px-2 text-sm" value={link.role} onChange={(e) => update(index, { role: e.target.value })} aria-label="Role on this deal">
              {roles(link.role).map((role) => (
                <option key={role}>{role}</option>
              ))}
            </select>
            <button type="button" className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-ink-muted hover:bg-canvas hover:text-ink" onClick={() => onChange(value.filter((_, i) => i !== index))} aria-label="Remove company link">
              <X className="h-4 w-4" />
            </button>
          </div>
        ))}
        <button
          type="button"
          className="inline-flex items-center gap-1 text-xs font-semibold text-accent hover:underline"
          onClick={() => onChange([...value, { companyId: '', role: value.length ? 'Introducing Broker' : 'Acquisition Target' }])}
          data-testid="add-company-link"
        >
          <Plus className="h-3.5 w-3.5" /> Link a company
        </button>
        {!companies.items.length && <p className="text-[11px] text-ink-muted">No companies yet. Add them under Relationships.</p>}
      </div>
    </div>
  )
}
