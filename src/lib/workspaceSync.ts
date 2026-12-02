/**
 * Shared company workspace client. When public/api.json names a server, every approved user
 * reads and writes the same records through it; otherwise the CRM keeps working on this
 * device only. The server verifies each person's Microsoft sign-in and approval.
 */
import { useEffect, useState } from 'react'
import { getMicrosoftIdToken } from '@/auth/msal'

export const WORKSPACE_SESSION_KEY = 'newport_crm_workspace_session'
export const WORKSPACE_STATE_EVENT = 'newport-workspace-state'

export type WorkspaceCollection = 'opportunities' | 'tasks' | 'documents' | 'contacts' | 'dealLeads' | 'activity' | 'documentTypes' | 'companies' | 'engagements' | 'followUps'

/** Shared collections kept like contacts: one owned list per signed-in person, synced to the server. */
export const COMPANY_COLLECTIONS = ['companies', 'engagements', 'followUps'] as const

export interface WorkspaceRecord {
  collection: WorkspaceCollection
  id: string
  deleted: boolean
  updatedAt: string
  updatedBy: string
  /** Server revision of this record. Absent from servers older than the Nov 2026 build. */
  rev?: number
  data: Record<string, unknown> | null
}

export interface WorkspacePull {
  serverTime: string
  empty: boolean
  records: WorkspaceRecord[]
}

export type WorkspaceState = 'off' | 'connecting' | 'connected' | 'error'

let configPromise: Promise<string> | null = null
let state: WorkspaceState = 'off'
let lastError: string | null = null

/** Server address from public/api.json (empty when no shared server is set up). */
export function workspaceApiBase(): Promise<string> {
  if (!configPromise) {
    configPromise = (async () => {
      if (typeof fetch === 'undefined' || typeof document === 'undefined') return ''
      try {
        const res = await fetch(new URL('api.json', document.baseURI).href, { cache: 'no-store' })
        if (!res.ok) return ''
        const json = (await res.json()) as { apiBase?: string }
        const base = String(json.apiBase ?? '').trim().replace(/\/+$/, '')
        if (!base) return ''
        const url = new URL(base)
        return url.protocol === 'https:' || url.hostname === 'localhost' ? base : ''
      } catch {
        return ''
      }
    })()
  }
  return configPromise
}

export function workspaceState(): { state: WorkspaceState; error: string | null } {
  return { state, error: lastError }
}

/** True once records are shared through the server for this session. */
export function isWorkspaceShared(): boolean {
  return state === 'connected'
}

function setState(next: WorkspaceState, error: string | null = null): void {
  state = next
  lastError = error
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(WORKSPACE_STATE_EVENT, { detail: { state, error } }))
}

interface StoredSession {
  token: string
  expiresAt: string
  email: string
  /** Role the server reported at sign-in. */
  role?: string
}

function readSession(): StoredSession | null {
  try {
    const raw = sessionStorage.getItem(WORKSPACE_SESSION_KEY)
    if (!raw) return null
    const row = JSON.parse(raw) as StoredSession
    return row.token && Date.parse(row.expiresAt) > Date.now() + 60_000 ? row : null
  } catch {
    return null
  }
}

/** Role the Newport server reported for this session, or null with no shared server. */
export function workspaceRole(): string | null {
  return readSession()?.role ?? null
}

/** React view of workspaceRole, updated when the workspace connects or disconnects. */
export function useWorkspaceRole(): string | null {
  const [role, setRole] = useState(workspaceRole)
  useEffect(() => {
    const sync = () => setRole(workspaceRole())
    sync()
    window.addEventListener(WORKSPACE_STATE_EVENT, sync)
    return () => window.removeEventListener(WORKSPACE_STATE_EVENT, sync)
  }, [])
  return role
}

export function clearWorkspaceSession(): void {
  try {
    sessionStorage.removeItem(WORKSPACE_SESSION_KEY)
  } catch {
    // ignore
  }
  setState('off')
}

export class WorkspaceAccessError extends Error {
  /** True when the server refused the person (not approved / not verified), not a network problem. */
  readonly denied: boolean
  constructor(message: string, denied: boolean) {
    super(message)
    this.name = 'WorkspaceAccessError'
    this.denied = denied
  }
}

/**
 * Exchange the Microsoft sign-in for a workspace session. The server checks the token
 * signature, audience, tenant, expiry, and the approved-user list.
 */
