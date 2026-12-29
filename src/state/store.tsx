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
import { createSeedData, emptyData } from '../data/seed'
import {
  ApiError,
  choosePassword,
  claimPairingCode,
  fetchAppState,
  fetchAppStateWithKey,
  fetchPasswordSet,
  fetchRequests,
  fetchSignedAgreements,
  replyToRequest,
  saveAppState,
  setSyncKey,
} from '../lib/api'
import { toISODate } from '../lib/dates'
import { createId } from '../lib/ids'
import { defaultHorizon, ensureRecurringWalks } from '../lib/schedule'
import {
  getSyncedAt,
  hasUnsavedEdits,
  keepReplacedCopy,
  loadData,
  normalize,
  saveData,
  setSyncedAt,
  setUnsavedEdits,
} from '../lib/storage'
import type {
  AgreementInvite,
  AgreementTemplate,
  AppData,
  Client,
  CustomerRequest,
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

type Records = Pick<AppData, 'invoices' | 'mileage' | 'incidents'>
type RecordKind = keyof Records

interface StoreValue {
  data: AppData
  requests: CustomerRequest[]
  answerRequest: (request: CustomerRequest, accept: boolean) => Promise<void>
  saveRecord: <K extends RecordKind>(kind: K, item: Records[K][number]) => void
  deleteRecord: (kind: RecordKind, id: string) => void
  setInvoicePaid: (id: string, paid: boolean) => void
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
  resetSampleData: () => void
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
  const [passwordSet, setPasswordSet] = useState<boolean | null>(null)
  const latest = useRef(data)
  const saveTimer = useRef<number | null>(null)

  const edit = useCallback((recipe: (current: AppData) => AppData) => {
    setUnsavedEdits(true)
    setData(recipe)
  }, [])

  const applyRemote = useCallback((remote: AppData, updatedAt: string | null) => {
    setUnsavedEdits(false)
    setSyncedAt(updatedAt)
    setData(hydrate(remote))
  }, [])

  const push = useCallback(async () => {
    const snapshot = latest.current
    setSyncStatus('saving')
    const saved = await saveAppState(snapshot)
    setSyncedAt(saved.updatedAt)
    if (latest.current === snapshot) setUnsavedEdits(false)
    setSyncStatus('saved')
  }, [])

  const reportFailure = useCallback((error: unknown) => {
    const refused = error instanceof ApiError && (error.status === 401 || error.status === 403)
    setSyncStatus(refused ? 'locked' : 'offline')
  }, [])

  const sync = useCallback(async () => {
    try {
      const syncedAt = getSyncedAt()
      const remote = await fetchAppState()
      // A save finished while this was loading, so the copy just fetched is already out of date.
      if (getSyncedAt() !== syncedAt) return
      if (!remote.data || (hasUnsavedEdits() && syncedAt)) {
        await push()
      } else if (remote.updatedAt !== syncedAt) {
        applyRemote(remote.data, remote.updatedAt)
      }
      const signed = await fetchSignedAgreements()
      if (mergeSigned(latest.current, signed) !== latest.current) {
        edit((current) => hydrate(mergeSigned(current, signed)))
      }
      const waiting = (await fetchRequests()).filter((request) => request.status === 'pending')
      setRequests((current) => (JSON.stringify(current) === JSON.stringify(waiting) ? current : waiting))
      setSyncStatus('saved')
    } catch (error) {
      reportFailure(error)
    }
  }, [applyRemote, edit, push, reportFailure])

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
      syncStatus,
      passwordSet,
      savePassword,
      prepareLink,
      finishLink,
      saveClient: (client) =>
        update((current) => ({
          ...current,
          clients: current.clients.some((item) => item.id === client.id)
            ? current.clients.map((item) => (item.id === client.id ? client : item))
            : [...current.clients, client],
        })),
      deleteClient: (id) =>
        update((current) => ({
          ...current,
          clients: current.clients.filter((item) => item.id !== id),
          walks: current.walks.filter((item) => item.clientId !== id),
          recurring: current.recurring.filter((item) => item.clientId !== id),
          agreements: current.agreements.filter((item) => item.clientId !== id),
          invites: current.invites.filter((item) => item.clientId !== id),
          incidents: current.incidents.filter((item) => item.clientId !== id),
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
      resetSampleData: () => edit(() => hydrate(createSeedData())),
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
        weekday: 1,
        startTime: '09:00',
        durationMin: data.settings.defaultDuration,
        price: data.settings.defaultRate,
      }),
    }
  }, [data, edit, finishLink, passwordSet, prepareLink, requests, savePassword, syncStatus])

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>
}

export function useStore(): StoreValue {
  const value = useContext(StoreContext)
  if (!value) throw new Error('useStore must be used within StoreProvider')
  return value
}
