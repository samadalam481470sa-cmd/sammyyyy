/**
 * Full backup of the shared CRM, built on the server so access rules are enforced here and not by
 * hiding buttons. What a backup holds:
 *   - every shared collection (live records, with ids and revisions)
 *   - shared files (documents, engagement and saved-email attachments) as base64, up to a size cap;
 *     anything over the cap, or only stored outside the CRM (OneDrive/SharePoint links), is listed in
 *     the manifest and NOT claimed as backed up
 *   - the requesting person's OWN private Meeting History (never anyone else's)
 *   - the shared-change audit trail, for administrators only
 * Never included: sessions, tokens, passwords, other people's private meetings, Outlook mail or
 * calendar content (only emails someone saved to company records, which are shared records).
 */
import type Database from 'better-sqlite3'

export const BACKUP_FORMAT = 'newport-crm-backup'
export const BACKUP_SCHEMA_VERSION = 3
/** Base64 grows files by a third; this keeps one download a manageable size. */
export const BACKUP_FILE_CAP = 200 * 1024 * 1024

export interface BackupViewer {
  role: string
  userName: string
  email?: string | null
  /** Verified Microsoft account id; private meetings are keyed by it. */
  subject: string | null
}

export interface BackupOptions {
  files: boolean
  privateMeetings: boolean
  collections: readonly string[]
}

const legacyTranscript = (id: string) => id.startsWith('meeting-transcript-')

export function canExport(role: string | undefined): boolean {
  return role === 'admin' || role === 'partner'
}

export function buildBackup(db: Database.Database, viewer: BackupViewer, options: BackupOptions, now = new Date()) {
  const collections: Record<string, Record<string, unknown>[]> = {}
  const revisions: Record<string, Record<string, number>> = {}
  for (const name of options.collections) {
    const rows = db.prepare(`SELECT id, data, rev FROM workspace_records WHERE collection = ? AND deleted = 0 ORDER BY id`).all(name) as { id: string; data: string; rev: number }[]
    collections[name] = rows.map((row) => ({ ...(JSON.parse(row.data) as Record<string, unknown>), id: row.id }))
    revisions[name] = Object.fromEntries(rows.map((row) => [row.id, row.rev]))
  }

  // Files the records point at that are not in the CRM's own store (links only).
  const external: { collection: string; id: string; name: string; kind: string }[] = []
  for (const doc of collections.documents ?? []) {
    const storage = String(doc.storage ?? '')
    if (storage === 'onedrive' || storage === 'url') external.push({ collection: 'documents', id: String(doc.id), name: String(doc.fileName || doc.name || doc.id), kind: storage === 'onedrive' ? 'OneDrive / SharePoint link (file not in the CRM store)' : 'Link only' })
  }

  const files: { id: string; name: string; contentType: string; size: number; updatedAt: string; base64: string }[] = []
  const omitted: { id: string; name: string; size: number; reason: string }[] = []
  if (options.files) {
    const meta = db.prepare(`SELECT doc_id, name, content_type, size, updated_at FROM workspace_files ORDER BY doc_id`).all() as { doc_id: string; name: string; content_type: string; size: number; updated_at: string }[]
    let used = 0
    const read = db.prepare(`SELECT data FROM workspace_files WHERE doc_id = ?`)
    for (const row of meta) {
      if (legacyTranscript(row.doc_id)) continue
      if (used + row.size > BACKUP_FILE_CAP) {
        omitted.push({ id: row.doc_id, name: row.name, size: row.size, reason: 'Over the backup size limit; download it from the CRM separately.' })
        continue
      }
      const blob = (read.get(row.doc_id) as { data: Buffer }).data
      used += row.size
      files.push({ id: row.doc_id, name: row.name, contentType: row.content_type, size: row.size, updatedAt: row.updated_at, base64: Buffer.from(blob).toString('base64') })
    }
  }

  let myMeetings: Record<string, unknown>[] = []
  const myMeetingFiles: { meetingId: string; kind: string; name: string; contentType: string; size: number; base64: string }[] = []
  if (options.privateMeetings && viewer.subject) {
    const rows = db.prepare(`SELECT id, data FROM private_meetings WHERE owner_subject = ? AND deleted = 0 ORDER BY id`).all(viewer.subject) as { id: string; data: string }[]
    myMeetings = rows.map((row) => ({ ...(JSON.parse(row.data) as Record<string, unknown>), id: row.id }))
    if (options.files) {
      const meetingFiles = db.prepare(`SELECT meeting_id, kind, name, content_type, size, data FROM private_meeting_files WHERE owner_subject = ?`).all(viewer.subject) as { meeting_id: string; kind: string; name: string; content_type: string; size: number; data: Buffer }[]
      for (const row of meetingFiles) myMeetingFiles.push({ meetingId: row.meeting_id, kind: row.kind, name: row.name, contentType: row.content_type, size: row.size, base64: Buffer.from(row.data).toString('base64') })
    }
  }

  const audit =
    viewer.role === 'admin'
      ? (db.prepare(`SELECT at, actor_name AS actor, collection, record_id AS recordId, action, changed_fields AS changedFields, rev, batch_id AS batchId FROM workspace_audit ORDER BY id`).all() as Record<string, unknown>[])
      : null

  const counts = Object.fromEntries(Object.entries(collections).map(([name, rows]) => [name, rows.length]))
  return {
    format: BACKUP_FORMAT,
    schemaVersion: BACKUP_SCHEMA_VERSION,
    exportedAt: now.toISOString(),
    exportedBy: { name: viewer.userName, email: viewer.email ?? null, role: viewer.role },
    collections,
    revisions,
    files,
    myMeetings,
    myMeetingFiles,
    audit,
    manifest: {
      counts,
      files: { included: files.length, includedBytes: files.reduce((n, f) => n + f.size, 0), omitted, external },
      myMeetings: viewer.subject
        ? `${myMeetings.length} of your own private Meeting History entries. Other people's private meetings are never included.`
        : 'No private meetings: this session has no verified Microsoft account.',
      audit: audit ? `${audit.length} shared-change audit entries (administrators only).` : 'Audit trail not included (administrators only).',
      excluded: ['Sessions, tokens and passwords', "Other people's private meetings", 'Outlook mailbox, drafts and calendar events (only emails saved to company records are included, as engagements)'],
    },
  }
}