export async function connectWorkspace(email: string, force = false): Promise<boolean> {
  const base = await workspaceApiBase()
  if (!base) {
    setState('off')
    return false
  }
  const existing = readSession()
  if (!force && existing && existing.email === email.toLowerCase()) {
    setState('connected')
    return true
  }
  setState('connecting')
  const idToken = await getMicrosoftIdToken()
  if (!idToken) {
    setState('error', 'Microsoft sign-in is needed to open the shared workspace.')
    throw new WorkspaceAccessError('Microsoft sign-in is needed to open the shared workspace. Sign in again.', true)
  }
  let res: Response
  try {
    res = await fetch(`${base}/api/auth/microsoft`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ idToken }) })
  } catch {
    setState('error', 'The Newport server could not be reached.')
    throw new WorkspaceAccessError('The Newport server could not be reached. Check the connection and try again.', false)
  }
  const body = (await res.json().catch(() => ({}))) as { token?: string; expiresAt?: string; error?: string; user?: { email?: string; role?: string } }
  if (!res.ok || !body.token || !body.expiresAt) {
    const message = body.error || `The Newport server refused sign-in (${res.status}).`
    setState('error', message)
    throw new WorkspaceAccessError(message, res.status === 401 || res.status === 403)
  }
  const verified = String(body.user?.email ?? '').toLowerCase()
  if (verified && verified !== email.toLowerCase()) {
    setState('error', 'The server verified a different Microsoft account.')
    throw new WorkspaceAccessError(`The server verified ${verified}, not ${email}. Sign out and sign in again.`, true)
  }
  try {
    sessionStorage.setItem(WORKSPACE_SESSION_KEY, JSON.stringify({ token: body.token, expiresAt: body.expiresAt, email: email.toLowerCase(), role: body.user?.role }))
  } catch {
    // storage blocked: the session works for this page only
  }
  setState('connected')
  return true
}

async function request(path: string, init: RequestInit = {}, retried = false): Promise<Response> {
  const base = await workspaceApiBase()
  const session = readSession()
  if (!base || !session) throw new Error('The shared workspace is not connected.')
  const headers = new Headers(init.headers)
  headers.set('Authorization', `Bearer ${session.token}`)
  const res = await fetch(`${base}/api/workspace${path}`, { ...init, headers })
  if (res.status === 401 && !retried) {
    await connectWorkspace(session.email, true)
    return request(path, init, true)
  }
  if (res.ok) {
    if (state !== 'connected') setState('connected')
    return res
  }
  const body = (await res.json().catch(() => ({}))) as { error?: string }
  throw new Error(body.error || `The Newport server returned ${res.status}.`)
}

export interface DefenseStatus {
  activeBlocks: { ip: string; reason: string; level: number; blockedUntil: string }[]
  last24h: { type: string; count: number }[]
  events: { id: number; type: string; ip: string | null; path: string | null; detail: string | null; createdAt: string }[]
  posture: { approvedListSet: boolean; administrators: number; demoSignInOff: boolean }
}

async function securityRequest(path: string, init: RequestInit = {}): Promise<Response> {
  const base = await workspaceApiBase()
  const session = readSession()
  if (!base || !session) throw new Error('The shared workspace is not connected.')
  const headers = new Headers(init.headers)
  headers.set('Authorization', `Bearer ${session.token}`)
  const res = await fetch(`${base}/api/security${path}`, { ...init, headers })
  if (res.ok) return res
  const body = (await res.json().catch(() => ({}))) as { error?: string }
  throw new Error(body.error || `The Newport server returned ${res.status}.`)
}

export async function fetchDefenseStatus(): Promise<DefenseStatus> {
  return (await securityRequest('/defense')).json() as Promise<DefenseStatus>
}

export async function liftDefenseBlock(ip: string): Promise<void> {
  await securityRequest(`/defense/blocks/${encodeURIComponent(ip)}`, { method: 'DELETE' })
}

export async function pullWorkspace(since?: string | null): Promise<WorkspacePull> {
  const res = await request(since ? `?since=${encodeURIComponent(since)}` : '')
  return (await res.json()) as WorkspacePull
}

export interface WorkspaceChange {
  collection: WorkspaceCollection
  id: string
  data: unknown | null
  /** Revision this edit was based on; 0 means a new record. */
  baseRev?: number
}

