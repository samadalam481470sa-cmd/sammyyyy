import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useLocation, useSearchParams, type NavigateFunction } from 'react-router-dom'
import { Check, Mail, RefreshCw } from 'lucide-react'
import { useAuth } from '@/auth/AuthContext'
import { useData } from '@/data/DataContext'
import type { ContactRecord } from '@/data/mockModules'
import { CenteredModal, ModalHeader } from '@/components/shared/Overlay'
import { SearchSelect } from '@/components/shared/SearchSelect'
import { useCompanies, useEngagements, newRecordId } from '@/hooks/useCompanyData'
import { useSessionState } from '@/hooks/useSessionState'
import { companiesForEmail, normName, opportunitiesForCompany } from '@/lib/companies'
import { isMessageSaved, mergeEmailMessages, savedThreadEngagement } from '@/lib/engagements'
import type { MailMessage } from '@/lib/outlookMailbox'
import { getOutlookMessage, listOutlookAttachments, outlookAttachmentBlob, outlookMessagesWithContacts, outlookThreadUpTo, outlookToken } from '@/lib/outlookGraph'
import { isWorkspaceShared, uploadWorkspaceFile } from '@/lib/workspaceSync'
import { formatDate } from '@/utils/dashboard'
import type { CompanyRecord, EmailMessageSnapshot, EngagementAttachment, EngagementRecord } from '@/types/companies'

const MAX_COPY = 25 * 1024 * 1024
const addresses = (value: string | undefined) =>
  (value ?? '')
    .split(/[,;]/)
    .map((part) => {
      const m = /<([^>]+)>/.exec(part)
      return normName(m ? m[1] : part)
    })
    .filter((x) => x.includes('@'))

function snapshot(m: MailMessage, attachments: { name: string; size: number }[]): EmailMessageSnapshot {
  return {
    messageId: m.id,
    from: m.fromName ? `${m.fromName} <${m.from}>` : m.from,
    to: addresses(m.to),
    cc: addresses(m.cc),
    sentAt: m.at,
    subject: m.subject,
    bodyText: (m.body || m.preview || '').slice(0, 60_000),
    attachments,
  }
}

/**
 * My Outlook Emails, kept for this browser tab while you move between the Email page and the
 * company, so Back to Company shows the list straight away (it refreshes quietly behind it).
 * Memory only: mailbox content is never written to storage.
 */
const outlookCache = new Map<string, { key: string; mail: MailMessage[] }>()
const scrollKey = (companyId: string) => `company:${companyId}:emailsScroll`

/**
 * Linked Project for Save to Records: one valid project is used without asking, several are a
 * choice, none means company-only. The person still reviews and confirms the share itself.
 */
export function emailProjectChoice(projectIds: readonly string[], existing: string | null): { mode: 'none' | 'single' | 'choose'; projectId: string | null } {
  if (existing && projectIds.includes(existing)) return { mode: projectIds.length > 1 ? 'choose' : 'single', projectId: existing }
  if (projectIds.length === 0) return { mode: 'none', projectId: null }
  if (projectIds.length === 1) return { mode: 'single', projectId: projectIds[0] }
  return { mode: 'choose', projectId: null }
}

