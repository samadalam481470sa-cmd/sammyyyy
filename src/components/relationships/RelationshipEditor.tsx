import { forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState, type ReactNode } from 'react'
import { contactProjectIds } from '@/lib/contactProjects'
import { CONTACT_STATUSES, type ContactRecord } from '@/data/mockModules'
import { useData } from '@/data/DataContext'
import { useAuth } from '@/auth/AuthContext'
import type { ResourceApi } from '@/hooks/useResource'
import { dealIdFromOpportunity } from '@/lib/dealId'
import { appendDemoChange } from '@/lib/demoStore'
import { saveButtonLabel } from '@/lib/persistenceMode'
import { ConfirmDialog } from '@/components/shared/ConfirmDialog'
import { useEditorGuard, type OpportunityEditorHandle } from '@/components/shared/EditorGuardContext'
import { MultiSearchSelect } from '@/components/shared/MultiSearchSelect'
import { SearchSelect } from '@/components/shared/SearchSelect'
import { UnsavedChangesDialog } from '@/components/shared/UnsavedChangesDialog'
import { DrawerHeader, InitialsAvatar, ModalHeader } from '@/components/shared/Overlay'
import { useCompanies, useEngagements } from '@/hooks/useCompanyData'
import { derivedLastContactDate, lastContactDisplay, opportunityHasCompany } from '@/lib/companies'
import { formatDate } from '@/utils/dashboard'

/** Soft status chips: pale green Active, neutral gray Inactive, muted pale red Do Not Contact. */
export const RELATIONSHIP_STATUS_CHIP: Record<string, string> = {
  Active: 'bg-[#e6f4ec] text-[#1f6b4a]',
  Inactive: 'bg-[#eef0f3] text-[#5a6577]',
  'Do Not Contact': 'bg-[#fbe9e7] text-[#a8321f]',
}

export { contactProjectIds }

export function blankContact(): ContactRecord {
  return {
    id: '',
    name: '',
    title: '',
    company: '',
    category: '',
    email: '',
    phone: '',
    opportunityId: null,
    opportunityIds: [],
    projectName: '',
    status: 'Active',
    lastContactDate: null,
    notes: '',
  }
}

type Draft = {
  name: string
  company: string
  companyId: string | null
  title: string
  email: string
  phone: string
  category: string
  projectIds: string[]
  status: string
  lastContactOverride: string
  notes: string
}

function toDraft(contact: ContactRecord | null, seedProjectIds: string[] = [], seedCompanyId: string | null = null): Draft {
  const row = contact ?? blankContact()
  return {
    name: row.name ?? '',
    company: row.company ?? '',
    companyId: contact ? (row.companyId ?? null) : seedCompanyId,
    title: row.title ?? '',
    email: row.email ?? '',
    phone: row.phone ?? '',
    category: row.category ?? '',
    projectIds: contact ? contactProjectIds(row) : seedProjectIds,
    status: row.status || 'Active',
    lastContactOverride: (row.lastContactOverride ?? '').slice(0, 10),
    notes: row.notes ?? '',
  }
}

/** Compare what the user would actually save, so reverting an edit clears the unsaved state. */
function sameDraft(a: Draft, b: Draft): boolean {
  const norm = (d: Draft) =>
    JSON.stringify({ ...d, name: d.name.trim(), company: d.company.trim(), title: d.title.trim(), email: d.email.trim(), phone: d.phone.trim(), category: d.category.trim(), projectIds: [...d.projectIds].sort() })
  return norm(a) === norm(b)
}

interface RelationshipEditorProps {
  api: ResourceApi<ContactRecord>
  /** Existing relationship to edit, or null to create a new one. */
  contact: ContactRecord | null
  /** Projects pre-selected when creating (e.g. from an opportunity profile). */
  seedProjectIds?: string[]
  /** Company Profile context: the company is set and cannot be changed here. */
  lockCompanyId?: string
  /** Company pre-selected when creating (e.g. the deal's target company), still changeable. */
  seedCompanyId?: string | null
  onClose: () => void
  onSaved?: (contact: ContactRecord) => void
  onDeleted?: () => void
  footerExtra?: ReactNode
}

