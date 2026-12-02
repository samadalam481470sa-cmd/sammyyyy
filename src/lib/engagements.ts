/**
 * Engagement rules: publishing saved meetings, saving email threads once, and AI follow-up suggestions
 * that never duplicate. Pure functions; screens and the publisher do the storage.
 */
import type { CrmMeeting } from '@/types/crmMeeting'
import { meetingTitle } from '@/types/crmMeeting'
import type { EmailMessageSnapshot, EngagementRecord, FollowUpRecord } from '@/types/companies'
import { normName } from '@/lib/companies'

/** Short stable hash (FNV-1a), so ids never expose the owner key. */
export function stableHash(text: string): string {
  let h = 0x811c9dc5
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  return (h >>> 0).toString(36)
}

/** One shared engagement per (person, meeting), so repeated saves update it instead of adding another. */
export function meetingEngagementId(owner: string, meetingId: string): string {
  return `eng_mtg_${stableHash(owner)}_${stableHash(meetingId)}_${meetingId.slice(-8).replace(/[^A-Za-z0-9]/g, '')}`
}

/**
 * Only a saved Meeting History record that is linked to a company and has taken place is shared.
 * Upcoming calendar items, unlinked history and email matches stay private.
 */
export function meetingIsPublishable(meeting: Pick<CrmMeeting, 'companyId' | 'start'>, now = new Date()): boolean {
  return Boolean(meeting.companyId) && Boolean(meeting.start) && new Date(meeting.start).getTime() <= now.getTime()
}

export function meetingSummaryText(meeting: Pick<CrmMeeting, 'summary'>): string {
  const s = meeting.summary
  if (s.status !== 'ready') return ''
  const parts: string[] = []
  if (s.overview) parts.push(s.overview)
  if (s.discussion.length) parts.push(`Discussion:\n${s.discussion.map((x) => `• ${x}`).join('\n')}`)
  if (s.nextSteps.length) parts.push(`Next steps:\n${s.nextSteps.map((x) => `• ${x}`).join('\n')}`)
  return parts.join('\n\n')
}

export function meetingToEngagement(
  meeting: CrmMeeting,
  input: { owner: string; ownerName: string; transcript: string | null; existing: EngagementRecord | null; contactNames: (id: string) => string | null },
): EngagementRecord {
  const now = new Date().toISOString()
  const others = meeting.attendees.map((a) => a.name || a.email).filter(Boolean) as string[]
  const known = new Set(meeting.contactIds.map((id) => normName(input.contactNames(id))))
  return {
    id: meetingEngagementId(input.owner, meeting.id),
    companyId: meeting.companyId!,
    opportunityId: meeting.opportunityId ?? null,
    type: 'Meeting',
    title: meetingTitle(meeting),
    occurredAt: meeting.start,
    participantContactIds: [...meeting.contactIds],
    otherParticipants: others.filter((name) => !known.has(normName(name))),
    location: meeting.location || meeting.joinUrl || '',
    notes: meeting.notes ?? '',
    outcomes: meeting.summary.status === 'ready' ? meeting.summary.decisions.join('\n') : '',
    nextActions: meeting.summary.status === 'ready' ? meeting.summary.nextSteps.join('\n') : '',
    attachments: input.existing?.attachments ?? [],
    ai: input.existing?.ai ?? null,
    source: { kind: 'meeting', meetingId: meeting.id },
    transcript: input.transcript ?? '',
    meetingSummary: meetingSummaryText(meeting),
    createdAt: input.existing?.createdAt ?? now,
    createdBy: input.existing?.createdBy ?? input.ownerName,
    updatedAt: input.existing?.updatedAt ?? now,
  }
}

/** Same content, ignoring the update stamp. */
export function sameEngagement(a: EngagementRecord, b: EngagementRecord): boolean {
  return JSON.stringify({ ...a, updatedAt: '' }) === JSON.stringify({ ...b, updatedAt: '' })
}

// ── Follow-ups ──────────────────────────────────────────────────────────────

export const followUpFingerprint = (engagementId: string, action: string) => `${engagementId}|${normName(action).replace(/[^a-z0-9 ]/g, '')}`

export interface Suggestion {
  action: string
  due?: string | null
  owner?: string | null
  taskId?: string | null
}

/** New Suggested follow-ups only: anything already suggested, created or dismissed is never added again. */
export function newFollowUps(
  engagement: Pick<EngagementRecord, 'id' | 'companyId' | 'opportunityId'>,
  suggestions: readonly Suggestion[],
  existing: readonly FollowUpRecord[],
  makeId: () => string,
  now = new Date().toISOString(),
): FollowUpRecord[] {
  const seen = new Set(existing.map((row) => row.fingerprint))
  const out: FollowUpRecord[] = []
  for (const item of suggestions) {
    const action = item.action?.trim()
    if (!action) continue
    const fingerprint = followUpFingerprint(engagement.id, action)
    if (seen.has(fingerprint)) continue
    seen.add(fingerprint)
    out.push({
      id: makeId(),
      companyId: engagement.companyId,
      engagementId: engagement.id,
      opportunityId: engagement.opportunityId ?? null,
      action,
      dueDate: isoDay(item.due),
      owner: item.owner?.trim() || null,
      ownerId: null,
      status: item.taskId ? 'Task Created' : 'Suggested',
      taskId: item.taskId ?? null,
      fingerprint,
      createdAt: now,
      updatedAt: now,
    })
  }
  return out
}

/** A due hint becomes a date only when it already is one (YYYY-MM-DD); "next week" is kept as text in the action. */
function isoDay(value: string | null | undefined): string | null {
  const m = /^(\d{4}-\d{2}-\d{2})/.exec(value ?? '')
  return m ? m[1] : null
}

// ── Saved email threads ─────────────────────────────────────────────────────

/** The saved engagement for this thread at this company, if any (one per thread, never duplicated). */
export function savedThreadEngagement(engagements: readonly EngagementRecord[], companyId: string, threadId: string | undefined, messageId: string): EngagementRecord | null {
  return (
    engagements.find(
      (row) => row.companyId === companyId && row.source.kind === 'email' && ((threadId && row.source.threadId === threadId) || row.source.messageIds?.includes(messageId)),
    ) ?? null
  )
}

export function isMessageSaved(engagements: readonly EngagementRecord[], companyId: string, messageId: string): boolean {
  return engagements.some((row) => row.companyId === companyId && row.source.kind === 'email' && row.source.messageIds?.includes(messageId))
}

/** Adds messages not yet saved, keeping the earlier ones exactly; sorted oldest first. */
export function mergeEmailMessages(saved: readonly EmailMessageSnapshot[], incoming: readonly EmailMessageSnapshot[]): EmailMessageSnapshot[] {
  const byId = new Map(saved.map((row) => [row.messageId, row]))
  for (const row of incoming) if (!byId.has(row.messageId)) byId.set(row.messageId, row)
  return [...byId.values()].sort((a, b) => a.sentAt.localeCompare(b.sentAt))
}

/** Text an AI summary can read from an engagement when no file is attached. */
export function engagementPlainText(engagement: Pick<EngagementRecord, 'notes' | 'outcomes' | 'nextActions' | 'emailMessages' | 'transcript'>): string {
  const parts = [engagement.notes, engagement.outcomes, engagement.nextActions, engagement.transcript ?? '']
  for (const m of engagement.emailMessages ?? []) parts.push(`From ${m.from} on ${m.sentAt}: ${m.subject}\n${m.bodyText}`)
  return parts.filter((p) => p && p.trim()).join('\n\n')
}
