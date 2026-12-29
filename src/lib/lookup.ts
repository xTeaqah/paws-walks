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

export function agreementLink(token: string, publicBaseUrl: string): string {
  const base = (publicBaseUrl || window.location.origin).replace(/\/$/, '')
  return `${base}/sign/${token}`
}
