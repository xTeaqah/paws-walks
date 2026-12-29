export type WalkStatus = 'scheduled' | 'completed' | 'cancelled'
export type PaymentStatus = 'unpaid' | 'paid'
export type CurrencyCode = 'USD' | 'GBP' | 'EUR' | 'CAD' | 'AUD'

export interface Dog {
  id: string
  name: string
  breed: string
  age: string
  medical: string
  behavior: string
  notes: string
}

export interface Client {
  id: string
  name: string
  phone: string
  email: string
  address: string
  accessNotes: string
  emergencyName: string
  emergencyPhone: string
  vetName: string
  vetPhone: string
  rate: number
  notes: string
  dogs: Dog[]
}

export interface Walk {
  id: string
  clientId: string
  date: string
  startTime: string
  durationMin: number
  price: number
  status: WalkStatus
  payment: PaymentStatus
  notes: string
  recurringId?: string
}

export interface RecurringWalk {
  id: string
  clientId: string
  weekday: number
  startTime: string
  durationMin: number
  price: number
}

export interface Expense {
  id: string
  date: string
  amount: number
  category: string
  note: string
}

export interface Settings {
  businessName: string
  walkerName: string
  defaultRate: number
  defaultDuration: number
  currency: CurrencyCode
  publicBaseUrl: string
}

export interface AgreementClause {
  id: string
  label: string
  required: boolean
}

export interface AgreementTemplate {
  version: number
  title: string
  body: string
  clauses: AgreementClause[]
}

export interface SignedClause {
  id: string
  label: string
  required: boolean
  ticked: boolean
}

export interface SignedAgreement {
  id: string
  clientId: string
  templateVersion: number
  title: string
  body: string
  clauses: SignedClause[]
  signerName: string
  signatureDataUrl: string
  signedAt: string
  clientName: string
  clientEmail: string
  clientPhone: string
}

export interface AgreementInvite {
  clientId: string
  token: string
  createdAt: string
  status: 'pending' | 'signed'
}

export interface PublicInvite {
  token: string
  status: 'pending' | 'signed'
  title: string
  body: string
  templateVersion: number
  clauses: AgreementClause[]
  businessName: string
  clientName: string
}

export interface AppData {
  clients: Client[]
  walks: Walk[]
  recurring: RecurringWalk[]
  expenses: Expense[]
  settings: Settings
  agreementTemplate: AgreementTemplate
  agreements: SignedAgreement[]
  invites: AgreementInvite[]
}

export type TabId = 'today' | 'schedule' | 'clients' | 'money'

export type Overlay =
  | { type: 'client'; id: string }
  | { type: 'client-form'; id?: string }
  | { type: 'walk-form'; id?: string; date?: string; clientId?: string }
  | { type: 'walk'; id: string }
  | { type: 'expense-form'; id?: string }
  | { type: 'recurring-form'; id?: string }
  | { type: 'settings' }
  | { type: 'agreement-sign'; clientId: string }
  | { type: 'agreement-send'; clientId: string }
  | { type: 'agreement-view'; clientId: string }
  | { type: 'agreement-template' }
