import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { request } from '../lib/api'

interface EnquiryInfo {
  businessName: string
  walkerName: string
  contactPhone: string
  contactEmail: string
  askShare: boolean
  sharesWithMeta?: boolean
}

function Shell({ children }: { children: ReactNode }) {
  return (
    <div className="app-shell customer-shell">
      <section className="screen">{children}</section>
    </div>
  )
}

function useInfo(path: string) {
  const [info, setInfo] = useState<EnquiryInfo | null>(null)
  const [error, setError] = useState('')
  useEffect(() => {
    request<EnquiryInfo>(path).then(setInfo, (reason: Error) => setError(reason.message))
  }, [path])
  return { info, error }
}

function contactLine(info: EnquiryInfo): string {
  const bits = [info.contactPhone, info.contactEmail].filter(Boolean)
  if (!bits.length) return 'the phone number or email you already have for them'
  return bits.join(' or ')
}

function privacyContact(info: EnquiryInfo): string {
  const bits = [info.contactPhone, info.contactEmail].filter(Boolean)
  if (!bits.length) return 'them on the phone number or email you already have'
  return bits.join(' or ')
}

export function EnquiryPublic() {
  const { info, error } = useInfo('/api/public/enquiry')
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [email, setEmail] = useState('')
  const [dogs, setDogs] = useState('')
  const [area, setArea] = useState('')
  const [message, setMessage] = useState('')
  const [company, setCompany] = useState('')
  const [share, setShare] = useState(false)
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(false)
  const [problem, setProblem] = useState('')
  const [click] = useState(() => {
    const fbclid = new URLSearchParams(window.location.search).get('fbclid') ?? ''
    return { fbclid, clickedAt: Date.now() }
  })

  if (!info) {
    return (
      <Shell>
        {error ? (
          <article className="empty-card">
            <h2>Page unavailable</h2>
            <p className="muted">{error}</p>
          </article>
        ) : (
          <p className="muted">Loading…</p>
        )}
      </Shell>
    )
  }

  const send = async (event: FormEvent) => {
    event.preventDefault()
    setBusy(true)
    setProblem('')
    try {
      await request('/api/public/enquiry', {
        method: 'POST',
        body: JSON.stringify({
          name,
          phone,
          email,
          dogs,
          area,
          message,
          company,
          share: info.askShare && share,
          ...(info.askShare && share && click.fbclid ? click : {}),
        }),
      })
      setDone(true)
    } catch (reason) {
      setProblem(reason instanceof Error ? reason.message : 'That could not be sent. Please try again.')
    } finally {
      setBusy(false)
    }
  }

  if (done) {
    return (
      <Shell>
        <header className="screen-header">
          <div>
            <p className="eyebrow">{info.businessName}</p>
            <h1>Thank you</h1>
          </div>
        </header>
        <article className="hero-card">
          <h2>Your message is with {info.walkerName || info.businessName}</h2>
          <p className="muted">They will get back to you. If it is urgent, use {contactLine(info)}.</p>
        </article>
      </Shell>
    )
  }

  return (
    <Shell>
      <header className="screen-header">
        <div>
          <p className="eyebrow">{info.businessName}</p>
          <h1>Get in touch</h1>
          <p className="muted">
            Tell {info.walkerName || info.businessName} about you and your dog. You will get a reply to arrange a meet and
            greet.
          </p>
        </div>
      </header>
      <form className="form" onSubmit={(event) => void send(event)}>
        <label>
          Your name
          <input value={name} onChange={(event) => setName(event.target.value)} autoComplete="name" required />
        </label>
        <label>
          Phone
          <input value={phone} onChange={(event) => setPhone(event.target.value)} inputMode="tel" autoComplete="tel" />
        </label>
        <label>
          Email
          <input value={email} onChange={(event) => setEmail(event.target.value)} inputMode="email" autoComplete="email" />
        </label>
        <label>
          Dog’s name
          <input value={dogs} onChange={(event) => setDogs(event.target.value)} />
        </label>
        <label>
          Area or postcode
          <input value={area} onChange={(event) => setArea(event.target.value)} autoComplete="postal-code" />
        </label>
        <label>
          What do you need?
          <textarea value={message} maxLength={1000} onChange={(event) => setMessage(event.target.value)} />
        </label>
        <label className="trap" aria-hidden="true">
          Company
          <input tabIndex={-1} autoComplete="off" value={company} onChange={(event) => setCompany(event.target.value)} />
        </label>
        {info.askShare ? (
          <label className="tick-row">
            <input type="checkbox" checked={share} onChange={(event) => setShare(event.target.checked)} />
            <span>
              If I came from a Facebook or Instagram advert, {info.businessName} may tell Meta that I got in touch. My
              contact details are scrambled before they are sent. This is optional, and I can ask them to stop.
            </span>
          </label>
        ) : null}
        <p className="muted">
          Please leave a phone number or an email. <a href="/privacy">How your details are used</a>.
        </p>
        {problem ? <p className="alert">{problem}</p> : null}
        <button type="submit" className="primary-btn" disabled={busy}>
          Send
        </button>
      </form>
    </Shell>
  )
}

export function PrivacyPublic() {
  const { info, error } = useInfo('/api/public/privacy')
  if (!info) {
    return (
      <Shell>
        {error ? (
          <article className="empty-card">
            <h2>Page unavailable</h2>
            <p className="muted">{error}</p>
          </article>
        ) : (
          <p className="muted">Loading…</p>
        )}
      </Shell>
    )
  }
  const who = info.walkerName || info.businessName
  return (
    <Shell>
      <header className="screen-header">
        <div>
          <p className="eyebrow">{info.businessName}</p>
          <h1>Your details</h1>
        </div>
      </header>
      <section className="detail-block">
        <h3>Who looks after them</h3>
        <p>
          {who === info.businessName ? info.businessName : `${who}, ${info.businessName}`} looks after the details on this
          page. To ask a question, or to ask for your details to be changed or deleted, contact {privacyContact(info)}.
        </p>
      </section>
      <section className="detail-block">
        <h3>What is kept</h3>
        <p>
          If you send the enquiry form, {info.businessName} keeps your name, phone number, email, dog’s name, area and
          message, so they can reply and arrange walks. Customers’ booking details, visit notes and invoices are kept for
          the same reason.
        </p>
      </section>
      {info.sharesWithMeta ? (
        <section className="detail-block">
          <h3>Facebook and Instagram adverts</h3>
          <p>
            This page does not use advertising cookies. If you tick the box on the enquiry form, {info.businessName} tells
            Meta that someone got in touch. Meta is sent a scrambled copy of your email, phone number, name and postcode,
            plus the advert click if you arrived from an advert, and your device’s internet address. Meta uses this to
            measure the advert and to show it to similar people. If you leave the box unticked, nothing is sent to Meta.
          </p>
          <p>You can change your mind later by contacting {who}. They will stop sending anything further about you.</p>
        </section>
      ) : (
        <section className="detail-block">
          <h3>Adverts</h3>
          <p>This page does not share your details with advertising companies.</p>
        </section>
      )}
      <p className="muted">
        <a href="/enquire">Back to the enquiry form</a>
      </p>
    </Shell>
  )
}
