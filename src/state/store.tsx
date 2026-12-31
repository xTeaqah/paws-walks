import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { emptyData } from '../data/seed'
import {
  ApiError,
  choosePassword,
  claimPairingCode,
  fetchAppState,
  fetchAppStateWithKey,
  fetchPasswordSet,
  fetchAdReport,
  fetchEnquiries,
  fetchMeta,
  fetchRequests,
  fetchSignedAgreements,
  finishEnquiry,
  replyToRequest,
  saveAppState,
  setSyncKey,
} from '../lib/api'
import { toISODate } from '../lib/dates'
import { createId } from '../lib/ids'
import { indexRecords, mergeRecords } from '../lib/merge'
import { defaultHorizon, ensureRecurringWalks } from '../lib/schedule'
import {
  getBase,
  getSyncedAt,
  hasUnsavedEdits,
  keepReplacedCopy,
  loadData,
  normalize,
  saveData,
  setBase,
  setSyncedAt,
  setUnsavedEdits,
} from '../lib/storage'
import { adExpenses } from '../lib/ads'
import { shiftDays } from '../lib/stats'
import { takePayment, undoPayment } from '../lib/tips'
import { switchVisits } from '../lib/visits'
import type {
  AgreementInvite,
  AgreementTemplate,
  AppData,
  Client,
  CustomerRequest,
  Enquiry,
  Expense,
  RecurringWalk,
  Settings,
  SignedAgreement,
  Walk,
} from '../types'

/** `locked` means the database belongs to another device and this one has not been linked. */
export type SyncStatus = 'checking' | 'saving' | 'saved' | 'offline' | 'locked'

export interface PendingLink {
  key: string
  remote: AppData | null
  updatedAt: string | null
}

type Records = Pick<AppData, 'invoices' | 'mileage' | 'incidents' | 'holidays' | 'tips'>
type RecordKind = keyof Records

interface StoreValue {
  data: AppData
  requests: CustomerRequest[]
  answerRequest: (request: CustomerRequest, accept: boolean) => Promise<void>
  enquiries: Enquiry[]
  closeEnquiry: (id: string) => Promise<void>
  saveRecord: <K extends RecordKind>(kind: K, item: Records[K][number]) => void
  deleteRecord: (kind: RecordKind, id: string) => void
  setInvoicePaid: (id: string, paid: boolean) => void
  /** Marks a visit paid with what was handed over. Anything above the price is saved as a tip. */
  takePayment: (walkId: string, received: number) => void
  undoPayment: (walkId: string) => void
  syncStatus: SyncStatus
  /** Null until the server has answered. */
  passwordSet: boolean | null
  savePassword: (password: string) => Promise<void>
  prepareLink: (codeOrKey: string) => Promise<PendingLink>
  finishLink: (link: PendingLink, keep: 'remote' | 'local') => Promise<void>
  saveClient: (client: Client) => void
  deleteClient: (id: string) => void
  saveWalk: (walk: Walk) => void
  deleteWalk: (id: string) => void
  saveRecurring: (item: RecurringWalk) => void
  deleteRecurring: (id: string) => void
  saveExpense: (expense: Expense) => void
  deleteExpense: (id: string) => void
  updateSettings: (settings: Settings) => void
  saveAgreementTemplate: (template: AgreementTemplate) => void
  signAgreement: (agreement: SignedAgreement) => void
  saveInvite: (invite: AgreementInvite) => void
  mergeSignedAgreements: (agreements: SignedAgreement[]) => void
  clearAll: () => void
  newClient: () => Client
  newWalk: (partial?: Partial<Walk>) => Walk
  newExpense: () => Expense
  newRecurring: () => RecurringWalk
}

const StoreContext = createContext<StoreValue | null>(null)

