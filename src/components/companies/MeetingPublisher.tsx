import { useEffect, useRef } from 'react'
import { useAuth } from '@/auth/AuthContext'
import { mockContacts, type ContactRecord } from '@/data/mockModules'
import { useCrmMeetings } from '@/hooks/useCrmMeetings'
import { useResource } from '@/hooks/useResource'
import { newRecordId, useEngagements, useFollowUps } from '@/hooks/useCompanyData'
import { readTranscriptText } from '@/lib/crmMeetings'
import { meetingEngagementId, meetingIsPublishable, meetingToEngagement, newFollowUps, sameEngagement, stableHash } from '@/lib/engagements'
import type { EngagementRecord } from '@/types/companies'

/**
 * Publishes this person's saved, company-linked Meeting History to the shared company Engagement,
 * and withdraws it again when the company link is removed. Upcoming or unlinked meetings never leave
 * this person's private history. Renders nothing.
 */
export function MeetingPublisher() {
  const { user } = useAuth()
  const meetingsApi = useCrmMeetings()
  const engagements = useEngagements()
  const followUps = useFollowUps()
  const contacts = useResource<ContactRecord>('contacts', mockContacts)
  const running = useRef(false)
  const owner = meetingsApi.owner
  const mine = `eng_mtg_${stableHash(owner)}_`

  useEffect(() => {
    if (!user || engagements.loading || running.current) return
    running.current = true
    void (async () => {
      try {
        const updates: EngagementRecord[] = []
        const keep = new Set<string>()
        for (const meeting of meetingsApi.meetings) {
          if (!meetingIsPublishable(meeting)) continue
          const id = meetingEngagementId(owner, meeting.id)
          keep.add(id)
          const existing = engagements.items.find((row) => row.id === id) ?? null
          const transcript = meeting.transcript ? await readTranscriptText(owner, meeting.id) : null
          const next = meetingToEngagement(meeting, {
            owner,
            ownerName: user.name ?? 'Newport user',
            transcript,
            existing,
            contactNames: (cid) => contacts.items.find((c) => c.id === cid)?.name ?? null,
          })
          if (!existing || !sameEngagement(existing, next)) updates.push({ ...next, updatedAt: new Date().toISOString() })
          // AI proposed actions become follow-up suggestions once; created tasks are shown as created.
          if (meeting.summary.status === 'ready' && meeting.summary.proposedActions.length) {
            const added = newFollowUps(
              next,
              meeting.summary.proposedActions.map((row) => ({ action: row.action, due: row.dueHint ?? null, owner: row.ownerHint ?? null, taskId: row.createdTaskId ?? null })),
              followUps.items,
              () => newRecordId('followup'),
            )
            if (added.length) followUps.upsertMany(added)
          }
        }
        if (updates.length) engagements.upsertMany(updates)
        // Withdraw what this person published but is no longer linked or no longer exists.
        for (const row of engagements.items) {
          if (row.id.startsWith(mine) && row.source.kind === 'meeting' && !keep.has(row.id)) await engagements.remove(row.id)
        }
      } finally {
        running.current = false
      }
    })()
    // Runs when this person's meetings change; engagement writes come back as new items and settle.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [meetingsApi.meetings, engagements.loading, user?.email])

  return null
}
