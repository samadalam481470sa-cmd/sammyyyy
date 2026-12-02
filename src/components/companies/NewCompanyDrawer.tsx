import { useState } from 'react'
import { CreationDrawer } from '@/components/shared/CreationDrawer'
import { ModalHeader } from '@/components/shared/Overlay'
import { UnsavedChangesDialog } from '@/components/shared/UnsavedChangesDialog'
import { useData } from '@/data/DataContext'
import { newRecordId, useCompanies } from '@/hooks/useCompanyData'
import { normName } from '@/lib/companies'
import { blankCompany, CompanyForm, companyProblem } from '@/components/companies/CompanyForm'
import type { CompanyRecord } from '@/types/companies'

/** New company form. Nothing is created until Save. */
export function NewCompanyDrawer({ open, onClose, onCreated }: { open: boolean; onClose: () => void; onCreated?: (id: string) => void }) {
  const companies = useCompanies()
  const { logCompanyActivity } = useData()
  const [draft, setDraft] = useState<CompanyRecord>(() => blankCompany())
  const [showErrors, setShowErrors] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [leaving, setLeaving] = useState(false)
  const [lastOpen, setLastOpen] = useState(open)
  if (open !== lastOpen) {
    setLastOpen(open)
    if (open) {
      setDraft(blankCompany())
      setShowErrors(false)
      setError(null)
    }
  }
  const dirty = Boolean(draft.name.trim() || draft.email || draft.phone || draft.website || draft.address || draft.introducedBy || draft.strategicNotes)
  const save = () => {
    const problem = companyProblem(draft)
    if (problem) {
      setShowErrors(true)
      setError(problem)
      return false
    }
    if (companies.items.some((row) => normName(row.name) === normName(draft.name))) {
      setError('A company with that name already exists. Open it from Relationships instead.')
      return false
    }
    const now = new Date().toISOString()
    const record: CompanyRecord = { ...draft, id: newRecordId('company'), name: draft.name.trim(), recordCreatedAt: now, updatedAt: now }
    companies.upsertMany([record])
    logCompanyActivity({ message: `Created company ${record.name}`, companyId: record.id, companyName: record.name, type: 'create' })
    onClose()
    onCreated?.(record.id)
    return true
  }
  const duplicate = companies.items.some((row) => normName(row.name) === normName(draft.name))
  const canSave = !companyProblem(draft) && !duplicate
  const requestClose = () => (dirty ? setLeaving(true) : onClose())
  return (
    <CreationDrawer open={open} label="New Company" testId="new-company-drawer" onRequestClose={requestClose}>
      <ModalHeader eyebrow="Unsaved draft" title="New Company" subtitle="Nothing is created until you save." onClose={requestClose} closeLabel="Close new company" />
      <div className="custom-scroll max-h-[70vh] overflow-y-auto px-5 py-4">
        <CompanyForm value={draft} onChange={setDraft} showErrors={showErrors} />
      </div>
      <div className="flex items-center justify-between gap-3 border-t border-border px-5 py-3">
        <p className="text-xs text-[var(--color-danger)]">{error ?? (duplicate && draft.name.trim() ? 'A company with that name already exists.' : '')}</p>
        <div className="flex gap-2">
          <button type="button" onClick={requestClose} className="h-9 rounded-lg border border-border px-3 text-sm font-semibold text-ink hover:bg-canvas">
            Cancel
          </button>
          <button
            type="button"
            onClick={save}
            disabled={!canSave}
            className={`h-9 rounded-lg px-4 text-sm font-semibold disabled:cursor-not-allowed ${canSave ? 'bg-navy-900 text-white hover:bg-navy-800' : 'border border-border bg-white text-ink-muted'}`}
            data-testid="company-create-save"
          >
            Save Company
          </button>
        </div>
      </div>
      <UnsavedChangesDialog
        open={leaving}
        recordLabel="company"
        onSave={() => {
          setLeaving(false)
          save()
        }}
        onDiscard={() => {
          setLeaving(false)
          onClose()
        }}
        onCancel={() => setLeaving(false)}
      />
    </CreationDrawer>
  )
}