function mergeSigned(current: AppData, signed: SignedAgreement[]): AppData {
  const knownClients = new Set(current.clients.map((client) => client.id))
  const incoming = signed.filter((agreement) => {
    if (!knownClients.has(agreement.clientId)) return false
    const held = current.agreements.find((item) => item.clientId === agreement.clientId)
    return !held || held.signedAt < agreement.signedAt
  })
  if (!incoming.length) return current

  const agreements = [...current.agreements]
  for (const agreement of incoming) {
    const index = agreements.findIndex(
      (item) => item.clientId === agreement.clientId && item.signedAt === agreement.signedAt,
    )
    if (index >= 0) agreements[index] = agreement
    else {
      const existingIndex = agreements.findIndex((item) => item.clientId === agreement.clientId)
      if (existingIndex >= 0 && agreements[existingIndex].signedAt > agreement.signedAt) continue
      if (existingIndex >= 0) agreements[existingIndex] = agreement
      else agreements.push(agreement)
    }
  }

  return {
    ...current,
    agreements,
    invites: current.invites.map((invite) =>
      incoming.some((agreement) => agreement.clientId === invite.clientId)
        ? { ...invite, status: 'signed' }
        : invite,
    ),
  }
}

/** Moving a regular walk leaves a cancelled marker behind, or the weekly slot would be booked again. */
function putWalk(walks: Walk[], walk: Walk): Walk[] {
  const previous = walks.find((item) => item.id === walk.id)
  if (!previous) return [...walks, walk]
  if (previous.recurringId && previous.date !== walk.date) {
    return [
      ...walks.map((item) => (item.id === walk.id ? { ...walk, recurringId: undefined } : item)),
      { ...previous, id: createId('wk'), status: 'cancelled' },
    ]
  }
  return walks.map((item) => (item.id === walk.id ? walk : item))
}

function hydrate(data: AppData): AppData {
  const { from, to } = defaultHorizon()
  return ensureRecurringWalks(normalize(data), from, to)
}

