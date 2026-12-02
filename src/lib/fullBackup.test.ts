import { describe, expect, it } from 'vitest'
import { BACKUP_VERSION_ERROR, meetingsForImporter, parseBackupFile } from './fullBackup'
import { compareImport, selectImportRows, type Current } from './safeImport'
import { companyMetrics } from './companies'

/** A Full Backup like the server makes: Company A with a deal, contact, task, saved email, follow-up and a document file. */
function fixture(extra: Record<string, unknown> = {}) {
  return {
    format: 'newport-crm-backup',
    schemaVersion: 3,
    exportedAt: '2026-12-02T18:00:00.000Z',
    exportedBy: { name: 'Mahad', email: 'mahad@newport.test', role: 'admin' },
    collections: {
      companies: [{ id: 'co-a', name: 'Company A', status: 'Active' }, { id: 'co-bank', name: 'Bank R', status: 'Active' }],
      opportunities: [{ id: 'opp-1', projectName: 'Project One', entityName: 'Company A', status: 'Active', nwp: 1000, pfEbitda: 100, companyLinks: [{ companyId: 'co-a', role: 'Acquisition Target' }, { companyId: 'co-bank', role: 'Investment Banker' }] }],
      contacts: [{ id: 'con-1', name: 'Jordan Ellison', email: 'jordan@company-a.example', companyId: 'co-a', opportunityIds: ['opp-1'] }],
      tasks: [{ id: 'task-1', action: 'Send data request', companyId: 'co-a', opportunityId: 'opp-1', status: 'Open', dueDate: '2026-12-10' }],
      documents: [{ id: 'doc-1', name: 'NDA', companyId: 'co-a', opportunityId: null, fileKey: 'doc-1.f1', storage: 'local' }],
      engagements: [{ id: 'eng-1', companyId: 'co-a', opportunityId: 'opp-1', type: 'Email', title: 'Re: NDA', occurredAt: '2026-12-01', source: { kind: 'email' }, attachments: [], emailMessages: [{ messageId: 'm1', attachments: [{ fileId: 'eng-file-1', name: 'nda.pdf' }] }] }],
      followUps: [{ id: 'fu-1', companyId: 'co-a', engagementId: 'eng-1', action: 'Countersign NDA', status: 'Suggested', fingerprint: 'countersign nda|eng-1' }],
      dealLeads: [{ id: 'lead-mary', name: 'Mary Sbaschnig', status: 'Active' }],
      activity: [],
    },
    files: [{ id: 'doc-1.f1', name: 'nda.pdf', contentType: 'application/pdf', size: 3, base64: 'YWJj' }, { id: 'eng-file-1', name: 'nda.pdf', contentType: 'application/pdf', size: 3, base64: 'YWJj' }],
    myMeetings: [{ id: 'mtg-1', subject: 'Kickoff', start: '2026-11-20T15:00:00Z' }],
    audit: null,
    manifest: { counts: {}, files: { included: 2, includedBytes: 6, omitted: [], external: [] }, myMeetings: '', audit: '', excluded: [] },
    ...extra,
  }
}
const parse = (value: unknown) => {
  const out = parseBackupFile(JSON.stringify(value))
  if (!out.ok) throw new Error(out.error)
  return out.database
}

describe('Full Backup file', () => {
  it('reads every collection, files and the owner of the private meetings', () => {
    const db = parse(fixture())
    expect([db.companies?.length, db.engagements?.length, db.followUps?.length, db.files.length, db.myMeetings.length]).toEqual([2, 1, 1, 2, 1])
    expect(db.exportedByEmail).toBe('mahad@newport.test')
  })

  it('still reads an older schema-2 database download, with a note about what it lacks', () => {
    const db = parse({ schemaVersion: 2, exportedAt: '', opportunities: [{ id: 'o' }], tasks: [], contacts: [], documents: [], activity: [] })
    expect(db.companies).toEqual([])
    expect(db.notes.join(' ')).toMatch(/before company records existed/)
  })

  it('rejects newer versions, wrong formats and records without ids', () => {
    expect(parseBackupFile(JSON.stringify({ ...fixture(), schemaVersion: 9 }))).toEqual({ ok: false, error: BACKUP_VERSION_ERROR })
    expect(parseBackupFile('not json').ok).toBe(false)
    expect(parseBackupFile(JSON.stringify({ schemaVersion: 3, collections: {} })).ok).toBe(false)
    const bad = fixture()
    ;(bad.collections.companies as unknown[]).push({ name: 'no id' })
    expect(parseBackupFile(JSON.stringify(bad)).ok).toBe(false)
  })

  it('private meetings only go back to the account that made the backup', () => {
    const db = parse(fixture())
    expect(meetingsForImporter(db, 'MAHAD@newport.test', false).meetings).toHaveLength(1)
    const other = meetingsForImporter(db, 'stephen@newport.test', false)
    expect(other.meetings).toEqual([])
    expect(other.note).toMatch(/not imported/)
  })
})

