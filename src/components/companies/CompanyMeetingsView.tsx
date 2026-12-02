import { useEffect, useRef, useState } from 'react'
import { CalendarDays, FileText, Loader2, Plus, RefreshCw, Sparkles, Upload } from 'lucide-react'
import { useCrmMeetings } from '@/hooks/useCrmMeetings'
import { useEngagements, useFollowUps, newRecordId } from '@/hooks/useCompanyData'
import { useMeetingController, type MeetingsApi } from '@/components/meetings/useMeetingController'
import { MeetingTranscriptPanel } from '@/components/meetings/MeetingPanels'
import { extractTranscriptText, TRANSCRIPT_ACCEPT } from '@/lib/transcript'
import { workspaceMeetingSummary } from '@/lib/workspaceSync'
import { newFollowUps } from '@/lib/engagements'
import { formatDate } from '@/utils/dashboard'
import { meetingTitle, type CrmMeeting } from '@/types/crmMeeting'
import type { CompanyRecord, EngagementRecord } from '@/types/companies'

/** Meetings shown in Company › Engagement › Meetings: only meeting records, newest first. */
export function companyMeetings(rows: readonly EngagementRecord[], companyId: string): EngagementRecord[] {
  return rows.filter((row) => row.companyId === companyId && row.type === 'Meeting').sort((a, b) => b.occurredAt.localeCompare(a.occurredAt))
}

const hasTranscript = (row: EngagementRecord) => Boolean(row.transcript?.trim())
const hasSummary = (row: EngagementRecord) => Boolean(row.ai?.summary || row.meetingSummary?.trim())

interface Props {
  company: CompanyRecord
  rows: EngagementRecord[]
  selectedId: string | null
  onSelect: (id: string) => void
  onNew: () => void
  /** Edit a manual meeting's details (date, people, notes) in the Engagement editor. */
  onEdit: (id: string) => void
  projectOf: (id: string | null) => string | null | undefined
}

/**
 * Split view: company meetings on the left, the selected meeting's transcript and AI summary on the
 * right. A meeting saved from the viewer's own Meeting History uses the same panel as the Meetings
 * page (upload, summarize, retry). Others show the shared copy that was published to the company.
 */
export function CompanyMeetingsView({ company, rows, selectedId, onSelect, onNew, onEdit, projectOf }: Props) {
  const api = useCrmMeetings()
  const selected = rows.find((row) => row.id === selectedId) ?? null
  const listRef = useRef<HTMLOListElement>(null)
  useEffect(() => {
    if (!selectedId) return
    listRef.current?.querySelector(`[data-meeting-id="${CSS.escape(selectedId)}"]`)?.scrollIntoView({ block: 'nearest' })
  }, [selectedId])
  const own = selected?.source.kind === 'meeting' ? (api.meetings.find((m) => m.id === selected.source.meetingId) ?? null) : null

  return (
    <div className="grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-2" data-testid="company-meetings">
      <div className="flex min-h-[260px] flex-col border-b border-border lg:min-h-0 lg:border-r lg:border-b-0">
        <div className="flex shrink-0 items-center justify-between gap-2 border-b border-border px-4 py-2.5">
          <p className="text-sm font-semibold text-navy-900">
            {rows.length} meeting{rows.length === 1 ? '' : 's'} with {company.name}
          </p>
          <button type="button" onClick={onNew} className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-navy-900 px-3 text-xs font-semibold text-white hover:bg-navy-800" data-testid="new-company-meeting">
            <Plus className="h-3.5 w-3.5" /> New Meeting
          </button>
        </div>
        <ol ref={listRef} className="custom-scroll min-h-0 flex-1 divide-y divide-border overflow-y-auto" data-testid="company-meeting-list">
          {rows.map((row) => {
            const project = projectOf(row.opportunityId)
            const marks = [hasTranscript(row) ? 'Transcript' : null, hasSummary(row) ? 'AI summary' : null].filter(Boolean)
            return (
              <li key={row.id}>
                <button
                  type="button"
                  data-meeting-id={row.id}
                  aria-current={row.id === selectedId ? 'true' : undefined}
                  onClick={() => onSelect(row.id)}
                  className={`flex w-full items-start gap-3 px-4 py-2.5 text-left ${row.id === selectedId ? 'bg-accent-soft/70' : 'hover:bg-accent-soft/30'}`}
                  data-testid={`company-meeting-${row.id}`}
                >
                  <span className="mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-accent-soft text-navy-900">
                    <CalendarDays className="h-4 w-4" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold text-navy-900">{row.title || 'Meeting'}</span>
                    <span className="block truncate text-xs text-ink-muted">
                      {formatDate(row.occurredAt)}
                      {project ? ` · ${project}` : ''}
                    </span>
                    {marks.length > 0 && (
                      <span className="mt-0.5 flex items-center gap-1 text-[11px] text-accent">
                        {hasTranscript(row) && <FileText className="h-3 w-3" aria-hidden />}
                        {hasSummary(row) && <Sparkles className="h-3 w-3" aria-hidden />}
                        {marks.join(' · ')}
                      </span>
                    )}
                  </span>
                </button>
              </li>
            )
          })}
          {!rows.length && (
            <li className="px-5 py-10 text-center text-sm text-ink-muted">
              No meetings yet. Save a Meeting History entry with {company.name} as its Linked Company, or add one with New Meeting.
            </li>
          )}
        </ol>
      </div>
      <div className="flex min-h-[380px] flex-col lg:min-h-0" data-testid="company-meeting-detail">
        {!selected ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-2 px-6 text-center">
            <FileText className="h-8 w-8 text-ink-subtle" />
            <p className="font-brand text-lg font-bold text-navy-900">Transcript &amp; AI Summary</p>
            <p className="max-w-sm text-sm text-ink-muted">Select a meeting to read its transcript and AI summary. Suggested follow-ups are under Follow-Ups.</p>
          </div>
        ) : own ? (
          <OwnMeetingPanel key={own.id} api={api} meeting={own} />
        ) : (
          <SharedMeetingPanel key={selected.id} row={selected} onEdit={() => onEdit(selected.id)} />
        )}
      </div>
    </div>
  )
}

