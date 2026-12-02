import { useMemo, useRef, useState } from 'react'
import { Plus } from 'lucide-react'
import { useData } from '@/data/DataContext'
import type { ContactRecord } from '@/data/mockModules'
import type { ResourceApi } from '@/hooks/useResource'
import { useEngagements } from '@/hooks/useCompanyData'
import { contactProjectIds } from '@/lib/contactProjects'
import { contactsForCompany, derivedLastContactDate, lastContactDisplay } from '@/lib/companies'
import { formatDate } from '@/utils/dashboard'
import type { OpportunityEditorHandle } from '@/components/shared/EditorGuardContext'
import { SideDrawer } from '@/components/shared/Overlay'
import { RelationshipEditor } from '@/components/relationships/RelationshipEditor'
import { NewRelationshipDrawer } from '@/components/relationships/NewRelationshipDrawer'
import type { CompanyRecord } from '@/types/companies'

/** Every contact of this company, including people with no linked project. */
export function CompanyContactsTab({ company, contactsApi }: { company: CompanyRecord; contactsApi: ResourceApi<ContactRecord> }) {
  const { opportunities } = useData()
  const engagements = useEngagements()
  const [openId, setOpenId] = useState<string | null>(null)
  const [creating, setCreating] = useState(false)
  const editor = useRef<OpportunityEditorHandle>(null)
  const people = useMemo(() => contactsForCompany(company.id, contactsApi.items).sort((a, b) => a.name.localeCompare(b.name)), [company.id, contactsApi.items])
  const selected = openId ? (people.find((row) => row.id === openId) ?? null) : null
  const projectNames = (contact: ContactRecord) =>
    contactProjectIds(contact)
      .map((id) => opportunities.find((opp) => opp.id === id)?.projectName)
      .filter(Boolean)
      .join(', ')
  const close = () => (editor.current ? editor.current.requestLeave(() => setOpenId(null)) : setOpenId(null))
  return (
    <section className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-border bg-surface shadow-(--shadow-card)" data-testid="company-contacts">
      <div className="flex items-center justify-between gap-3 border-b border-border px-5 py-3">
        <h2 className="font-brand text-lg font-bold text-navy-900">Contacts ({people.length})</h2>
        <button type="button" onClick={() => setCreating(true)} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-navy-900 px-3 text-sm font-semibold text-white hover:bg-navy-800" data-testid="company-new-contact">
          <Plus className="h-4 w-4" /> New Contact
        </button>
      </div>
      <div className="custom-scroll min-h-0 flex-1 overflow-auto">
        {people.length ? (
          <table className="w-full min-w-[820px] table-fixed text-left text-sm">
            <colgroup>
              <col className="w-[18%]" />
              <col className="w-[16%]" />
              <col />
              <col className="w-[22%]" />
              <col className="w-[13%]" />
              <col className="w-[110px]" />
            </colgroup>
            <thead className="sticky top-0 bg-surface text-[11px] tracking-[0.06em] text-ink-subtle uppercase shadow-[inset_0_-1px_0_var(--color-border)]">
              <tr>
                <th className="py-3 pr-2 pl-5 font-semibold">Name</th>
                <th className="px-2 py-3 font-semibold">Role / Title</th>
                <th className="px-2 py-3 font-semibold">Project(s)</th>
                <th className="px-2 py-3 font-semibold">Email</th>
                <th className="px-2 py-3 font-semibold">Phone</th>
                <th className="py-3 pr-5 pl-2 font-semibold">Last Contact</th>
              </tr>
            </thead>
            <tbody>
              {people.map((contact) => {
                const last = lastContactDisplay(contact, derivedLastContactDate(contact, engagements.items))
                const projects = projectNames(contact)
                return (
                  <tr key={contact.id} onClick={() => setOpenId(contact.id)} className="cursor-pointer border-b border-border/70 hover:bg-accent-soft/30" data-testid={`company-contact-${contact.id}`}>
                    <td className="truncate py-2.5 pr-2 pl-5 font-semibold text-navy-900" title={contact.name}>{contact.name}</td>
                    <td className="truncate px-2 py-2.5 text-ink-muted" title={contact.title}>{contact.title || '—'}</td>
                    <td className="truncate px-2 py-2.5 text-ink" title={projects}>{projects || <span className="text-ink-subtle">—</span>}</td>
                    <td className="truncate px-2 py-2.5 text-ink-muted" title={contact.email}>{contact.email || '—'}</td>
                    <td className="truncate px-2 py-2.5 text-ink-muted">{contact.phone || '—'}</td>
                    <td className="py-2.5 pr-5 pl-2 whitespace-nowrap text-ink-muted" title={last.source === 'manual' ? 'Manual override' : undefined}>
                      {last.date ? formatDate(last.date) : '—'}
                      {last.source === 'manual' && <span className="ml-1 text-[10px] text-ink-subtle">(manual)</span>}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        ) : (
          <p className="px-6 py-10 text-center text-sm text-ink-muted">No contacts at {company.name} yet.</p>
        )}
      </div>
      <SideDrawer open={Boolean(selected)} onRequestClose={close} label="Edit contact" testId="company-contact-drawer">
        {selected && <RelationshipEditor ref={editor} api={contactsApi} contact={selected} lockCompanyId={company.id} onClose={() => setOpenId(null)} onDeleted={() => setOpenId(null)} />}
      </SideDrawer>
      <NewRelationshipDrawer open={creating} api={contactsApi} lockCompanyId={company.id} onClose={() => setCreating(false)} />
    </section>
  )
}
