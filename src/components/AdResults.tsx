import { useEffect, useState } from 'react'
import { fetchAdReport, fetchMeta, type AdReport } from '../lib/api'
import { adTotals } from '../lib/ads'
import { formatMoney } from '../lib/money'
import type { CurrencyCode } from '../types'

export function AdResults({
  from,
  to,
  weekdays,
  currency,
}: {
  from: string
  to: string
  weekdays: number[]
  currency: CurrencyCode
}) {
  const [connected, setConnected] = useState<boolean | null>(null)
  const [report, setReport] = useState<AdReport | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    let live = true
    setError('')
    fetchMeta()
      .then(async (status) => {
        if (!live) return
        if (!status.ads) {
          setConnected(false)
          setReport(null)
          return
        }
        setConnected(true)
        setReport(null)
        const next = await fetchAdReport(from, to)
        if (live) setReport(next)
      })
      .catch((reason: Error) => {
        if (live) setError(reason.message)
      })
    return () => {
      live = false
    }
  }, [from, to])

  if (connected === false) {
    return <p className="muted">Connect Meta ads on the Ads tab to see what you spent, and how many people clicked.</p>
  }
  if (error) return <p className="alert">{error}</p>
  if (!report) return <p className="muted">Loading ad results…</p>

  const totals = adTotals(report.days, from, to, weekdays)
  const money = (amount: number) =>
    formatMoney(amount, (report.currency as CurrencyCode) || currency)
  const each = totals.leads ? money(totals.spend / totals.leads) : 'None yet'

  return (
    <section className="detail-block">
      <div className="stack">
        <p className="split-line">
          <span>Spent on ads</span>
          <strong>{money(totals.spend)}</strong>
        </p>
        <p className="split-line">
          <span>Link clicks</span>
          <strong>{totals.clicks}</strong>
        </p>
        <p className="split-line">
          <span>Enquiries Meta counted</span>
          <strong>{totals.leads}</strong>
        </p>
        <p className="split-line">
          <span>Cost per enquiry</span>
          <strong>{each}</strong>
        </p>
      </div>
      {report.currency !== currency ? (
        <p className="note">These figures are in {report.currency}, which is not the currency used elsewhere in the app.</p>
      ) : null}
      {report.campaigns.length ? (
        <div className="stack">
          {report.campaigns.map((campaign) => (
            <p key={campaign.name} className="split-line">
              <span>{campaign.name}</span>
              <strong>{money(campaign.spend)}</strong>
            </p>
          ))}
        </div>
      ) : null}
      <p className="muted">Enquiries you received in the app are listed on Today. Meta’s count only includes people who agreed to be shared.</p>
    </section>
  )
}
