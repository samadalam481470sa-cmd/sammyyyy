import { useEffect, useMemo, useState } from 'react'
import * as XLSX from 'xlsx'
import { FileSpreadsheet, Loader2 } from 'lucide-react'
import { useAuth } from '@/auth/AuthContext'
import { useData } from '@/data/DataContext'
import { useContacts } from '@/hooks/useContacts'
import { useCompanies, useEngagements, useFollowUps } from '@/hooks/useCompanyData'
import { useDealLeads } from '@/hooks/useDealLeads'
import { CenteredModal, ModalHeader } from '@/components/shared/Overlay'
import { fetchWorkspaceBackup } from '@/lib/workspaceSync'
import { dealIdFromOpportunity } from '@/lib/dealId'
import { buildExportSheets, buildWorkbook, EXPORT_CATEGORIES, excelExportFilename, selectRecords, type ExportCategory, type ExportData, type ExportSelection } from '@/lib/excelExport'

/** Rows above this are refused, so the browser does not stall on a giant workbook. */
const ROW_LIMIT = 100_000
const SENSITIVE: ExportCategory[] = ['emails', 'meetings', 'activity']

function serverData(raw: unknown): ExportData {
  const backup = raw as { collections?: Record<string, unknown[]>; audit?: Record<string, unknown>[] | null }
  const c = backup.collections ?? {}
  return {
    companies: (c.companies ?? []) as never,
    opportunities: (c.opportunities ?? []) as never,
    contacts: (c.contacts ?? []) as never,
    tasks: (c.tasks ?? []) as never,
    followUps: (c.followUps ?? []) as never,
    engagements: (c.engagements ?? []) as never,
    documents: (c.documents ?? []) as never,
    dealLeads: (c.dealLeads ?? []) as never,
    activity: (c.activity ?? []) as never,
    audit: backup.audit ?? null,
  }
}

