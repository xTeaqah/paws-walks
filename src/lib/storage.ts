import { defaultAgreementTemplate } from '../data/agreement'
import { brandedBusinessName } from '../data/brand'
import { createSeedData } from '../data/seed'
import type { AppData } from '../types'

const STORAGE_KEY = 'paws-walks-v2'

function normalize(data: AppData): AppData {
  return {
    ...data,
    agreementTemplate: data.agreementTemplate ?? defaultAgreementTemplate(),
    agreements: data.agreements ?? [],
    invites: data.invites ?? [],
    settings: {
      ...data.settings,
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

export function clearData(): void {
  localStorage.removeItem(STORAGE_KEY)
}
