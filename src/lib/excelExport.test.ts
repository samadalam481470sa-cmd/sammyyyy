import { describe, expect, it } from 'vitest'
import * as XLSX from 'xlsx'
import { buildExportSheets, buildWorkbook, safeCell, type ExportData } from './excelExport'

const now = new Date(2026, 11, 2, 12)
const data: ExportData = {
  companies: [
    { id: 'co-a', name: 'Company A', organizationType: 'MGA/MGU', classification: 'Prospect', status: 'Active', primaryOwnerId: 'lead-mary', additionalOwnerIds: [] },
    { id: 'co-b', name: 'Company B', organizationType: 'MGA/MGU', classification: 'Client', status: 'Active', primaryOwnerId: null, additionalOwnerIds: [] },
    { id: 'co-r', name: 'Bank R', organizationType: 'Investment Banker', classification: 'Client', status: 'Active', primaryOwnerId: null, additionalOwnerIds: [] },
  ] as never,
  opportunities: [
    { id: 'opp-1', projectNumber: 1, projectName: 'Project One', status: 'Active', stage: 'NDA', dealLead: 'Mary Sbaschnig', nwp: 1000, pfEbitda: 100, netRevenue: 0, createdAt: '2026-10-01T12:00:00Z', companyLinks: [{ companyId: 'co-a', role: 'Acquisition Target' }, { companyId: 'co-r', role: 'Investment Banker' }] },
    { id: 'opp-2', projectNumber: 2, projectName: '=HYPERLINK("x")', status: 'Pending', stage: 'NDA', dealLead: '', nwp: 500, pfEbitda: 50, netRevenue: 0, createdAt: '2026-11-01T12:00:00Z', companyLinks: [{ companyId: 'co-b', role: 'Acquisition Target' }] },
  ] as never,
  contacts: [{ id: 'con-1', name: 'Jordan Ellison', companyId: 'co-a' }, { id: 'con-2', name: 'Gone', companyId: 'co-a', deletedAt: '2026-11-01' }] as never,
  tasks: [{ id: 't1', action: 'Call', companyId: null, opportunityId: 'opp-1', status: 'Done', completedAt: '2026-11-02T00:00:00Z', archivedAt: '2026-11-02T00:00:00Z' }, { id: 't2', action: 'Other co', companyId: 'co-b', opportunityId: null, status: 'Open' }] as never,
  followUps: [{ id: 'f1', companyId: 'co-a', engagementId: 'e2', opportunityId: null, action: 'Countersign', status: 'Suggested' }] as never,
  engagements: [
    { id: 'e1', companyId: 'co-a', opportunityId: 'opp-1', type: 'Meeting', title: 'Kickoff', occurredAt: '2026-11-20T15:00:00Z', source: { kind: 'meeting' }, participantContactIds: ['con-1'], attachments: [], transcript: 'Hello', meetingSummary: 'Summary' },
    { id: 'e2', companyId: 'co-a', opportunityId: null, type: 'Email', title: 'Re: NDA', occurredAt: '2026-11-21T15:00:00Z', source: { kind: 'email' }, participantContactIds: [], attachments: [], emailMessages: [{ messageId: 'm1', subject: 'Re: NDA', from: 'a@x', to: ['b@y'], sentAt: '2026-11-21T15:00:00Z', bodyText: 'Body', attachments: [] }, { messageId: 'm2', subject: 'Re: NDA', from: 'b@y', to: ['a@x'], sentAt: '2026-11-22T15:00:00Z', bodyText: 'Reply', attachments: [] }] },
    { id: 'e3', companyId: 'co-b', opportunityId: null, type: 'Note', title: 'B note', occurredAt: '2026-11-22T15:00:00Z', source: { kind: 'manual' }, participantContactIds: [], attachments: [] },
  ] as never,
  documents: [{ id: 'd1', name: 'NDA', companyId: 'co-a', opportunityId: null, storage: 'onedrive', webUrl: 'https://contoso.sharepoint.com/nda' }] as never,
  dealLeads: [{ id: 'lead-mary', name: 'Mary Sbaschnig', status: 'Active' }] as never,
  activity: [],
  audit: null,
}
const sheet = (sheets: ReturnType<typeof buildExportSheets>, name: string) => sheets.find((s) => s.name === name)

