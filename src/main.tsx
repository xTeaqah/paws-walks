import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { registerSW } from 'virtual:pwa-register'
import './index.css'
import App from './App.tsx'
import { ErrorScreen } from './components/ErrorScreen'
import { CustomerSignApp } from './screens/CustomerSignApp'
import { InvoicePublic, PortalPublic, ReportPublic } from './screens/PublicPages'

registerSW({ immediate: true })

const PUBLIC_PAGES = {
  sign: CustomerSignApp,
  invoice: InvoicePublic,
  report: ReportPublic,
  portal: PortalPublic,
}

const link = window.location.pathname.match(/^\/(sign|invoice|report|portal)\/([^/]+)\/?$/)
const PublicPage = link ? PUBLIC_PAGES[link[1] as keyof typeof PUBLIC_PAGES] : null

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorScreen>{link && PublicPage ? <PublicPage token={link[2]} /> : <App />}</ErrorScreen>
  </StrictMode>,
)
