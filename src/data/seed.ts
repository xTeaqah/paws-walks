import { addDays, startOfWeek, toISODate } from '../lib/dates'
import type { AppData, Client, RecurringWalk, Settings, Walk } from '../types'
import { defaultAgreementTemplate } from './agreement'

export const DEFAULT_SETTINGS: Settings = {
  businessName: 'Wags & Walks',
  walkerName: '',
  defaultRate: 22,
  defaultDuration: 45,
  currency: 'GBP',
  publicBaseUrl: '',
  paymentDetails: '',
  paymentLink: '',
  invoiceDays: 14,
  mileageRate: 0.45,
  reminderMinutes: 30,
  mapsApp: 'apple',
  timezone: '',
  contactPhone: '',
  contactEmail: '',
}

function client(partial: Client): Client {
  return partial
}

export function createSeedData(today = new Date()): AppData {
  const clients: Client[] = [
    client({
      id: 'cl_maya',
      name: 'Maya Chen',
      phone: '07700 900111',
      email: 'maya@example.com',
      address: '18 Willow Lane',
      accessNotes: 'Lockbox 4412. Spare lead hangs by the back door.',
      emergencyName: 'Jon Chen',
      emergencyPhone: '07700 900112',
      vetName: 'Oak Street Vets',
      vetPhone: '07700 900200',
      rate: 22,
      notes: 'Prefers a quiet route. Text when you arrive.',
      dogs: [
        {
          id: 'dg_bean',
          name: 'Bean',
          breed: 'Cockapoo',
          age: '4',
          medical: 'Mild chicken allergy. No treats from other dogs.',
          behavior: 'Friendly, pulls a little at the start.',
          notes: 'Loves the park loop.',
        },
      ],
    }),
    client({
      id: 'cl_owen',
      name: 'Owen Brooks',
      phone: '07700 900221',
      email: 'owen@example.com',
      address: '4 Harbour Mews',
      accessNotes: 'Concierge has the key. Ask for Owen’s envelope.',
      emergencyName: 'Priya Shah',
      emergencyPhone: '07700 900222',
      vetName: 'Harbour Vets',
      vetPhone: '07700 900300',
      rate: 28,
      notes: 'Two dogs. Keep them together on the double lead.',
      dogs: [
        {
          id: 'dg_maple',
          name: 'Maple',
          breed: 'Labrador',
          age: '6',
          medical: 'Hip stiffness on cold mornings.',
          behavior: 'Calm, good with other dogs.',
          notes: '',
        },
        {
          id: 'dg_pip',
          name: 'Pip',
          breed: 'Jack Russell',
          age: '2',
          medical: '',
          behavior: 'High energy. Watch for squirrels.',
          notes: 'Needs a longer sniff walk.',
        },
      ],
    }),
    client({
      id: 'cl_lena',
      name: 'Lena Ortiz',
      phone: '07700 900331',
      email: 'lena@example.com',
      address: '27 Cedar Court',
      accessNotes: 'Side gate code 9081. Dog is usually in the kitchen.',
      emergencyName: 'Marco Ortiz',
      emergencyPhone: '07700 900332',
      vetName: 'Cedar Vets',
      vetPhone: '07700 900400',
      rate: 20,
      notes: 'Leave a short note if anything looks off.',
      dogs: [
        {
          id: 'dg_nori',
          name: 'Nori',
          breed: 'Shiba Inu',
          age: '3',
          medical: '',
          behavior: 'Independent. Check the harness twice.',
          notes: 'Does not like busy roads.',
        },
      ],
    }),
    client({
      id: 'cl_sam',
      name: 'Sam Patel',
      phone: '07700 900441',
      email: 'sam@example.com',
      address: '9 Market Street',
      accessNotes: 'Ring the top bell. Sam works from home most days.',
      emergencyName: 'Asha Patel',
      emergencyPhone: '07700 900442',
      vetName: 'Market Vets',
      vetPhone: '07700 900500',
      rate: 24,
      notes: 'Puppy visits on Tuesdays and Thursdays.',
      dogs: [
        {
          id: 'dg_mochi',
          name: 'Mochi',
          breed: 'Golden Retriever',
          age: '8 months',
          medical: 'Still on puppy meals. Water after the walk.',
          behavior: 'Mouthy when excited. Bring a tug toy.',
          notes: '',
        },
      ],
    }),
  ]

  const recurring: RecurringWalk[] = [
    { id: 'rc_bean_mwf', clientId: 'cl_maya', weekday: 1, startTime: '09:00', durationMin: 45, price: 22 },
    { id: 'rc_bean_wed', clientId: 'cl_maya', weekday: 3, startTime: '09:00', durationMin: 45, price: 22 },
    { id: 'rc_bean_fri', clientId: 'cl_maya', weekday: 5, startTime: '09:00', durationMin: 45, price: 22 },
    { id: 'rc_owen_tue', clientId: 'cl_owen', weekday: 2, startTime: '11:00', durationMin: 60, price: 28 },
    { id: 'rc_owen_thu', clientId: 'cl_owen', weekday: 4, startTime: '11:00', durationMin: 60, price: 28 },
    { id: 'rc_nori_mon', clientId: 'cl_lena', weekday: 1, startTime: '14:00', durationMin: 30, price: 20 },
    { id: 'rc_nori_wed', clientId: 'cl_lena', weekday: 3, startTime: '14:00', durationMin: 30, price: 20 },
    { id: 'rc_mochi_tue', clientId: 'cl_sam', weekday: 2, startTime: '16:00', durationMin: 30, price: 24 },
    { id: 'rc_mochi_thu', clientId: 'cl_sam', weekday: 4, startTime: '16:00', durationMin: 30, price: 24 },
    { id: 'rc_bean_sun', clientId: 'cl_maya', weekday: 0, startTime: '10:00', durationMin: 45, price: 22 },
    { id: 'rc_nori_sat', clientId: 'cl_lena', weekday: 6, startTime: '11:30', durationMin: 30, price: 20 },
  ]

  const weekStart = startOfWeek(today)
  const walks: Walk[] = []

  for (let weekOffset = -1; weekOffset <= 1; weekOffset += 1) {
    for (const item of recurring) {
      const date = addDays(weekStart, weekOffset * 7 + ((item.weekday + 6) % 7))
      const iso = toISODate(date)
      const isPast = iso < toISODate(today)
      walks.push({
        id: `wk_${item.id}_${iso}`,
        clientId: item.clientId,
        date: iso,
        startTime: item.startTime,
        durationMin: item.durationMin,
        price: item.price,
        status: isPast ? 'completed' : 'scheduled',
        payment: isPast && weekOffset < 0 ? 'paid' : isPast ? 'unpaid' : 'unpaid',
        notes: '',
        recurringId: item.id,
      })
    }
  }

  return {
    clients,
    walks,
    recurring,
    expenses: [
      {
        id: 'ex_bags',
        date: toISODate(addDays(today, -3)),
        amount: 8.5,
        category: 'Supplies',
        note: 'Waste bags',
      },
      {
        id: 'ex_treats',
        date: toISODate(addDays(today, -1)),
        amount: 6,
        category: 'Treats',
        note: 'Training treats',
      },
    ],
    settings: { ...DEFAULT_SETTINGS },
    agreementTemplate: defaultAgreementTemplate(),
    agreements: [],
    invites: [],
    invoices: [],
    mileage: [],
    incidents: [],
    holidays: [],
    tips: [],
  }
}

export const emptyData = (): AppData => ({
  clients: [],
  walks: [],
  recurring: [],
  expenses: [],
  settings: { ...DEFAULT_SETTINGS },
  agreementTemplate: defaultAgreementTemplate(),
  agreements: [],
  invites: [],
  invoices: [],
  mileage: [],
  incidents: [],
  holidays: [],
  tips: [],
})
