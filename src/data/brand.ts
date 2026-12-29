export const BUSINESS_NAME = 'Wags & Walks'

export function brandedBusinessName(name?: string): string {
  if (!name || name === 'Paws Walks') return BUSINESS_NAME
  return name
}
