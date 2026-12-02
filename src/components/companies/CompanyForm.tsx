import { SearchSelect } from '@/components/shared/SearchSelect'
import { MultiSearchSelect } from '@/components/shared/MultiSearchSelect'
import { useDealLeads } from '@/hooks/useDealLeads'
import { ORGANIZATION_TYPES, RELATIONSHIP_CLASSIFICATIONS, RELATIONSHIP_STATUSES, type CompanyRecord } from '@/types/companies'

export const fieldLabel = 'text-[11px] font-semibold tracking-[0.06em] text-ink-muted uppercase'
export const fieldInput = 'mt-1 h-9 w-full rounded-lg border border-border bg-surface px-2.5 text-sm text-ink outline-none focus:border-accent focus:ring-2 focus:ring-accent/20'

/** A date input value (YYYY-MM-DD) stored at local noon, so it never moves a day across time zones. */
export const dateToNoonIso = (ymd: string) => (ymd ? new Date(`${ymd}T12:00:00`).toISOString() : '')
export const isoToDateInput = (iso: string | null | undefined) => {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export function blankCompany(now = new Date()): CompanyRecord {
  const iso = now.toISOString()
  return {
    id: '',
    name: '',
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
    createdAt: dateToNoonIso(isoToDateInput(iso)),
    recordCreatedAt: iso,
    updatedAt: iso,
    endedAt: null,
  }
}

export function companyProblem(company: CompanyRecord): string | null {
  if (!company.name.trim()) return 'Company Name is required.'
  return null
}

/** Options that keep a value already on the record, even when it is no longer on the built-in list. */
const withCurrent = (list: readonly string[], current: string) => (current && !list.includes(current) ? [...list, current] : [...list])

export function CompanyForm({ value, onChange, showErrors }: { value: CompanyRecord; onChange: (next: CompanyRecord) => void; showErrors?: boolean }) {
  const { leads } = useDealLeads()
  const set = <K extends keyof CompanyRecord>(key: K, next: CompanyRecord[K]) => onChange({ ...value, [key]: next })
  const ownerOptions = leads
    .filter((lead) => lead.status === 'Active' || lead.id === value.primaryOwnerId || value.additionalOwnerIds.includes(lead.id))
    .map((lead) => ({ id: lead.id, label: lead.name, detail: lead.status === 'Inactive' ? 'Inactive — historical assignment' : lead.jobTitle || undefined }))
    .sort((a, b) => a.label.localeCompare(b.label))
  const nameMissing = showErrors && !value.name.trim()
  const select = (key: 'organizationType' | 'classification' | 'status', list: readonly string[], label: string) => (
    <label className="block">
      <span className={fieldLabel}>{label}</span>
      <select className={fieldInput} value={value[key]} onChange={(e) => set(key, e.target.value)} data-testid={`company-${key}`}>
        {withCurrent(list, value[key]).map((option) => (
          <option key={option}>{option}</option>
        ))}
      </select>
    </label>
  )
  const text = (key: 'email' | 'phone' | 'website' | 'address' | 'introducedBy', label: string, placeholder = '') => (
    <label className="block">
      <span className={fieldLabel}>{label}</span>
      <input className={fieldInput} value={value[key]} placeholder={placeholder} onChange={(e) => set(key, e.target.value)} data-testid={`company-${key}`} />
    </label>
  )
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2" data-testid="company-form">
      <label className="block sm:col-span-2">
        <span className={fieldLabel}>Company Name *</span>
        <input
          className={`${fieldInput} ${nameMissing ? 'border-[var(--color-danger)]' : ''}`}
          value={value.name}
          onChange={(e) => set('name', e.target.value)}
          aria-invalid={nameMissing || undefined}
          data-testid="company-name"
        />
        {nameMissing && <span className="mt-1 block text-xs text-[var(--color-danger)]">Company Name is required.</span>}
      </label>
      {select('organizationType', ORGANIZATION_TYPES, 'Organization Type')}
      {select('classification', RELATIONSHIP_CLASSIFICATIONS, 'Relationship Classification')}
      {select('status', RELATIONSHIP_STATUSES, 'Relationship Status')}
      <div className="min-w-0">
        <span className={fieldLabel}>Primary Relationship Owner</span>
        <div className="mt-1">
          <SearchSelect
            value={value.primaryOwnerId}
            options={ownerOptions}
            onChange={(id) => onChange({ ...value, primaryOwnerId: id, additionalOwnerIds: value.additionalOwnerIds.filter((x) => x !== id) })}
            placeholder="Search deal leads"
            emptyText="No matching deal leads"
          />
        </div>
      </div>
      <div className="min-w-0 sm:col-span-2">
        <span className={fieldLabel}>Additional Relationship Owners</span>
        <div className="mt-1">
          <MultiSearchSelect
            values={value.additionalOwnerIds}
            options={ownerOptions.filter((row) => row.id !== value.primaryOwnerId)}
            onChange={(ids) => set('additionalOwnerIds', ids)}
            placeholder="Add an owner"
            emptyText="No other active deal leads"
            testId="company-additional-owners"
          />
        </div>
      </div>
      {text('email', 'Company Email', 'info@company.com')}
      {text('phone', 'Phone')}
      {text('website', 'Website', 'https://')}
      {text('address', 'Address / Geography')}
      <div className="sm:col-span-2">{text('introducedBy', 'Introduced By / Referral Source / Network Connections')}</div>
      <label className="block sm:col-span-2">
        <span className={fieldLabel}>Strategic Notes</span>
        <textarea className={`${fieldInput} h-auto min-h-24 py-2`} value={value.strategicNotes} onChange={(e) => set('strategicNotes', e.target.value)} data-testid="company-notes" />
      </label>
      <label className="block">
        <span className={fieldLabel}>Created Date</span>
        <input type="date" className={fieldInput} value={isoToDateInput(value.createdAt)} onChange={(e) => e.target.value && set('createdAt', dateToNoonIso(e.target.value))} data-testid="company-created" />
      </label>
      <label className="block">
        <span className={fieldLabel}>Relationship Ended Date (optional)</span>
        <input type="date" className={fieldInput} value={isoToDateInput(value.endedAt)} onChange={(e) => set('endedAt', e.target.value ? dateToNoonIso(e.target.value) : null)} />
      </label>
    </div>
  )
}