/** Saved (shared) correspondence and this person's own Outlook messages with the company's contacts. */
export function CompanyEmailsView({ company, contacts, onOpenSaved, navigate }: { company: CompanyRecord; contacts: ContactRecord[]; onOpenSaved: (id: string) => void; navigate: NavigateFunction }) {
  const [params, setParams] = useSearchParams()
  const location = useLocation()
  const engagements = useEngagements()
  const { opportunities } = useData()
  const sub = params.get('emails') === 'outlook' ? 'outlook' : 'saved'
  const setSub = (next: 'saved' | 'outlook') => {
    const p = new URLSearchParams(params)
    p.set('emails', next)
    setParams(p, { replace: true, state: location.state })
  }
  const [search, setSearch] = useSessionState(`company:${company.id}:emailSearch`, '')
  const people = contacts.filter((c) => c.companyId === company.id && !c.deletedAt)
  const contactFor = (emails: string[]) => people.find((c) => c.email && emails.includes(normName(c.email)))
  const saved = useMemo(() => engagements.items.filter((row) => row.companyId === company.id && row.source.kind === 'email').sort((a, b) => b.occurredAt.localeCompare(a.occurredAt)), [engagements.items, company.id])
  const q = search.trim().toLowerCase()

  // The addresses we search with; the list is fetched again whenever they change (contacts load late).
  const emailsKey = people.map((c) => normName(c.email)).filter(Boolean).sort().join(',')
  const cached = outlookCache.get(company.id)
  const [mail, setMail] = useState<MailMessage[] | null>(() => cached?.mail ?? null)
  const [fetchedKey, setFetchedKey] = useState<string | null>(null)
  const [state, setState] = useState<'idle' | 'loading' | 'no-outlook' | 'error'>('idle')
  const [mailError, setMailError] = useState<string | null>(null)
  const [saving, setSaving] = useState<MailMessage | null>(null)
  /** Messages saved in this visit, so their rows show Saved at once. */
  const [justSaved, setJustSaved] = useState<Set<string>>(() => new Set())
  const load = useCallback(async () => {
    setState('loading')
    setMailError(null)
    try {
      const token = await outlookToken(false)
      if (!token) {
        setState('no-outlook')
        return
      }
      const rows = await outlookMessagesWithContacts(token, emailsKey ? emailsKey.split(',') : [])
      outlookCache.set(company.id, { key: emailsKey, mail: rows })
      setMail(rows)
      setFetchedKey(emailsKey)
      setState('idle')
    } catch (err) {
      setMailError(err instanceof Error ? err.message : 'Outlook could not be read.')
      setState('error')
    }
  }, [company.id, emailsKey])
  useEffect(() => {
    if (sub !== 'outlook' || !emailsKey || state === 'loading') return
    if (fetchedKey !== emailsKey) void load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sub, emailsKey, fetchedKey])
  // Back from the Email page: put the list where it was.
  const rootRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const saved = Number(sessionStorage.getItem(scrollKey(company.id)) ?? '')
    if (!saved || !mail?.length) return
    const scroller = rootRef.current?.closest('.custom-scroll')
    if (scroller) scroller.scrollTop = saved
    sessionStorage.removeItem(scrollKey(company.id))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [Boolean(mail?.length), sub])
  const rememberScroll = () => {
    const scroller = rootRef.current?.closest('.custom-scroll')
    if (scroller) sessionStorage.setItem(scrollKey(company.id), String(Math.round(scroller.scrollTop)))
  }

  const projectName = (id: string | null) => (id ? opportunities.find((o) => o.id === id)?.projectName : null)
  const back = `${location.pathname}${location.search}`

  return (
    <div ref={rootRef} data-testid="company-emails">
      <div className="flex flex-wrap items-center gap-2 border-b border-border px-5 py-2.5">
        <div className="inline-flex rounded-lg border border-border p-0.5" role="tablist">
          {(['saved', 'outlook'] as const).map((id) => (
            <button key={id} type="button" role="tab" aria-selected={sub === id} onClick={() => setSub(id)} className={`rounded-md px-3 py-1 text-xs font-semibold ${sub === id ? 'bg-navy-900 text-white' : 'text-ink-muted hover:text-ink'}`} data-testid={`emails-${id}`}>
              {id === 'saved' ? `Saved Emails (${saved.length})` : 'My Outlook Emails'}
            </button>
          ))}
        </div>
        <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search subject or contact" className="h-8 w-60 rounded-lg border border-border px-2.5 text-sm" aria-label="Search emails" />
        {sub === 'outlook' && (
          <button type="button" onClick={() => void load()} className="ml-auto inline-flex h-8 items-center gap-1 rounded-lg border border-border px-2.5 text-xs font-semibold hover:bg-canvas">
            <RefreshCw className="h-3.5 w-3.5" /> Refresh
          </button>
        )}
      </div>
      {sub === 'saved' ? (
        <EmailTable
          rows={saved
            .map((row) => {
              const last = row.emailMessages?.[row.emailMessages.length - 1]
              const who = contactFor([...(row.emailMessages ?? []).flatMap((m) => [...addresses(m.from), ...m.to])])
              return { id: row.id, contact: who ? who.name : last?.from ?? '—', subject: row.title, project: projectName(row.opportunityId), date: last?.sentAt ?? row.occurredAt, saved: true, note: `${row.emailMessages?.length ?? 0} message${row.emailMessages?.length === 1 ? '' : 's'} · saved by ${row.createdBy}` }
            })
            .filter((r) => !q || `${r.subject} ${r.contact}`.toLowerCase().includes(q))}
          empty="No emails saved for this company yet. Open My Outlook Emails and choose Save to Records on the messages worth keeping."
          onOpen={(id) => {
            rememberScroll()
            onOpenSaved(id)
          }}
        />
      ) : state === 'no-outlook' ? (
        <p className="px-6 py-10 text-center text-sm text-ink-muted">
          Connect Outlook on the <button type="button" className="font-semibold text-navy-900 hover:underline" onClick={() => navigate('/email')}>Email</button> page to see your own messages with {company.name}’s contacts. They stay private until you save one.
        </p>
      ) : (state === 'loading' || (!fetchedKey && Boolean(emailsKey))) && !mail ? (
        <p className="px-6 py-10 text-center text-sm text-ink-muted">Reading your Outlook messages with {people.length} contact{people.length === 1 ? '' : 's'}…</p>
      ) : state === 'error' ? (
        <p className="px-6 py-10 text-center text-sm text-attention">{mailError}</p>
      ) : !people.some((c) => c.email) ? (
        <p className="px-6 py-10 text-center text-sm text-ink-muted">Add email addresses to {company.name}’s contacts to find your messages with them.</p>
      ) : (
        <EmailTable
          rows={(mail ?? [])
            .map((m) => {
              const who = contactFor([...addresses(m.from), ...addresses(m.to), ...addresses(m.cc)])
              const existing = savedThreadEngagement(engagements.items, company.id, m.threadId, m.id)
              return {
                id: m.id,
                contact: who ? `${who.name}` : m.fromName || m.from,
                subject: m.subject,
                project: projectName(existing?.opportunityId ?? null),
                date: m.at,
                saved: justSaved.has(m.id) || isMessageSaved(engagements.items, company.id, m.id),
                note: who?.email ?? m.from,
                message: m,
              }
            })
            .filter((r) => !q || `${r.subject} ${r.contact}`.toLowerCase().includes(q))}
          empty={`No Outlook messages with ${company.name}’s contacts were found.`}
          onOpen={(id) => {
            rememberScroll()
            navigate(`/email?open=${encodeURIComponent(id)}`, { state: { from: back } })
          }}
          onSave={(row) => row.message && setSaving(row.message)}
        />
      )}
      <SaveEmailDialog
        company={company}
        contacts={contacts}
        message={saving}
        onClose={() => setSaving(null)}
        onSaved={(ids) => setJustSaved((prev) => new Set([...prev, ...ids]))}
      />
    </div>
  )
}

