import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react'
import { ConfirmDialog } from '@/components/shared/ConfirmDialog'
import { useEditorGuard, type OpportunityEditorHandle } from '@/components/shared/EditorGuardContext'
import { UnsavedChangesDialog } from '@/components/shared/UnsavedChangesDialog'
import { CompanyForm, companyProblem } from '@/components/companies/CompanyForm'
import { useData } from '@/data/DataContext'
import type { ResourceApi } from '@/hooks/useResource'
import { normName } from '@/lib/companies'
import type { CompanyRecord } from '@/types/companies'

const sameCompany = (a: CompanyRecord, b: CompanyRecord) => JSON.stringify({ ...a, updatedAt: '' }) === JSON.stringify({ ...b, updatedAt: '' })

/** Editable company Overview: one Save writes every field; leaving with edits asks first. */
export const CompanyOverviewTab = forwardRef<OpportunityEditorHandle, { company: CompanyRecord; api: ResourceApi<CompanyRecord>; dependencyCount: number; onDeleted: () => void }>(
  function CompanyOverviewTab({ company, api, dependencyCount, onDeleted }, ref) {
    const { logCompanyActivity } = useData()
    const guard = useEditorGuard()
    const [draft, setDraft] = useState(company)
    const [showErrors, setShowErrors] = useState(false)
    const [error, setError] = useState<string | null>(null)
    const [message, setMessage] = useState<string | null>(null)
    const [pendingLeave, setPendingLeave] = useState<(() => void) | null>(null)
    const [confirmDelete, setConfirmDelete] = useState(false)
    useEffect(() => {
      setDraft(company)
      setError(null)
      // Reset only when another company opens or someone else saved this one.
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [company.id, company.updatedAt])
    const dirty = !sameCompany(draft, company)
    const dirtyRef = useRef(dirty)
    dirtyRef.current = dirty

    const save = useCallback(async (): Promise<boolean> => {
      const problem = companyProblem(draft)
      if (problem) {
        setShowErrors(true)
        setError(problem)
        return false
      }
      if (api.items.some((row) => row.id !== company.id && normName(row.name) === normName(draft.name))) {
        setError('Another company already has that name.')
        return false
      }
      const changed = (Object.keys(draft) as (keyof CompanyRecord)[]).filter((key) => key !== 'updatedAt' && JSON.stringify(draft[key]) !== JSON.stringify(company[key]))
      const next = { ...draft, name: draft.name.trim(), updatedAt: new Date().toISOString() }
      api.upsertMany([next])
      logCompanyActivity({ message: `Updated company ${next.name} (${changed.join(', ') || 'details'})`, companyId: company.id, companyName: next.name })
      dirtyRef.current = false
      setMessage('Saved')
      setError(null)
      return true
    }, [draft, company, api, logCompanyActivity])

    const requestLeave = useCallback((next: () => void) => (dirtyRef.current ? setPendingLeave(() => next) : next()), [])
    useImperativeHandle(ref, () => ({ isDirty: () => dirtyRef.current, requestLeave, save, discard: () => setDraft(company) }), [requestLeave, save, company])
    useEffect(() => {
      guard?.register({ isDirty: () => dirtyRef.current, requestLeave })
      return () => guard?.register(null)
    }, [guard, requestLeave])

    return (
      <section className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-border bg-surface shadow-(--shadow-card)" data-testid="company-overview">
        <div className="custom-scroll min-h-0 flex-1 overflow-y-auto px-5 py-4">
          <CompanyForm
            value={draft}
            onChange={(next) => {
              setDraft(next)
              setMessage(null)
              setError(null)
            }}
            showErrors={showErrors}
          />
          <p className="mt-4 text-[11px] text-ink-subtle">Updated date is kept automatically. Deal stage, status, closing dates and financials belong to each opportunity, not the company.</p>
        </div>
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-border px-5 py-3">
          <button
            type="button"
            onClick={() => setConfirmDelete(true)}
            className="h-9 rounded-lg border border-[var(--color-danger)] bg-[var(--color-danger-bg)] px-3 text-sm font-semibold text-[var(--color-danger)]"
            data-testid="company-delete"
          >
            Delete Company
          </button>
          <div className="flex items-center gap-3">
            {error && <span className="text-xs text-[var(--color-danger)]">{error}</span>}
            {message && !dirty && <span className="text-xs text-success">{message}</span>}
            {dirty && <span className="rounded-md bg-attention-bg px-1.5 py-0.5 text-[10px] font-semibold text-[#946200]">Unsaved</span>}
            <button type="button" disabled={!dirty} onClick={() => setDraft(company)} className="h-9 rounded-lg border border-border px-3 text-sm font-semibold text-ink disabled:opacity-50">
              Discard
            </button>
            <button type="button" disabled={!dirty} onClick={() => void save()} className="h-9 rounded-lg bg-navy-900 px-4 text-sm font-semibold text-white hover:bg-navy-800 disabled:opacity-50" data-testid="company-save">
              Save Changes
            </button>
          </div>
        </div>
        <UnsavedChangesDialog
          open={pendingLeave != null}
          error={error}
          recordLabel="company"
          onSave={() =>
            void save().then((ok) => {
              if (!ok) return
              const next = pendingLeave
              setPendingLeave(null)
              next?.()
            })
          }
          onDiscard={() => {
            const next = pendingLeave
            setPendingLeave(null)
            setDraft(company)
            dirtyRef.current = false
            next?.()
          }}
          onCancel={() => setPendingLeave(null)}
        />
        <ConfirmDialog
          open={confirmDelete}
          title="Delete Company?"
          message={
            dependencyCount
              ? `This company still has ${dependencyCount} linked deal${dependencyCount === 1 ? '' : 's'}, contacts, tasks, engagements or documents. Unlink them first; nothing is deleted while they remain.`
              : 'This removes the company. It has no linked deals, contacts, tasks, engagements or documents.'
          }
          confirmLabel={dependencyCount ? 'OK' : 'Delete Company'}
          onCancel={() => setConfirmDelete(false)}
          onConfirm={() => {
            setConfirmDelete(false)
            if (dependencyCount) return
            void api.remove(company.id).then(() => {
              logCompanyActivity({ message: `Deleted company ${company.name}`, companyId: company.id, companyName: company.name, type: 'delete' })
              dirtyRef.current = false
              onDeleted()
            })
          }}
        />
      </section>
    )
  },
)
