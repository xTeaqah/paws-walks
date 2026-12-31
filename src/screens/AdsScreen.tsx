import { useCallback, useEffect, useState } from 'react'
import { MetaPanel } from '../components/MetaPanel'
import { fetchAdReport, fetchMeta, type AdReport, type MetaStatus } from '../lib/api'
import { adAdvice } from '../lib/adAdvice'
import { adTotals } from '../lib/ads'
import { formatMoney } from '../lib/money'
import { spanRange } from '../lib/stats'
import { toISODate } from '../lib/dates'
import { useStore } from '../state/store'

export function AdsScreen({ onBack }: { onBack: () => void }) {
  const { data } = useStore()
  const today = toISODate(new Date())
  const [span, setSpan] = useState<'week' | 'month'>('week')
  const [status, setStatus] = useState<MetaStatus | null>(null)
  const [report, setReport] = useState<AdReport | null>(null)
  const [error, setError] = useState('')
  const range = spanRange(span, today)
  const to = range.to < today ? range.to : today
  const [reload, setReload] = useState(0)
  const onStatus = useCallback(() => setReload((value) => value + 1), [])

  useEffect(() => {
    let live = true
    setError('')
    fetchMeta()
      .then(async (next) => {
        if (!live) return
        setStatus(next)
        if (!next.ads) {
          setReport(null)
          return
        }
        const figures = await fetchAdReport(range.from, to)
        if (live) setReport(figures)
      })
      .catch((reason: Error) => {
        if (live) setError(reason.message)
      })
    return () => {
      live = false
    }
  }, [range.from, to, reload])

  const totals = report ? adTotals(report.days, range.from, to) : null
  const money = (amount: number) => formatMoney(amount, data.settings.currency)
  const tips = adAdvice({
    adsConnected: Boolean(status?.ads),
    pixelConnected: Boolean(status?.pixel),
    hasContact: Boolean(data.settings.contactPhone || data.settings.contactEmail),
    spend: totals?.spend ?? 0,
    clicks: totals?.clicks ?? 0,
    leads: totals?.leads ?? 0,
    enquiries: report?.enquiries ?? 0,
    walkPrice: data.settings.defaultRate,
    campaigns: report?.campaigns ?? [],
  })

  return (
    <section className="screen">
      <header className="screen-header">
        <div>
          <button type="button" className="text-btn" onClick={onBack}>
            Back to Analytics
          </button>
          <p className="eyebrow">Facebook and Instagram</p>
          <h1>Ads</h1>
        </div>
      </header>

      <div className="segmented" role="group" aria-label="Period">
        <button type="button" className={span === 'week' ? 'active' : ''} aria-pressed={span === 'week'} onClick={() => setSpan('week')}>
          This week
        </button>
        <button type="button" className={span === 'month' ? 'active' : ''} aria-pressed={span === 'month'} onClick={() => setSpan('month')}>
          This month
        </button>
      </div>

      {error ? <p className="alert">{error}</p> : null}

      {status?.ads && totals ? (
        <div className="stat-row">
          <article className="stat-card">
            <span>Spent</span>
            <strong>{money(totals.spend)}</strong>
          </article>
          <article className="stat-card">
            <span>Taps</span>
            <strong>{totals.clicks}</strong>
          </article>
          <article className="stat-card">
            <span>Enquiries</span>
            <strong>{report?.enquiries ?? 0}</strong>
          </article>
        </div>
      ) : null}

      {status?.ads && report ? (
        <section className="detail-block">
          <h3>What Meta counted</h3>
          <p className="split-line">
            <span>Enquiries Meta counted</span>
            <strong>{totals?.leads ?? 0}</strong>
          </p>
          <p className="split-line">
            <span>Cost per enquiry</span>
            <strong>{totals && totals.leads ? money(totals.spend / totals.leads) : 'None yet'}</strong>
          </p>
          {report.campaigns.map((campaign) => (
            <p key={campaign.name} className="split-line">
              <span>{campaign.name}</span>
              <strong>{money(campaign.spend)}</strong>
            </p>
          ))}
        </section>
      ) : null}

      {status ? (
        <>
          <div className="section-head">
            <h2>What to try</h2>
          </div>
          <section className="detail-block">
            <div className="stack">
              {tips.map((tip) => (
                <p key={tip} className="note">
                  {tip}
                </p>
              ))}
            </div>
            <p className="muted">
              {status.ads
                ? 'These suggestions come from the figures above. They are a prompt to look, not a guarantee.'
                : 'These suggestions come from what is set up so far. They are a prompt to look, not a guarantee.'}
            </p>
          </section>
        </>
      ) : null}

      <MetaPanel onStatus={onStatus} />
    </section>
  )
}
