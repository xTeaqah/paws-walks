import { useEffect, useState } from 'react'
import {
  connectAds,
  connectPixel,
  disconnectMeta,
  fetchMeta,
  setAdSpend,
  type MetaStatus,
} from '../lib/api'
import { shareLink } from '../lib/device'
import { useStore } from '../state/store'

export function MetaPanel({ onStatus }: { onStatus?: (status: MetaStatus) => void }) {
  const { data, syncStatus } = useStore()
  const [status, setStatus] = useState<MetaStatus | null>(null)
  const [accountId, setAccountId] = useState('')
  const [adsToken, setAdsToken] = useState('')
  const [pixelId, setPixelId] = useState('')
  const [pixelToken, setPixelToken] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const offline = syncStatus === 'offline' || syncStatus === 'locked'

  useEffect(() => {
    fetchMeta().then(
      (next) => {
        setStatus(next)
        onStatus?.(next)
      },
      () => setStatus({ ads: null, pixel: null }),
    )
  }, [onStatus])

  const enquiryLink = `${(data.settings.publicBaseUrl || window.location.origin).replace(/\/$/, '')}/enquire`
  const contactMissing = !data.settings.contactPhone && !data.settings.contactEmail

  const run = async (work: () => Promise<MetaStatus | void>, done: string) => {
    setBusy(true)
    setMessage('')
    setError('')
    try {
      const next = await work()
      if (next) {
        setStatus(next)
        onStatus?.(next)
      }
      setMessage(done)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'That did not work. Please try again.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="detail-block">
      <h3>Enquiries and Meta ads</h3>
      <p className="muted">
        Share this page on Facebook, Instagram or anywhere else. New messages appear on Today.
      </p>
      <p className="share-link">{enquiryLink}</p>
      <div className="stack">
        <button
          type="button"
          className="secondary-btn"
          onClick={() =>
            void shareLink('Get in touch', `Enquire about dog walking with ${data.settings.businessName}`, enquiryLink).then(
              (result) => {
                if (result === 'copied') setMessage('Enquiry link copied.')
              },
            )
          }
        >
          Share enquiry page
        </button>
      </div>
      {contactMissing ? (
        <p className="note">Add a phone number or email in Settings, so the enquiry page and privacy notice say how to reach you.</p>
      ) : null}

      <h3>Ad results</h3>
      {status?.ads ? (
        <>
          <p>
            Connected to {status.ads.name}. Spend is in {status.ads.currency}.
          </p>
          {status.ads.currency !== data.settings.currency ? (
            <p className="alert">
              The ad account uses {status.ads.currency} and the app uses {data.settings.currency}, so ad spend will not be
              added to expenses.
            </p>
          ) : (
            <label className="tick-row">
              <input
                type="checkbox"
                checked={status.ads.addSpend}
                disabled={busy || offline}
                onChange={(event) =>
                  void run(() => setAdSpend(event.target.checked), event.target.checked ? 'Ad spend will be added to expenses.' : 'Ad spend will not be added.')
                }
              />
              <span>Add each day’s ad spend to expenses</span>
            </label>
          )}
          {status.ads.addSpend ? (
            <p className="muted">If you already type ad costs in yourself, turn this off or they will be counted twice.</p>
          ) : null}
          <button
            type="button"
            className="text-btn"
            disabled={busy || offline}
            onClick={() => {
              if (confirm('Disconnect ad results? The token is deleted from the app.')) {
                void run(() => disconnectMeta('ads'), 'Ad results are disconnected.')
              }
            }}
          >
            Disconnect ad results
          </button>
        </>
      ) : (
        <form
          className="form"
          onSubmit={(event) => {
            event.preventDefault()
            void run(async () => {
              const next = await connectAds(accountId, adsToken)
              setAdsToken('')
              return next
            }, 'Ad results are connected. They will show on this page.')
          }}
        >
          <p className="muted">
            In Ads Manager the ad account ID is the number at the top. The token is made in Meta Business settings, for a
            system user that can see that ad account, with only the ads_read permission.
          </p>
          <label>
            Ad account ID
            <input value={accountId} onChange={(event) => setAccountId(event.target.value)} inputMode="numeric" autoComplete="off" />
          </label>
          <label>
            Ads token
            <input
              type="password"
              value={adsToken}
              onChange={(event) => setAdsToken(event.target.value)}
              autoComplete="off"
            />
          </label>
          <button type="submit" className="secondary-btn" disabled={busy || offline || !accountId || !adsToken}>
            Connect ad results
          </button>
        </form>
      )}

      <h3>Tell Meta about enquiries</h3>
      {status?.pixel ? (
        <>
          <p>Connected to pixel {status.pixel.pixelId}. People who tick the box on the enquiry page are reported to Meta.</p>
          <button
            type="button"
            className="text-btn"
            disabled={busy || offline}
            onClick={() => {
              if (confirm('Stop telling Meta about enquiries? The token is deleted from the app.')) {
                void run(() => disconnectMeta('pixel'), 'Meta will no longer be told about enquiries.')
              }
            }}
          >
            Disconnect
          </button>
        </>
      ) : (
        <form
          className="form"
          onSubmit={(event) => {
            event.preventDefault()
            void run(async () => {
              const next = await connectPixel(pixelId, pixelToken)
              setPixelToken('')
              return next
            }, 'Meta will be told when someone who agrees sends an enquiry.')
          }}
        >
          <p className="muted">
            The pixel ID is in Events Manager. The token is made on that pixel’s settings page, under Conversions API.
            Paste both here, not into a message.
          </p>
          <label>
            Pixel ID
            <input value={pixelId} onChange={(event) => setPixelId(event.target.value)} inputMode="numeric" autoComplete="off" />
          </label>
          <label>
            Conversions token
            <input
              type="password"
              value={pixelToken}
              onChange={(event) => setPixelToken(event.target.value)}
              autoComplete="off"
            />
          </label>
          <button type="submit" className="secondary-btn" disabled={busy || offline || !pixelId || !pixelToken}>
            Connect
          </button>
        </form>
      )}
      {message ? <p className="note">{message}</p> : null}
      {error ? <p className="alert">{error}</p> : null}
    </section>
  )
}
