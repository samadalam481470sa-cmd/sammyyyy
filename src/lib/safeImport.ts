/**
 * Reviewed import of a backup file into live records. It never deletes anything, and a record
 * already saved is only replaced when the person ticks that choice on the review screen.
 */
import type { PortableDatabase } from '@/lib/portableDatabase'
import type { BackupFile, BackupManifest } from '@/lib/fullBackup'

/**
 * Restore order: records are written parents first (companies, then deals, people, work, files,
 * engagements, follow-ups), so no record ever points at something not yet restored.
 * myMeetings is the importing person's own private Meeting History, restored to their account only.
 */
export const IMPORT_COLLECTIONS = ['companies', 'dealLeads', 'opportunities', 'contacts', 'tasks', 'documents', 'engagements', 'followUps', 'myMeetings'] as const
export type ImportCollection = (typeof IMPORT_COLLECTIONS)[number]

/** new: no record has this id. same: nothing to do. changed: this id differs. duplicate: a new id that repeats an existing record. */
export type ImportKind = 'new' | 'same' | 'changed' | 'duplicate'

export interface ImportRow {
  collection: ImportCollection
  id: string
  kind: ImportKind
  label: string
  data: Record<string, unknown>
  /** For changed rows: the file's copy was edited after the saved one. */
  fileIsNewer?: boolean
}

export interface ImportPreview {
  fileName: string
  rows: ImportRow[]
  counts: Record<ImportKind, number>
  /** Rows that point at a company, deal or engagement that is in neither the CRM nor the file. */
  broken: { collection: ImportCollection; id: string; label: string; reason: string }[]
  files: BackupFile[]
  manifest: BackupManifest | null
  notes: string[]
}

export interface ImportOptions {
  includeChanged: boolean
  includeDuplicates: boolean
}

export interface ImportResult {
  /** Rows left out because a record they link to was not imported (e.g. a skipped duplicate). */
  skipped?: number
  filesRestored?: number
  added: number
  replaced: number
  /** Someone deleted these on purpose, so the file did not bring them back. */
  keptDeleted: number
  failed: string[]
}

type Row = Record<string, unknown>
export type Current = Partial<Record<ImportCollection, { id: string }[]>>

const DERIVED = new Set(['updatedAt', 'nextAction', 'nextActionDate', 'nextActionTaskId', 'attentionReasons'])

function comparable(row: Row): string {
  const keys = Object.keys(row).filter((key) => !DERIVED.has(key)).sort()
  return JSON.stringify(keys.map((key) => [key, row[key] ?? null]))
}

const clean = (value: unknown) => String(value ?? '').trim().toLowerCase()

/** What makes two records the same real-world thing when their ids differ. */
function identity(collection: ImportCollection, row: Row): string {
  switch (collection) {
    case 'opportunities':
      return clean(row.projectName) && `${clean(row.projectName)}|${clean(row.entityName)}`
    case 'tasks':
      return clean(row.action) && `${clean(row.action)}|${clean(row.opportunityId)}|${clean(row.dueDate)}`
    case 'documents':
      return clean(row.name) && `${clean(row.name)}|${clean(row.opportunityId)}`
    case 'contacts':
      return clean(row.email) || clean(row.name)
    case 'dealLeads':
      return clean(row.email) || clean(row.name)
    case 'companies':
      return clean(row.name)
    case 'engagements':
      return clean(row.title) && `${clean(row.title)}|${clean(row.companyId)}|${clean(row.occurredAt)}`
    case 'followUps':
      return clean(row.fingerprint) || (clean(row.action) && `${clean(row.action)}|${clean(row.engagementId)}`)
    case 'myMeetings':
      return clean(row.subject) && `${clean(row.subject)}|${clean(row.start)}`
  }
}

function labelOf(row: Row, id: string): string {
  const value = row.projectName ?? row.action ?? row.name ?? row.title ?? row.subject
  return typeof value === 'string' && value.trim() ? value.trim() : id
}

