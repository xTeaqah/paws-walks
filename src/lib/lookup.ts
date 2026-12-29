import { isMeet, isOwed, whoFor } from './visits'
import type { AppData, Client, Walk, MapsApp } from '../types'

export function getClient(data: AppData, id: string): Client | undefined {
  return data.clients.find((client) => client.id === id)
}

export function dogNames(client?: { dogs: { name: string }[] }): string {
  if (!client?.dogs.length) return 'No dogs listed'
  return client.dogs.map((dog) => dog.name || 'Unnamed dog').join(' & ')
}

/** Driving directions from where the walker is now to one address. */
export function mapsUrl(address: string, app: MapsApp): string {
  const to = encodeURIComponent(address)
  return app === 'google'
    ? `https://www.google.com/maps/dir/?api=1&travelmode=driving&destination=${to}`
    : `https://maps.apple.com/?daddr=${to}&dirflg=d`
}

export function telUrl(phone: string): string {
  return `tel:${phone.replace(/[^\d+]/g, '')}`
}

export function clientBalance(data: AppData, clientId: string): number {
  return data.walks
    .filter((walk) => walk.clientId === clientId && isOwed(walk))
    .reduce((sum, walk) => sum + walk.price, 0)
}

export function walkTitle(data: AppData, walk: Walk): string {
  const client = whoFor(data, walk)
  return client ? `${dogNames(client)} · ${client.name}` : 'Unknown client'
}

export function signedAgreementFor(data: AppData, clientId: string) {
  return [...data.agreements]
    .filter((agreement) => agreement.clientId === clientId)
    .sort((a, b) => b.signedAt.localeCompare(a.signedAt))[0]
}

export function pendingInviteFor(data: AppData, clientId: string) {
  return [...data.invites]
    .filter((invite) => invite.clientId === clientId && invite.status === 'pending')
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0]
}

export function agreementStatus(
  data: AppData,
  clientId: string,
): 'unsigned' | 'pending' | 'signed' | 'update' {
  const signed = signedAgreementFor(data, clientId)
  if (signed && signed.templateVersion >= data.agreementTemplate.version) return 'signed'
  if (pendingInviteFor(data, clientId)) return 'pending'
  if (signed) return 'update'
  return 'unsigned'
}

export function publicLink(
  page: 'sign' | 'invoice' | 'report' | 'portal',
  token: string,
  publicBaseUrl: string,
): string {
  const base = (publicBaseUrl || window.location.origin).replace(/\/$/, '')
  return `${base}/${page}/${token}`
}

export function agreementLink(token: string, publicBaseUrl: string): string {
  return publicLink('sign', token, publicBaseUrl)
}

export function smsUrl(phone: string, message: string): string {
  return `sms:${phone.replace(/[^\d+]/g, '')}&body=${encodeURIComponent(message)}`
}

/** Driving route through every stop, in walk order. Apple Maps needs iOS 18.4 or later for several stops. */
export function routeUrl(addresses: string[], app: MapsApp): string {
  const stops = addresses.filter((address, index) => address && address !== addresses[index - 1])
  const last = stops[stops.length - 1] ?? ''
  if (stops.length < 2) return mapsUrl(last, app)
  const between = stops.slice(0, -1).map(encodeURIComponent)
  return app === 'google'
    ? `${mapsUrl(last, app)}&waypoints=${between.join('%7C')}`
    : `https://maps.apple.com/directions?destination=${encodeURIComponent(last)}${between.map((stop) => `&waypoint=${stop}`).join('')}&mode=driving`
}

/** Finished, unpaid walks that are not on an invoice yet. */
export function walksToInvoice(data: AppData, clientId: string): Walk[] {
  const invoiced = new Set(data.invoices.flatMap((invoice) => invoice.walkIds))
  return data.walks
    .filter(
      (walk) =>
        walk.clientId === clientId &&
        walk.status === 'completed' &&
        walk.payment === 'unpaid' &&
        (walk.price > 0 || !isMeet(walk)) &&
        !invoiced.has(walk.id),
    )
    .sort((a, b) => a.date.localeCompare(b.date))
}

export function vaccinationsDue(data: AppData, before: string) {
  return data.clients.flatMap((client) =>
    client.dogs
      .filter((dog) => dog.vaccinationDue && dog.vaccinationDue <= before)
      .map((dog) => ({ client, dog, due: dog.vaccinationDue as string })),
  )
}
