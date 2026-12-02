import { useEffect, useState } from 'react'
import { CalendarDays, FileText, Plus, Sparkles } from 'lucide-react'
import { MeetingTranscriptPanel, meetingWhen } from '@/components/meetings/MeetingPanels'
import { useMeetingController, type MeetingsApi } from '@/components/meetings/useMeetingController'
import { meetingTitle, type CrmMeeting } from '@/types/crmMeeting'

interface Props {
  api: MeetingsApi
  /** This person's own saved meetings for this opportunity (private Meeting History). */
  meetings: CrmMeeting[]
  projectName: string
  focusId: string | null
  onAdd: () => void
  onEditDetails: (id: string) => void
}

/** Opportunity › Meetings: My meetings on the left; Transcript, AI Summary and Actions on the right. */
export function OpportunityMeetingsSplit({ api, meetings, projectName, focusId, onAdd, onEditDetails }: Props) {
  const [selectedId, setSelectedId] = useState<string | null>(focusId ?? meetings[0]?.id ?? null)
  useEffect(() => {
    if (focusId) setSelectedId(focusId)
  }, [focusId])
  useEffect(() => {
    if (selectedId && !meetings.some((m) => m.id === selectedId)) setSelectedId(meetings[0]?.id ?? null)
    if (!selectedId && meetings.length) setSelectedId(meetings[0].id)
  }, [meetings, selectedId])
  const selected = meetings.find((m) => m.id === selectedId) ?? null

  return (
    <div className="grid min-h-0 flex-1 grid-cols-1 overflow-hidden rounded-xl border border-border bg-surface shadow-(--shadow-card) lg:grid-cols-2" data-testid="profile-meetings-split">
      <div className="flex min-h-[240px] flex-col border-b border-border lg:min-h-0 lg:border-r lg:border-b-0">
        <div className="flex shrink-0 items-center justify-between gap-2 border-b border-border px-4 py-2.5">
          <h2 className="font-brand text-base font-bold text-navy-900">My meetings ({meetings.length})</h2>
          <button type="button" onClick={onAdd} className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-navy-900 px-3 text-xs font-semibold text-white hover:bg-navy-800" data-testid="profile-add-meeting">
            <Plus className="h-3.5 w-3.5" /> Add Meeting
          </button>
        </div>
        <p className="shrink-0 border-b border-border bg-canvas px-4 py-1.5 text-[11px] text-ink-muted">Only your own saved meetings for {projectName}. Other users do not see them here.</p>
        <ul className="custom-scroll min-h-0 flex-1 divide-y divide-border overflow-y-auto" data-testid="profile-meetings">
          {meetings.map((m) => (
            <li key={m.id}>
              <button
                type="button"
                data-focused-row={m.id === selectedId ? 'true' : undefined}
                aria-current={m.id === selectedId ? 'true' : undefined}
                onClick={() => setSelectedId(m.id)}
                className={`flex w-full items-start gap-3 px-4 py-2.5 text-left ${m.id === selectedId ? 'bg-accent-soft/70' : 'hover:bg-accent-soft/30'}`}
              >
                <span className="mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-accent-soft text-navy-900">
                  <CalendarDays className="h-4 w-4" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold text-navy-900">{meetingTitle(m)}</span>
                  <span className="block truncate text-xs text-ink-muted">{new Date(m.start).toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' })}</span>
                  {(m.transcript || m.summary.status === 'ready') && (
                    <span className="mt-0.5 flex items-center gap-1 text-[11px] text-accent">
                      {m.transcript && <FileText className="h-3 w-3" aria-hidden />}
                      {m.summary.status === 'ready' && <Sparkles className="h-3 w-3" aria-hidden />}
                      {[m.transcript ? 'Transcript' : null, m.summary.status === 'ready' ? 'AI summary' : null].filter(Boolean).join(' · ')}
                    </span>
                  )}
                </span>
              </button>
            </li>
          ))}
          {!meetings.length && <li className="px-5 py-10 text-center text-sm text-ink-muted">No saved meetings for this opportunity yet. Save one from Meetings, or add a past meeting here.</li>}
        </ul>
      </div>
      <div className="flex min-h-[380px] flex-col lg:min-h-0">
        {selected ? (
          <SelectedMeeting key={selected.id} api={api} meeting={selected} onEditDetails={() => onEditDetails(selected.id)} />
        ) : (
          <div className="flex flex-1 flex-col items-center justify-center gap-2 px-6 text-center">
            <FileText className="h-8 w-8 text-ink-subtle" />
            <p className="font-brand text-lg font-bold text-navy-900">Transcript, AI Summary &amp; Actions</p>
            <p className="max-w-sm text-sm text-ink-muted">Select a meeting to upload its transcript, read the AI summary and turn follow-ups into tasks.</p>
          </div>
        )}
      </div>
    </div>
  )
}

function SelectedMeeting({ api, meeting, onEditDetails }: { api: MeetingsApi; meeting: CrmMeeting; onEditDetails: () => void }) {
  const ctl = useMeetingController(api, meeting)
  return (
    <>
      <div className="flex shrink-0 items-start justify-between gap-2 border-b border-border px-4 py-2.5">
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold text-navy-900">{meetingTitle(meeting)}</p>
          <p className="truncate text-[11px] text-ink-muted">{meetingWhen(meeting)}</p>
        </div>
        <button type="button" onClick={onEditDetails} className="shrink-0 rounded-md border border-border px-2 py-1 text-xs font-semibold text-navy-900 hover:bg-canvas" data-testid="profile-meeting-details">
          Meeting details
        </button>
      </div>
      {ctl.error && <p className="shrink-0 bg-attention-bg px-4 py-1.5 text-xs text-attention">{ctl.error}</p>}
      {ctl.message && <p className="shrink-0 bg-success-bg px-4 py-1.5 text-xs text-success">{ctl.message}</p>}
      <div className="min-h-0 flex-1">
        <MeetingTranscriptPanel ctl={ctl} />
      </div>
    </>
  )
}
