import { useState } from 'react'
import { useStore } from '../state/store'
import { BackupPanel } from '../components/BackupPanel'
import { PasswordPanel } from '../components/PasswordPanel'
import { SecurityPanel } from '../components/SecurityPanel'
import { Sheet } from '../components/Sheet'
import type { CurrencyCode, MapsApp, Settings } from '../types'

const CURRENCIES: CurrencyCode[] = ['GBP', 'USD', 'EUR', 'CAD', 'AUD']

export function SettingsScreen({
  onClose,
  onEditAgreement,
}: {
  onClose: () => void
  onEditAgreement: () => void
}) {
  const { data, updateSettings, clearAll } = useStore()
  const [settings, setSettings] = useState<Settings>(data.settings)

  return (
    <Sheet title="Settings" onClose={onClose}>
      <PasswordPanel />
      <BackupPanel />
      <SecurityPanel />
      <p className="muted">Facebook ads and the enquiry page are in Analytics, under Open ads.</p>
      <form
        className="form settings-form"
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
          Phone number for enquiries
          <input
            value={settings.contactPhone ?? ''}
            onChange={(event) => setSettings({ ...settings, contactPhone: event.target.value })}
            inputMode="tel"
          />
        </label>
        <label>
          Email for enquiries
          <input
            value={settings.contactEmail ?? ''}
            onChange={(event) => setSettings({ ...settings, contactEmail: event.target.value })}
            inputMode="email"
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
          Bank details shown on invoices
          <textarea
            value={settings.paymentDetails}
            onChange={(event) => setSettings({ ...settings, paymentDetails: event.target.value })}
            placeholder={'Name on account\nSort code\nAccount number'}
          />
        </label>
        <label>
          Card payment link (optional)
          <input
            type="url"
            value={settings.paymentLink}
            onChange={(event) => setSettings({ ...settings, paymentLink: event.target.value.trim() })}
            placeholder="https://"
            pattern="https://.*"
          />
        </label>
        <label>
          Days to pay an invoice
          <input
            type="number"
            inputMode="decimal"
            min="0"
            step="1"
            value={settings.invoiceDays}
            onChange={(event) => setSettings({ ...settings, invoiceDays: Number(event.target.value) })}
          />
        </label>
        <label>
          Remind me before a visit (minutes, 0 for never)
          <input
            type="number"
            inputMode="decimal"
            min="0"
            step="5"
            value={settings.reminderMinutes}
            onChange={(event) => setSettings({ ...settings, reminderMinutes: Number(event.target.value) })}
          />
        </label>
        <label>
          Open directions in
          <select
            value={settings.mapsApp}
            onChange={(event) => setSettings({ ...settings, mapsApp: event.target.value as MapsApp })}
          >
            <option value="apple">Apple Maps</option>
            <option value="google">Google Maps</option>
          </select>
        </label>
        <label>
          Mileage rate per mile
          <input
            type="number"
            inputMode="decimal"
            min="0"
            step="0.01"
            value={settings.mileageRate}
            onChange={(event) => setSettings({ ...settings, mileageRate: Number(event.target.value) })}
          />
        </label>
        <label>
          Customer link address
          <input
            value={settings.publicBaseUrl}
            onChange={(event) => setSettings({ ...settings, publicBaseUrl: event.target.value })}
            placeholder="Leave empty to use this app's address"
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
        <h3>Data</h3>
        <p className="muted">
          This deletes the records on every signed-in device and cannot be undone.
        </p>
        <div className="stack">
          <button
            type="button"
            className="danger-btn"
            onClick={() => {
              if (confirm('Delete all clients, walks, and money records on every device? This cannot be undone.')) {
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
