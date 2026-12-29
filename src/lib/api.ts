import type { AppData, PublicInvite, SignedAgreement } from '../types'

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

async function request<T>(path: string, init: RequestInit = {}, auth = false): Promise<T> {
  const headers = new Headers(init.headers)
  headers.set('Content-Type', 'application/json')
  if (auth) headers.set('Authorization', `Bearer ${getSyncKey()}`)
  const response = await fetch(path, { ...init, headers })
  const payload = await response.json().catch(() => ({}))
  if (!response.ok) {
    throw new Error(payload.error || 'Request failed')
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

export async function saveAppState(data: AppData): Promise<{ data: AppData; updatedAt: string }> {
  await ensureApiReady()
  return request('/api/state', {
    method: 'PUT',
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
