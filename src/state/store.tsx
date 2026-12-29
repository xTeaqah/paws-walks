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
import { brandedBusinessName } from '../data/brand'
import { defaultAgreementTemplate } from '../data/agreement'
import { createSeedData, emptyData } from '../data/seed'
import {
  ApiError,
  claimPairingCode,
  fetchAppState,
  fetchAppStateWithKey,
  fetchSignedAgreements,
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
  saveData,
  setSyncedAt,
  setUnsavedEdits,
} from '../lib/storage'
import type {
  AgreementInvite,
  AgreementTemplate,
  AppData,
  Client,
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

interface StoreValue {
  data: AppData
  syncStatus: SyncStatus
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

function hydrate(data: AppData): AppData {
  const { from, to } = defaultHorizon()
  return ensureRecurringWalks(
    {
      ...data,
      agreementTemplate: data.agreementTemplate ?? defaultAgreementTemplate(),
      agreements: data.agreements ?? [],
      invites: data.invites ?? [],
      settings: {
        ...data.settings,
        businessName: brandedBusinessName(data.settings.businessName),
        publicBaseUrl: data.settings.publicBaseUrl ?? '',
      },
    },
    from,
    to,
  )
}

export function StoreProvider({ children }: { children: ReactNode }) {
  const [data, setData] = useState<AppData>(() => hydrate(loadData()))
  const [syncStatus, setSyncStatus] = useState<SyncStatus>('checking')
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
      syncStatus,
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
        })),
      saveWalk: (walk) =>
        update((current) => ({
          ...current,
          walks: current.walks.some((item) => item.id === walk.id)
            ? current.walks.map((item) => (item.id === walk.id ? walk : item))
            : [...current.walks, walk],
        })),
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
  }, [data, edit, finishLink, prepareLink, syncStatus])

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>
}

export function useStore(): StoreValue {
  const value = useContext(StoreContext)
  if (!value) throw new Error('useStore must be used within StoreProvider')
  return value
}