interface Row {
  id: string
  contact: string
  subject: string
  project: string | null | undefined
  date: string
  saved: boolean
  note?: string
  message?: MailMessage
}

function EmailTable({ rows, empty, onOpen, onSave }: { rows: Row[]; empty: string; onOpen: (id: string) => void; onSave?: (row: Row) => void }) {
  if (!rows.length) return <p className="px-6 py-10 text-center text-sm text-ink-muted">{empty}</p>
  return (
    <table className="w-full min-w-[760px] table-fixed text-left text-sm">
      <colgroup>
        <col className="w-[22%]" />
        <col />
        <col className="w-[16%]" />
        <col className="w-[110px]" />
        {onSave && <col className="w-[150px]" />}
      </colgroup>
      <thead className="sticky top-0 bg-surface text-[11px] tracking-[0.06em] text-ink-subtle uppercase shadow-[inset_0_-1px_0_var(--color-border)]">
        <tr>
          <th className="py-2.5 pr-2 pl-5 font-semibold">Contact</th>
          <th className="px-2 py-2.5 font-semibold">Subject</th>
          <th className="px-2 py-2.5 font-semibold">Linked Project</th>
          <th className="px-2 py-2.5 font-semibold">Email Date</th>
          {onSave && <th className="py-2.5 pr-5 pl-2 font-semibold" />}
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.id} className="cursor-pointer border-b border-border/70 hover:bg-accent-soft/30" onClick={() => onOpen(row.id)} data-testid={`email-row-${row.id}`}>
            <td className="py-2.5 pr-2 pl-5">
              <span className="block truncate font-medium text-ink">{row.contact}</span>
              {row.note && <span className="block truncate text-[11px] text-ink-subtle">{row.note}</span>}
            </td>
            <td className="truncate px-2 py-2.5 text-ink" title={row.subject}>
              <Mail className="mr-1 inline h-3.5 w-3.5 text-ink-subtle" />
              {row.subject}
            </td>
            <td className="truncate px-2 py-2.5 text-ink-muted">{row.project || '—'}</td>
            <td className="px-2 py-2.5 whitespace-nowrap text-ink-muted">{formatDate(row.date)}</td>
            {onSave && (
              <td className="py-2 pr-5 pl-2 text-right" onClick={(e) => e.stopPropagation()}>
                {row.saved ? (
                  <span className="inline-flex h-8 items-center gap-1 rounded-lg bg-canvas px-2.5 text-xs font-semibold text-ink-subtle" data-testid="email-saved-state">
                    <Check className="h-3.5 w-3.5" /> Saved
                  </span>
                ) : (
                  <button type="button" onClick={() => onSave(row)} className="h-8 rounded-lg bg-navy-900 px-3 text-xs font-semibold text-white hover:bg-navy-800" data-testid="save-to-records">
                    Save to Records
                  </button>
                )}
              </td>
            )}
          </tr>
        ))}
      </tbody>
    </table>
  )
}

