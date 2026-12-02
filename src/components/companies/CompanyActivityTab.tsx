import { useMemo } from 'react'
import { useData } from '@/data/DataContext'
import { formatRelativeTime } from '@/utils/dashboard'
import type { CompanyRecord } from '@/types/companies'

/** Change history for this company only (company edits, links, contacts, engagements, documents). */
export function CompanyActivityTab({ company }: { company: CompanyRecord }) {
  const { activity } = useData()
  const rows = useMemo(() => activity.filter((item) => item.companyId === company.id).sort((a, b) => b.timestamp.localeCompare(a.timestamp)), [activity, company.id])
  return (
    <section className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-border bg-surface shadow-(--shadow-card)" data-testid="company-activity">
      <div className="border-b border-border px-5 py-3">
        <h2 className="font-brand text-lg font-bold text-navy-900">Activity</h2>
        <p className="text-xs text-ink-muted">Saved changes to this company’s records. Business conversations are under Engagement.</p>
      </div>
      <ul className="custom-scroll min-h-0 flex-1 divide-y divide-border overflow-y-auto">
        {rows.map((item) => (
          <li key={item.id} className="px-5 py-2.5 text-sm">
            <p className="text-ink">
              <span className="font-semibold">{item.actor ?? 'Someone'}</span> {item.message}
            </p>
            <p className="text-xs text-ink-subtle" title={item.timestamp}>{formatRelativeTime(item.timestamp)}</p>
          </li>
        ))}
        {!rows.length && <li className="px-5 py-10 text-center text-sm text-ink-muted">No recorded changes yet.</li>}
      </ul>
    </section>
  )
}
