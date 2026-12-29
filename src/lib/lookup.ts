import type { AppData, Client, Walk } from '../types'

export function getClient(data: AppData, id: string): Client | undefined {
  return data.clients.find((client) => client.id === id)
}

export function dogNames(client?: Client): string {
  if (!client?.dogs.length) return 'No dogs listed'
  return client.dogs.map((dog) => dog.name || 'Unnamed dog').join(' & ')
}

export function mapsUrl(address: string): string {
  return `https://maps.apple.com/?q=${encodeURIComponent(address)}`
}

export function telUrl(phone: string): string {
  return `tel:${phone.replace(/[^\d+]/g, '')}`
}

export function clientBalance(data: AppData, clientId: string): number {
  return data.walks
    .filter(
      (walk) =>
        walk.clientId === clientId &&
        walk.status === 'completed' &&
        walk.payment === 'unpaid',
    )
    .reduce((sum, walk) => sum + walk.price, 0)
}

export function walkTitle(data: AppData, walk: Walk): string {
  const client = getClient(data, walk.clientId)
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

/** Driving route through every stop, in walk order. Google Maps is used because Apple Maps links take one stop. */
export function routeUrl(addresses: string[]): string {
  const stops = addresses.filter((address, index) => address && address !== addresses[index - 1])
  const params = new URLSearchParams({ api: '1', travelmode: 'driving', destination: stops[stops.length - 1] ?? '' })
  if (stops.length > 1) params.set('waypoints', stops.slice(0, -1).join('|'))
  return `https://www.google.com/maps/dir/?${params}`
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
