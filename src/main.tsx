import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { registerSW } from 'virtual:pwa-register'
import './index.css'
import App from './App.tsx'
import { CustomerSignApp } from './screens/CustomerSignApp'

registerSW({ immediate: true })

const signMatch = window.location.pathname.match(/^\/sign\/([^/]+)\/?$/)

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {signMatch ? <CustomerSignApp token={signMatch[1]} /> : <App />}
  </StrictMode>,
)
