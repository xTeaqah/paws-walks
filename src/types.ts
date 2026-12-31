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
  vaccinationDue?: string
  microchip?: string
}

/**
 * A visit is a walk unless it says otherwise. A drop-in is time with the dogs in their own home, and a meet and
 * greet is a first meeting. Only single visits can be a meet and greet, never a client's usual visit.
 */
export type VisitType = 'dropin' | 'meet'

/** Someone with a visit who is not saved as a client. */
export interface Guest {
  name: string
  dogs: string
  phone: string
  address: string
}

export interface Client {
  id: string
  /** What this client usually books. */
  visitType?: VisitType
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
  keyHeld?: boolean
  keyLabel?: string
  /** Opens this customer's own booking page. */
  portalToken?: string
}

export interface WalkReport {
  wee?: boolean
  poo?: boolean
  water?: boolean
  treats?: boolean
  fed?: boolean
  play?: boolean
  meds?: boolean
}

export interface Walk {
  id: string
  visitType?: VisitType
  /** Empty when the visit is for a guest. */
  clientId: string
  guest?: Guest
  date: string
  startTime: string
  durationMin: number
  price: number
  status: WalkStatus
  payment: PaymentStatus
  notes: string
  recurringId?: string
  startedAt?: string
  finishedAt?: string
  photoIds?: string[]
  report?: WalkReport
  /** Set once the report card has been shared. */
  reportToken?: string
}

export interface RecurringWalk {
  id: string
  visitType?: VisitType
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

export interface InvoiceLine {
  date: string
  description: string
  amount: number
}

export interface Invoice {
  id: string
  number: string
  token: string
  clientId: string
  clientName: string
  issuedDate: string
  dueDate: string
  walkIds: string[]
  lines: InvoiceLine[]
  total: number
  status: 'sent' | 'paid'
}

export interface MileageEntry {
  id: string
  date: string
  miles: number
  note: string
}

export interface Incident {
  id: string
  clientId: string
  date: string
  description: string
  action: string
}

/** Days away, first and last included. Without a client it is the walker's own holiday. */
export interface Holiday {
  id: string
  clientId?: string
  from: string
  to: string
  note: string
}

/** Money on top of the price. A tip given for one visit points at it. */
export interface Tip {
  id: string
  date: string
  amount: number
  walkId?: string
  clientId?: string
  note: string
}

/** Someone new who wrote in from the enquiry page. Kept on the server, not in the synced records. */
export interface Enquiry {
  id: string
  name: string
  phone: string
  email: string
  dogs: string
  area: string
  message: string
  status: 'new' | 'done'
  createdAt: string
}

export interface CustomerRequest {
  id: string
  clientId: string
  type: 'book' | 'move' | 'cancel'
  date: string
  startTime: string
  walkId?: string
  note: string
  status: 'pending' | 'accepted' | 'declined'
  createdAt: string
}

export type MapsApp = 'apple' | 'google'

export interface Settings {
  businessName: string
  walkerName: string
  defaultRate: number
  defaultDuration: number
  currency: CurrencyCode
  publicBaseUrl: string
  paymentDetails: string
  paymentLink: string
  invoiceDays: number
  mileageRate: number
  reminderMinutes: number
  mapsApp: MapsApp
  timezone: string
  /** Shown on the enquiry page and the privacy notice, so people can get in touch or ask for their details to be removed. */
  contactPhone: string
  contactEmail: string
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
  invoices: Invoice[]
  mileage: MileageEntry[]
  incidents: Incident[]
  holidays: Holiday[]
  tips: Tip[]
}

export type TabId = 'today' | 'schedule' | 'clients' | 'money' | 'analytics' | 'ads'

export type Overlay =
  | { type: 'client'; id: string }
  | { type: 'client-form'; id?: string; fromVisit?: string; fromEnquiry?: string }
  | { type: 'walk-form'; id?: string; date?: string; clientId?: string; meet?: boolean; enquiryId?: string }
  | { type: 'walk'; id: string }
  | { type: 'payment'; id: string }
  | { type: 'tip-form'; id?: string; walkId?: string }
  | { type: 'expense-form'; id?: string }
  | { type: 'recurring-form'; id?: string }
  | { type: 'settings' }
  | { type: 'agreement-sign'; clientId: string }
  | { type: 'agreement-send'; clientId: string }
  | { type: 'agreement-view'; clientId: string }
  | { type: 'agreement-template' }
  | { type: 'invoice-form'; clientId?: string }
  | { type: 'invoice'; id: string }
  | { type: 'mileage-form'; id?: string }
  | { type: 'incident-form'; id?: string; clientId?: string }
  | { type: 'export' }
  | { type: 'holiday-form'; id?: string; date?: string }
