import { defaultAgreementTemplate } from '../data/agreement'
import { brandedBusinessName } from '../data/brand'
import { DEFAULT_SETTINGS, createSeedData } from '../data/seed'
import type { AppData } from '../types'
import type { RecordIndex } from './merge'

const STORAGE_KEY = 'paws-walks-v2'

/** Fills in anything missing from records saved by an older version of the app. */
export function normalize(data: AppData): AppData {
  return {
    ...data,
    agreementTemplate: data.agreementTemplate ?? defaultAgreementTemplate(),
    agreements: data.agreements ?? [],
    invites: data.invites ?? [],
    invoices: data.invoices ?? [],
    mileage: data.mileage ?? [],
    incidents: data.incidents ?? [],
    holidays: data.holidays ?? [],
    tips: data.tips ?? [],
    settings: {
      ...DEFAULT_SETTINGS,
      ...data.settings,
      timezone: data.settings.timezone || Intl.DateTimeFormat().resolvedOptions().timeZone,
      businessName: brandedBusinessName(data.settings.businessName),
      publicBaseUrl: data.settings.publicBaseUrl ?? '',
    },
  }
}

export function loadData(): AppData {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return createSeedData()
    const parsed = JSON.parse(raw) as AppData
    if (!parsed?.clients || !parsed?.walks || !parsed?.settings) {
      return createSeedData()
    }
    return normalize(parsed)
  } catch {
    return createSeedData()
  }
}

export function saveData(data: AppData): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(data))
}

const DIRTY_KEY = 'paws-walks-unsaved'
const SYNCED_KEY = 'paws-walks-synced-at'
const BASE_KEY = 'paws-walks-base'
const REPLACED_KEY = 'paws-walks-replaced-copy'

/** True when this device has edits the database has not confirmed. Survives the app being closed. */
export function hasUnsavedEdits(): boolean {
  return localStorage.getItem(DIRTY_KEY) === '1'
}

export function setUnsavedEdits(unsaved: boolean): void {
  if (unsaved) localStorage.setItem(DIRTY_KEY, '1')
  else localStorage.removeItem(DIRTY_KEY)
}

export function getSyncedAt(): string | null {
  return localStorage.getItem(SYNCED_KEY)
}

export function setSyncedAt(value: string | null): void {
  if (value) localStorage.setItem(SYNCED_KEY, value)
  else localStorage.removeItem(SYNCED_KEY)
}

/** The records as they were when this device last matched the database, used to combine edits. */
export function getBase(): RecordIndex | null {
  try {
    return JSON.parse(localStorage.getItem(BASE_KEY) ?? 'null') as RecordIndex | null
  } catch {
    return null
  }
}

export function setBase(index: RecordIndex | null): void {
  if (index) localStorage.setItem(BASE_KEY, JSON.stringify(index))
  else localStorage.removeItem(BASE_KEY)
}

/** True when this device holds records of its own that the database may not have. */
export function hasOwnRecords(data: AppData): boolean {
  if (hasUnsavedEdits()) return true
  if (getSyncedAt() || !data.clients.length) return false
  return JSON.stringify(data.clients) !== JSON.stringify(createSeedData().clients)
}

/** Keeps the records that lost out when two devices were linked. */
export function keepReplacedCopy(data: AppData): void {
  localStorage.setItem(REPLACED_KEY, JSON.stringify(data))
}

export function clearData(): void {
  localStorage.removeItem(STORAGE_KEY)
}
