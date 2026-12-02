import { describe, expect, it } from 'vitest'
import type { DocumentRecord } from '@/data/mockModules'
import { allFileKeys, documentsForScope, entryName, fileChangePatch, newFileKey } from './documentEntries'

const doc = (id: string, extra: Partial<DocumentRecord> = {}) =>
  ({ id, name: '', docType: 'Other', opportunityId: null, projectName: '', status: 'Draft', confidentiality: 'Confidential', uploadedBy: 'Ann', link: '', uploadedAt: '2026-11-01', notes: '', ...extra }) as DocumentRecord

describe('document entries', () => {
  it('keeps company and opportunity documents apart', () => {
    const docs = [doc('a', { companyId: 'c1' }), doc('b', { companyId: 'c1', opportunityId: 'o1' }), doc('c', { opportunityId: 'o1' }), doc('d', { companyId: 'c2' })]
    expect(documentsForScope(docs, { kind: 'company', id: 'c1' }).map((d) => d.id)).toEqual(['a'])
    expect(documentsForScope(docs, { kind: 'opportunity', id: 'o1' }).map((d) => d.id)).toEqual(['b', 'c'])
  })

  it('names older preset-slot records after their slot', () => {
    expect(entryName(doc('x', { docType: 'NDA' }))).toBe('Non-Disclosure Agreement')
    expect(entryName(doc('x', { docType: 'teaser' }))).toBe('Confidential Information Memorandum')
    expect(entryName(doc('x', { name: '  Signed NDA ', docType: 'NDA' }))).toBe('Signed NDA')
  })

  const now = new Date('2026-12-02T15:00:00.000Z')
  const file = { fileName: 'v2.pdf', fileSize: 10, fileType: 'pdf', fileKey: newFileKey('d1', now) }

  it('a first upload records who uploaded it and keeps no version', () => {
    const patch = fileChangePatch(doc('d1'), { kind: 'upload', file }, 'Bea', now)
    expect(patch).toMatchObject({ fileName: 'v2.pdf', uploadedBy: 'Bea', modifiedBy: 'Bea', fileKey: file.fileKey })
    expect(patch.versions).toBeUndefined()
    expect(patch.replacedAt).toBeUndefined()
  })

  it('replacing a file keeps the old one in version history', () => {
    const existing = doc('d1', { fileName: 'v1.pdf', fileSize: 5, storage: 'local' })
    const patch = fileChangePatch(existing, { kind: 'upload', file }, 'Bea', now)
    expect(patch.versions).toHaveLength(1)
    expect(patch.versions?.[0]).toMatchObject({ fileName: 'v1.pdf', fileKey: 'd1', uploadedBy: 'Ann', endedBy: 'Bea', endedReason: 'replaced' })
    expect(patch).toMatchObject({ replacedBy: 'Bea', replacedAt: now.toISOString(), fileName: 'v2.pdf' })
    expect(allFileKeys({ ...existing, ...patch } as DocumentRecord).sort()).toEqual(['d1', file.fileKey].sort())
  })

  it('removing a file empties the entry but keeps the file in history', () => {
    const existing = doc('d1', { fileName: 'v1.pdf', fileSize: 5, storage: 'local' })
    const patch = fileChangePatch(existing, { kind: 'remove' }, 'Bea', now)
    expect(patch).toMatchObject({ fileName: '', storage: 'none' })
    expect(patch.versions?.[0].endedReason).toBe('removed')
  })
})
