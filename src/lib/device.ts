import {
  browserSupportsWebAuthn,
  startAuthentication,
  startRegistration,
  type AuthenticationResponseJSON,
  type PublicKeyCredentialCreationOptionsJSON,
  type PublicKeyCredentialRequestOptionsJSON,
} from '@simplewebauthn/browser'
import { ApiError, request } from './api'

const LOCK_KEY = 'paws-walks-app-lock'

// Face ID, Touch ID and other passkeys

export const passkeysSupported = (): boolean => browserSupportsWebAuthn()

/** Plain wording for the browser's passkey errors. */
export function passkeyMessage(error: unknown): string {
  if (error instanceof ApiError) return error.message
  if (error instanceof Error && error.name === 'InvalidStateError') return 'Face ID is already set up on this device.'
  if (error instanceof Error && error.name === 'NotAllowedError') return 'Face ID was cancelled or timed out.'
  return 'Face ID did not work. Please try again.'
}

export async function registerPasskey(): Promise<void> {
  const { challengeId, options } = await request<{
    challengeId: string
    options: PublicKeyCredentialCreationOptionsJSON
  }>('/api/passkey/register/options', { method: 'POST' }, true)
  const response = await startRegistration({ optionsJSON: options })
  await request('/api/passkey/register/verify', { method: 'POST', body: JSON.stringify({ challengeId, response }) }, true)
}

/** Signs in and returns the key that opens the saved records. */
export async function signInWithPasskey(): Promise<string> {
  const { challengeId, options } = await request<{
    challengeId: string
    options: PublicKeyCredentialRequestOptionsJSON
  }>('/api/passkey/login/options', { method: 'POST' })
  const response: AuthenticationResponseJSON = await startAuthentication({ optionsJSON: options })
  const result = await request<{ key: string }>('/api/passkey/login/verify', {
    method: 'POST',
    body: JSON.stringify({ challengeId, response }),
  })
  return result.key
}

/** Checks for the owner on this device only, so the app still unlocks without signal. */
export async function unlockWithPasskey(): Promise<void> {
  const random = crypto.getRandomValues(new Uint8Array(32))
  const challenge = btoa(String.fromCharCode(...random)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
  await startAuthentication({
    optionsJSON: { challenge, rpId: window.location.hostname, userVerification: 'required' },
  })
}

export const appLockEnabled = (): boolean => localStorage.getItem(LOCK_KEY) === '1'

export function setAppLock(enabled: boolean): void {
  if (enabled) localStorage.setItem(LOCK_KEY, '1')
  else localStorage.removeItem(LOCK_KEY)
}

// Notifications

export const pushSupported = (): boolean =>
  'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window

async function currentSubscription(): Promise<PushSubscription | null> {
  const registration = await navigator.serviceWorker.getRegistration()
  return (await registration?.pushManager.getSubscription()) ?? null
}

export async function pushEnabled(): Promise<boolean> {
  if (!pushSupported() || Notification.permission !== 'granted') return false
  return Boolean(await currentSubscription())
}

export async function enablePush(): Promise<void> {
  if ((await Notification.requestPermission()) !== 'granted') {
    throw new Error('Notifications are blocked. Allow them for this app in your phone settings.')
  }
  const registration = await navigator.serviceWorker.getRegistration()
  if (!registration) throw new Error('The app is still finishing setup. Reopen it and try again.')
  const { key } = await request<{ key: string }>('/api/push/key', {}, true)
  const raw = atob(key.replace(/-/g, '+').replace(/_/g, '/'))
  const subscription = await registration.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: Uint8Array.from(raw, (char) => char.charCodeAt(0)),
  })
  await request('/api/push/subscribe', { method: 'POST', body: JSON.stringify({ subscription }) }, true)
  await request('/api/push/test', { method: 'POST' }, true)
}

export async function disablePush(): Promise<void> {
  const subscription = await currentSubscription()
  if (!subscription) return
  await request('/api/push/unsubscribe', { method: 'POST', body: JSON.stringify({ endpoint: subscription.endpoint }) }, true)
  await subscription.unsubscribe()
}

// Photos

const MAX_EDGE = 1400

/** Shrinks a photo before upload. Redrawing it also strips the location stored in the original. */
export async function uploadPhoto(file: File): Promise<string> {
  const url = URL.createObjectURL(file)
  try {
    const image = new Image()
    image.src = url
    await image.decode()
    const scale = Math.min(1, MAX_EDGE / Math.max(image.naturalWidth, image.naturalHeight))
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(image.naturalWidth * scale)
    canvas.height = Math.round(image.naturalHeight * scale)
    canvas.getContext('2d')?.drawImage(image, 0, 0, canvas.width, canvas.height)
    const result = await request<{ id: string }>(
      '/api/photos',
      { method: 'POST', body: JSON.stringify({ dataUrl: canvas.toDataURL('image/jpeg', 0.8) }) },
      true,
    )
    return result.id
  } finally {
    URL.revokeObjectURL(url)
  }
}

export async function deletePhoto(id: string): Promise<void> {
  await request(`/api/photos/${id}`, { method: 'DELETE' }, true)
}

export const photoUrl = (id: string): string => `/api/photos/${id}`

// Sharing

/** Opens the share sheet, or copies the link where there is none. */
export async function shareLink(title: string, message: string, url: string): Promise<'shared' | 'copied' | 'cancelled'> {
  if (navigator.share) {
    try {
      await navigator.share({ title, text: message, url })
      return 'shared'
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') return 'cancelled'
    }
  }
  await navigator.clipboard.writeText(url)
  return 'copied'
}

export async function shareFile(file: File): Promise<void> {
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] })
      return
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') return
    }
  }
  const url = URL.createObjectURL(file)
  const link = document.createElement('a')
  link.href = url
  link.download = file.name
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000)
}
