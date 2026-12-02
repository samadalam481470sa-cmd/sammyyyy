import type { DocumentRecord, DocumentVersion } from '@/data/mockModules'
import { DOCUMENT_SLOT_META, hasAttachedFile, normalizeDocSlot } from '@/lib/documentSlots'

/**
 * Named document entries (Dec 2026). Each document record is one entry with a user-chosen name.
 * An entry may exist with no file yet (shown in gray). Company entries and opportunity entries
 * never mix: a company entry has companyId and no opportunityId.
 */
export type DocumentScope = { kind: 'company'; id: string } | { kind: 'opportunity'; id: string }

export function documentsForScope(documents: readonly DocumentRecord[], scope: DocumentScope): DocumentRecord[] {
  const rows =
    scope.kind === 'company'
      ? documents.filter((doc) => doc.companyId === scope.id && !doc.opportunityId)
      : documents.filter((doc) => doc.opportunityId === scope.id)
  return [...rows].sort((a, b) => {
    const at = String(a.createdAt || a.uploadedAt || '')
    const bt = String(b.createdAt || b.uploadedAt || '')
    if (at !== bt) return at < bt ? -1 : 1
    return entryName(a).localeCompare(entryName(b))
  })
}

/** Older records from the six preset slots keep their file and become entries named after the slot. */
export function entryName(doc: Pick<DocumentRecord, 'name' | 'docType'>): string {
  const name = doc.name?.trim()
  if (name) return name
  const slot = DOCUMENT_SLOT_META.find((row) => row.id === normalizeDocSlot(doc.docType ?? ''))
  return slot?.label ?? (doc.docType?.trim() || 'Untitled document')
}

export function entryHasFile(doc: DocumentRecord | null | undefined): boolean {
  return hasAttachedFile(doc)
}

/** Key the current file is stored under. Older records stored it under the document id. */
export function currentFileKey(doc: Pick<DocumentRecord, 'id' | 'fileKey'>): string {
  return doc.fileKey || doc.id
}

/** A fresh key for a new file, so earlier versions stay openable. */
export function newFileKey(docId: string, now = new Date()): string {
  return `${docId}.f${now.getTime().toString(36)}`
}

export interface FileMeta {
  fileName: string
  fileSize: number
  fileType: string
  fileKey: string
}

function versionOf(doc: DocumentRecord, endedAt: string, endedBy: string, endedReason: DocumentVersion['endedReason']): DocumentVersion {
  return {
    fileName: doc.fileName || entryName(doc),
    fileType: doc.fileType,
    fileSize: doc.fileSize,
    storage: doc.storage,
    link: doc.link,
    webUrl: doc.webUrl,
    driveItemId: doc.driveItemId,
    shareUrl: doc.shareUrl,
    fileKey: currentFileKey(doc),
    uploadedAt: doc.uploadedAt,
    uploadedBy: doc.uploadedBy,
    endedAt,
    endedBy,
    endedReason,
  }
}

/**
 * File fields for a save. A new file on an entry that already had one replaces it and keeps the old
 * file in version history; removing the file keeps it in history too. Every save stamps Modified.
 */
export function fileChangePatch(
  existing: DocumentRecord | null,
  change: { kind: 'none' } | { kind: 'upload'; file: FileMeta } | { kind: 'remove' },
  actor: string,
  now = new Date(),
): Partial<DocumentRecord> {
  const stamp = now.toISOString()
  const patch: Partial<DocumentRecord> = { modifiedAt: stamp, modifiedBy: actor }
  const hadFile = entryHasFile(existing)
  if (change.kind === 'upload') {
    if (existing && hadFile) {
      patch.versions = [...(existing.versions ?? []), versionOf(existing, stamp, actor, 'replaced')]
      patch.replacedAt = stamp
      patch.replacedBy = actor
    }
    Object.assign(patch, {
      fileName: change.file.fileName,
      fileSize: change.file.fileSize,
      fileType: change.file.fileType,
      fileKey: change.file.fileKey,
      storage: 'local' as const,
      webUrl: '',
      driveItemId: '',
      shareUrl: '',
      uploadedAt: stamp,
      uploadedBy: actor,
    })
  } else if (change.kind === 'remove' && existing && hadFile) {
    patch.versions = [...(existing.versions ?? []), versionOf(existing, stamp, actor, 'removed')]
    Object.assign(patch, { fileName: '', fileSize: 0, fileType: '', fileKey: '', storage: 'none' as const, webUrl: '', driveItemId: '', shareUrl: '' })
  }
  return patch
}

/** Every stored file key of an entry (current and earlier), for removal when the entry is deleted. */
export function allFileKeys(doc: DocumentRecord): string[] {
  const keys = new Set<string>([currentFileKey(doc)])
  for (const version of doc.versions ?? []) if (version.fileKey) keys.add(version.fileKey)
  return [...keys]
}

export const LIFECYCLE_FIELDS = [
  { key: 'dueDate', label: 'Due' },
  { key: 'sentAt', label: 'Sent' },
  { key: 'receivedAt', label: 'Received' },
  { key: 'executedAt', label: 'Fully Executed' },
] as const

export type LifecycleKey = (typeof LIFECYCLE_FIELDS)[number]['key']
