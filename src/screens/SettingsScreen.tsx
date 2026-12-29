import { useState } from 'react'
import { getSyncKey, setSyncKey } from '../lib/api'
import { useStore } from '../state/store'
import { Sheet } from '../components/Sheet'
import type { CurrencyCode, Settings } from '../types'

const CURRENCIES: CurrencyCode[] = ['GBP', 'USD', 'EUR', 'CAD', 'AUD']

export function SettingsScreen({
  onClose,
  onEditAgreement,
}: {
  onClose: () => void
  onEditAgreement: () => void
}) {
  const { data, updateSettings, resetSampleData, clearAll } = useStore()
  const [settings, setSettings] = useState<Settings>(data.settings)
  const [syncKey, setSyncKeyState] = useState(getSyncKey())

  return (
    <Sheet title="Settings" onClose={onClose}>
      <form
        className="form"
        onSubmit={(event) => {
          event.preventDefault()
          updateSettings(settings)
          onClose()
        }}
      >
        <label>
          Business name
          <input
            value={settings.businessName}
            onChange={(event) => setSettings({ ...settings, businessName: event.target.value })}
          />
        </label>
        <label>
          Your name
          <input
            value={settings.walkerName}
            onChange={(event) => setSettings({ ...settings, walkerName: event.target.value })}
          />
        </label>
        <label>
          Default rate
          <input
            type="number"
            min="0"
            step="0.5"
            value={settings.defaultRate}
            onChange={(event) => setSettings({ ...settings, defaultRate: Number(event.target.value) })}
          />
        </label>
        <label>
          Default duration
          <input
            type="number"
            min="15"
            step="15"
            value={settings.defaultDuration}
            onChange={(event) => setSettings({ ...settings, defaultDuration: Number(event.target.value) })}
          />
        </label>
        <label>
          Customer link address
          <input
            value={settings.publicBaseUrl}
            onChange={(event) => setSettings({ ...settings, publicBaseUrl: event.target.value })}
            placeholder="https://your-site.com or http://192.168.1.125:5173"
          />
        </label>
        <label>
          Currency
          <select
            value={settings.currency}
            onChange={(event) => setSettings({ ...settings, currency: event.target.value as CurrencyCode })}
          >
            {CURRENCIES.map((currency) => (
              <option key={currency}>{currency}</option>
            ))}
          </select>
        </label>
        <button type="submit" className="primary-btn">
          Save settings
        </button>
      </form>

      <section className="detail-block">
        <h3>Client agreement</h3>
        <p className="muted">
          Version {data.agreementTemplate.version}. New clients get a signing link they can open on their own phone.
        </p>
        <button type="button" className="secondary-btn" onClick={onEditAgreement}>
          Edit agreement template
        </button>
      </section>

      <section className="detail-block">
        <h3>Add to iPhone Home Screen</h3>
        <p>In Safari, tap Share, then Add to Home Screen. The app will open full screen like a native app.</p>
      </section>

      <section className="detail-block">
        <h3>Sync key</h3>
        <p className="muted">
          This key lets the app collect signed agreements from customer links. Keep it private.
        </p>
        <form
          className="form"
          onSubmit={(event) => {
            event.preventDefault()
            setSyncKey(syncKey)
          }}
        >
          <label>
            Sync key
            <input value={syncKey} onChange={(event) => setSyncKeyState(event.target.value)} />
          </label>
          <button type="submit" className="secondary-btn">
            Save sync key
          </button>
        </form>
      </section>

      <section className="detail-block">
        <h3>Data</h3>
        <p className="muted">
          Clients, walks, money, and signed agreements are saved in the business database. This phone keeps a copy so the app still opens if the signal drops.
        </p>
        <div className="stack">
          <button
            type="button"
            className="secondary-btn"
            onClick={() => {
              resetSampleData()
              onClose()
            }}
          >
            Restore sample week
          </button>
          <button
            type="button"
            className="danger-btn"
            onClick={() => {
              if (confirm('Clear all clients, walks, and money records?')) {
                clearAll()
                onClose()
              }
            }}
          >
            Start empty
          </button>
        </div>
      </section>
    </Sheet>
  )
}