export function StoreProvider({ children }: { children: ReactNode }) {
  const [data, setData] = useState<AppData>(() => hydrate(loadData()))
  const [syncStatus, setSyncStatus] = useState<SyncStatus>('checking')
  const [requests, setRequests] = useState<CustomerRequest[]>([])
  const [enquiries, setEnquiries] = useState<Enquiry[]>([])
  const [passwordSet, setPasswordSet] = useState<boolean | null>(null)
  const latest = useRef(data)
  const saveTimer = useRef<number | null>(null)
  const pushes = useRef<Promise<void>>(Promise.resolve())

  const edit = useCallback((recipe: (current: AppData) => AppData) => {
    setUnsavedEdits(true)
    setData(recipe)
  }, [])

  const applyRemote = useCallback((remote: AppData, updatedAt: string | null) => {
    const next = hydrate(remote)
    // Stored before the markers below, so closing the app part way cannot pair old records with a new marker.
    saveData(next)
    setBase(indexRecords(next))
    setUnsavedEdits(false)
    setSyncedAt(updatedAt)
    latest.current = next
    setData(next)
  }, [])

  const pushNow = useCallback(async () => {
    for (let attempt = 0; attempt < 5; attempt += 1) {
      if (!hasUnsavedEdits()) {
        setSyncStatus('saved')
        return
      }
      const snapshot = latest.current
      setSyncStatus('saving')
      try {
        const saved = await saveAppState(snapshot, getSyncedAt())
        setBase(indexRecords(snapshot))
        setSyncedAt(saved.updatedAt)
        // An edit made meanwhile has its own save on the way.
        if (latest.current === snapshot) setUnsavedEdits(false)
        setSyncStatus('saved')
        return
      } catch (error) {
        if (!(error instanceof ApiError) || error.status !== 409) throw error
        // Another device saved first: combine its changes with the ones made here, then save again.
        const newer = error.payload as { data: AppData; updatedAt: string }
        const theirs = normalize(newer.data)
        const merged = hydrate(mergeRecords(getBase() ?? {}, latest.current, theirs))
        saveData(merged)
        setBase(indexRecords(theirs))
        setSyncedAt(newer.updatedAt)
        latest.current = merged
        setData(merged)
      }
    }
    throw new Error('Other devices kept saving first. It will be tried again.')
  }, [])

  // One save at a time, so an older reply is never combined after a newer one.
  const push = useCallback(() => {
    const run = pushes.current.then(pushNow)
    pushes.current = run.catch(() => {})
    return run
  }, [pushNow])

  const reportFailure = useCallback((error: unknown) => {
    const refused = error instanceof ApiError && (error.status === 401 || error.status === 403)
    setSyncStatus(refused ? 'locked' : 'offline')
  }, [])

  // Ad spend is added here rather than on the server, so it goes through the same saving as every other expense.
  const addAdSpend = useCallback(async () => {
    try {
      const status = await fetchMeta()
      if (!status.ads?.addSpend || status.ads.currency !== latest.current.settings.currency) return
      const today = toISODate(new Date())
      const report = await fetchAdReport(shiftDays(today, -40), today)
      const changes = adExpenses(report.days, latest.current.expenses)
      if (!changes.length) return
      edit((current) => {
        const expenses = [...current.expenses]
        for (const expense of changes) {
          const index = expenses.findIndex((item) => item.id === expense.id)
          if (index >= 0) expenses[index] = expense
          else expenses.push(expense)
        }
        return { ...current, expenses }
      })
    } catch {
      // Ad spend is extra. A problem fetching it should not stop the records syncing.
    }
  }, [edit])

  const closeEnquiry = useCallback(async (id: string) => {
    await finishEnquiry(id)
    setEnquiries((current) => current.filter((item) => item.id !== id))
  }, [])

  const sync = useCallback(async () => {
    try {
      const syncedAt = getSyncedAt()
      const remote = await fetchAppState()
      // A save finished while this was loading, so the copy just fetched is already out of date.
      if (getSyncedAt() !== syncedAt) return
      if (!remote.data || (hasUnsavedEdits() && syncedAt)) {
        setUnsavedEdits(true)
        await push()
      } else if (remote.updatedAt !== syncedAt) {
        applyRemote(remote.data, remote.updatedAt)
      } else if (!getBase()) {
        setBase(indexRecords(latest.current))
      }
      const signed = await fetchSignedAgreements()
      if (mergeSigned(latest.current, signed) !== latest.current) {
        edit((current) => hydrate(mergeSigned(current, signed)))
      }
      const waiting = (await fetchRequests()).filter((request) => request.status === 'pending')
      setRequests((current) => (JSON.stringify(current) === JSON.stringify(waiting) ? current : waiting))
      try {
        const fresh = await fetchEnquiries()
        setEnquiries((current) => (JSON.stringify(current) === JSON.stringify(fresh) ? current : fresh))
      } catch {
        // Enquiries are extra. The records have already synced.
      }
      await addAdSpend()
      setSyncStatus('saved')
    } catch (error) {
      reportFailure(error)
    }
  }, [addAdSpend, applyRemote, edit, push, reportFailure])

  useEffect(() => {
    latest.current = data
    saveData(data)
    if (!hasUnsavedEdits()) return
    saveTimer.current = window.setTimeout(() => {
      push().catch(reportFailure)
    }, 400)
    return () => {
      if (saveTimer.current) window.clearTimeout(saveTimer.current)
    }
  }, [data, push, reportFailure])

  useEffect(() => {
    const syncWhenVisible = () => {
      if (document.visibilityState === 'visible') void sync()
    }
    syncWhenVisible()
    const timer = window.setInterval(syncWhenVisible, 8000)
    document.addEventListener('visibilitychange', syncWhenVisible)
    window.addEventListener('online', syncWhenVisible)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', syncWhenVisible)
      window.removeEventListener('online', syncWhenVisible)
    }
  }, [sync])

  const signedIn = syncStatus === 'saved'
  useEffect(() => {
    if (!signedIn || passwordSet) return
    fetchPasswordSet().then(setPasswordSet, () => {})
  }, [signedIn, passwordSet])

  const savePassword = useCallback(async (password: string) => {
    await choosePassword(password)
    setPasswordSet(true)
  }, [])

  const prepareLink = useCallback(async (codeOrKey: string): Promise<PendingLink> => {
    const entered = codeOrKey.trim()
    const digits = entered.replace(/\s/g, '')
    const key = /^\d{6}$/.test(digits) ? await claimPairingCode(digits) : entered
    const remote = await fetchAppStateWithKey(key)
    return { key, remote: remote.data, updatedAt: remote.updatedAt }
  }, [])

  const finishLink = useCallback(
    async (link: PendingLink, keep: 'remote' | 'local') => {
      if (keep === 'remote' && link.remote) {
        keepReplacedCopy(latest.current)
        setSyncKey(link.key)
        applyRemote(link.remote, link.updatedAt)
        setSyncStatus('saved')
        return
      }
      if (link.remote) keepReplacedCopy(link.remote)
      setSyncKey(link.key)
      setSyncedAt(link.updatedAt)
      setBase(null)
      setUnsavedEdits(true)
      await push()
    },
    [applyRemote, push],
  )

  const value = useMemo<StoreValue>(() => {
    const update = (recipe: (current: AppData) => AppData) => {
      edit((current) => hydrate(recipe(current)))
    }

    return {
      data,
      requests,
      enquiries,
      closeEnquiry,
      syncStatus,
      passwordSet,
      savePassword,
      prepareLink,
      finishLink,
      saveClient: (client) =>
        update((current) => {
          const previous = current.clients.find((item) => item.id === client.id)
          if (!previous) return { ...current, clients: [...current.clients, client] }
          const next = {
            ...current,
            clients: current.clients.map((item) => (item.id === client.id ? client : item)),
          }
          return previous.visitType === client.visitType
            ? next
            : switchVisits(next, client.id, client.visitType, toISODate(new Date()))
        }),
      deleteClient: (id) =>
        update((current) => ({
          ...current,
          clients: current.clients.filter((item) => item.id !== id),
          walks: current.walks.filter((item) => item.clientId !== id),
          recurring: current.recurring.filter((item) => item.clientId !== id),
          agreements: current.agreements.filter((item) => item.clientId !== id),
          invites: current.invites.filter((item) => item.clientId !== id),
          incidents: current.incidents.filter((item) => item.clientId !== id),
          holidays: current.holidays.filter((item) => item.clientId !== id),
          tips: current.tips.filter(
            (tip) =>
              tip.clientId !== id && !current.walks.some((walk) => walk.id === tip.walkId && walk.clientId === id),
          ),
        })),
      saveWalk: (walk) =>
        update((current) => ({
          ...current,
          walks: putWalk(current.walks, walk),
        })),
      answerRequest: async (request, accept) => {
        await replyToRequest(request.id, accept ? 'accepted' : 'declined')
        setRequests((current) => current.filter((item) => item.id !== request.id))
        if (!accept) return
        update((current) => {
          const walk = current.walks.find((item) => item.id === request.walkId)
          if (request.type === 'cancel') {
            return {
              ...current,
              walks: current.walks.map((item) => (item.id === walk?.id ? { ...item, status: 'cancelled' } : item)),
            }
          }
          if (request.type === 'move') {
            if (!walk) return current
            const moved = { ...walk, date: request.date, startTime: request.startTime }
            return { ...current, walks: putWalk(current.walks, moved) }
          }
          const client = current.clients.find((item) => item.id === request.clientId)
          if (!client) return current
          return {
            ...current,
            walks: putWalk(current.walks, {
              id: createId('wk'),
              clientId: client.id,
              date: request.date,
              startTime: request.startTime,
              durationMin: current.settings.defaultDuration,
              price: client.rate,
              status: 'scheduled',
              payment: 'unpaid',
              notes: request.note,
              ...(client.visitType ? { visitType: client.visitType } : {}),
            }),
          }
        })
      },
      saveRecord: (kind, item) =>
        update((current) => {
          const list = current[kind] as { id: string }[]
          const next = list.some((entry) => entry.id === item.id)
            ? list.map((entry) => (entry.id === item.id ? item : entry))
            : [...list, item]
          return { ...current, [kind]: next }
        }),
      deleteRecord: (kind, id) =>
        update((current) => ({
          ...current,
          [kind]: (current[kind] as { id: string }[]).filter((entry) => entry.id !== id),
        })),
      setInvoicePaid: (id, paid) =>
        update((current) => {
          const invoice = current.invoices.find((item) => item.id === id)
          if (!invoice) return current
          return {
            ...current,
            invoices: current.invoices.map((item) =>
              item.id === id ? { ...item, status: paid ? 'paid' : 'sent' } : item,
            ),
            walks: current.walks.map((walk) =>
              invoice.walkIds.includes(walk.id) ? { ...walk, payment: paid ? 'paid' : 'unpaid' } : walk,
            ),
          }
        }),
      takePayment: (walkId, received) => update((current) => takePayment(current, walkId, received)),
      undoPayment: (walkId) => update((current) => undoPayment(current, walkId)),
      deleteWalk: (id) =>
        update((current) => {
          const walk = current.walks.find((item) => item.id === id)
          if (walk?.recurringId) {
            return {
              ...current,
              walks: current.walks.map((item) =>
                item.id === id ? { ...item, status: 'cancelled' } : item,
              ),
            }
          }
          return {
            ...current,
            walks: current.walks.filter((item) => item.id !== id),
          }
        }),
      saveRecurring: (item) =>
        update((current) => ({
          ...current,
          recurring: current.recurring.some((entry) => entry.id === item.id)
            ? current.recurring.map((entry) => (entry.id === item.id ? item : entry))
            : [...current.recurring, item],
        })),
      deleteRecurring: (id) =>
        update((current) => ({
          ...current,
          recurring: current.recurring.filter((item) => item.id !== id),
          walks: current.walks.filter(
            (walk) => walk.recurringId !== id || walk.status !== 'scheduled',
          ),
        })),
      saveExpense: (expense) =>
        update((current) => ({
          ...current,
          expenses: current.expenses.some((item) => item.id === expense.id)
            ? current.expenses.map((item) => (item.id === expense.id ? expense : item))
            : [...current.expenses, expense],
        })),
      deleteExpense: (id) =>
        update((current) => ({
          ...current,
          expenses: current.expenses.filter((item) => item.id !== id),
        })),
      updateSettings: (settings) => update((current) => ({ ...current, settings })),
      saveAgreementTemplate: (template) =>
        update((current) => ({
          ...current,
          agreementTemplate: {
            ...template,
            version:
              template.title !== current.agreementTemplate.title ||
              template.body !== current.agreementTemplate.body ||
              JSON.stringify(template.clauses) !== JSON.stringify(current.agreementTemplate.clauses)
                ? current.agreementTemplate.version + 1
                : current.agreementTemplate.version,
          },
        })),
      signAgreement: (agreement) =>
        update((current) => ({
          ...current,
          agreements: [
            ...current.agreements.filter((item) => item.clientId !== agreement.clientId),
            agreement,
          ],
          invites: current.invites.map((invite) =>
            invite.clientId === agreement.clientId ? { ...invite, status: 'signed' } : invite,
          ),
        })),
      saveInvite: (invite) =>
        update((current) => ({
          ...current,
          invites: [
            ...current.invites.filter(
              (item) => item.clientId !== invite.clientId || item.status !== 'pending',
            ),
            invite,
          ],
        })),
      mergeSignedAgreements: (agreements) =>
        update((current) => mergeSigned(current, agreements)),
      clearAll: () => edit(() => emptyData()),
      newClient: () => ({
        id: createId('cl'),
        name: '',
        phone: '',
        email: '',
        address: '',
        accessNotes: '',
        emergencyName: '',
        emergencyPhone: '',
        vetName: '',
        vetPhone: '',
        rate: data.settings.defaultRate,
        notes: '',
        dogs: [
          {
            id: createId('dg'),
            name: '',
            breed: '',
            age: '',
            medical: '',
            behavior: '',
            notes: '',
          },
        ],
      }),
      newWalk: (partial) => ({
        id: createId('wk'),
        clientId: partial?.clientId ?? data.clients[0]?.id ?? '',
        visitType: partial?.clientId
          ? data.clients.find((client) => client.id === partial.clientId)?.visitType
          : data.clients[0]?.visitType,
        date: partial?.date ?? toISODate(new Date()),
        startTime: partial?.startTime ?? '09:00',
        durationMin: partial?.durationMin ?? data.settings.defaultDuration,
        price: partial?.price ?? data.settings.defaultRate,
        status: 'scheduled',
        payment: 'unpaid',
        notes: '',
      }),
      newExpense: () => ({
        id: createId('ex'),
        date: toISODate(new Date()),
        amount: 0,
        category: 'Supplies',
        note: '',
      }),
      newRecurring: () => ({
        id: createId('rc'),
        clientId: data.clients[0]?.id ?? '',
        visitType: data.clients[0]?.visitType,
        weekday: 1,
        startTime: '09:00',
        durationMin: data.settings.defaultDuration,
        price: data.settings.defaultRate,
      }),
    }
  }, [closeEnquiry, data, edit, enquiries, finishLink, passwordSet, prepareLink, requests, savePassword, syncStatus])

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>
}

export function useStore(): StoreValue {
  const value = useContext(StoreContext)
  if (!value) throw new Error('useStore must be used within StoreProvider')
  return value
}
