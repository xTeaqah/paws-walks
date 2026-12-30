import type { AppData, Client, Tip, VisitType, Walk } from '../types'

type Visit = { visitType?: VisitType }

export const isDropIn = (visit?: Visit): boolean => visit?.visitType === 'dropin'
export const isMeet = (visit?: Visit): boolean => visit?.visitType === 'meet'
export const visitWord = (visit?: Visit): string =>
  isMeet(visit) ? 'meet and greet' : isDropIn(visit) ? 'drop-in' : 'walk'
export const visitTitle = (visit?: Visit): string =>
  isMeet(visit) ? 'Meet and greet' : isDropIn(visit) ? 'Drop-in' : 'Walk'

/** Finished and still to be paid for. Free visits never are. */
export const isOwed = (walk: Walk): boolean =>
  walk.status === 'completed' && walk.payment === 'unpaid' && walk.price > 0

export type Visitor = Pick<Client, 'name' | 'phone' | 'address'> &
  Partial<Pick<Client, 'accessNotes' | 'keyHeld' | 'keyLabel'>> & { dogs: { name: string; medical?: string }[] }

/** Who a visit is for: a saved client, or the details typed in for someone new. */
export function whoFor(data: Pick<AppData, 'clients'>, walk: Walk): Visitor | undefined {
  if (!walk.guest) return data.clients.find((client) => client.id === walk.clientId)
  const { name, phone, address, dogs } = walk.guest
  return { name, phone, address, dogs: [{ name: dogs || 'New dog' }] }
}

export function tipFrom(data: AppData, tip: Tip): string {
  const walk = data.walks.find((item) => item.id === tip.walkId)
  const who = walk ? whoFor(data, walk) : data.clients.find((client) => client.id === tip.clientId)
  return who?.name ?? (tip.note || 'Tip')
}

/** Splits "Rex, Bella and Max" into separate names. */
export const splitDogNames = (dogs: string): string[] =>
  dogs
    .split(/,|&|\band\b/i)
    .map((name) => name.trim())
    .filter(Boolean)

const isUpcoming = (walk: Walk, today: string): boolean =>
  walk.status === 'scheduled' && !walk.startedAt && walk.date >= today

/** Upcoming visits that would change if this client switched to the given type. */
export function visitsToSwitch(data: AppData, clientId: string, visitType: VisitType | undefined, today: string): Walk[] {
  return data.walks.filter(
    (walk) => walk.clientId === clientId && !isMeet(walk) && walk.visitType !== visitType && isUpcoming(walk, today),
  )
}

/** Moves a client's regular slots and upcoming visits to another type. Finished visits stay as they were. */
export function switchVisits(data: AppData, clientId: string, visitType: VisitType | undefined, today: string): AppData {
  const switching = new Set(visitsToSwitch(data, clientId, visitType, today).map((walk) => walk.id))
  return {
    ...data,
    walks: data.walks.map((walk) => (switching.has(walk.id) ? { ...walk, visitType } : walk)),
    recurring: data.recurring.map((item) => (item.clientId === clientId ? { ...item, visitType } : item)),
  }
}