export interface WorkspacePushResult {
  serverTime: string
  applied: { collection: WorkspaceCollection; id: string; rev: number; updatedAt: string }[]
  /** Records someone else saved first. The server kept their copy; the client merges. */
  conflicts: WorkspaceRecord[]
  blocked: { collection: WorkspaceCollection; id: string; reason: string }[]
  /** False for a server older than the Nov 2026 build, which applies every change. */
  versioned: boolean
}

export async function pushWorkspaceChanges(changes: WorkspaceChange[], batchId?: string): Promise<WorkspacePushResult> {
  const result: WorkspacePushResult = { serverTime: '', applied: [], conflicts: [], blocked: [], versioned: false }
  for (let i = 0; i < changes.length; i += 400) {
    const res = await request('/changes', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ changes: changes.slice(i, i + 400), batchId }) })
    const body = (await res.json()) as Partial<WorkspacePushResult>
    result.serverTime = body.serverTime ?? result.serverTime
    if (body.applied) {
      result.versioned = true
      result.applied.push(...body.applied)
    }
    if (body.conflicts) result.conflicts.push(...body.conflicts)
    if (body.blocked) result.blocked.push(...body.blocked)
  }
  return result
}

export interface LeadDependencies {
  primary: number
  additional: number
  taskOwner: number
  legacyName: number
  total: number
}

export class LeadInUseError extends Error {
  readonly dependencies: LeadDependencies
  constructor(dependencies: LeadDependencies) {
    super('This deal lead is still in use.')
    this.name = 'LeadInUseError'
    this.dependencies = dependencies
  }
}

async function rawRequest(path: string, init: RequestInit = {}): Promise<Response> {
  const base = await workspaceApiBase()
  const session = readSession()
  if (!base || !session) throw new Error('The shared workspace is not connected.')
  const headers = new Headers(init.headers)
  headers.set('Authorization', `Bearer ${session.token}`)
  return fetch(`${base}/api/workspace${path}`, { ...init, headers })
}

/** The server checks for uses inside one transaction, so a stale screen cannot remove a used lead. */
export async function deleteWorkspaceLead(id: string): Promise<{ rev: number; serverTime: string }> {
  const res = await rawRequest(`/deal-leads/${encodeURIComponent(id)}`, { method: 'DELETE' })
  const body = (await res.json().catch(() => ({}))) as { error?: string; dependencies?: LeadDependencies; rev?: number; serverTime?: string }
  if (res.status === 409 && body.dependencies) throw new LeadInUseError(body.dependencies)
  if (!res.ok) throw new Error(body.error || `The Newport server returned ${res.status}.`)
  return { rev: body.rev ?? 0, serverTime: body.serverTime ?? '' }
}

export async function restoreWorkspaceLead(id: string): Promise<{ rev: number; serverTime: string; lead: Record<string, unknown> }> {
  const res = await rawRequest(`/deal-leads/${encodeURIComponent(id)}/restore`, { method: 'POST' })
  const body = (await res.json().catch(() => ({}))) as { error?: string; rev?: number; serverTime?: string; lead?: Record<string, unknown> }
  if (!res.ok || !body.lead) throw new Error(body.error || `The Newport server returned ${res.status}.`)
  return { rev: body.rev ?? 0, serverTime: body.serverTime ?? '', lead: body.lead }
}

// ── Private meetings: readable and writable only by the signed-in person ─────

export interface PrivateMeetingRow {
  id: string
  deleted: boolean
  rev: number
  updatedAt: string
  data: Record<string, unknown> | null
}

export async function pullPrivateMeetings(): Promise<{ serverTime: string; records: PrivateMeetingRow[] }> {
  const res = await request('/meetings')
  return (await res.json()) as { serverTime: string; records: PrivateMeetingRow[] }
}

export type PrivateMeetingSave = { ok: true; rev: number; updatedAt: string } | { ok: false; rev: number; deleted: boolean; updatedAt: string; data: Record<string, unknown> | null }