/** Links a record needs: [collection it points into, id]. */
export function referencesOf(collection: ImportCollection, row: Row): [ImportCollection, string][] {
  const refs: [ImportCollection, string][] = []
  const add = (target: ImportCollection, value: unknown) => {
    if (typeof value === 'string' && value) refs.push([target, value])
  }
  if (collection === 'opportunities') for (const link of (row.companyLinks as { companyId?: string }[] | undefined) ?? []) add('companies', link.companyId)
  if (collection === 'contacts') add('companies', row.companyId)
  if (collection === 'tasks' || collection === 'documents') {
    add('companies', row.companyId)
    add('opportunities', row.opportunityId)
  }
  if (collection === 'engagements') {
    add('companies', row.companyId)
    add('opportunities', row.opportunityId)
  }
  if (collection === 'followUps') {
    add('companies', row.companyId)
    add('engagements', row.engagementId)
  }
  return refs
}

type CompareInput = PortableDatabase & { myMeetings?: Row[]; files?: BackupFile[]; manifest?: BackupManifest | null; notes?: string[] }

export function compareImport(database: CompareInput, current: Current, fileName: string): ImportPreview {
  const rows: ImportRow[] = []
  for (const collection of IMPORT_COLLECTIONS) {
    const incoming = (database[collection] ?? []) as unknown as Row[]
    const saved = (current[collection] ?? []) as unknown as Row[]
    const byId = new Map(saved.map((row) => [String(row.id), row]))
    const identities = new Set(saved.map((row) => identity(collection, row)).filter(Boolean))
    const seen = new Set<string>()
    for (const row of incoming) {
      const id = String(row?.id ?? '')
      if (!id || seen.has(id)) continue
      seen.add(id)
      const existing = byId.get(id)
      const label = labelOf(row, id)
      if (existing) {
        if (comparable(existing) === comparable(row)) rows.push({ collection, id, kind: 'same', label, data: row })
        else rows.push({ collection, id, kind: 'changed', label, data: row, fileIsNewer: String(row.updatedAt ?? '') > String(existing.updatedAt ?? '') })
        continue
      }
      const who = identity(collection, row)
      rows.push({ collection, id, kind: who && identities.has(who) ? 'duplicate' : 'new', label, data: row })
    }
  }
  // A link must resolve to a record already saved or in this file; otherwise the row cannot restore.
  const known = new Map<ImportCollection, Set<string>>()
  for (const collection of IMPORT_COLLECTIONS) known.set(collection, new Set([...(current[collection] ?? []).map((r) => r.id), ...rows.filter((r) => r.collection === collection).map((r) => r.id)]))
  const broken: ImportPreview['broken'] = []
  const ok = rows.filter((row) => {
    const missing = referencesOf(row.collection, row.data).find(([target, id]) => !known.get(target)?.has(id))
    if (!missing || row.kind === 'same') return true
    broken.push({ collection: row.collection, id: row.id, label: row.label, reason: `links to ${missing[0] === 'companies' ? 'a company' : missing[0] === 'opportunities' ? 'an opportunity' : 'an engagement'} (${missing[1]}) that is not in the CRM or in this file` })
    return false
  })
  const counts: Record<ImportKind, number> = { new: 0, same: 0, changed: 0, duplicate: 0 }
  for (const row of ok) counts[row.kind] += 1
  return { fileName, rows: ok, counts, broken, files: database.files ?? [], manifest: database.manifest ?? null, notes: database.notes ?? [] }
}

/**
 * The rows an import writes, in restore order. A row whose link points at a record that will not be
 * imported (a duplicate left out, a changed record not chosen) is skipped instead of being left dangling.
 */
export function selectImportRows(preview: ImportPreview, options: ImportOptions, current: Current): { rows: ImportRow[]; skipped: ImportRow[] } {
  const chosen = preview.rows.filter((row) => row.kind === 'new' || (options.includeChanged && row.kind === 'changed') || (options.includeDuplicates && row.kind === 'duplicate'))
  const willExist = new Map<ImportCollection, Set<string>>()
  for (const collection of IMPORT_COLLECTIONS) willExist.set(collection, new Set([...(current[collection] ?? []).map((r) => r.id), ...chosen.filter((r) => r.collection === collection).map((r) => r.id)]))
  const rows: ImportRow[] = []
  const skipped: ImportRow[] = []
  // Walk parents first so a skipped parent also skips its children.
  for (const collection of IMPORT_COLLECTIONS) {
    for (const row of chosen.filter((r) => r.collection === collection)) {
      const dangling = referencesOf(collection, row.data).some(([target, id]) => !willExist.get(target)?.has(id))
      if (dangling) {
        skipped.push(row)
        willExist.get(collection)?.delete(row.id)
      } else rows.push(row)
    }
  }
  return { rows, skipped }
}