describe('Excel export', () => {
  it('only the chosen categories and records', () => {
    const sheets = buildExportSheets(data, { opportunities: ['opp-1'], contacts: null }, { now })
    expect(sheets.map((s) => s.name)).toEqual(['Opportunities', 'Contacts'])
    expect(sheet(sheets, 'Opportunities')!.rows.map((r) => r['Opportunity ID'])).toEqual(['opp-1'])
    expect(sheet(sheets, 'Contacts')!.rows.map((r) => r['Contact ID'])).toEqual(['con-1'])
  })

  it('a company filter is applied before rows are chosen, across categories', () => {
    const sheets = buildExportSheets(data, { tasks: null, engagements: null, opportunities: null }, { companyIds: ['co-b'], now })
    expect(sheet(sheets, 'Opportunities')!.rows.map((r) => r['Opportunity ID'])).toEqual(['opp-2'])
    expect(sheet(sheets, 'Tasks')!.rows.map((r) => r['Task ID'])).toEqual(['t2'])
    expect(sheet(sheets, 'Engagements')!.rows.map((r) => r['Engagement ID'])).toEqual(['e3'])
  })

  it('saved emails are only engagements saved to records, one row per saved message; meetings only company ones', () => {
    const sheets = buildExportSheets(data, { emails: null, meetings: null, engagements: null }, { now })
    expect(sheet(sheets, 'Saved Emails')!.rows.map((r) => r.Body)).toEqual(['Body', 'Reply'])
    expect(sheet(sheets, 'Company Meetings')!.rows.map((r) => r['Engagement ID'])).toEqual(['e1'])
    expect(sheet(sheets, 'Engagements')!.rows.some((r) => r.Type === 'Email')).toBe(false)
  })

  it('keeps ids and readable names across sheets, shows Done consistently and marks link-only documents', () => {
    const sheets = buildExportSheets(data, { tasks: null, documents: null, opportunities: null }, { now })
    expect(sheet(sheets, 'Tasks')!.rows[0]).toMatchObject({ 'Task ID': 't1', Company: 'Company A', 'Company ID': 'co-a', Project: 'Project One', Status: 'Done' })
    expect(sheet(sheets, 'AI Follow-Ups')!.rows[0]).toMatchObject({ 'From Engagement ID': 'e2', 'Company ID': 'co-a' })
    expect(sheet(sheets, 'Documents')!.rows[0]).toMatchObject({ 'Stored In': 'OneDrive / SharePoint link' })
    expect(sheet(sheets, 'Opportunities')!.rows[0]['Linked Companies (role)']).toBe('Company A (Acquisition Target), Bank R (Investment Banker)')
  })

  it('reports count each deal once even when it is linked to two companies', () => {
    const sheets = buildExportSheets(data, { reports: null }, { now })
    const combined = sheet(sheets, 'Report Summary')!.rows.find((r) => r.Item === 'Active + Pending' && String(r.Section).startsWith('Financials'))
    expect(combined).toMatchObject({ NWP: 1500, 'PF EBITDA': 150 })
  })

  it('never writes text a spreadsheet would run as a formula', () => {
    expect(safeCell('=HYPERLINK("x")')).toBe(`'=HYPERLINK("x")`)
    expect(safeCell('+1')).toBe("'+1")
    expect(safeCell(42)).toBe(42)
    const sheets = buildExportSheets(data, { opportunities: ['opp-2'] }, { now })
    expect(sheet(sheets, 'Opportunities')!.rows[0].Project).toBe(`'=HYPERLINK("x")`)
  })

  it('builds one workbook with an About sheet, named sheets, currency and date formats', () => {
    const sheets = buildExportSheets(data, { opportunities: null, companies: [] }, { now })
    const book = buildWorkbook(sheets, { exportedAt: now, exportedBy: 'Mahad', filters: [] })
    expect(book.SheetNames).toEqual(['About', 'Companies', 'Opportunities'])
    const ws = book.Sheets.Opportunities
    const header = XLSX.utils.sheet_to_json<string[]>(ws, { header: 1 })[0]
    const nwpCol = header.indexOf('NWP')
    expect(ws[XLSX.utils.encode_cell({ r: 1, c: nwpCol })].z).toBe('$#,##0')
    expect(XLSX.utils.sheet_to_json<string[]>(book.Sheets.Companies, { header: 1 })[0][0]).toMatch(/No records/)
    const written = XLSX.write(book, { type: 'array', bookType: 'xlsx' })
    expect(written.byteLength).toBeGreaterThan(1000)
  })
})