const label = 'block text-[11px] font-semibold tracking-[0.06em] text-ink-muted uppercase'
const input = 'mt-1.5 h-10 w-full rounded-lg border border-border px-3 text-sm font-normal text-ink normal-case outline-none focus:border-accent focus:ring-2 focus:ring-accent/20'

export const RelationshipEditor = forwardRef<OpportunityEditorHandle, RelationshipEditorProps>(function RelationshipEditor(
  { api, contact, seedProjectIds, lockCompanyId, seedCompanyId, onClose, onSaved, onDeleted, footerExtra },
  ref,
) {
  const { opportunities, confirmSaved, logCompanyActivity } = useData()
  const { user } = useAuth()
  const [confirmPurge, setConfirmPurge] = useState(false)
  const companiesApi = useCompanies()
  const engagementsApi = useEngagements()
  const guard = useEditorGuard()
  const creating = contact == null
  // The record as loaded is the saved baseline, so opening a row is never "unsaved" (fix for first-click warning).
  const [baseline, setBaseline] = useState<Draft>(() => toDraft(contact, seedProjectIds, lockCompanyId ?? seedCompanyId ?? null))
  const [draft, setDraft] = useState<Draft>(() => toDraft(contact, seedProjectIds, lockCompanyId ?? seedCompanyId ?? null))
  const [categoryQuery, setCategoryQuery] = useState(() => contact?.category ?? '')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [pendingLeave, setPendingLeave] = useState<(() => void) | null>(null)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [replacementId, setReplacementId] = useState('')
  const savingRef = useRef(false)

  useEffect(() => {
    const next = toDraft(contact, seedProjectIds, lockCompanyId ?? seedCompanyId ?? null)
    setBaseline(next)
    setDraft(next)
    setCategoryQuery(contact?.category ?? '')
    setError(null)
    setMessage(null)
    setPendingLeave(null)
    // Only reset when a different record is opened, never on unrelated re-renders.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [contact?.id])

  const dirty = !sameDraft(draft, baseline)
  const [showErrors, setShowErrors] = useState(false)
  const problems = {
    name: draft.name.trim() ? null : 'Enter a name.',
    // Older contacts without a company keep their project links until someone chooses a company.
    projects: draft.companyId && draft.projectIds.some((id) => !opportunityHasCompany(opportunities.find((opp) => opp.id === id), draft.companyId!))
      ? 'Each linked project must belong to the contact’s company.'
      : null,
  }
  const valid = !problems.name && !problems.projects
  const canSave = dirty && !saving
  const dirtyRef = useRef(dirty)
  dirtyRef.current = dirty

  const requestLeave = useCallback((next: () => void) => {
    if (savingRef.current) return
    if (!dirtyRef.current) {
      next()
      return
    }
    setPendingLeave(() => next)
  }, [])

  useImperativeHandle(ref, () => ({ isDirty: () => dirtyRef.current, requestLeave }), [requestLeave])
  useEffect(() => {
    guard?.register({ isDirty: () => dirtyRef.current, requestLeave })
    return () => guard?.register(null)
  }, [guard, requestLeave])

  const categories = useMemo(() => {
    const names = new Set(api.items.map((item) => item.category.trim()).filter(Boolean))
    return [...names].sort((a, b) => a.localeCompare(b))
  }, [api.items])
  const filteredCategories = categories.filter((category) => category.toLowerCase().includes(categoryQuery.trim().toLowerCase()))

  const companyOptions = useMemo(
    () => [...companiesApi.items].sort((a, b) => a.name.localeCompare(b.name)).map((company) => ({ id: company.id, label: company.name, detail: company.organizationType || undefined })),
    [companiesApi.items],
  )
  const companyName = (id: string | null) => companiesApi.items.find((row) => row.id === id)?.name ?? ''
  // Only the company's own projects can be linked; a project from a different company is never offered.
  const projectOptions = useMemo(
    () =>
      opportunities
        // Links already on the record stay readable; new choices come from the company's projects only.
        .filter((opp) => (draft.companyId && opportunityHasCompany(opp, draft.companyId)) || draft.projectIds.includes(opp.id))
        .map((opp) => ({ id: opp.id, label: opp.projectName, detail: `${dealIdFromOpportunity(opp)} · ${opp.entityName}` })),
    [opportunities, draft.companyId, draft.projectIds],
  )
  const derivedContact = useMemo(
    () => (contact ? derivedLastContactDate({ id: contact.id, email: draft.email }, engagementsApi.items) : null),
    [contact, draft.email, engagementsApi.items],
  )
  const lastContact = lastContactDisplay({ lastContactOverride: draft.lastContactOverride || null, lastContactDate: contact?.lastContactDate ?? null }, derivedContact)

  const persist = async (): Promise<boolean> => {
    if (savingRef.current) return false
    if (!valid) {
      setShowErrors(true)
      setError(null)
      return false
    }
    const ids = draft.projectIds.filter((id) => opportunities.some((opp) => opp.id === id))
    const primary = ids[0] ?? null
    const primaryOpp = opportunities.find((opp) => opp.id === primary)
    const payload: Partial<ContactRecord> = {
      name: draft.name.trim(),
      company: draft.companyId ? companyName(draft.companyId) || draft.company.trim() : draft.company.trim(),
      companyId: draft.companyId,
      title: draft.title.trim(),
      email: draft.email.trim(),
      phone: draft.phone.trim(),
      category: draft.category.trim(),
      opportunityId: primary,
      opportunityIds: ids,
      projectName: primaryOpp?.projectName ?? '',
      status: draft.status,
      lastContactDate: derivedContact ?? contact?.lastContactDate ?? null,
      lastContactOverride: draft.lastContactOverride || null,
      notes: draft.notes,
    }
    if (creating) {
      const email = payload.email?.toLowerCase() ?? ''
      const duplicate = email && api.items.some((item) => item.name.trim().toLowerCase() === payload.name!.toLowerCase() && item.email.trim().toLowerCase() === email)
      if (duplicate) {
        setError('A contact with that name and email already exists.')
        return false
      }
    }
    savingRef.current = true
    setSaving(true)
    setError(null)
    // The list as it was, so a save the server never received is taken back on screen.
    const before = api.items
    try {
      const result = creating ? await api.create({ ...blankContact(), ...payload }) : await api.save(contact!.id, payload)
      // "Saved" appears only after the server has answered.
      await confirmSaved({ resource: 'contacts', items: before })
      if (payload.companyId) {
        logCompanyActivity({ message: `${creating ? 'Added' : 'Updated'} contact ${payload.name}`, companyId: payload.companyId, companyName: companyName(payload.companyId), targetType: 'contact', targetId: result.id, type: creating ? 'create' : 'update' })
      }
      const snap = toDraft(result)
      setBaseline(snap)
      setDraft(snap)
      dirtyRef.current = false
      setMessage('Saved')
      onSaved?.(result)
      return true
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Save failed')
      return false
    } finally {
      savingRef.current = false
      setSaving(false)
    }
  }

  const orphaned = (row: ContactRecord) =>
    contactProjectIds(row).filter((id) => !api.items.some((other) => other.id !== row.id && !other.deletedAt && contactProjectIds(other).includes(id)))

  const remove = async () => {
    if (!contact) return
    const current = api.items.find((item) => item.id === contact.id) ?? contact
    const orphans = orphaned(current)
    if (orphans.length && !replacementId) {
      setError('Choose another contact to cover the projects that would be left without one.')
      return
    }
    if (orphans.length && replacementId) {
      const replacement = api.items.find((item) => item.id === replacementId)
      if (replacement) {
        const ids = [...new Set([...contactProjectIds(replacement), ...orphans])]
        await api.save(replacement.id, { opportunityIds: ids, opportunityId: ids[0] ?? replacement.opportunityId })
      }
    }
    // Soft delete: the person moves to Contacts > Deleted and can be restored with every link intact.
    await api.save(current.id, { deletedAt: new Date().toISOString(), deletedBy: user?.name ?? 'Newport user' })
    appendDemoChange({
      resourceType: 'contacts',
      resourceId: current.id,
      changeType: 'delete',
      changedFields: ['id'],
      actorName: 'Newport user',
      createdAt: new Date().toISOString(),
    })
    setConfirmDelete(false)
    setReplacementId('')
    dirtyRef.current = false
    onDeleted?.()
  }

  const restore = async () => {
    if (!contact) return
    try {
      await api.save(contact.id, { deletedAt: null, deletedBy: null })
      setMessage('Contact restored.')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Restore failed')
    }
  }

  const purge = async () => {
    if (!contact) return
    setConfirmPurge(false)
    try {
      await api.remove(contact.id)
      dirtyRef.current = false
      onDeleted?.()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Delete failed')
    }
  }

  const set = <K extends keyof Draft>(key: K, value: Draft[K]) => {
    setDraft((prev) => ({ ...prev, [key]: value }))
    setError(null)
    setMessage(null)
  }

  return (
    <div className="flex h-full min-h-0 flex-col" data-testid="relationship-editor">
      {creating ? (
        <ModalHeader eyebrow="Unsaved draft" title="New Contact" subtitle="Nothing is created until you save." onClose={() => requestLeave(onClose)} closeLabel="Close contact editor" />
      ) : (
        <DrawerHeader
          eyebrow="Contact"
          title={draft.name.trim() || 'Contact'}
          subtitle={[draft.title, draft.company].filter(Boolean).join(' · ') || undefined}
          onClose={() => requestLeave(onClose)}
          closeLabel="Close contact editor"
        >
          <div className="flex items-center gap-2">
            <InitialsAvatar name={draft.name} tone="light" size="md" />
            <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${RELATIONSHIP_STATUS_CHIP[draft.status] ?? RELATIONSHIP_STATUS_CHIP.Inactive}`} data-testid="relationship-header-status">
              {draft.status}
            </span>
          </div>
        </DrawerHeader>
      )}

      <div className="custom-scroll min-h-0 flex-1 space-y-3 overflow-y-auto px-5 py-4">
        <label className={label}>
          Name{creating ? ' *' : ''}
          <input data-testid="relationship-name" value={draft.name} onChange={(e) => set('name', e.target.value)} className={input} />
          {showErrors && problems.name && <span className="mt-1 block text-xs font-medium tracking-normal text-attention normal-case" data-testid="relationship-name-error">{problems.name}</span>}
        </label>
        <div data-testid="relationship-company">
          <span className={label}>Company</span>
          {lockCompanyId ? (
            <p className={`${input} flex items-center bg-canvas text-ink-muted`}>{companyName(lockCompanyId) || 'This company'}</p>
          ) : (
            <div className="mt-1.5">
              <SearchSelect
                value={draft.companyId}
                options={companyOptions}
                onChange={(id) => {
                  // Projects of the previous company cannot stay linked.
                  setDraft((prev) => ({ ...prev, companyId: id, company: companyName(id) || prev.company, projectIds: id ? prev.projectIds.filter((pid) => opportunityHasCompany(opportunities.find((opp) => opp.id === pid), id)) : [] }))
                  setError(null)
                  setMessage(null)
                }}
                placeholder="Search companies"
                emptyText="No matching companies. Add it under Relationships."
              />
            </div>
          )}
          {!draft.companyId && draft.company.trim() && <p className="mt-1 text-[11px] text-ink-muted">Saved company text: “{draft.company}”. Choose the matching company to link projects.</p>}
        </div>
        <label className={label}>
          Title
          <input value={draft.title} onChange={(e) => set('title', e.target.value)} className={input} />
        </label>
        <div>
          <span className={label}>Linked Projects{creating ? ' *' : ''}</span>
          <MultiSearchSelect
            testId="relationship-projects"
            values={draft.projectIds}
            options={projectOptions}
            onChange={(ids) => set('projectIds', ids)}
            placeholder={draft.companyId ? 'Search this company’s projects' : 'Choose a company first'}
            emptyText={draft.companyId ? 'This company has no linked projects' : 'Choose a company first'}
          />
          {(showErrors || dirty) && problems.projects && <p className="mt-1 text-xs font-medium text-attention" data-testid="relationship-projects-error">{problems.projects}</p>}
          <p className="mt-1 text-[11px] text-ink-muted">Only projects linked to the contact’s company are offered. A contact can have no project.</p>
        </div>
        <label className={label}>
          Email
          <input type="email" value={draft.email} onChange={(e) => set('email', e.target.value)} className={input} />
        </label>
        <label className={label}>
          Phone
          <input value={draft.phone} onChange={(e) => set('phone', e.target.value)} className={input} />
        </label>
        <label className={label}>
          Category
          <input
            value={categoryQuery}
            onChange={(e) => {
              setCategoryQuery(e.target.value)
              set('category', e.target.value.trim())
            }}
            className={input}
            placeholder="Type to filter or add"
          />
        </label>
        <div className="flex flex-wrap gap-1">
          {(filteredCategories.length ? filteredCategories : categoryQuery.trim() ? [categoryQuery.trim()] : categories).slice(0, 8).map((category) => (
            <button
              key={category}
              type="button"
              className="rounded-full border border-border px-2 py-1 text-[11px]"
              onClick={() => {
                set('category', category)
                setCategoryQuery(category)
              }}
            >
              {category}
            </button>
          ))}
        </div>
        <label className={label}>
          Status
          <select value={draft.status} onChange={(e) => set('status', e.target.value)} className={input}>
            {CONTACT_STATUSES.map((option) => (
              <option key={option}>{option}</option>
            ))}
          </select>
        </label>
        <div data-testid="relationship-last-contact">
          <span className={label}>Last Contact Date</span>
          <p className="mt-1 text-sm text-ink">
            {lastContact.date ? formatDate(lastContact.date) : '—'}{' '}
            <span className="text-xs text-ink-muted">
              {lastContact.source === 'manual' ? '(manual override)' : lastContact.source === 'derived' ? '(from latest engagement or saved email)' : lastContact.source === 'legacy' ? '(entered earlier)' : ''}
            </span>
          </p>
          <div className="mt-1 flex items-center gap-2">
            <input type="date" value={draft.lastContactOverride} onChange={(e) => set('lastContactOverride', e.target.value)} className={`${input} mt-0`} aria-label="Manual Last Contact Date" />
            {draft.lastContactOverride && (
              <button type="button" className="h-10 shrink-0 rounded-lg border border-border px-3 text-xs font-semibold text-ink-muted hover:bg-canvas" onClick={() => set('lastContactOverride', '')}>
                Clear override
              </button>
            )}
          </div>
          <p className="mt-1 text-[11px] text-ink-muted">Leave blank to use the date of the latest logged engagement or saved email. A manual date is kept until you clear it.</p>
        </div>
        <label className={label}>
          Notes
          <textarea value={draft.notes} onChange={(e) => set('notes', e.target.value)} className={`${input} h-auto min-h-20 py-2`} />
        </label>
      </div>

      <div className="shrink-0 space-y-2 border-t border-border bg-surface px-5 py-3">
        {error && <p className="text-xs text-attention">{error}</p>}
        {message && !dirty && <p className="text-xs text-success">{message}</p>}
        {dirty && !valid && !showErrors && <p className="text-xs text-ink-muted">{problems.projects ?? 'Add a name to save this contact.'}</p>}
        <button
          type="button"
          data-testid="relationship-save"
          disabled={!canSave}
          onClick={() => void persist()}
          className={`h-10 w-full rounded-lg text-sm font-semibold disabled:cursor-not-allowed ${canSave ? 'bg-navy-900 text-white hover:bg-navy-800' : 'border border-border bg-white text-ink-muted'}`}
        >
          {saveButtonLabel(saving)}
        </button>
        {contact?.deletedAt && (
          <div className="space-y-2 rounded-lg border border-border bg-canvas px-3 py-2" data-testid="relationship-deleted">
            <p className="text-xs text-ink-muted">
              Deleted {formatDate(contact.deletedAt)}{contact.deletedBy ? ` by ${contact.deletedBy}` : ''}. It is hidden from every list until restored.
            </p>
            <button type="button" disabled={saving} onClick={() => void restore()} className="h-9 w-full rounded-lg bg-navy-900 text-sm font-semibold text-white hover:bg-navy-800 disabled:opacity-60" data-testid="relationship-restore">
              Restore Contact
            </button>
            <button type="button" disabled={saving} onClick={() => setConfirmPurge(true)} className="h-9 w-full rounded-lg border border-[var(--color-danger)] bg-[var(--color-danger-bg)] text-sm font-semibold text-[var(--color-danger)] disabled:opacity-60" data-testid="relationship-purge">
              Delete Permanently
            </button>
          </div>
        )}
        {!creating && !contact?.deletedAt && (
          <button
            type="button"
            data-testid="relationship-delete"
            disabled={saving}
            onClick={() => setConfirmDelete(true)}
            className="h-10 w-full rounded-lg border border-[var(--color-danger)] bg-[var(--color-danger-bg)] text-sm font-semibold text-[var(--color-danger)] disabled:opacity-60"
          >
            Delete Contact
          </button>
        )}
        {footerExtra}
      </div>

      <UnsavedChangesDialog
        open={pendingLeave != null}
        saving={saving}
        error={error}
        recordLabel="contact"
        onSave={() =>
          void persist().then((ok) => {
            if (!ok) return
            const next = pendingLeave
            setPendingLeave(null)
            next?.()
          })
        }
        onDiscard={() => {
          const next = pendingLeave
          setPendingLeave(null)
          dirtyRef.current = false
          next?.()
        }}
        onCancel={() => setPendingLeave(null)}
      />
      <ConfirmDialog
        open={confirmDelete}
        title="Delete Contact?"
        message="The person moves to Contacts › Deleted, where it can be restored. Opportunities and companies stay. If a project would have no contact, choose a replacement first."
        confirmLabel="Delete Contact"
        onCancel={() => setConfirmDelete(false)}
        onConfirm={() => void remove()}
      />
      <ConfirmDialog
        open={confirmPurge}
        title="Delete Contact Permanently?"
        message="This removes the person for good and cannot be undone."
        confirmLabel="Delete Permanently"
        onCancel={() => setConfirmPurge(false)}
        onConfirm={() => void purge()}
      />
      {confirmDelete && contact && orphaned(contact).length > 0 && (
        <div className="fixed bottom-6 left-1/2 z-[90] w-80 -translate-x-1/2 rounded-xl border border-border bg-surface p-3 shadow-(--shadow-elevated)">
          <p className="text-xs text-ink-muted">Replacement contact for projects that would have none</p>
          <SearchSelect
            value={replacementId}
            placeholder="Replacement contact"
            options={api.items.filter((item) => item.id !== contact.id && !item.deletedAt).map((item) => ({ id: item.id, label: item.name }))}
            onChange={(id) => setReplacementId(id ?? '')}
          />
        </div>
      )}
    </div>
  )
})
