import { forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react'
import { Download, FileUp, Loader2, Paperclip, RefreshCw, Sparkles, Trash2 } from 'lucide-react'
import { useAuth } from '@/auth/AuthContext'
import { useData } from '@/data/DataContext'
import type { ContactRecord } from '@/data/mockModules'
import { DrawerHeader, ModalHeader } from '@/components/shared/Overlay'
import { MultiSearchSelect } from '@/components/shared/MultiSearchSelect'
import { SearchSelect } from '@/components/shared/SearchSelect'
import { UnsavedChangesDialog } from '@/components/shared/UnsavedChangesDialog'
import { useEditorGuard, type OpportunityEditorHandle } from '@/components/shared/EditorGuardContext'
import { fieldInput, fieldLabel } from '@/components/companies/CompanyForm'
import { newRecordId, useEngagements, useFollowUps } from '@/hooks/useCompanyData'
import { opportunitiesForCompany } from '@/lib/companies'
import { engagementPlainText, newFollowUps } from '@/lib/engagements'
import { extractTranscriptText } from '@/lib/transcript'
import { downloadWorkspaceFile, isWorkspaceShared, uploadWorkspaceFile, workspaceMeetingSummary } from '@/lib/workspaceSync'
import { formatDate } from '@/utils/dashboard'
import { ENGAGEMENT_TYPES, type CompanyRecord, type EngagementAttachment, type EngagementRecord } from '@/types/companies'

const MAX_FILE = 25 * 1024 * 1024
const ACCEPT = '.docx,.pdf,.txt,.vtt,.doc,.md,application/pdf,text/plain,text/vtt,application/vnd.openxmlformats-officedocument.wordprocessingml.document'

/** datetime-local value in the user's time zone. */
const toLocalInput = (iso: string) => {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

interface Suggested {
  action: string
  due: string | null
  owner: string | null
}

export function blankEngagement(company: CompanyRecord, by: string): EngagementRecord {
  const now = new Date()
  now.setSeconds(0, 0)
  return {
    id: '',
    companyId: company.id,
    opportunityId: null,
    type: 'Meeting',
    title: '',
    occurredAt: now.toISOString(),
    participantContactIds: [],
    otherParticipants: [],
    location: '',
    notes: '',
    outcomes: '',
    nextActions: '',
    attachments: [],
    ai: null,
    source: { kind: 'manual' },
    createdAt: now.toISOString(),
    createdBy: by,
  }
}

interface Props {
  company: CompanyRecord
  /** null creates a new engagement. */
  engagement: EngagementRecord | null
  contacts: ContactRecord[]
  onClose: () => void
  onSaved?: (row: EngagementRecord) => void
  /** Type of a new engagement (Company › Engagement › Meetings starts on Meeting). */
  initialType?: string
  /** Title of the create form. */
  createTitle?: string
}

/** One engagement: create, read and edit, with attachments and an AI summary the user reviews first. */
export const EngagementDrawer = forwardRef<OpportunityEditorHandle, Props>(function EngagementDrawer({ company, engagement, contacts, onClose, onSaved, initialType, createTitle = 'New Engagement' }, ref) {
  const { user } = useAuth()
  const { opportunities, logCompanyActivity } = useData()
  const engagements = useEngagements()
  const followUps = useFollowUps()
  const guard = useEditorGuard()
  const creating = engagement == null
  const base = useMemo(() => engagement ?? { ...blankEngagement(company, user?.name ?? 'Newport user'), ...(initialType ? { type: initialType } : {}) }, [engagement, company, user?.name, initialType])
  const [draft, setDraft] = useState<EngagementRecord>(base)
  const [pending, setPending] = useState<File[]>([])
  const [suggestions, setSuggestions] = useState<Suggested[]>([])
  const [busy, setBusy] = useState<string | null>(null)
  const [aiFailed, setAiFailed] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [showErrors, setShowErrors] = useState(false)
  const [pendingLeave, setPendingLeave] = useState<(() => void) | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  useEffect(() => {
    setDraft(base)
    setPending([])
    setSuggestions([])
    setError(null)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [base.id])

  // Published meetings and saved emails come from one person's records; their source details stay as saved.
  const fromMeeting = draft.source.kind === 'meeting'
  const fromEmail = draft.source.kind === 'email'
  const dirty = JSON.stringify(draft) !== JSON.stringify(base) || pending.length > 0 || suggestions.length > 0
  const dirtyRef = useRef(dirty)
  dirtyRef.current = dirty
  const companyContacts = contacts.filter((c) => c.companyId === company.id && (!c.deletedAt || draft.participantContactIds.includes(c.id)))
  const contactOptions = companyContacts.map((c) => ({ id: c.id, label: c.name, detail: c.title || c.email || undefined }))
  const projectOptions = opportunitiesForCompany(company.id, opportunities).map((o) => ({ id: o.id, label: o.projectName }))
  const problems = {
    type: draft.type ? null : 'Choose the interaction type.',
    when: draft.occurredAt ? null : 'Enter the date and time.',
    people: draft.participantContactIds.length || draft.otherParticipants.length || fromEmail ? null : 'Add at least one participant.',
  }
  const valid = !problems.type && !problems.when && !problems.people
  const set = <K extends keyof EngagementRecord>(key: K, value: EngagementRecord[K]) => {
    setDraft((prev) => ({ ...prev, [key]: value }))
    setMessage(null)
    setError(null)
  }

  const save = useCallback(async (): Promise<boolean> => {
    if (!valid) {
      setShowErrors(true)
      return false
    }
    setBusy('save')
    try {
      const id = draft.id || newRecordId('engagement')
      const uploaded: EngagementAttachment[] = []
      for (const file of pending) {
        if (!isWorkspaceShared()) throw new Error('Attachments are stored on the Newport server, which is not connected.')
        const fileId = `eng-${id}-${newRecordId('f')}`.replace(/[^A-Za-z0-9._:-]/g, '').slice(0, 190)
        await uploadWorkspaceFile(fileId, file, file.name)
        uploaded.push({ fileId, name: file.name, size: file.size, contentType: file.type || 'application/octet-stream', uploadedAt: new Date().toISOString(), uploadedBy: user?.name ?? 'Newport user' })
      }
      const record: EngagementRecord = {
        ...draft,
        id,
        title: draft.title.trim() || `${draft.type} with ${company.name}`,
        attachments: [...draft.attachments, ...uploaded],
        updatedAt: new Date().toISOString(),
      }
      engagements.upsertMany([record])
      if (suggestions.length) {
        const added = newFollowUps(record, suggestions, followUps.items, () => newRecordId('followup'))
        if (added.length) followUps.upsertMany(added)
      }
      logCompanyActivity({ message: `${creating ? 'Logged' : 'Updated'} ${record.type.toLowerCase()} “${record.title}”`, companyId: company.id, companyName: company.name, targetType: 'engagement', targetId: record.id, projectId: record.opportunityId ?? undefined, type: creating ? 'create' : 'update' })
      setPending([])
      setSuggestions([])
      setDraft(record)
      dirtyRef.current = false
      setMessage(suggestions.length ? 'Saved. Suggested follow-ups are under Engagement › Follow-Ups.' : 'Saved')
      onSaved?.(record)
      return true
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Save failed')
      return false
    } finally {
      setBusy(null)
    }
  }, [valid, draft, pending, suggestions, engagements, followUps, company, creating, user?.name, logCompanyActivity, onSaved])

  const requestLeave = useCallback((next: () => void) => (dirtyRef.current ? setPendingLeave(() => next) : next()), [])
  useImperativeHandle(ref, () => ({ isDirty: () => dirtyRef.current, requestLeave }), [requestLeave])
  useEffect(() => {
    guard?.register({ isDirty: () => dirtyRef.current, requestLeave })
    return () => guard?.register(null)
  }, [guard, requestLeave])

  const addFiles = (files: FileList | null) => {
    const list = [...(files ?? [])]
    const tooBig = list.find((f) => f.size > MAX_FILE)
    if (tooBig) return setError(`“${tooBig.name}” is larger than 25 MB.`)
    setPending((prev) => [...prev, ...list])
    setError(null)
  }

  /** Text for the AI: the newest readable attachment (.docx/.txt/.vtt), else the typed notes. */
  const readSource = async (): Promise<{ text: string; name: string }> => {
    const candidates = [...pending].reverse()
    for (const file of candidates) {
      try {
        const { text } = await extractTranscriptText(file)
        if (text.trim()) return { text, name: file.name }
      } catch {
        // PDFs and older .doc files have no readable text here; try the next source.
      }
    }
    for (const att of [...draft.attachments].reverse()) {
      if (!/\.(docx|txt|vtt)$/i.test(att.name)) continue
      const blob = await downloadWorkspaceFile(att.fileId).catch(() => null)
      if (!blob) continue
      try {
        const { text } = await extractTranscriptText(new File([blob], att.name))
        if (text.trim()) return { text, name: att.name }
      } catch {
        // keep looking
      }
    }
    return { text: engagementPlainText(draft), name: 'typed notes' }
  }

  const summarize = async () => {
    if (busy === 'ai') return
    setBusy('ai')
    setAiFailed(false)
    setError(null)
    try {
      const { text, name } = await readSource()
      if (!text.trim()) throw new Error('There is no readable text yet. Upload a .docx, .txt or .vtt file, or type discussion notes. PDF text cannot be read here.')
      const result = await workspaceMeetingSummary(text)
      const s = result.summary
      const summary = [s.overview, ...s.discussion.map((x) => `• ${x}`)].filter(Boolean).join('\n')
      set('ai', { summary, decisions: s.decisions, generatedAt: new Date().toISOString(), sourceName: name })
      if (!draft.outcomes.trim() && s.decisions.length) set('outcomes', s.decisions.join('\n'))
      setSuggestions(s.proposedActions.map((row) => ({ action: row.action, due: row.due ?? null, owner: row.owner ?? null })))
      setMessage('Summary ready. Review it, then Save to keep it and its suggested follow-ups.')
    } catch (err) {
      setAiFailed(true)
      setError(err instanceof Error ? err.message : 'The summary could not be created.')
    } finally {
      setBusy(null)
    }
  }

  const download = async (att: EngagementAttachment) => {
    const blob = await downloadWorkspaceFile(att.fileId).catch(() => null)
    if (!blob) return setError('That file is not available on the server.')
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = att.name
    link.click()
    URL.revokeObjectURL(url)
  }

  const people = draft.participantContactIds.map((id) => contacts.find((c) => c.id === id)?.name).filter(Boolean) as string[]

  return (
    <div className="flex h-full min-h-0 flex-col" data-testid="engagement-drawer">
      {creating ? (
        <ModalHeader eyebrow="Unsaved draft" title={createTitle} subtitle={`${company.name} · nothing is saved until you press Save.`} onClose={() => requestLeave(onClose)} closeLabel="Close engagement" />
      ) : (
        <DrawerHeader eyebrow={`${draft.type} · ${formatDate(draft.occurredAt)}`} title={draft.title || draft.type} subtitle={[...people, ...draft.otherParticipants].join(', ') || company.name} onClose={() => requestLeave(onClose)} closeLabel="Close engagement" />
      )}
      <div className="custom-scroll min-h-0 flex-1 space-y-3 overflow-y-auto px-5 py-4">
        {fromMeeting && <p className="rounded-lg bg-accent-soft px-3 py-2 text-xs text-navy-900">Published from {draft.createdBy}’s saved Meeting History. Its title, time, transcript and summary update from there.</p>}
        {fromEmail && <p className="rounded-lg bg-accent-soft px-3 py-2 text-xs text-navy-900">Saved email correspondence, shared with everyone who can see {company.name}. Later replies are shared only when someone saves them again.</p>}
        <div className="grid grid-cols-2 gap-3">
          <label className="block">
            <span className={fieldLabel}>Interaction Type *</span>
            <select className={fieldInput} value={draft.type} disabled={fromMeeting || fromEmail} onChange={(e) => set('type', e.target.value)} data-testid="engagement-type">
              {ENGAGEMENT_TYPES.map((t) => (
                <option key={t}>{t}</option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className={fieldLabel}>Date & Time *</span>
            <input type="datetime-local" className={fieldInput} disabled={fromMeeting || fromEmail} value={toLocalInput(draft.occurredAt)} onChange={(e) => e.target.value && set('occurredAt', new Date(e.target.value).toISOString())} data-testid="engagement-when" />
          </label>
        </div>
        <label className="block">
          <span className={fieldLabel}>Title / Subject</span>
          <input className={fieldInput} value={draft.title} disabled={fromMeeting || fromEmail} placeholder={`${draft.type} with ${company.name}`} onChange={(e) => set('title', e.target.value)} data-testid="engagement-title" />
        </label>
        <div>
          <span className={fieldLabel}>Participants *</span>
          <div className="mt-1">
            <MultiSearchSelect values={draft.participantContactIds} options={contactOptions} onChange={(ids) => set('participantContactIds', ids)} placeholder="Search this company’s contacts" emptyText="No contacts at this company" testId="engagement-participants" />
          </div>
          <input
            className={fieldInput}
            value={draft.otherParticipants.join(', ')}
            onChange={(e) => set('otherParticipants', e.target.value.split(',').map((x) => x.trim()).filter(Boolean))}
            placeholder="Others (names or emails, comma separated)"
            aria-label="Other participants"
          />
          {showErrors && problems.people && <p className="mt-1 text-xs text-attention">{problems.people}</p>}
        </div>
        <div className="grid grid-cols-2 gap-3">
          <label className="block">
            <span className={fieldLabel}>Location / Meeting Link</span>
            <input className={fieldInput} value={draft.location} disabled={fromEmail} onChange={(e) => set('location', e.target.value)} />
          </label>
          <div className="min-w-0">
            <span className={fieldLabel}>Linked Project</span>
            <div className="mt-1">
              <SearchSelect value={draft.opportunityId} options={projectOptions} onChange={(id) => set('opportunityId', id)} placeholder="Optional" emptyText="This company has no linked projects" disabled={fromMeeting} />
            </div>
          </div>
        </div>

        {/* Upload and AI are the main actions, so they sit above the long text fields. */}
        <section className="rounded-xl border border-accent-muted bg-accent-soft/40 p-3" data-testid="engagement-attachments">
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" onClick={() => fileRef.current?.click()} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-navy-900 px-3 text-sm font-semibold text-white hover:bg-navy-800" data-testid="engagement-upload">
              <FileUp className="h-4 w-4" /> Upload notes or transcript
            </button>
            <button type="button" onClick={() => void summarize()} disabled={busy === 'ai'} aria-busy={busy === 'ai'} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-navy-900 bg-surface px-3 text-sm font-semibold text-navy-900 hover:bg-canvas disabled:cursor-wait disabled:border-border disabled:bg-canvas disabled:text-ink-muted" data-testid="engagement-summarize">
              {busy === 'ai' ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : aiFailed ? <RefreshCw className="h-4 w-4" aria-hidden /> : <Sparkles className="h-4 w-4" />}
              {busy === 'ai' ? 'Summarizing…' : aiFailed ? 'Retry summary' : 'Summarize with AI'}
            </button>
            {busy === 'ai' && <span className="text-[11px] text-ink-muted" role="status">This can take 30 seconds or more.</span>}
            <span className="text-[11px] text-ink-muted">Word (.docx), PDF, .txt or .vtt · up to 25 MB · kept with this engagement only</span>
          </div>
          <input ref={fileRef} type="file" accept={ACCEPT} multiple className="hidden" onChange={(e) => {
            addFiles(e.target.files)
            e.target.value = ''
          }} />
          {(draft.attachments.length > 0 || pending.length > 0) && (
            <ul className="mt-2 space-y-1 text-sm">
              {draft.attachments.map((att) => (
                <li key={att.fileId} className="flex items-center gap-2">
                  <Paperclip className="h-3.5 w-3.5 text-accent" />
                  <button type="button" className="truncate text-left font-medium text-navy-900 hover:underline" onClick={() => void download(att)} title="Download">{att.name}</button>
                  <span className="text-[11px] text-ink-subtle">{formatDate(att.uploadedAt)} · {att.uploadedBy}</span>
                  <Download className="h-3.5 w-3.5 text-ink-subtle" />
                </li>
              ))}
              {pending.map((file, i) => (
                <li key={`${file.name}-${i}`} className="flex items-center gap-2 text-ink-muted">
                  <Paperclip className="h-3.5 w-3.5" />
                  <span className="truncate">{file.name}</span>
                  <span className="text-[11px]">(uploads on Save)</span>
                  <button type="button" onClick={() => setPending((prev) => prev.filter((_, j) => j !== i))} aria-label="Remove file" className="text-ink-subtle hover:text-ink">
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </li>
              ))}
            </ul>
          )}
          {draft.ai && (
            <div className="mt-3 rounded-lg border border-border bg-surface p-3 text-sm" data-testid="engagement-ai">
              <p className="text-[11px] font-semibold tracking-[0.06em] text-accent uppercase">AI summary · from {draft.ai.sourceName}</p>
              <p className="mt-1 whitespace-pre-line text-ink">{draft.ai.summary || 'No summary text was returned.'}</p>
              {draft.ai.decisions.length > 0 && (
                <>
                  <p className="mt-2 text-[11px] font-semibold text-ink-muted uppercase">Key decisions</p>
                  <ul className="list-disc pl-5 text-ink">{draft.ai.decisions.map((d) => <li key={d}>{d}</li>)}</ul>
                </>
              )}
            </div>
          )}
          {suggestions.length > 0 && (
            <div className="mt-3 rounded-lg border border-border bg-surface p-3 text-sm" data-testid="engagement-suggestions">
              <p className="text-[11px] font-semibold tracking-[0.06em] text-ink-muted uppercase">Suggested follow-ups (saved as suggestions; no task is created until you approve one)</p>
              <ul className="mt-1 space-y-1">
                {suggestions.map((row, i) => (
                  <li key={`${row.action}-${i}`} className="flex items-start gap-2">
                    <input className="h-8 flex-1 rounded border border-border px-2 text-sm" value={row.action} onChange={(e) => setSuggestions((prev) => prev.map((x, j) => (j === i ? { ...x, action: e.target.value } : x)))} />
                    <button type="button" className="h-8 text-xs text-ink-muted hover:text-ink" onClick={() => setSuggestions((prev) => prev.filter((_, j) => j !== i))}>Remove</button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>

        <label className="block">
          <span className={fieldLabel}>Discussion Notes</span>
          <textarea className={`${fieldInput} h-auto min-h-24 py-2`} value={draft.notes} onChange={(e) => set('notes', e.target.value)} data-testid="engagement-notes" />
        </label>
        <label className="block">
          <span className={fieldLabel}>Outcomes / Key Decisions</span>
          <textarea className={`${fieldInput} h-auto min-h-16 py-2`} value={draft.outcomes} onChange={(e) => set('outcomes', e.target.value)} />
        </label>
        <label className="block">
          <span className={fieldLabel}>Next Actions</span>
          <textarea className={`${fieldInput} h-auto min-h-16 py-2`} value={draft.nextActions} onChange={(e) => set('nextActions', e.target.value)} placeholder="Optional. Not every engagement has a next step." />
        </label>

        {fromMeeting && (draft.meetingSummary || draft.transcript) && (
          <section className="space-y-2 rounded-xl border border-border p-3 text-sm">
            {draft.meetingSummary && (
              <div>
                <p className="text-[11px] font-semibold text-ink-muted uppercase">Meeting AI summary</p>
                <p className="whitespace-pre-line text-ink">{draft.meetingSummary}</p>
              </div>
            )}
            {draft.transcript && (
              <details>
                <summary className="cursor-pointer text-[11px] font-semibold text-ink-muted uppercase">Transcript</summary>
                <p className="mt-1 max-h-64 overflow-y-auto whitespace-pre-line text-xs text-ink">{draft.transcript}</p>
              </details>
            )}
          </section>
        )}
        {fromEmail && (draft.emailMessages ?? []).length > 0 && (
          <section className="space-y-2" data-testid="engagement-email-thread">
            <p className={fieldLabel}>Saved messages ({draft.emailMessages!.length})</p>
            {draft.emailMessages!.map((m) => (
              <article key={m.messageId} className="rounded-lg border border-border p-3 text-sm">
                <p className="font-semibold text-ink">{m.subject}</p>
                <p className="text-[11px] text-ink-muted">From {m.from} · {new Date(m.sentAt).toLocaleString()}</p>
                {m.to.length > 0 && <p className="text-[11px] text-ink-subtle">To {m.to.join(', ')}</p>}
                <p className="mt-1 max-h-48 overflow-y-auto whitespace-pre-line text-xs text-ink">{m.bodyText}</p>
                {m.attachments.length > 0 && <p className="mt-1 text-[11px] text-ink-muted">Attachments: {m.attachments.map((a) => a.name).join(', ')}</p>}
              </article>
            ))}
          </section>
        )}
      </div>
      <div className="shrink-0 space-y-2 border-t border-border bg-surface px-5 py-3">
        {error && <p className="text-xs text-attention" role="alert">{error}</p>}
        {message && <p className="text-xs text-success" role="status">{message}</p>}
        {showErrors && !valid && <p className="text-xs text-attention">{problems.type ?? problems.when ?? problems.people}</p>}
        <button type="button" disabled={!dirty || busy === 'save'} onClick={() => void save()} className={`h-10 w-full rounded-lg text-sm font-semibold ${dirty ? 'bg-navy-900 text-white hover:bg-navy-800' : 'border border-border bg-white text-ink-muted'}`} data-testid="engagement-save">
          {busy === 'save' ? 'Saving…' : creating ? 'Save Engagement' : 'Save Changes'}
        </button>
      </div>
      <UnsavedChangesDialog
        open={pendingLeave != null}
        error={error}
        recordLabel="engagement"
        onSave={() =>
          void save().then((ok) => {
            if (!ok) return
            const next = pendingLeave
            setPendingLeave(null)
            next?.()
          })
        }
        onDiscard={() => {
          const next = pendingLeave
          setPendingLeave(null)
          dirtyRef.current = false
          next?.()
        }}
        onCancel={() => setPendingLeave(null)}
      />
    </div>
  )
})