describe('backup → preview → restore (isolated in-memory database)', () => {
  /** Applies chosen rows to a fresh store exactly in restore order, like the shared server would. */
  function restoreInto(store: Current & Record<string, { id: string }[]>, rows: { collection: string; id: string; data: Record<string, unknown> }[]) {
    const order: string[] = []
    for (const row of rows) {
      const list = (store[row.collection] ??= [])
      const i = list.findIndex((r) => r.id === row.id)
      if (i >= 0) list[i] = row.data as { id: string }
      else list.push(row.data as { id: string })
      order.push(row.collection)
    }
    return order
  }

  it('restores every collection with links intact, parents first, no double counting', () => {
    const db = parse(fixture())
    const empty: Current = {}
    const preview = compareImport(db, empty, 'backup.json')
    expect(preview.broken).toEqual([])
    expect(preview.counts.new).toBe(10)
    const { rows, skipped } = selectImportRows(preview, { includeChanged: false, includeDuplicates: false }, empty)
    expect(skipped).toEqual([])
    const store: Current & Record<string, { id: string }[]> = {}
    const order = restoreInto(store, rows)
    expect(order.indexOf('companies')).toBeLessThan(order.indexOf('opportunities'))
    expect(order.lastIndexOf('opportunities')).toBeLessThan(order.indexOf('engagements'))
    expect(order.indexOf('engagements')).toBeLessThan(order.indexOf('followUps'))
    const ids = (name: string) => new Set((store[name] ?? []).map((r) => r.id))
    const opp = store.opportunities![0] as unknown as { companyLinks: { companyId: string }[] }
    expect(opp.companyLinks.every((l) => ids('companies').has(l.companyId))).toBe(true)
    expect(ids('opportunities').has((store.engagements![0] as unknown as { opportunityId: string }).opportunityId)).toBe(true)
    expect(ids('engagements').has((store.followUps![0] as unknown as { engagementId: string }).engagementId)).toBe(true)
    // One deal linked to two companies: the target company total counts it once, the bank is not a target.
    expect(companyMetrics('co-a', store.opportunities as never).nwp).toBe(1000)
    // Running the same restore again changes nothing.
    const again = compareImport(db, store, 'backup.json')
    expect(again.counts).toEqual({ new: 0, same: 10, changed: 0, duplicate: 0 })
  })

  it('a record whose parent is missing everywhere is reported and left out', () => {
    const value = fixture()
    ;(value.collections.tasks as Record<string, unknown>[]).push({ id: 'task-orphan', action: 'Orphan', companyId: 'co-gone', status: 'Open' })
    const preview = compareImport(parse(value), {}, 'backup.json')
    expect(preview.broken.map((b) => b.id)).toEqual(['task-orphan'])
    expect(preview.rows.some((r) => r.id === 'task-orphan')).toBe(false)
  })

  it('partial import: a duplicate company left out also leaves out the records that link to it', () => {
    const db = parse(fixture())
    const current: Current = { companies: [{ id: 'co-existing', name: 'Company A' } as { id: string }] }
    const preview = compareImport(db, current, 'backup.json')
    expect(preview.rows.find((r) => r.id === 'co-a')?.kind).toBe('duplicate')
    const { rows, skipped } = selectImportRows(preview, { includeChanged: false, includeDuplicates: false }, current)
    expect(skipped.map((r) => r.id).sort()).toEqual(['con-1', 'doc-1', 'eng-1', 'fu-1', 'opp-1', 'task-1'].sort())
    expect(rows.map((r) => r.id).sort()).toEqual(['co-bank', 'lead-mary', 'mtg-1'].sort())
    const all = selectImportRows(preview, { includeChanged: false, includeDuplicates: true }, current)
    expect(all.skipped).toEqual([])
  })
})