export async function pushPrivateMeeting(id: string, data: unknown, baseRev: number): Promise<PrivateMeetingSave> {
  const res = await rawRequest(`/meetings/${encodeURIComponent(id)}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ data, baseRev }) })
  const body = (await res.json().catch(() => ({}))) as { error?: string; rev?: number; deleted?: boolean; updatedAt?: string; data?: Record<string, unknown> | null }
  if (res.status === 409) return { ok: false, rev: body.rev ?? 0, deleted: Boolean(body.deleted), updatedAt: body.updatedAt ?? '', data: body.data ?? null }
  if (!res.ok) throw new Error(body.error || `The Newport server returned ${res.status}.`)
  return { ok: true, rev: body.rev ?? 0, updatedAt: body.updatedAt ?? '' }
}

export async function deletePrivateMeeting(id: string): Promise<void> {
  const res = await rawRequest(`/meetings/${encodeURIComponent(id)}`, { method: 'DELETE' })
  if (!res.ok && res.status !== 404) throw new Error(`The Newport server returned ${res.status}.`)
}

export async function uploadPrivateTranscript(id: string, kind: 'text' | 'source', file: Blob, name: string): Promise<void> {
  const res = await rawRequest(`/meetings/${encodeURIComponent(id)}/files/${kind}`, {
    method: 'PUT',
    headers: { 'Content-Type': file.type || 'application/octet-stream', 'X-File-Name': encodeURIComponent(name) },
    body: file,
  })
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { error?: string }
    throw new Error(body.error || `The Newport server returned ${res.status}.`)
  }
}

export async function downloadPrivateTranscript(id: string, kind: 'text' | 'source'): Promise<Blob | null> {
  const res = await rawRequest(`/meetings/${encodeURIComponent(id)}/files/${kind}`).catch(() => null)
  return res?.ok ? res.blob() : null
}

export async function uploadWorkspaceFile(docId: string, file: Blob, name: string): Promise<void> {
  await request(`/files/${encodeURIComponent(docId)}`, {
    method: 'PUT',
    headers: { 'Content-Type': file.type || 'application/octet-stream', 'X-File-Name': encodeURIComponent(name) },
    body: file,
  })
}

export async function downloadWorkspaceFile(docId: string): Promise<Blob | null> {
  try {
    const res = await request(`/files/${encodeURIComponent(docId)}`)
    return await res.blob()
  } catch {
    return null
  }
}

export async function deleteWorkspaceFile(docId: string): Promise<void> {
  await request(`/files/${encodeURIComponent(docId)}`, { method: 'DELETE' }).catch(() => undefined)
}

export interface MeetingSummaryResponse {
  summary: {
    /** Present from servers with the Nov 2026 summary prompt; older servers omit it. */
    overview?: string
    discussion: string[]
    decisions: string[]
    openQuestions: string[]
    nextSteps: string[]
    proposedActions: { action: string; owner?: string | null; due?: string | null }[]
  }
  provider: string
  truncated: boolean
}

/** Whether the Newport server has an administrator-approved summary service. */
export async function workspaceAiStatus(): Promise<{ meetingSummary: boolean; provider: string | null }> {
  if (!isWorkspaceShared()) return { meetingSummary: false, provider: null }
  const res = await request('/ai/status')
  return (await res.json()) as { meetingSummary: boolean; provider: string | null }
}

/** Asks the server to send a tiny test request to its AI service. Never returns the key. */
export async function workspaceAiSelfTest(): Promise<{ ok: boolean; provider: string | null; model: string | null; ms: number; message: string }> {
  const res = await request('/ai/selftest')
  return (await res.json()) as { ok: boolean; provider: string | null; model: string | null; ms: number; message: string }
}

/** Sends transcript text to the server's approved summary service. Throws with the server's reason. */
export async function workspaceMeetingSummary(transcript: string): Promise<MeetingSummaryResponse> {
  const res = await request('/ai/meeting-summary', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ transcript }),
  })
  return (await res.json()) as MeetingSummaryResponse
}

/**
 * Server-built snapshot (GET /api/workspace/backup). The server checks the role (viewers cannot
 * export) and only ever adds the caller's own private meetings.
 * files=false and privateMeetings=false give the shared records only (used by Excel Export).
 */
export async function fetchWorkspaceBackup(options: { files: boolean; privateMeetings: boolean }): Promise<unknown> {
  const query = new URLSearchParams({ files: options.files ? '1' : '0', private: options.privateMeetings ? '1' : '0' })
  const res = await request(`/backup?${query.toString()}`)
  return res.json()
}