function OwnMeetingPanel({ api, meeting }: { api: MeetingsApi; meeting: CrmMeeting }) {
  const ctl = useMeetingController(api, meeting)
  return (
    <>
      <div className="shrink-0 border-b border-border px-4 py-2.5">
        <p className="truncate text-sm font-semibold text-navy-900">{meetingTitle(meeting)}</p>
        <p className="text-[11px] text-ink-muted">From your Meeting History · changes here update the shared copy</p>
      </div>
      <div className="min-h-0 flex-1">
        <MeetingTranscriptPanel ctl={ctl} showActions={false} />
      </div>
    </>
  )
}

/** A manual company meeting, or one published from someone else's Meeting History. */
function SharedMeetingPanel({ row, onEdit }: { row: EngagementRecord; onEdit: () => void }) {
  const engagements = useEngagements()
  const followUps = useFollowUps()
  const editable = row.source.kind !== 'meeting'
  const [tab, setTab] = useState<'transcript' | 'summary'>(hasSummary(row) ? 'summary' : 'transcript')
  const [busy, setBusy] = useState<'upload' | 'summary' | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [failed, setFailed] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)

  const save = (patch: Partial<EngagementRecord>) => engagements.upsertMany([{ ...row, ...patch, updatedAt: new Date().toISOString() }])

  const summarize = async (text: string, sourceName: string) => {
    if (busy === 'summary') return
    setBusy('summary')
    setFailed(false)
    setError(null)
    try {
      const result = await workspaceMeetingSummary(text)
      const s = result.summary
      const summary = [s.overview, ...s.discussion.map((x) => `• ${x}`)].filter(Boolean).join('\n')
      const record: EngagementRecord = { ...row, transcript: text, ai: { summary, decisions: s.decisions, generatedAt: new Date().toISOString(), sourceName }, updatedAt: new Date().toISOString() }
      engagements.upsertMany([record])
      const added = newFollowUps(record, s.proposedActions.map((p) => ({ action: p.action, due: p.due ?? null, owner: p.owner ?? null })), followUps.items, () => newRecordId('followup'))
      if (added.length) followUps.upsertMany(added)
      setTab('summary')
    } catch (err) {
      setFailed(true)
      setError(err instanceof Error ? err.message : 'The summary could not be created.')
    } finally {
      setBusy(null)
    }
  }

  const onFile = async (file: File) => {
    setBusy('upload')
    setError(null)
    try {
      const { text } = await extractTranscriptText(file)
      if (!text.trim()) throw new Error('No readable text was found in that file.')
      save({ transcript: text })
      setBusy(null)
      await summarize(text, file.name)
    } catch (err) {
      setBusy(null)
      setError(err instanceof Error ? err.message : 'The transcript could not be read.')
    }
  }

  const summaryText = row.ai?.summary || row.meetingSummary || ''
  const tabs = [
    ['transcript', 'Transcript'],
    ['summary', 'AI Summary'],
  ] as const
  const uploadButton = editable && (
    <button type="button" onClick={() => fileRef.current?.click()} disabled={busy != null} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-navy-900 px-3.5 text-sm font-semibold text-white hover:bg-navy-800 disabled:opacity-50" data-testid="company-meeting-upload">
      {busy === 'upload' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />} {hasTranscript(row) ? 'Replace Transcript' : 'Upload Transcript'}
    </button>
  )

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex shrink-0 items-start justify-between gap-2 border-b border-border px-4 py-2.5">
        <div className="min-w-0">
        <p className="truncate text-sm font-semibold text-navy-900">{row.title || 'Meeting'}</p>
        <p className="text-[11px] text-ink-muted">{editable ? `Company meeting · logged by ${row.createdBy}` : `Shared from ${row.createdBy}'s Meeting History (read only here)`}</p>
        </div>
        {editable && (
          <button type="button" onClick={onEdit} className="shrink-0 rounded-md border border-border px-2 py-1 text-xs font-semibold text-navy-900 hover:bg-canvas" data-testid="company-meeting-edit">
            Edit details
          </button>
        )}
      </div>
      <div className="flex shrink-0 border-b border-border" role="tablist" aria-label="Transcript and summary">
        {tabs.map(([id, label]) => (
          <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)} className={`flex-1 border-b-2 px-3 py-2.5 text-sm font-semibold ${tab === id ? 'border-navy-900 text-navy-900' : 'border-transparent text-ink-muted hover:text-ink'}`}>
            {label}
          </button>
        ))}
      </div>
      <div className="custom-scroll min-h-0 flex-1 space-y-3 overflow-y-auto p-4">
        {busy === 'summary' && (
          <p className="flex items-center gap-2 rounded-lg bg-accent-soft px-3 py-2 text-sm text-navy-900" role="status">
            <Loader2 className="h-4 w-4 animate-spin" /> Summarizing the transcript… this can take 30 seconds or more.
          </p>
        )}
        {error && (
          <p className="flex flex-wrap items-center gap-2 rounded-lg bg-attention-bg px-3 py-2 text-sm text-attention">
            {error}
            {failed && hasTranscript(row) && (
              <button type="button" onClick={() => void summarize(row.transcript ?? '', row.ai?.sourceName ?? 'transcript')} className="inline-flex items-center gap-1 font-semibold underline">
                <RefreshCw className="h-3.5 w-3.5" /> Retry
              </button>
            )}
          </p>
        )}
        {tab === 'transcript' &&
          (hasTranscript(row) ? (
            <>
              {uploadButton}
              <pre className="rounded-lg bg-canvas p-3 font-sans text-xs leading-relaxed whitespace-pre-wrap text-ink">{row.transcript}</pre>
            </>
          ) : (
            <div className="flex flex-col items-center gap-3 px-4 py-10 text-center">
              <FileText className="h-8 w-8 text-ink-subtle" />
              <p className="max-w-xs text-sm text-ink-muted">{editable ? 'No transcript yet. Upload one to create a summary and suggested follow-ups.' : 'No transcript was saved with this meeting.'}</p>
              {uploadButton}
            </div>
          ))}
        {tab === 'summary' &&
          (summaryText ? (
            <div className="space-y-3" data-testid="company-meeting-summary">
              {row.ai?.generatedAt && <p className="text-[11px] text-ink-subtle">From {row.ai.sourceName} · {new Date(row.ai.generatedAt).toLocaleString()}</p>}
              <p className="text-sm leading-relaxed whitespace-pre-wrap text-ink">{summaryText}</p>
              {(row.ai?.decisions.length ?? 0) > 0 && (
                <section>
                  <h4 className="text-[11px] font-semibold tracking-[0.08em] text-navy-900 uppercase">Key decisions</h4>
                  <ul className="mt-1 list-disc space-y-1 pl-5 text-sm text-ink">
                    {row.ai!.decisions.map((d, i) => (
                      <li key={i}>{d}</li>
                    ))}
                  </ul>
                </section>
              )}
              <p className="text-xs text-ink-muted">Suggested follow-ups are under Engagement › Follow-Ups.</p>
            </div>
          ) : hasTranscript(row) && editable ? (
            <div className="space-y-2 py-4">
              <p className="text-sm text-ink-muted">No summary yet.</p>
              <button type="button" disabled={busy != null} onClick={() => void summarize(row.transcript ?? '', 'transcript')} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-navy-900 px-3 text-sm font-semibold text-navy-900 hover:bg-canvas disabled:cursor-wait disabled:border-border disabled:bg-canvas disabled:text-ink-muted" data-testid="company-meeting-summarize">
                {busy === 'summary' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />} {busy === 'summary' ? 'Summarizing…' : 'Summarize transcript'}
              </button>
            </div>
          ) : (
            <p className="py-6 text-center text-sm text-ink-muted">{editable ? 'Upload a transcript to create an AI summary.' : 'No AI summary was saved with this meeting.'}</p>
          ))}
      </div>
      <input
        ref={fileRef}
        type="file"
        accept={TRANSCRIPT_ACCEPT}
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0]
          e.target.value = ''
          if (file) void onFile(file)
        }}
      />
    </div>
  )
}
