import type { AppData, CustomerRequest, PublicInvite, SignedAgreement } from '../types'

const KEY_STORAGE = 'paws-walks-sync-key'

export function getSyncKey(): string {
  const existing = localStorage.getItem(KEY_STORAGE)
  if (existing) return existing
  const created = crypto.randomUUID()
  localStorage.setItem(KEY_STORAGE, created)
  return created
}

export function setSyncKey(key: string): void {
  localStorage.setItem(KEY_STORAGE, key.trim())
}

export class ApiError extends Error {
  status: number
  payload: unknown

  constructor(message: string, status: number, payload?: unknown) {
    super(message)
    this.status = status
    this.payload = payload
  }
}

export async function request<T>(path: string, init: RequestInit = {}, auth = false): Promise<T> {
  const headers = new Headers(init.headers)
  headers.set('Content-Type', 'application/json')
  if (auth) headers.set('Authorization', `Bearer ${getSyncKey()}`)
  const response = await fetch(path, { ...init, headers })
  const payload = await response.json().catch(() => ({}))
  if (!response.ok) {
    throw new ApiError(payload.error || 'Request failed', response.status, payload)
  }
  return payload as T
}

export async function ensureApiReady(): Promise<void> {
  await request('/api/setup', {
    method: 'POST',
    body: JSON.stringify({ key: getSyncKey() }),
  })
}

export async function createInvite(payload: {
  clientId: string
  title: string
  body: string
  templateVersion: number
  clauses: { id: string; label: string; required: boolean }[]
  businessName: string
  clientName: string
  clientEmail: string
  clientPhone: string
}): Promise<{ token: string; createdAt: string }> {
  await ensureApiReady()
  return request('/api/invites', {
    method: 'POST',
    body: JSON.stringify(payload),
  }, true)
}

export async function fetchSignedAgreements(): Promise<SignedAgreement[]> {
  await ensureApiReady()
  return request('/api/signed', {}, true)
}

export async function fetchAppState(): Promise<{ data: AppData | null; updatedAt: string | null }> {
  await ensureApiReady()
  return request('/api/state', {}, true)
}

export async function fetchRequests(): Promise<CustomerRequest[]> {
  return request('/api/requests', {}, true)
}

export async function replyToRequest(id: string, status: 'accepted' | 'declined'): Promise<void> {
  await request(`/api/requests/${id}`, { method: 'POST', body: JSON.stringify({ status }) }, true)
}

export async function createPairingCode(): Promise<{ code: string; minutes: number }> {
  await ensureApiReady()
  return request('/api/pair', { method: 'POST' }, true)
}

export async function claimPairingCode(code: string): Promise<string> {
  const result = await request<{ key: string }>('/api/pair/claim', {
    method: 'POST',
    body: JSON.stringify({ code }),
  })
  return result.key
}

export async function fetchPasswordSet(): Promise<boolean> {
  return (await request<{ set: boolean }>('/api/password')).set
}

export async function choosePassword(password: string): Promise<void> {
  await request('/api/password', { method: 'POST', body: JSON.stringify({ password }) }, true)
}

/** Signs in and returns the key that opens the saved records. */
export async function signInWithPassword(password: string): Promise<string> {
  const result = await request<{ key: string }>('/api/password/login', {
    method: 'POST',
    body: JSON.stringify({ password }),
  })
  return result.key
}

/** Reads the saved records with a key this device has not adopted yet. */
export async function fetchAppStateWithKey(
  key: string,
): Promise<{ data: AppData | null; updatedAt: string | null }> {
  return request('/api/state', { headers: { Authorization: `Bearer ${key}` } })
}

/** Fails with status 409 and the newer copy when another device has saved since `lastSeen`. */
export async function saveAppState(
  data: AppData,
  lastSeen: string | null,
): Promise<{ data: AppData; updatedAt: string }> {
  await ensureApiReady()
  return request('/api/state', {
    method: 'PUT',
    headers: lastSeen ? { 'X-Last-Seen': lastSeen } : {},
    body: JSON.stringify(data),
  }, true)
}

export async function fetchPublicInvite(token: string): Promise<PublicInvite> {
  return request(`/api/invites/${token}`)
}

export async function submitPublicSignature(
  token: string,
  payload: {
    signerName: string
    signatureDataUrl: string
    ticks: Record<string, boolean>
  },
): Promise<void> {
  await request(`/api/invites/${token}/sign`, {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}
