import { useEffect, useMemo, useRef, useState } from 'react'
import { FileText, Plus } from 'lucide-react'
import { useData } from '@/data/DataContext'
import { CenteredModal, SideDrawer } from '@/components/shared/Overlay'
import type { OpportunityEditorHandle } from '@/components/shared/EditorGuardContext'
import { DocumentEntryDrawer } from '@/components/documents/DocumentEntryDrawer'
import { documentsForScope, entryHasFile, entryName, LIFECYCLE_FIELDS, type DocumentScope } from '@/lib/documentEntries'
import { formatDate } from '@/utils/dashboard'

interface DocumentEntriesPanelProps {
  scope: DocumentScope
  scopeLabel: string
  folder: string
  projectName?: string
  /** Entry to open on arrival (activity links). */
  focusId?: string | null
  testId?: string
}

/** Named document entries of one company or one opportunity. Entries with no file are gray. */
export function DocumentEntriesPanel({ scope, scopeLabel, folder, projectName, focusId = null, testId = 'document-entries' }: DocumentEntriesPanelProps) {
  const { documents } = useData()
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const rows = useMemo(() => documentsForScope(documents, scope), [documents, scope.kind, scope.id])
  const [open, setOpen] = useState<{ id: string | null; session: number } | null>(null)
  const sessions = useRef(0)
  const show = (id: string | null) => setOpen({ id, session: ++sessions.current })
  const editor = useRef<OpportunityEditorHandle>(null)
  useEffect(() => {
    if (focusId && rows.some((row) => row.id === focusId)) show(focusId)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusId])
  const selected = open?.id ? (rows.find((row) => row.id === open.id) ?? null) : null
  const close = () => (editor.current ? editor.current.requestLeave(() => setOpen(null)) : setOpen(null))

  return (
    <section className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-border bg-surface shadow-(--shadow-card)" data-testid={testId}>
      <div className="flex items-center justify-between gap-3 border-b border-border px-5 py-3">
        <h2 className="font-brand text-lg font-bold text-navy-900">Documents ({rows.length})</h2>
        <button type="button" onClick={() => show(null)} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-navy-900 px-3 text-sm font-semibold text-white hover:bg-navy-800" data-testid={`${testId}-new`}>
          <Plus className="h-4 w-4" /> New Document
        </button>
      </div>
      <div className="custom-scroll min-h-0 flex-1 overflow-auto">
        {rows.length ? (
          <table className="w-full min-w-[820px] table-fixed text-left text-sm">
            <colgroup>
              <col />
              {LIFECYCLE_FIELDS.map((field) => (
                <col key={field.key} className="w-[104px]" />
              ))}
              <col className="w-[150px]" />
            </colgroup>
            <thead className="sticky top-0 bg-surface text-[11px] tracking-[0.06em] text-ink-subtle uppercase shadow-[inset_0_-1px_0_var(--color-border)]">
              <tr>
                <th className="py-3 pr-2 pl-5 font-semibold">Document</th>
                {LIFECYCLE_FIELDS.map((field) => (
                  <th key={field.key} className="px-2 py-3 font-semibold">{field.label}</th>
                ))}
                <th className="py-3 pr-5 pl-2 font-semibold">Modified</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((doc) => {
                const hasFile = entryHasFile(doc)
                return (
                  <tr key={doc.id} onClick={() => (editor.current ? editor.current.requestLeave(() => show(doc.id)) : show(doc.id))} className={`cursor-pointer border-b border-border/70 hover:bg-accent-soft/30 ${open?.id === doc.id ? 'bg-accent-soft/60' : ''}`} data-testid={`document-entry-row-${doc.id}`} data-empty={hasFile ? undefined : 'true'}>
                    <td className="py-2.5 pr-2 pl-5">
                      <span className="flex min-w-0 items-center gap-2">
                        <span className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${hasFile ? 'bg-navy-900 text-white' : 'border border-border bg-canvas text-ink-subtle'}`} data-testid="document-icon" data-filled={hasFile ? 'true' : 'false'}>
                          <FileText className="h-4 w-4" />
                        </span>
                        <span className="min-w-0">
                          <span className={`block truncate font-semibold ${hasFile ? 'text-navy-900' : 'text-ink-subtle'}`} title={entryName(doc)}>{entryName(doc)}</span>
                          <span className="block truncate text-xs text-ink-subtle">{hasFile ? doc.fileName || 'Linked file' : 'No file yet'}</span>
                        </span>
                      </span>
                    </td>
                    {LIFECYCLE_FIELDS.map((field) => (
                      <td key={field.key} className="px-2 py-2.5 whitespace-nowrap text-ink-muted">{doc[field.key] ? formatDate(doc[field.key] ?? null) : '—'}</td>
                    ))}
                    <td className="truncate py-2.5 pr-5 pl-2 text-xs text-ink-muted">{doc.modifiedAt ? `${formatDate(doc.modifiedAt)}${doc.modifiedBy ? ` · ${doc.modifiedBy}` : ''}` : doc.uploadedAt ? formatDate(doc.uploadedAt) : '—'}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        ) : (
          <p className="px-5 py-8 text-sm text-ink-muted">No documents yet. Use New Document to add a named entry; you can attach the file now or later.</p>
        )}
      </div>
      {/* Existing entries open on the right; a new one is created in a centered modal. */}
      <SideDrawer open={open != null && open.id != null} onRequestClose={close} label="Document" width="max-w-[520px]" testId={`${testId}-drawer`}>
        {open?.id && <DocumentEntryDrawer key={open.session} ref={editor} scope={scope} scopeLabel={scopeLabel} folder={folder} projectName={projectName} doc={selected} onClose={() => setOpen(null)} />}
      </SideDrawer>
      <CenteredModal open={open != null && open.id == null} onRequestClose={close} label="New Document" width="max-w-xl" testId={`${testId}-new-modal`}>
        {open && open.id == null && (
          <div className="flex max-h-[85vh] flex-col">
            <DocumentEntryDrawer key={open.session} ref={editor} variant="modal" scope={scope} scopeLabel={scopeLabel} folder={folder} projectName={projectName} doc={null} onClose={() => setOpen(null)} onCreated={() => setOpen(null)} />
          </div>
        )}
      </CenteredModal>
    </section>
  )
}