/** Export Excel: choose categories (and optionally records), then download one .xlsx workbook. */
export function ExcelExportDialog({ open, onClose, shared }: { open: boolean; onClose: () => void; shared: boolean }) {
  const { user } = useAuth()
  const local = useData()
  const contacts = useContacts()
  const companies = useCompanies()
  const engagements = useEngagements()
  const followUps = useFollowUps()
  const { leads } = useDealLeads()
  const [data, setData] = useState<ExportData | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [mode, setMode] = useState<'all' | 'select'>('all')
  const [selection, setSelection] = useState<ExportSelection>({})
  const [picking, setPicking] = useState<ExportCategory | null>(null)
  const [pickSearch, setPickSearch] = useState('')
  const [companyFilter, setCompanyFilter] = useState<string[]>([])
  const [confirmed, setConfirmed] = useState(false)
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  // The records come from the server snapshot (role checked there); with no server, from this browser.
  useEffect(() => {
    if (!open) return
    setData(null)
    setLoadError(null)
    setNote(null)
    setError(null)
    if (!shared) {
      setData({ companies: companies.items, opportunities: local.opportunities, contacts: contacts.items, tasks: local.tasks, followUps: followUps.items, engagements: engagements.items, documents: local.documents, dealLeads: leads, activity: local.activity, audit: null })
      return
    }
    let live = true
    fetchWorkspaceBackup({ files: false, privateMeetings: false })
      .then((raw) => live && setData(serverData(raw)))
      .catch((err: unknown) => live && setLoadError(err instanceof Error ? err.message : 'The records could not be loaded for export.'))
    return () => {
      live = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, shared])

  const effective: ExportSelection = useMemo(() => (mode === 'all' ? Object.fromEntries(EXPORT_CATEGORIES.map((c) => [c.id, null])) : selection), [mode, selection])
  const sheets = useMemo(() => (data ? buildExportSheets(data, effective, { companyIds: companyFilter }) : []), [data, effective, companyFilter])
  const totalRows = sheets.reduce((n, s) => n + s.rows.length, 0)
  const sensitive = SENSITIVE.some((c) => c in effective)
  const chosenCount = Object.keys(effective).length
  const canExport = Boolean(data) && chosenCount > 0 && totalRows <= ROW_LIMIT && (!sensitive || confirmed) && !busy

  const recordsOf = (category: ExportCategory): { id: string; label: string; detail?: string }[] => {
    if (!data) return []
    const all = selectRecords(data, { [category]: null }, { companyIds: companyFilter })
    switch (category) {
      case 'companies':
        return all.companies.map((c) => ({ id: c.id, label: c.name, detail: c.organizationType }))
      case 'opportunities':
        return all.opportunities.map((o) => ({ id: o.id, label: o.projectName, detail: `${dealIdFromOpportunity(o)} · ${o.status}` }))
      case 'contacts':
        return all.contacts.map((c) => ({ id: c.id, label: c.name, detail: c.company }))
      case 'tasks':
        return all.tasks.map((t) => ({ id: t.id, label: t.action, detail: t.status }))
      case 'engagements':
        return all.engagements.map((e) => ({ id: e.id, label: e.title, detail: e.type }))
      case 'emails':
        return all.emails.map((e) => ({ id: e.id, label: e.title, detail: e.occurredAt.slice(0, 10) }))
      case 'meetings':
        return all.meetings.map((e) => ({ id: e.id, label: e.title, detail: e.occurredAt.slice(0, 10) }))
      case 'documents':
        return all.documents.map((d) => ({ id: d.id, label: d.name || d.fileName || d.id, detail: d.opportunityId ? 'Opportunity' : 'Company' }))
      case 'dealLeads':
        return all.dealLeads.map((l) => ({ id: l.id, label: l.name, detail: l.status }))
      default:
        return []
    }
  }

  const toggleCategory = (id: ExportCategory) =>
    setSelection((prev) => {
      const next = { ...prev }
      if (id in next) delete next[id]
      else next[id] = null
      return next
    })
  const setRecords = (id: ExportCategory, ids: string[] | null) => setSelection((prev) => ({ ...prev, [id]: ids }))

  const run = () => {
    if (!data || !canExport) return
    setBusy(true)
    setError(null)
    try {
      const now = new Date()
      const filters = [
        ...(companyFilter.length ? [`Only records linked to: ${companyFilter.map((id) => data.companies.find((c) => c.id === id)?.name ?? id).join(', ')}`] : []),
        ...Object.entries(effective).filter(([, ids]) => ids != null).map(([cat, ids]) => `${EXPORT_CATEGORIES.find((c) => c.id === cat)?.label}: ${ids!.length} chosen records`),
      ]
      const book = buildWorkbook(sheets, { exportedAt: now, exportedBy: user?.name ? `${user.name}${user.email ? ` <${user.email}>` : ''}` : 'Newport user', filters })
      XLSX.writeFile(book, excelExportFilename(now), { compression: true })
      setNote(`Downloaded ${sheets.length} sheet${sheets.length === 1 ? '' : 's'} with ${totalRows} row${totalRows === 1 ? '' : 's'}.`)
    } catch (err) {
      setError(err instanceof Error ? `The workbook could not be created: ${err.message}` : 'The workbook could not be created.')
    } finally {
      setBusy(false)
    }
  }

  const options = picking ? recordsOf(picking) : []
  const chosenIds = picking ? (effective[picking] ?? null) : null
  const visibleOptions = options.filter((o) => `${o.label} ${o.detail ?? ''}`.toLowerCase().includes(pickSearch.trim().toLowerCase()))

  return (
    <CenteredModal open={open} onRequestClose={() => !busy && onClose()} label="Export Excel" width="max-w-2xl" testId="excel-export-dialog">
      <div className="flex max-h-[88vh] flex-col">
        <ModalHeader eyebrow="Excel Export" title="Export to Excel" subtitle="Choose what to download as one .xlsx workbook. This is a readable extract, not a backup." onClose={onClose} closeLabel="Close Excel export" />
        <div className="custom-scroll min-h-0 flex-1 space-y-4 overflow-y-auto px-6 py-4 text-sm">
          {loadError ? (
            <p role="alert" className="rounded-lg bg-attention-bg px-3 py-2 text-attention">{loadError}</p>
          ) : !data ? (
            <p className="flex items-center gap-2 text-ink-muted" role="status">
              <Loader2 className="h-4 w-4 animate-spin" /> Loading the current records…
            </p>
          ) : picking ? (
            <div data-testid="excel-export-picker">
              <div className="flex items-center justify-between gap-2">
                <p className="font-semibold text-navy-900">{EXPORT_CATEGORIES.find((c) => c.id === picking)?.label}: choose records</p>
                <button type="button" onClick={() => { setPicking(null); setPickSearch('') }} className="h-8 rounded-lg bg-navy-900 px-3 text-xs font-semibold text-white">
                  Done
                </button>
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <input value={pickSearch} onChange={(e) => setPickSearch(e.target.value)} placeholder="Search records" className="h-9 min-w-0 flex-1 rounded-lg border border-border px-3" />
                <button type="button" className="text-xs font-semibold text-navy-900 hover:underline" onClick={() => setRecords(picking, null)}>All records</button>
                <button type="button" className="text-xs font-semibold text-navy-900 hover:underline" onClick={() => setRecords(picking, [])}>Clear</button>
              </div>
              <p className="mt-1 text-xs text-ink-muted">{chosenIds == null ? `All ${options.length} records` : `${chosenIds.length} of ${options.length} chosen`}</p>
              <ul className="mt-2 max-h-[48vh] divide-y divide-border overflow-y-auto rounded-lg border border-border">
                {visibleOptions.map((o) => {
                  const checked = chosenIds == null || chosenIds.includes(o.id)
                  return (
                    <li key={o.id}>
                      <label className="flex cursor-pointer items-center gap-2 px-3 py-1.5 hover:bg-canvas">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => {
                            const base = chosenIds ?? options.map((x) => x.id)
                            setRecords(picking, checked ? base.filter((id) => id !== o.id) : [...base, o.id])
                          }}
                        />
                        <span className="min-w-0 flex-1 truncate">{o.label || o.id}</span>
                        {o.detail && <span className="shrink-0 text-xs text-ink-muted">{o.detail}</span>}
                      </label>
                    </li>
                  )
                })}
                {!visibleOptions.length && <li className="px-3 py-4 text-center text-ink-muted">No records in this category.</li>}
              </ul>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="What to export">
                {(['all', 'select'] as const).map((m) => (
                  <button key={m} type="button" role="radio" aria-checked={mode === m} onClick={() => setMode(m)} className={`rounded-lg border px-3 py-2.5 text-left ${mode === m ? 'border-navy-900 bg-accent-soft/60' : 'border-border hover:bg-canvas'}`} data-testid={`excel-export-mode-${m}`}>
                    <span className="block font-semibold text-navy-900">{m === 'all' ? 'Export All' : 'Select Categories'}</span>
                    <span className="block text-xs text-ink-muted">{m === 'all' ? 'Every category you may export' : 'Choose categories and, if you like, specific records'}</span>
                  </button>
                ))}
              </div>
              {mode === 'select' && (
                <ul className="divide-y divide-border rounded-lg border border-border" data-testid="excel-export-categories">
                  {EXPORT_CATEGORIES.map((c) => {
                    const on = c.id in selection
                    const ids = selection[c.id]
                    return (
                      <li key={c.id} className="flex items-center gap-2 px-3 py-2">
                        <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2">
                          <input type="checkbox" checked={on} onChange={() => toggleCategory(c.id)} data-testid={`excel-export-cat-${c.id}`} />
                          <span className="truncate">{c.label}</span>
                        </label>
                        {on && c.recordPick && (
                          <button type="button" onClick={() => setPicking(c.id)} className="shrink-0 rounded-md border border-border px-2 py-0.5 text-xs font-semibold text-navy-900 hover:bg-canvas">
                            {ids == null ? 'All records' : `${ids.length} chosen`} ▾
                          </button>
                        )}
                      </li>
                    )
                  })}
                </ul>
              )}
              <details className="rounded-lg border border-border px-3 py-2">
                <summary className="cursor-pointer font-semibold text-navy-900">Only records linked to companies {companyFilter.length ? `(${companyFilter.length})` : '(optional)'}</summary>
                <p className="mt-1 text-xs text-ink-muted">Applied before the workbook is made: deals, contacts, tasks, engagements and documents of these companies only.</p>
                <ul className="mt-2 max-h-40 overflow-y-auto">
                  {data.companies.map((c) => (
                    <li key={c.id}>
                      <label className="flex items-center gap-2 py-0.5">
                        <input type="checkbox" checked={companyFilter.includes(c.id)} onChange={(e) => setCompanyFilter((prev) => (e.target.checked ? [...prev, c.id] : prev.filter((id) => id !== c.id)))} />
                        {c.name}
                      </label>
                    </li>
                  ))}
                </ul>
                {companyFilter.length > 0 && (
                  <button type="button" onClick={() => setCompanyFilter([])} className="mt-1 text-xs font-semibold text-navy-900 hover:underline">Clear company filter</button>
                )}
              </details>
              <div className="rounded-lg bg-canvas px-3 py-2" data-testid="excel-export-summary">
                <p className="font-semibold text-navy-900">{chosenCount ? `${sheets.length} sheets · ${totalRows} rows` : 'Choose at least one category.'}</p>
                {sheets.length > 0 && <p className="mt-0.5 text-xs text-ink-muted">{sheets.map((s) => `${s.name} (${s.rows.length})`).join(' · ')}</p>}
                {totalRows > ROW_LIMIT && <p className="mt-1 text-xs text-attention">That is more than {ROW_LIMIT.toLocaleString()} rows. Choose fewer categories or records.</p>}
                <p className="mt-1 text-xs text-ink-muted">Never included: anyone's Outlook mailbox, drafts or calendar, unsaved or private meetings, passwords and sign-in tokens. Documents list details and links only, not the files.</p>
              </div>
              {sensitive && (
                <label className="flex items-start gap-2 rounded-lg border border-[#f0e2bd] bg-[#fdf7e7] px-3 py-2 text-xs text-[#7a5c1e]">
                  <input type="checkbox" className="mt-0.5" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} data-testid="excel-export-confirm" />
                  <span>This workbook includes saved email text, meeting transcripts or activity history. I will keep the file inside Newport.</span>
                </label>
              )}
            </>
          )}
          {note && <p className="text-sm text-navy-800" data-testid="excel-export-ok">{note}</p>}
          {error && <p role="alert" className="text-sm text-attention">{error}</p>}
        </div>
        {!picking && (
          <div className="flex shrink-0 justify-end gap-2 border-t border-border px-6 py-3">
            <button type="button" onClick={onClose} className="h-10 rounded-lg border border-border px-4 text-sm font-semibold text-ink hover:bg-canvas">Close</button>
            <button type="button" disabled={!canExport} onClick={run} className="inline-flex h-10 items-center gap-2 rounded-lg bg-navy-900 px-4 text-sm font-semibold text-white hover:bg-navy-800 disabled:cursor-not-allowed disabled:bg-border disabled:text-ink-muted" data-testid="excel-export-run">
              <FileSpreadsheet className="h-4 w-4" /> {busy ? 'Creating…' : 'Download Excel'}
            </button>
          </div>
        )}
      </div>
    </CenteredModal>
  )
}
