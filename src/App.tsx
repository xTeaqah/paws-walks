import { useLayoutEffect, useRef, useState } from 'react'
import { AppLock } from './components/AppLock'
import { BottomNav } from './components/BottomNav'
import { SignInGate } from './components/SignInGate'
import { AdsScreen } from './screens/AdsScreen'
import { AgreementSendScreen } from './screens/AgreementSendScreen'
import { AgreementSignScreen } from './screens/AgreementSignScreen'
import { AgreementTemplateScreen } from './screens/AgreementTemplateScreen'
import { AgreementViewScreen } from './screens/AgreementViewScreen'
import { AnalyticsScreen } from './screens/AnalyticsScreen'
import { ClientDetailScreen } from './screens/ClientDetailScreen'
import { ClientFormScreen } from './screens/ClientFormScreen'
import { ClientsScreen } from './screens/ClientsScreen'
import { ExpenseFormScreen } from './screens/ExpenseFormScreen'
import { FinanceScreen } from './screens/FinanceScreen'
import { HolidayFormScreen } from './screens/HolidayFormScreen'
import { InvoiceFormScreen, InvoiceScreen } from './screens/InvoiceScreens'
import { ExportScreen, IncidentFormScreen, MileageFormScreen } from './screens/RecordScreens'
import { RecurringFormScreen } from './screens/RecurringFormScreen'
import { ScheduleScreen } from './screens/ScheduleScreen'
import { SettingsScreen } from './screens/SettingsScreen'
import { PaymentScreen, TipFormScreen } from './screens/TipScreens'
import { TodayScreen } from './screens/TodayScreen'
import { WalkDetailScreen } from './screens/WalkDetailScreen'
import { WalkFormScreen } from './screens/WalkFormScreen'
import { toISODate } from './lib/dates'
import { StoreProvider } from './state/store'
import type { Overlay, TabId } from './types'

function AppShell() {
  const [tab, setTab] = useState<TabId>('today')
  const [stack, setStack] = useState<Overlay[]>([])
  const overlay = stack[stack.length - 1]
  // Kept here so the schedule is still on the same day after a form closes. Changing tab goes back to today.
  const [scheduleDay, setScheduleDay] = useState<string | null>(null)
  const [adsOpen, setAdsOpen] = useState(false)

  // Each level keeps its own scroll position: new screens start at the top, Back returns to the same spot.
  const scrollByDepth = useRef<number[]>([])

  const open = (next: Overlay) => {
    scrollByDepth.current[stack.length] = window.scrollY
    scrollByDepth.current[stack.length + 1] = 0
    setStack((current) => [...current, next])
  }
  const close = () => setStack((current) => current.slice(0, -1))
  const replace = (next: Overlay) => {
    scrollByDepth.current[stack.length] = 0
    setStack((current) => [...current.slice(0, -1), next])
  }
  const changeTab = (next: TabId) => {
    if (next === tab) {
      window.scrollTo({ top: 0, behavior: 'smooth' })
      return
    }
    scrollByDepth.current[0] = 0
    setScheduleDay(null)
    setAdsOpen(false)
    setTab(next)
  }

  useLayoutEffect(() => {
    window.scrollTo(0, scrollByDepth.current[stack.length] ?? 0)
  }, [stack, tab])

  return (
    <div className="app-shell">
      {overlay ? (
        overlay.type === 'client' ? (
          <ClientDetailScreen id={overlay.id} onClose={close} onOpen={open} />
        ) : overlay.type === 'client-form' ? (
          <ClientFormScreen
            id={overlay.id}
            fromVisit={overlay.fromVisit}
            fromEnquiry={overlay.fromEnquiry}
            onClose={close}
            onSaved={(clientId, isNew) => {
              if (isNew) replace({ type: 'agreement-send', clientId })
              else close()
            }}
          />
        ) : overlay.type === 'walk' ? (
          <WalkDetailScreen id={overlay.id} onClose={close} onOpen={open} />
        ) : overlay.type === 'walk-form' ? (
          <WalkFormScreen
            id={overlay.id}
            date={overlay.date}
            clientId={overlay.clientId}
            meet={overlay.meet}
            enquiryId={overlay.enquiryId}
            onClose={close}
          />
        ) : overlay.type === 'expense-form' ? (
          <ExpenseFormScreen id={overlay.id} onClose={close} />
        ) : overlay.type === 'recurring-form' ? (
          <RecurringFormScreen id={overlay.id} onClose={close} />
        ) : overlay.type === 'agreement-send' ? (
          <AgreementSendScreen
            clientId={overlay.clientId}
            onClose={() => replace({ type: 'client', id: overlay.clientId })}
            onSignHere={() => replace({ type: 'agreement-sign', clientId: overlay.clientId })}
          />
        ) : overlay.type === 'agreement-sign' ? (
          <AgreementSignScreen
            clientId={overlay.clientId}
            onClose={() => replace({ type: 'client', id: overlay.clientId })}
            onSigned={() => replace({ type: 'client', id: overlay.clientId })}
          />
        ) : overlay.type === 'agreement-view' ? (
          <AgreementViewScreen
            clientId={overlay.clientId}
            onClose={close}
            onResign={() => replace({ type: 'agreement-send', clientId: overlay.clientId })}
          />
        ) : overlay.type === 'agreement-template' ? (
          <AgreementTemplateScreen onClose={close} />
        ) : overlay.type === 'invoice-form' ? (
          <InvoiceFormScreen
            clientId={overlay.clientId}
            onClose={close}
            onCreated={(id) => replace({ type: 'invoice', id })}
          />
        ) : overlay.type === 'invoice' ? (
          <InvoiceScreen id={overlay.id} onClose={close} />
        ) : overlay.type === 'mileage-form' ? (
          <MileageFormScreen id={overlay.id} onClose={close} />
        ) : overlay.type === 'incident-form' ? (
          <IncidentFormScreen id={overlay.id} clientId={overlay.clientId} onClose={close} />
        ) : overlay.type === 'holiday-form' ? (
          <HolidayFormScreen id={overlay.id} date={overlay.date} onClose={close} />
        ) : overlay.type === 'payment' ? (
          <PaymentScreen id={overlay.id} onClose={close} />
        ) : overlay.type === 'tip-form' ? (
          <TipFormScreen id={overlay.id} walkId={overlay.walkId} onClose={close} />
        ) : overlay.type === 'export' ? (
          <ExportScreen onClose={close} />
        ) : (
          <SettingsScreen
            onClose={close}
            onEditAgreement={() => open({ type: 'agreement-template' })}
          />
        )
      ) : (
        <>
          {tab === 'today' ? <TodayScreen onOpen={open} /> : null}
          {tab === 'schedule' ? (
            <ScheduleScreen selected={scheduleDay ?? toISODate(new Date())} onSelect={setScheduleDay} onOpen={open} />
          ) : null}
          {tab === 'clients' ? <ClientsScreen onOpen={open} /> : null}
          {tab === 'money' ? <FinanceScreen onOpen={open} /> : null}
          {tab === 'analytics' ? (
            adsOpen ? (
              <AdsScreen onBack={() => setAdsOpen(false)} />
            ) : (
              <AnalyticsScreen onOpenAds={() => setAdsOpen(true)} />
            )
          ) : null}
          <BottomNav tab={tab} onChange={changeTab} />
        </>
      )}
    </div>
  )
}

export default function App() {
  return (
    <StoreProvider>
      <AppLock>
        <SignInGate>
          <AppShell />
        </SignInGate>
      </AppLock>
    </StoreProvider>
  )
}