/** Review exactly what becomes shared, then save the thread up to this message (never later replies). */
function SaveEmailDialog({ company, contacts, message, onClose, onSaved }: { company: CompanyRecord; contacts: ContactRecord[]; message: MailMessage | null; onClose: () => void; onSaved: (messageIds: string[]) => void }) {
  const { user } = useAuth()
  const { opportunities, logCompanyActivity } = useData()
  const engagements = useEngagements()
  const companies = useCompanies()
  const [thread, setThread] = useState<MailMessage[] | null>(null)
  const [files, setFiles] = useState<{ messageId: string; id: string; name: string; size: number; contentType: string }[]>([])
  const [copyFiles, setCopyFiles] = useState(true)
  const [companyId, setCompanyId] = useState(company.id)
  const [projectId, setProjectId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  // A sender who belongs to several companies needs an explicit choice; otherwise this company is used.
  const choices = useMemo(() => {
    if (!message) return [company.id]
    const ids = new Set<string>([company.id])
    for (const email of [...addresses(message.from), ...addresses(message.to), ...addresses(message.cc)]) for (const id of companiesForEmail(email, contacts)) ids.add(id)
    return [...ids]
  }, [message, contacts, company.id])

  useEffect(() => {
    if (!message) return
    let alive = true
    setThread(null)
    setFiles([])
    setError(null)
    setCompanyId(company.id)
    const existing = savedThreadEngagement(engagements.items, company.id, message.threadId, message.id)
    setProjectId(existing?.opportunityId ?? null)
    void (async () => {
      try {
        const token = await outlookToken(false)
        if (!token) throw new Error('Outlook is not connected.')
        let list = message.threadId ? await outlookThreadUpTo(token, message.threadId, message.at) : []
        // The chosen message itself is always shared (sent mail can have a received time just after
        // its sent time, which the thread query would otherwise leave out).
        if (!list.some((m) => m.id === message.id)) {
          const full = await getOutlookMessage(token, message.id, message.folder).catch(() => null)
          list = [...list, full ?? message].sort((a, b) => a.at.localeCompare(b.at))
        }
        const atts: typeof files = []
        for (const m of list.filter((x) => x.hasAttachments)) {
          for (const a of await listOutlookAttachments(token, m.id)) atts.push({ messageId: m.id, id: a.id, name: a.name, size: a.size, contentType: a.contentType })
        }
        if (alive) {
          setThread(list)
          setFiles(atts)
        }
      } catch (err) {
        if (alive) setError(err instanceof Error ? err.message : 'Outlook could not be read.')
      }
    })()
    return () => {
      alive = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [message?.id])

  const projectOptions = opportunitiesForCompany(companyId, opportunities).map((o) => ({ id: o.id, label: o.projectName }))
  const projectMode = emailProjectChoice(projectOptions.map((o) => o.id), projectId).mode
  // One possible project: use it without asking. None: company-only. Several: the person chooses.
  useEffect(() => {
    if (!message) return
    const existing = savedThreadEngagement(engagements.items, companyId, message.threadId, message.id)?.opportunityId ?? null
    setProjectId(emailProjectChoice(projectOptions.map((o) => o.id), existing).projectId)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [message?.id, companyId, projectOptions.length])
  const save = async () => {
    if (!message || !thread) return
    setBusy(true)
    setError(null)
    try {
      const token = await outlookToken(false)
      if (!token) throw new Error('Outlook is not connected.')
      const existing = savedThreadEngagement(engagements.items, companyId, message.threadId, message.id)
      const id = existing?.id ?? newRecordId('engagement')
      const copied: EngagementAttachment[] = [...(existing?.attachments ?? [])]
      const known = new Set(copied.map((a) => a.name + a.size))
      if (copyFiles && isWorkspaceShared()) {
        for (const f of files) {
          if (f.size > MAX_COPY || known.has(f.name + f.size)) continue
          const blob = await outlookAttachmentBlob(token, f.messageId, f.id)
          const fileId = `eng-${id}-${newRecordId('f')}`.replace(/[^A-Za-z0-9._:-]/g, '').slice(0, 190)
          await uploadWorkspaceFile(fileId, blob, f.name)
          copied.push({ fileId, name: f.name, size: f.size, contentType: f.contentType, uploadedAt: new Date().toISOString(), uploadedBy: user?.name ?? 'Newport user' })
        }
      }
      const snaps = thread.map((m) => snapshot(m, files.filter((f) => f.messageId === m.id).map((f) => ({ name: f.name, size: f.size }))))
      const messages = mergeEmailMessages(existing?.emailMessages ?? [], snaps)
      const participantIds = contacts.filter((c) => c.companyId === companyId && c.email && messages.some((m) => [...addresses(m.from), ...m.to, ...m.cc].includes(normName(c.email)))).map((c) => c.id)
      const now = new Date().toISOString()
      const record: EngagementRecord = {
        id,
        companyId,
        opportunityId: projectId,
        type: 'Email',
        title: thread[0]?.subject || message.subject,
        // The thread's own date, never the date it was saved.
        occurredAt: messages[messages.length - 1]?.sentAt ?? message.at,
        participantContactIds: [...new Set([...(existing?.participantContactIds ?? []), ...participantIds])],
        otherParticipants: existing?.otherParticipants ?? [],
        location: '',
        notes: existing?.notes ?? '',
        outcomes: existing?.outcomes ?? '',
        nextActions: existing?.nextActions ?? '',
        attachments: copied,
        ai: existing?.ai ?? null,
        source: { kind: 'email', threadId: message.threadId, messageIds: messages.map((m) => m.messageId) },
        emailMessages: messages,
        createdAt: existing?.createdAt ?? now,
        createdBy: existing?.createdBy ?? user?.name ?? 'Newport user',
        updatedAt: now,
      }
      engagements.upsertMany([record])
      onSaved(messages.map((m) => m.messageId))
      const name = companies.items.find((c) => c.id === companyId)?.name ?? company.name
      logCompanyActivity({ message: `Saved email “${record.title}” (${messages.length} message${messages.length === 1 ? '' : 's'})`, companyId, companyName: name, targetType: 'engagement', targetId: id, projectId: projectId ?? undefined, type: existing ? 'update' : 'create' })
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'The email could not be saved.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <CenteredModal open={message != null} onRequestClose={onClose} label="Save email to records" width="max-w-2xl" testId="save-email-dialog">
      <ModalHeader title="Save to Records" subtitle="These messages will be visible to everyone who can see this company. Your mailbox stays private; later replies are not shared unless you save again." onClose={onClose} />
      <div className="custom-scroll max-h-[60vh] space-y-3 overflow-y-auto px-5 py-4 text-sm">
        {choices.length > 1 && (
          <label className="block text-[11px] font-semibold tracking-[0.06em] text-ink-muted uppercase">
            Company * <span className="font-normal normal-case">(this contact belongs to more than one company)</span>
            <select className="mt-1 h-9 w-full rounded-lg border border-border px-2 text-sm font-normal text-ink normal-case" value={companyId} onChange={(e) => {
              setCompanyId(e.target.value)
              setProjectId(null)
            }}>
              {choices.map((id) => (
                <option key={id} value={id}>{companies.items.find((c) => c.id === id)?.name ?? id}</option>
              ))}
            </select>
          </label>
        )}
        {projectMode === 'choose' ? (
          <div>
            <span className="text-[11px] font-semibold tracking-[0.06em] text-ink-muted uppercase">Linked Project (optional)</span>
            <div className="mt-1">
              <SearchSelect value={projectId} options={projectOptions} onChange={setProjectId} placeholder="Optional" emptyText="This company has no linked projects" />
            </div>
          </div>
        ) : (
          <p className="text-xs text-ink-muted" data-testid="save-email-project">
            {projectMode === 'single' ? (
              <>
                Linked Project: <span className="font-semibold text-ink">{projectOptions.find((o) => o.id === projectId)?.label}</span> (the only project for this company)
              </>
            ) : (
              'Saved to the company only (it has no linked projects).'
            )}
          </p>
        )}
        {!thread && !error && <p className="text-ink-muted">Reading the conversation…</p>}
        {thread && (
          <div>
            <p className="text-[11px] font-semibold tracking-[0.06em] text-ink-muted uppercase">Messages to share ({thread.length})</p>
            <ul className="mt-1 divide-y divide-border rounded-lg border border-border" data-testid="save-email-preview">
              {thread.map((m) => (
                <li key={m.id} className="px-3 py-2">
                  <p className="font-medium text-ink">{m.subject}</p>
                  <p className="text-[11px] text-ink-muted">From {m.fromName || m.from} · {new Date(m.at).toLocaleString()}</p>
                  <p className="line-clamp-2 text-xs text-ink-muted">{m.preview}</p>
                </li>
              ))}
            </ul>
          </div>
        )}
        {files.length > 0 && (
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" checked={copyFiles} onChange={(e) => setCopyFiles(e.target.checked)} className="mt-0.5" />
            <span>
              Also keep {files.length} attachment{files.length === 1 ? '' : 's'} with this email ({files.map((f) => f.name).join(', ')}). Files over 25 MB are skipped. They are not added to Documents.
            </span>
          </label>
        )}
        {error && <p className="text-attention">{error}</p>}
      </div>
      <div className="flex justify-end gap-2 border-t border-border px-5 py-3">
        <button type="button" onClick={onClose} className="h-9 rounded-lg border border-border px-3 text-sm font-semibold">Cancel</button>
        <button type="button" disabled={!thread || busy} onClick={() => void save()} className="h-9 rounded-lg bg-navy-900 px-4 text-sm font-semibold text-white disabled:opacity-60" data-testid="confirm-save-email">
          {busy ? 'Saving…' : 'Share with company'}
        </button>
      </div>
    </CenteredModal>
  )
}
