/**
 * Full Backup (format "newport-crm-backup", schema 3): one file that restores the CRM with its ids
 * and links. Built by the server for shared workspaces (access checked there), or from this
 * browser's own copy when no server is connected. Older schema 1–2 files still import.
 *
 * A Full Backup is for recovery. Excel Export is a readable extract and is not a backup.
 */
import type { PortableDatabase } from '@/lib/portableDatabase'

export const FULL_BACKUP_FORMAT = 'newport-crm-backup'
export const FULL_BACKUP_SCHEMA = 3

export interface BackupFile {
  id: string
  name: string
  contentType: string
  size: number
  base64: string
}

export interface BackupManifest {
  counts: Record<string, number>
  files: { included: number; includedBytes: number; omitted: { id: string; name: string; size: number; reason: string }[]; external: { collection: string; id: string; name: string; kind: string }[] }
  myMeetings: string
  audit: string
  excluded: string[]
}

export interface FullBackupFile {
  format: typeof FULL_BACKUP_FORMAT
  schemaVersion: number
  exportedAt: string
  exportedBy: { name: string; email: string | null; role: string }
  collections: Record<string, Record<string, unknown>[]>
  files: BackupFile[]
  myMeetings: Record<string, unknown>[]
  myMeetingFiles?: { meetingId: string; kind: string; name: string; contentType: string; size: number; base64: string }[]
  audit: Record<string, unknown>[] | null
  manifest: BackupManifest
}

/** What an import works with, whichever format the file had. */
export interface RestorableDatabase extends PortableDatabase {
  files: BackupFile[]
  myMeetings: Record<string, unknown>[]
  manifest: BackupManifest | null
  /** Who made the backup (Full Backup only). Their private meetings may only return to them. */
  exportedByEmail: string | null
  /** Plain-language notes about fields or collections the file did not have. */
  notes: string[]
}

export function fullBackupFilename(now = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `Newport-CRM-Full-Backup-${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}.json`
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

function rows(value: unknown): { id: string }[] | null {
  if (value == null) return []
  if (!Array.isArray(value)) return null
  for (const item of value) if (!isRecord(item) || typeof item.id !== 'string' || !item.id.trim()) return null
  return value as { id: string }[]
}

export const BACKUP_FILE_ERROR = 'This file is not a Newport CRM backup.'
export const BACKUP_VERSION_ERROR = 'This backup is from a newer version of the CRM. Update the CRM first.'

const PORTABLE_KEYS = ['opportunities', 'tasks', 'contacts', 'documents', 'activity', 'dealLeads', 'companies', 'engagements', 'followUps'] as const

/**
 * Reads a Full Backup (schema 3) or an older database download (schema 1–2) into one shape, checking
 * the format, version, ids and record shape first. Missing collections become empty lists with a note.
 */
export function parseBackupFile(raw: string): { ok: true; database: RestorableDatabase } | { ok: false; error: string } {
  let value: unknown
  try {
    value = JSON.parse(raw)
  } catch {
    return { ok: false, error: BACKUP_FILE_ERROR }
  }
  if (!isRecord(value)) return { ok: false, error: BACKUP_FILE_ERROR }
  const version = typeof value.schemaVersion === 'number' && Number.isInteger(value.schemaVersion) && value.schemaVersion >= 1 ? value.schemaVersion : null
  if (version == null) return { ok: false, error: BACKUP_FILE_ERROR }
  if (version > FULL_BACKUP_SCHEMA) return { ok: false, error: BACKUP_VERSION_ERROR }
  const v3 = value.format === FULL_BACKUP_FORMAT
  if (version >= 3 && !v3) return { ok: false, error: BACKUP_FILE_ERROR }
  const source: Record<string, unknown> = v3 ? (isRecord(value.collections) ? value.collections : {}) : value
  const notes: string[] = []
  const out: Record<string, { id: string }[]> = {}
  for (const key of PORTABLE_KEYS) {
    const list = rows(source[key])
    if (list == null) return { ok: false, error: `${BACKUP_FILE_ERROR} Its "${key}" list has a record without an id.` }
    out[key] = list
    if (source[key] == null && ['companies', 'engagements', 'followUps'].includes(key)) notes.push(`No ${key === 'followUps' ? 'follow-ups' : key} in this file (it was made before company records existed).`)
  }
  if (!v3 && (source.opportunities == null || source.tasks == null)) return { ok: false, error: BACKUP_FILE_ERROR }
  const files = v3 && Array.isArray(value.files) ? (value.files as BackupFile[]).filter((f) => isRecord(f) && typeof f.id === 'string' && typeof f.base64 === 'string') : []
  const myMeetings = v3 && Array.isArray(value.myMeetings) ? (value.myMeetings as Record<string, unknown>[]).filter((m) => isRecord(m) && typeof m.id === 'string') : []
  if (!v3) notes.push('Older backup format: no file contents and no meetings are included.')
  return {
    ok: true,
    database: {
      schemaVersion: version,
      appVersion: typeof value.appVersion === 'string' ? value.appVersion : '',
      exportedAt: typeof value.exportedAt === 'string' ? value.exportedAt : '',
      opportunities: out.opportunities as never,
      tasks: out.tasks as never,
      contacts: out.contacts as never,
      documents: out.documents as never,
      activity: out.activity as never,
      dealLeads: out.dealLeads as never,
      companies: out.companies,
      engagements: out.engagements,
      followUps: out.followUps,
      files,
      myMeetings,
      manifest: v3 && isRecord(value.manifest) ? (value.manifest as unknown as BackupManifest) : null,
      exportedByEmail: v3 && isRecord(value.exportedBy) && typeof value.exportedBy.email === 'string' ? value.exportedBy.email : null,
      notes,
    },
  }
}

/** Every stored-file key a record points at (current file, earlier versions, attachments). */
export function fileKeysOf(collection: string, row: Record<string, unknown>): string[] {
  const keys: string[] = []
  if (collection === 'documents') {
    keys.push(String(row.fileKey || row.id))
    for (const v of (row.versions as { fileKey?: string }[] | undefined) ?? []) if (v.fileKey) keys.push(v.fileKey)
  }
  if (collection === 'engagements') {
    for (const a of (row.attachments as { fileId?: string }[] | undefined) ?? []) if (a.fileId) keys.push(a.fileId)
    for (const m of (row.emailMessages as { attachments?: { fileId?: string }[] }[] | undefined) ?? []) for (const a of m.attachments ?? []) if (a.fileId) keys.push(a.fileId)
  }
  return keys
}

export function base64ToBlob(file: Pick<BackupFile, 'base64' | 'contentType'>): Blob {
  const bin = atob(file.base64)
  const bytes = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i)
  return new Blob([bytes], { type: file.contentType || 'application/octet-stream' })
}

/**
 * Private Meeting History in a backup belongs to the person who made it. It is only offered for
 * restore to that same account; anyone else importing the file gets the shared records only.
 */
export function meetingsForImporter(database: RestorableDatabase, importerEmail: string | null | undefined, localOnly: boolean): { meetings: Record<string, unknown>[]; note: string | null } {
  if (!database.myMeetings.length) return { meetings: [], note: null }
  const owner = database.exportedByEmail?.trim().toLowerCase() ?? ''
  const me = importerEmail?.trim().toLowerCase() ?? ''
  if ((owner && me && owner === me) || (localOnly && !owner)) return { meetings: database.myMeetings, note: null }
  return { meetings: [], note: `${database.myMeetings.length} private meeting${database.myMeetings.length === 1 ? '' : 's'} in this file belong to ${owner || 'another account'} and are not imported.` }
}
