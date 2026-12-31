import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { registerSW } from 'virtual:pwa-register'
import './index.css'
import App from './App.tsx'
import { ErrorScreen } from './components/ErrorScreen'
import { CustomerSignApp } from './screens/CustomerSignApp'
import { EnquiryPublic, PrivacyPublic } from './screens/EnquiryPages'
import { InvoicePublic, PortalPublic, ReportPublic } from './screens/PublicPages'

registerSW({ immediate: true })

const PUBLIC_PAGES = {
  sign: CustomerSignApp,
  invoice: InvoicePublic,
  report: ReportPublic,
  portal: PortalPublic,
}

const path = window.location.pathname.replace(/\/$/, '') || '/'
const link = path.match(/^\/(sign|invoice|report|portal)\/([^/]+)$/)
const PublicPage = link ? PUBLIC_PAGES[link[1] as keyof typeof PUBLIC_PAGES] : null
const openPage =
  path === '/enquire' ? (
    <EnquiryPublic />
  ) : path === '/privacy' ? (
    <PrivacyPublic />
  ) : link && PublicPage ? (
    <PublicPage token={link[2]} />
  ) : (
    <App />
  )

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorScreen>{openPage}</ErrorScreen>
  </StrictMode>,
)
