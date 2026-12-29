import {
  createContext,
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
import { fetchAppState, fetchSignedAgreements, saveAppState } from '../lib/api'
import { toISODate } from '../lib/dates'
import { createId } from '../lib/ids'
import { defaultHorizon, ensureRecurringWalks } from '../lib/schedule'
import { loadData, saveData } from '../lib/storage'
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

interface StoreValue {
  data: AppData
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
  const incoming = signed.filter((agreement) => knownClients.has(agreement.clientId))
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
  const skipRemoteSave = useRef(true)
  const lastRemoteUpdate = useRef<string | null>(null)
  const saveTimer = useRef<number | null>(null)

  useEffect(() => {
    saveData(data)
    if (skipRemoteSave.current) return
    if (saveTimer.current) window.clearTimeout(saveTimer.current)
    saveTimer.current = window.setTimeout(() => {
      void saveAppState(data)
        .then((saved) => {
          lastRemoteUpdate.current = saved.updatedAt
        })
        .catch(() => {
          // Keep the local copy if the database is briefly unreachable.
        })
    }, 400)
    return () => {
      if (saveTimer.current) window.clearTimeout(saveTimer.current)
    }
  }, [data])

  useEffect(() => {
    let cancelled = false

    const applyRemote = (remote: AppData, updatedAt: string | null) => {
      skipRemoteSave.current = true
      lastRemoteUpdate.current = updatedAt
      setData(hydrate(remote))
      window.setTimeout(() => {
        skipRemoteSave.current = false
      }, 0)
    }

    const sync = async () => {
      try {
        const remote = await fetchAppState()
        if (
          !cancelled &&
          remote.data &&
          remote.updatedAt &&
          (!lastRemoteUpdate.current || remote.updatedAt > lastRemoteUpdate.current)
        ) {
          applyRemote(remote.data, remote.updatedAt)
        }
        const signed = await fetchSignedAgreements()
        if (!cancelled && signed.length) {
          setData((current) => hydrate(mergeSigned(current, signed)))
        }
      } catch {
        // The walker can still use the app offline; sync retries on the next interval.
      }
    }

    const boot = async () => {
      try {
        const remote = await fetchAppState()
        if (cancelled) return
        if (remote.data) {
          applyRemote(remote.data, remote.updatedAt)
        } else {
          skipRemoteSave.current = false
          const saved = await saveAppState(loadData())
          lastRemoteUpdate.current = saved.updatedAt
        }
      } catch {
        skipRemoteSave.current = false
      }
      if (!cancelled) void sync()
    }

    void boot()
    const timer = window.setInterval(() => {
      void sync()
    }, 8000)

    return () => {
      cancelled = true
      window.clearInterval(timer)
    }
  }, [])

  const value = useMemo<StoreValue>(() => {
    const update = (recipe: (current: AppData) => AppData) => {
      setData((current) => hydrate(recipe(current)))
    }

    return {
      data,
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
      resetSampleData: () => setData(hydrate(createSeedData())),
      clearAll: () => setData(emptyData()),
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
  }, [data])

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>
}

export function useStore(): StoreValue {
  const value = useContext(StoreContext)
  if (!value) throw new Error('useStore must be used within StoreProvider')
  return value
}
