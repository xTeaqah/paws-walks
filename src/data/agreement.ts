import type { AgreementTemplate, Client, Settings } from '../types'
import { formatMoney } from '../lib/money'

export function defaultAgreementTemplate(): AgreementTemplate {
  return {
    version: 1,
    title: 'Dog walking service agreement',
    body: `This agreement is between {{businessName}}{{walkerLine}} and {{clientName}}.

Client contact: {{clientPhone}} · {{clientEmail}}
Address: {{clientAddress}}
Dogs: {{dogs}}
Walk rate: {{rate}} per walk

1. Services
{{businessName}} will provide dog walking and related pet-care visits as booked. Walk length, times, and any extra services will be confirmed in the schedule.

2. Client responsibilities
The client will give accurate information about each dog, including health, behaviour, and handling needs. The client will provide safe access to the property and a suitable lead, harness, and waste bags unless otherwise agreed.

3. Access and keys
The client authorises {{businessName}} to enter the property using the agreed keys, codes, or access arrangements, solely to provide the booked services.

4. Health and emergencies
If a dog becomes ill or injured and the client cannot be reached, {{businessName}} may seek veterinary treatment. The client remains responsible for veterinary fees and will share vet details on request.

5. Safety
Walks may be shortened, refused, or stopped if weather, behaviour, or safety makes the visit unreasonable. The client will tell {{businessName}} about aggression, escape risk, or medical needs before the first visit.

6. Fees and payment
Walks are charged at the agreed rate unless a different price is confirmed in writing. Payment is due as agreed. Repeated late payment may lead to services being paused.

7. Cancellations
Please give as much notice as possible. Late cancellations or missed visits caused by lack of access may still be charged.

8. Liability
{{businessName}} will take reasonable care of each dog. The client remains responsible for the dog's behaviour, pre-existing conditions, and any loss caused by incomplete or inaccurate information.

9. Records
The signed copy of this agreement, including ticks, typed name, signature, and time of signing, will be kept with the client profile.`,
    clauses: [
      {
        id: 'agree-terms',
        label: 'I have read and agree to this service agreement.',
        required: true,
      },
      {
        id: 'accurate-details',
        label: 'I confirm the dog, contact, and access details are accurate.',
        required: true,
      },
      {
        id: 'vet-authorise',
        label: 'I authorise emergency veterinary treatment if I cannot be reached, and I will pay those costs.',
        required: true,
      },
      {
        id: 'property-access',
        label: 'I give permission to access my property using the agreed keys or codes.',
        required: true,
      },
      {
        id: 'fees',
        label: 'I agree to the fees, payment, and cancellation terms.',
        required: true,
      },
    ],
  }
}

export function fillAgreement(
  body: string,
  client: Client,
  settings: Settings,
): string {
  const dogs = client.dogs
    .map((dog) => [dog.name, dog.breed, dog.age].filter(Boolean).join(', '))
    .filter(Boolean)
    .join('; ')

  const values: Record<string, string> = {
    businessName: settings.businessName || 'the walker',
    walkerName: settings.walkerName,
    walkerLine: settings.walkerName ? ` (${settings.walkerName})` : '',
    clientName: client.name || 'the client',
    clientEmail: client.email || 'no email on file',
    clientPhone: client.phone || 'no phone on file',
    clientAddress: client.address || 'no address on file',
    dogs: dogs || 'no dogs listed',
    rate: formatMoney(client.rate, settings.currency),
    emergencyName: client.emergencyName || 'not provided',
    vetName: client.vetName || 'not provided',
  }

  return body.replace(/\{\{(\w+)\}\}/g, (_, key: string) => values[key] ?? '')
}
