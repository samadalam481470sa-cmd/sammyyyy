import { forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react'
import { FileClock } from 'lucide-react'
import type { DocumentRecord, DocumentVersion } from '@/data/mockModules'
import { useData } from '@/data/DataContext'
import { useAuth } from '@/auth/AuthContext'
import { DrawerHeader, ModalHeader } from '@/components/shared/Overlay'
import { ConfirmDialog } from '@/components/shared/ConfirmDialog'
import { UnsavedChangesDialog } from '@/components/shared/UnsavedChangesDialog'
import { FileAttachmentField } from '@/components/documents/FileAttachmentField'
import type { OpportunityEditorHandle } from '@/components/shared/EditorGuardContext'
import { deleteDocumentBlob, getDocumentBlob, putDocumentBlob } from '@/lib/documentFileStore'
import { deleteWorkspaceFile, downloadWorkspaceFile, isWorkspaceShared, uploadWorkspaceFile } from '@/lib/workspaceSync'
import { createViewLinkForEveryone, uploadDealDocumentToOneDrive } from '@/lib/graphDocuments'
import { sessionOwnerKey } from '@/lib/ownerKey'
import { fileTypeFromFileName, hasAttachedFile, isOpenableDocumentUrl } from '@/lib/documentSlots'
import { allFileKeys, currentFileKey, entryName, fileChangePatch, LIFECYCLE_FIELDS, newFileKey, type DocumentScope, type LifecycleKey } from '@/lib/documentEntries'
import { registerPendingCommit } from '@/lib/userVault'
import { saveButtonLabel, savedMessageLabel } from '@/lib/persistenceMode'
import { formatDate } from '@/utils/dashboard'

interface DocumentEntryDrawerProps {
  scope: DocumentScope
  /** Shown in the header: company name or project name. */
  scopeLabel: string
  /** Folder name for the OneDrive copy (deal id or company name). */
  folder: string
  /** Opportunity scope only: project name stored on the record. */
  projectName?: string
  /** The entry to edit; null creates a new one. */
  doc: DocumentRecord | null
  onClose: () => void
  /** Called once a new entry is fully saved (file included). */
  onCreated?: (doc: DocumentRecord) => void
  /** Centered create modal instead of the side drawer header. */
  variant?: 'drawer' | 'modal'
}

type Draft = { name: string; link: string; notes: string } & Record<LifecycleKey, string>

const dateInput = (value: string | null | undefined) => (value ? String(value).slice(0, 10) : '')

function draftOf(doc: DocumentRecord | null): Draft {
  return {
    name: doc ? entryName(doc) : '',
    link: doc?.link ?? '',
    notes: doc?.notes ?? '',
    dueDate: dateInput(doc?.dueDate),
    sentAt: dateInput(doc?.sentAt),
    receivedAt: dateInput(doc?.receivedAt),
    executedAt: dateInput(doc?.executedAt),
  }
}

function mimeForName(name: string): string {
  const ext = name.split('.').pop()?.toLowerCase() ?? ''
  const types: Record<string, string> = { pdf: 'application/pdf', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', txt: 'text/plain', csv: 'text/csv' }
  return types[ext] ?? 'application/octet-stream'
}

const stampText = (at: string | null | undefined, by: string | null | undefined) => (at ? `${formatDate(at)}${by ? ` by ${by}` : ''}` : '—')

/** One named document entry: its file, business dates and version history. */
export const DocumentEntryDrawer = forwardRef<OpportunityEditorHandle, DocumentEntryDrawerProps>(function DocumentEntryDrawer({ scope, scopeLabel, folder, projectName = '', doc, onClose, onCreated, variant = 'drawer' }, ref) {
  const { documents, createDocument, saveDocument, deleteDocument } = useData()
  const { user } = useAuth()
  const owner = sessionOwnerKey(user)
  const actor = user?.name || 'Newport user'
  const [entryId, setEntryId] = useState<string | null>(doc?.id ?? null)
  const createdIdRef = useRef<string | null>(null)
  const record = useMemo(() => (entryId ? (documents.find((row) => row.id === entryId) ?? null) : null), [documents, entryId])
  const [draft, setDraft] = useState<Draft>(() => draftOf(doc))
  const [saved, setSaved] = useState<Draft>(() => draftOf(doc))
  const [pendingFile, setPendingFile] = useState<File | null>(null)
  const [removeFile, setRemoveFile] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [pendingLeave, setPendingLeave] = useState<(() => void) | null>(null)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const savingRef = useRef(false)

  const nameText = draft.name.trim()
  // The record being saved must never count as its own duplicate: a new entry appears in the list
  // while its file is still uploading, before the save finishes.
  const ownIds = new Set([entryId, createdIdRef.current].filter(Boolean) as string[])
  const duplicate = documents.some((row) => !ownIds.has(row.id) && (scope.kind === 'company' ? row.companyId === scope.id && !row.opportunityId : row.opportunityId === scope.id) && entryName(row).toLowerCase() === nameText.toLowerCase())
  const problem = !nameText ? 'Enter a document name.' : duplicate ? 'Another document here already has this name.' : null
  const dirty = JSON.stringify(draft) !== JSON.stringify(saved) || pendingFile != null || removeFile
  const canSave = dirty && !problem && !saving && !deleting
  const dirtyRef = useRef(dirty)
  dirtyRef.current = dirty

  const requestLeave = useCallback((next: () => void) => {
    if (savingRef.current) return
    if (!dirtyRef.current) return next()
    setPendingLeave(() => next)
  }, [])
  useImperativeHandle(ref, () => ({ isDirty: () => dirtyRef.current, requestLeave }), [requestLeave])

  const persist = async (): Promise<boolean> => {
    if (savingRef.current || problem) return false
    savingRef.current = true
    setSaving(true)
    setError(null)
    try {
      const fields: Partial<DocumentRecord> = {
        name: nameText,
        link: draft.link.trim(),
        notes: draft.notes,
        dueDate: draft.dueDate || null,
        sentAt: draft.sentAt || null,
        receivedAt: draft.receivedAt || null,
        executedAt: draft.executedAt || null,
      }
      let current = record
      let created = false
      if (!current) {
        current = await createDocument({
          ...fields,
          docType: 'Other',
          status: '',
          confidentiality: '',
          opportunityId: scope.kind === 'opportunity' ? scope.id : null,
          companyId: scope.kind === 'company' ? scope.id : null,
          projectName: scope.kind === 'opportunity' ? projectName : '',
          uploadedBy: '',
          uploadedAt: '',
          storage: isOpenableDocumentUrl(draft.link) ? 'url' : 'none',
          modifiedAt: new Date().toISOString(),
          modifiedBy: actor,
        })
        createdIdRef.current = current.id
        created = true
      }
      const change = pendingFile
        ? ({ kind: 'upload', file: { fileName: pendingFile.name, fileSize: pendingFile.size, fileType: fileTypeFromFileName(pendingFile.name), fileKey: newFileKey(current.id) } } as const)
        : removeFile
          ? ({ kind: 'remove' } as const)
          : ({ kind: 'none' } as const)
      const filePatch = fileChangePatch(current, change, actor)
      if (change.kind === 'upload' && pendingFile) {
        const key = change.file.fileKey
        await putDocumentBlob(owner, key, pendingFile)
        if (isWorkspaceShared()) await uploadWorkspaceFile(key, pendingFile, pendingFile.name)
      }
      let result = await saveDocument(current.id, { ...fields, ...filePatch, ...(change.kind === 'none' && !hasAttachedFile({ ...current, ...fields } as DocumentRecord) ? { storage: isOpenableDocumentUrl(draft.link) ? 'url' : 'none' } : {}) })
      if (change.kind === 'upload' && pendingFile) {
        const cloud = await uploadDealDocumentToOneDrive({ file: pendingFile, dealId: folder, slot: nameText }).catch(() => null)
        if (cloud) {
          const shareUrl = await createViewLinkForEveryone(cloud.id)
          result = await saveDocument(result.id, { storage: 'onedrive', webUrl: cloud.webUrl, driveItemId: cloud.id, shareUrl: shareUrl ?? '' })
        }
      }
      const snap = draftOf(result)
      dirtyRef.current = false
      setEntryId(result.id)
      setDraft(snap)
      setSaved(snap)
      setPendingFile(null)
      setRemoveFile(false)
      setMessage(savedMessageLabel())
      if (created) onCreated?.(result)
      return true
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Save failed')
      return false
    } finally {
      savingRef.current = false
      setSaving(false)
    }
  }
  const persistRef = useRef(persist)
  persistRef.current = persist
  useEffect(
    () =>
      registerPendingCommit(async () => {
        if (dirtyRef.current) await persistRef.current()
      }),
    [],
  )

  /** Opens a file of this entry, current or earlier, the same way for every CRM user. */
  const openFile = async (file: Pick<DocumentVersion, 'shareUrl' | 'link' | 'webUrl' | 'fileName' | 'fileKey'>, local: Blob | null) => {
    const direct = [file.shareUrl, file.link].find((url) => isOpenableDocumentUrl(url))
    if (direct) return void window.open(direct, '_blank', 'noopener,noreferrer')
    const tab = window.open('', '_blank')
    const key = file.fileKey || ''
    let blob = local ?? (key ? await getDocumentBlob(owner, key) : null)
    if (!blob && key && isWorkspaceShared()) blob = await downloadWorkspaceFile(key).catch(() => null)
    if (blob) {
      const typed = blob.type ? blob : new Blob([blob], { type: mimeForName(file.fileName) })
      const url = URL.createObjectURL(typed)
      if (tab) tab.location.href = url
      else window.open(url, '_blank', 'noopener,noreferrer')
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000)
      return
    }
    if (isOpenableDocumentUrl(file.webUrl)) {
      if (tab) tab.location.href = file.webUrl ?? ''
      return
    }
    tab?.close()
    setError('No file is available to open.')
  }

  const showFile = !removeFile && (pendingFile != null || hasAttachedFile(record))
  const versions = [...(record?.versions ?? [])].reverse()
  const label = 'block text-xs font-semibold tracking-[0.06em] text-ink-muted uppercase'
  const input = 'mt-1 h-10 w-full rounded-lg border border-border px-3 text-sm font-normal text-ink'

  return (
    <div className={`flex min-h-0 flex-col ${variant === 'modal' ? 'flex-1' : 'h-full'}`} data-testid="document-entry">
      {variant === 'modal' ? (
        <ModalHeader eyebrow="Unsaved draft" title="New Document" subtitle={`${scopeLabel} · nothing is created until you save.`} onClose={() => requestLeave(onClose)} closeLabel="Close new document" />
      ) : (
        <DrawerHeader eyebrow={scopeLabel} title={record ? entryName(record) : 'New Document'} subtitle={record ? undefined : 'Nothing is created until you save.'} onClose={() => requestLeave(onClose)} closeLabel="Close document" />
      )}
      <div className="custom-scroll min-h-0 flex-1 space-y-3 overflow-y-auto px-5 py-4">
        <label className={label}>
          Document name *
          <input className={input} value={draft.name} onChange={(e) => setDraft((p) => ({ ...p, name: e.target.value }))} placeholder="e.g. Mutual NDA" data-testid="document-entry-name" />
          {problem && !saving && draft.name.trim() && <span className="mt-1 block text-[11px] text-attention normal-case">{problem}</span>}
        </label>
        <FileAttachmentField
          fileName={removeFile ? '' : record?.fileName}
          fileSize={removeFile ? 0 : record?.fileSize}
          available={showFile}
          pendingFile={pendingFile}
          disabled={saving || deleting}
          onPick={(file) => {
            setPendingFile(file)
            setRemoveFile(false)
            setDraft((p) => ({ ...p, name: p.name || file.name.replace(/\.[^.]+$/, '') }))
          }}
          onClear={() => {
            setPendingFile(null)
            if (record && hasAttachedFile(record)) setRemoveFile(true)
          }}
          onOpen={() => void (pendingFile ? openFile({ fileName: pendingFile.name }, pendingFile) : record ? openFile({ ...record, fileName: record.fileName ?? '', fileKey: currentFileKey(record) }, null) : undefined)}
        />
        {record && hasAttachedFile(record) && pendingFile && <p className="text-[11px] text-ink-muted">Saving replaces the current file. The current file stays in version history.</p>}
        {removeFile && <p className="text-[11px] text-ink-muted">Saving removes the file from this entry. It stays in version history.</p>}
        <div className="grid grid-cols-2 gap-3">
          {LIFECYCLE_FIELDS.map((field) => (
            <label key={field.key} className={label}>
              {field.label === 'Due' ? 'Due Date' : `${field.label} Date`}
              <input type="date" className={input} value={draft[field.key]} onChange={(e) => setDraft((p) => ({ ...p, [field.key]: e.target.value }))} data-testid={`document-entry-${field.key}`} />
            </label>
          ))}
        </div>
        <label className={label}>
          Optional SharePoint URL
          <input className={input} value={draft.link} placeholder="https://…" onChange={(e) => setDraft((p) => ({ ...p, link: e.target.value }))} />
        </label>
        <label className={label}>
          Notes
          <textarea className="mt-1 min-h-20 w-full rounded-lg border border-border px-3 py-2 text-sm font-normal text-ink" value={draft.notes} onChange={(e) => setDraft((p) => ({ ...p, notes: e.target.value }))} />
        </label>
        {record && (
          <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 rounded-lg bg-canvas px-3 py-2 text-xs" data-testid="document-entry-stamps">
            <dt className="text-ink-muted">Uploaded</dt>
            <dd className="text-ink">{hasAttachedFile(record) ? stampText(record.uploadedAt, record.uploadedBy) : '—'}</dd>
            <dt className="text-ink-muted">Modified</dt>
            <dd className="text-ink">{stampText(record.modifiedAt, record.modifiedBy)}</dd>
            <dt className="text-ink-muted">Replaced</dt>
            <dd className="text-ink">{stampText(record.replacedAt, record.replacedBy)}</dd>
          </dl>
        )}
        {versions.length > 0 && (
          <section data-testid="document-entry-versions">
            <h3 className="mb-1 flex items-center gap-1.5 text-xs font-semibold tracking-[0.06em] text-ink-muted uppercase">
              <FileClock className="h-3.5 w-3.5" /> Version history
            </h3>
            <ul className="divide-y divide-border rounded-lg border border-border">
              {versions.map((version, index) => (
                <li key={`${version.fileKey ?? version.fileName}-${index}`} className="flex items-center justify-between gap-2 px-3 py-2 text-xs">
                  <span className="min-w-0">
                    <span className="block truncate font-semibold text-ink">{version.fileName}</span>
                    <span className="block text-ink-muted">
                      Uploaded {stampText(version.uploadedAt, version.uploadedBy)} · {version.endedReason === 'replaced' ? 'Replaced' : 'Removed'} {stampText(version.endedAt, version.endedBy)}
                    </span>
                  </span>
                  <button type="button" className="shrink-0 rounded-md border border-border px-2 py-1 font-semibold text-navy-900 hover:bg-canvas" onClick={() => void openFile(version, null)}>
                    Open
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
      <div className="shrink-0 border-t border-border bg-surface px-5 py-3">
        {error && <p className="mb-2 text-xs text-attention">{error}</p>}
        {message && <p className="mb-2 text-xs text-success">{message}</p>}
        <button type="button" data-testid="document-entry-save" disabled={!canSave} onClick={() => void persist()} className={`h-10 w-full rounded-lg text-sm font-semibold disabled:cursor-not-allowed ${canSave ? 'bg-navy-900 text-white hover:bg-navy-800' : 'border border-border bg-white text-ink-muted'}`}>
          {saveButtonLabel(saving)}
        </button>
        {record && (
          <button type="button" disabled={saving || deleting} onClick={() => setConfirmDelete(true)} className="mt-2 h-10 w-full rounded-lg border border-[var(--color-danger)] bg-[var(--color-danger-bg)] text-sm font-semibold text-[var(--color-danger)] disabled:opacity-60" data-testid="document-entry-delete">
            Delete Document
          </button>
        )}
      </div>

      <UnsavedChangesDialog
        open={pendingLeave != null}
        saving={saving}
        error={error}
        recordLabel="document"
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
        title="Delete Document?"
        message="Remove this document entry and all of its file versions from the CRM? A copy in OneDrive is not deleted."
        confirmLabel="Delete Document"
        confirming={deleting}
        onCancel={() => {
          if (!deleting) setConfirmDelete(false)
        }}
        onConfirm={() => {
          if (!record || deleting) return
          setDeleting(true)
          const keys = allFileKeys(record)
          void Promise.all(keys.map((key) => deleteDocumentBlob(owner, key).catch(() => undefined)))
            .then(() => (isWorkspaceShared() ? Promise.all(keys.map((key) => deleteWorkspaceFile(key))) : undefined))
            .then(() => deleteDocument(record.id))
            .then(() => {
              setConfirmDelete(false)
              setDeleting(false)
              dirtyRef.current = false
              onClose()
            })
            .catch((err: unknown) => {
              setDeleting(false)
              setError(err instanceof Error ? err.message : 'Delete failed')
            })
        }}
      />
    </div>
  )
})
