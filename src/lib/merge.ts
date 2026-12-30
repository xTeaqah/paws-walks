import type { AppData } from '../types'

/** A fingerprint of every record as it was when this device last matched the database. */
export type RecordIndex = Record<string, string>

const LISTS = [
  'clients',
  'walks',
  'recurring',
  'expenses',
  'agreements',
  'invites',
  'invoices',
  'mileage',
  'incidents',
  'holidays',
  'tips',
] as const

type Item = { id?: string; token?: string }

const itemKey = (list: string, item: Item): string => `${list}:${item.id ?? item.token}`

/** Sorted keys, because the database does not keep them in the order they were written. */
function canonical(value: unknown): string {
  return JSON.stringify(value, (_, inner: unknown) =>
    inner && typeof inner === 'object' && !Array.isArray(inner)
      ? Object.fromEntries(Object.entries(inner).sort(([a], [b]) => (a < b ? -1 : 1)))
      : inner,
  ) ?? ''
}

/** cyrb53, a short non-secret hash. Keeps the index small next to signatures and long notes. */
function fingerprint(value: unknown): string {
  const text = canonical(value)
  let a = 0xdeadbeef
  let b = 0x41c6ce57
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i)
    a = Math.imul(a ^ code, 2654435761)
    b = Math.imul(b ^ code, 1597334677)
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909)
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909)
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36)
}

export function indexRecords(data: AppData): RecordIndex {
  const index: RecordIndex = { agreementTemplate: fingerprint(data.agreementTemplate) }
  for (const list of LISTS) {
    for (const item of data[list] as Item[]) index[itemKey(list, item)] = fingerprint(item)
  }
  for (const [field, value] of Object.entries(data.settings)) index[`settings:${field}`] = fingerprint(value)
  return index
}

function mergeList(list: string, base: RecordIndex, mine: Item[], theirs: Item[]): Item[] {
  const changed = (item: Item) => fingerprint(item) !== base[itemKey(list, item)]
  const theirsByKey = new Map(theirs.map((item) => [itemKey(list, item), item]))
  const mineKeys = new Set(mine.map((item) => itemKey(list, item)))
  const merged: Item[] = []
  for (const item of mine) {
    const other = theirsByKey.get(itemKey(list, item))
    // Unchanged here, so the other device decides: its version, or gone if it was deleted there.
    if (changed(item)) merged.push(item)
    else if (other) merged.push(other)
  }
  for (const item of theirs) {
    // Missing here means it is new over there, or it was deleted here. A deletion loses to a later edit.
    if (!mineKeys.has(itemKey(list, item)) && changed(item)) merged.push(item)
  }
  return merged
}

/**
 * Combines edits made on two devices since they last matched.
 * Only when both changed the same record does one win: the device that is saving now.
 */
export function mergeRecords(base: RecordIndex, mine: AppData, theirs: AppData): AppData {
  const merged = { ...theirs }
  for (const list of LISTS) {
    Object.assign(merged, { [list]: mergeList(list, base, mine[list] as Item[], theirs[list] as Item[]) })
  }

  const settings: Record<string, unknown> = { ...theirs.settings }
  for (const [field, value] of Object.entries(mine.settings)) {
    if (!(field in settings) || fingerprint(value) !== base[`settings:${field}`]) settings[field] = value
  }
  merged.settings = settings as unknown as AppData['settings']
  if (fingerprint(mine.agreementTemplate) !== base.agreementTemplate) merged.agreementTemplate = mine.agreementTemplate

  // Deleting a client or a regular walk also removes what hangs off it, whichever device added that.
  const clients = new Set(merged.clients.map((client) => client.id))
  const regular = new Set(merged.recurring.map((item) => item.id))
  const known = (item: { clientId: string }) => clients.has(item.clientId)
  merged.recurring = merged.recurring.filter(known)
  merged.walks = merged.walks.filter(
    (walk) => (walk.guest || known(walk)) && (!walk.recurringId || walk.status !== 'scheduled' || regular.has(walk.recurringId)),
  )
  merged.invites = merged.invites.filter(known)
  merged.incidents = merged.incidents.filter(known)
  merged.holidays = merged.holidays.filter((item) => !item.clientId || clients.has(item.clientId))
  merged.tips = merged.tips.filter((item) => !item.clientId || clients.has(item.clientId))
  merged.agreements = merged.agreements.filter(
    (item) =>
      known(item) &&
      !merged.agreements.some((other) => other.clientId === item.clientId && other.signedAt > item.signedAt),
  )
  return merged
}
