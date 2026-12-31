import type { AppData, CustomerRequest, Enquiry, PublicInvite, SignedAgreement } from '../types'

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

export interface MetaStatus {
  ads: { accountId: string; name: string; currency: string; addSpend: boolean } | null
  pixel: { pixelId: string } | null
}

export interface AdDay {
  date: string
  spend: number
  impressions: number
  clicks: number
  leads: number
}

export interface AdReport {
  currency: string
  days: AdDay[]
  campaigns: { name: string; spend: number; clicks: number; leads: number }[]
  enquiries: number
}

export async function fetchMeta(): Promise<MetaStatus> {
  return request('/api/meta', {}, true)
}

export async function connectAds(accountId: string, token: string): Promise<MetaStatus> {
  return request('/api/meta/ads', { method: 'POST', body: JSON.stringify({ accountId, token }) }, true)
}

export async function connectPixel(pixelId: string, token: string): Promise<MetaStatus> {
  return request('/api/meta/pixel', { method: 'POST', body: JSON.stringify({ pixelId, token }) }, true)
}

export async function setAdSpend(addSpend: boolean): Promise<MetaStatus> {
  return request('/api/meta/ads/spend', { method: 'POST', body: JSON.stringify({ addSpend }) }, true)
}

export async function disconnectMeta(part: 'ads' | 'pixel'): Promise<MetaStatus> {
  return request(`/api/meta/${part}`, { method: 'DELETE' }, true)
}

export async function fetchAdReport(from: string, to: string): Promise<AdReport> {
  return request(`/api/meta/insights?from=${from}&to=${to}`, {}, true)
}

export async function fetchEnquiries(): Promise<Enquiry[]> {
  return request('/api/enquiries', {}, true)
}

export async function finishEnquiry(id: string): Promise<void> {
  await request(`/api/enquiries/${id}`, { method: 'POST', body: JSON.stringify({ status: 'done' }) }, true)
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
