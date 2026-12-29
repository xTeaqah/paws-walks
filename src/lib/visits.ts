import type { AppData, VisitType, Walk } from '../types'

type Visit = { visitType?: VisitType }

export const isDropIn = (visit?: Visit): boolean => visit?.visitType === 'dropin'
export const visitWord = (visit?: Visit): string => (isDropIn(visit) ? 'drop-in' : 'walk')
export const visitTitle = (visit?: Visit): string => (isDropIn(visit) ? 'Drop-in' : 'Walk')

const isUpcoming = (walk: Walk, today: string): boolean =>
  walk.status === 'scheduled' && !walk.startedAt && walk.date >= today

/** Upcoming visits that would change if this client switched to the given type. */
export function visitsToSwitch(data: AppData, clientId: string, visitType: VisitType | undefined, today: string): Walk[] {
  return data.walks.filter(
    (walk) => walk.clientId === clientId && walk.visitType !== visitType && isUpcoming(walk, today),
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
