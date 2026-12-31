import { createHash, randomUUID } from 'node:crypto'

const GRAPH = 'https://graph.facebook.com/v27.0'
const MAX_ENQUIRIES = 500
const PER_VISITOR = 5
const VISITOR_WINDOW_MS = 60 * 60_000
const PER_DAY = 40
const INSIGHTS_FRESH_MS = 10 * 60_000
const RETRY_MS = 15 * 60_000
const MAX_EVENT_AGE_MS = 6 * 86_400_000

const LEAD_ACTIONS = new Set(['lead', 'onsite_conversion.lead_grouped', 'offsite_conversion.fb_pixel_lead'])

export class MetaError extends Error {
  constructor(status, message) {
    super(message)
    this.status = status
  }
}

const text = (value, max) => String(value ?? '').trim().slice(0, max)
const sha = (value) => createHash('sha256').update(value).digest('hex')

/** UK numbers are stored the way people type them. Meta wants the country code and no leading zero. */
export function normalPhone(phone) {
  let digits = String(phone ?? '').replace(/\D/g, '')
  if (digits.startsWith('00')) digits = digits.slice(2)
  if (digits.startsWith('0')) digits = `44${digits.slice(1)}`
  return digits.length >= 10 && digits.length <= 15 ? digits : ''
}

/** Meta's UK example is the postcode in lowercase with the space taken out. */
export function normalPostcode(value) {
  const compact = String(value ?? '').toLowerCase().replace(/[^a-z0-9]/g, '')
  return /^[a-z]{1,2}\d[a-z\d]?\d[a-z]{2}$/.test(compact) ? compact : ''
}

function normalName(value) {
  return String(value ?? '')
    .normalize('NFKD')
    .replace(/[^\p{L}\s'-]/gu, '')
    .trim()
    .toLowerCase()
}

export function userDataFor(enquiry, { ip, userAgent }) {
  const data = {}
  const email = text(enquiry.email, 120).toLowerCase()
  if (email.includes('@')) data.em = [sha(email)]
  const phone = normalPhone(enquiry.phone)
  if (phone) data.ph = [sha(phone)]
  const parts = normalName(enquiry.name).split(/\s+/).filter(Boolean)
  if (parts[0]) data.fn = [sha(parts[0].replace(/['-]/g, ''))]
  if (parts.length > 1) data.ln = [sha(parts[parts.length - 1].replace(/['-]/g, ''))]
  const postcode = normalPostcode(enquiry.area)
  if (postcode) data.zp = [sha(postcode)]
  data.country = [sha('gb')]
  if (ip) data.client_ip_address = ip
  if (userAgent) data.client_user_agent = userAgent
  if (enquiry.fbclid) data.fbc = `fb.1.${enquiry.clickedAt}.${enquiry.fbclid}`
  return data
}

function leadsIn(actions) {
  if (!Array.isArray(actions)) return 0
  const found = actions.filter((item) => LEAD_ACTIONS.has(item.action_type))
  // "lead" already includes the others, so adding them would count the same enquiry twice.
  const rolled = found.find((item) => item.action_type === 'lead')
  const chosen = rolled ? [rolled] : found
  return chosen.reduce((sum, item) => sum + (Number(item.value) || 0), 0)
}

const number = (value) => {
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : 0
}

export function createMeta({ store, authorized, send, readBody, notify, graphBase = process.env.META_GRAPH_URL || GRAPH }) {
  const visitors = new Map()
  let dayCount = { date: '', count: 0 }
  const insightsCache = new Map()

  const readConfig = () => store.read('meta', {})

  async function graph(path, token, { method = 'GET', body } = {}) {
    const url = new URL(`${graphBase}${path}`)
    let response
    try {
      response = await fetch(url, {
        method,
        headers: { Authorization: `Bearer ${token}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
        body: body ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(15_000),
      })
    } catch {
      throw new MetaError(502, 'Meta could not be reached. Please try again.')
    }
    const payload = await response.json().catch(() => ({}))
    if (!response.ok || payload.error) {
      const code = payload.error?.code
      const message =
        code === 190
          ? 'Meta did not accept that token. Make a new one and try again.'
          : code === 10 || code === 200 || code === 294
            ? 'That token is not allowed to see this. Check it was made for this ad account or pixel.'
            : 'Meta refused that. Check the ID and the token, then try again.'
      throw new MetaError(400, message)
    }
    return payload
  }

  function publicStatus(config) {
    return {
      ads: config.ads
        ? {
            accountId: config.ads.accountId,
            name: config.ads.name,
            currency: config.ads.currency,
            addSpend: Boolean(config.ads.addSpend),
          }
        : null,
      pixel: config.pixel ? { pixelId: config.pixel.pixelId } : null,
    }
  }

  async function connectAds(body) {
    const accountId = text(body.accountId, 30).replace(/^act_/, '')
    const token = text(body.token, 500)
    if (!/^\d{5,20}$/.test(accountId)) throw new MetaError(400, 'The ad account ID is the number shown in Ads Manager.')
    if (token.length < 20) throw new MetaError(400, 'Please paste the whole token.')
    const account = await graph(`/act_${accountId}?fields=name,currency,account_status`, token)
    const config = await readConfig()
    const next = {
      ...config,
      ads: {
        accountId,
        token,
        name: text(account.name, 80) || `Ad account ${accountId}`,
        currency: text(account.currency, 8) || 'GBP',
        addSpend: Boolean(config.ads?.addSpend),
      },
    }
    await store.write('meta', next)
    insightsCache.clear()
    return publicStatus(next)
  }

  async function checkPixel(pixelId, token) {
    let response
    try {
      response = await fetch(`${graphBase}/${pixelId}/events`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ data: [] }),
        signal: AbortSignal.timeout(15_000),
      })
    } catch {
      throw new MetaError(502, 'Meta could not be reached. Please try again.')
    }
    const payload = await response.json().catch(() => ({}))
    if (payload.error?.code === 190) throw new MetaError(400, 'Meta did not accept that token. Make a new one and try again.')
    if (payload.error?.code === 100 && /pixel|does not exist|unsupported/i.test(payload.error?.message || '')) {
      throw new MetaError(400, 'Meta did not recognise that pixel ID.')
    }
    if (response.status === 401 || response.status === 403) {
      throw new MetaError(400, 'Meta did not accept that token. Make a new one and try again.')
    }
  }

  async function connectPixel(body) {
    const pixelId = text(body.pixelId, 30)
    const token = text(body.token, 500)
    if (!/^\d{5,20}$/.test(pixelId)) throw new MetaError(400, 'The pixel ID is the number shown in Events Manager.')
    if (token.length < 20) throw new MetaError(400, 'Please paste the whole token.')
    // An empty send is refused by Meta, but a bad token is refused first. Nothing is recorded either way.
    await checkPixel(pixelId, token)
    const config = await readConfig()
    const next = { ...config, pixel: { pixelId, token } }
    await store.write('meta', next)
    return publicStatus(next)
  }

  async function insights(from, to) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to) || from > to) {
      throw new MetaError(400, 'Please choose a start and an end date.')
    }
    const span = (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000
    if (span > 400) throw new MetaError(400, 'Please choose a shorter period.')
    const config = await readConfig()
    if (!config.ads) throw new MetaError(404, 'Meta ads are not connected.')
    const key = `${from}:${to}`
    const cached = insightsCache.get(key)
    if (cached && cached.until > Date.now()) return { ...cached.value, enquiries: await enquiryCount(from, to) }

    const fields = 'spend,impressions,inline_link_clicks,clicks,actions,account_currency,date_start'
    const range = encodeURIComponent(JSON.stringify({ since: from, until: to }))
    const daily = []
    let next = `/act_${config.ads.accountId}/insights?fields=${fields}&time_range=${range}&time_increment=1&limit=100`
    for (let page = 0; next && page < 8; page += 1) {
      const payload = await graph(next, config.ads.token)
      for (const row of payload.data ?? []) {
        daily.push({
          date: row.date_start,
          spend: number(row.spend),
          impressions: number(row.impressions),
          clicks: number(row.inline_link_clicks ?? row.clicks),
          leads: leadsIn(row.actions),
        })
      }
      const after = payload.paging?.cursors?.after
      next = payload.paging?.next && after
        ? `/act_${config.ads.accountId}/insights?fields=${fields}&time_range=${range}&time_increment=1&limit=100&after=${encodeURIComponent(after)}`
        : ''
    }

    const campaigns = []
    const campaignFields = 'campaign_name,spend,inline_link_clicks,actions'
    let campaignNext = `/act_${config.ads.accountId}/insights?fields=${campaignFields}&time_range=${range}&level=campaign&limit=50`
    for (let page = 0; campaignNext && page < 4; page += 1) {
      const payload = await graph(campaignNext, config.ads.token)
      for (const row of payload.data ?? []) {
        campaigns.push({
          name: text(row.campaign_name, 80) || 'Campaign',
          spend: number(row.spend),
          clicks: number(row.inline_link_clicks),
          leads: leadsIn(row.actions),
        })
      }
      const after = payload.paging?.cursors?.after
      campaignNext = payload.paging?.next && after
        ? `/act_${config.ads.accountId}/insights?fields=${campaignFields}&time_range=${range}&level=campaign&limit=50&after=${encodeURIComponent(after)}`
        : ''
    }
    campaigns.sort((a, b) => b.spend - a.spend)

    const value = {
      currency: config.ads.currency,
      days: daily.sort((a, b) => a.date.localeCompare(b.date)),
      campaigns: campaigns.slice(0, 8),
    }
    insightsCache.set(key, { until: Date.now() + INSIGHTS_FRESH_MS, value })
    if (insightsCache.size > 30) insightsCache.delete(insightsCache.keys().next().value)
    return { ...value, enquiries: await enquiryCount(from, to) }
  }

  async function enquiryCount(from, to) {
    const { data } = await store.loadState()
    const zone = data?.settings?.timezone || 'Europe/London'
    const { items } = await store.read('enquiries', { items: [] })
    return items.filter((item) => {
      const day = new Date(item.createdAt).toLocaleDateString('en-CA', { timeZone: zone })
      return day >= from && day <= to
    }).length
  }

  function pageUrl(req) {
    const host = String(req.headers['x-forwarded-host'] || req.headers.host || '')
    const proto = String(req.headers['x-forwarded-proto'] || 'https').split(',')[0]
    return `${proto}://${host}/enquire`
  }

  function visitorKey(req) {
    const forwarded = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim()
    return forwarded || req.socket.remoteAddress || 'unknown'
  }

  function allowEnquiry(req) {
    const now = Date.now()
    const key = visitorKey(req)
    const recent = (visitors.get(key) ?? []).filter((at) => at > now - VISITOR_WINDOW_MS)
    if (recent.length >= PER_VISITOR) return false
    const today = new Date().toISOString().slice(0, 10)
    if (dayCount.date !== today) dayCount = { date: today, count: 0 }
    if (dayCount.count >= PER_DAY) return false
    recent.push(now)
    visitors.set(key, recent)
    dayCount.count += 1
    if (visitors.size > 2000) visitors.clear()
    return true
  }

  async function sendLead(enquiry) {
    const config = await readConfig()
    if (!config.pixel || !enquiry.share) return
    const event = {
      event_name: 'Lead',
      event_time: Math.floor(Date.parse(enquiry.createdAt) / 1000),
      event_id: enquiry.id,
      action_source: 'website',
      event_source_url: enquiry.page,
      user_data: userDataFor(enquiry, { ip: enquiry.ip, userAgent: enquiry.userAgent }),
    }
    await graph(`/${config.pixel.pixelId}/events`, config.pixel.token, {
      method: 'POST',
      body: { data: [event] },
    })
  }

  async function markSent(id, sent) {
    await store.update('enquiries', { items: [] }, (current) => ({
      items: current.items.map((item) =>
        item.id === id
          ? sent
            ? { ...item, sent: true, ip: undefined, userAgent: undefined, fbclid: undefined, page: undefined }
            : { ...item, sent: false }
          : item,
      ),
    }))
  }

  async function deliver(enquiry) {
    try {
      await sendLead(enquiry)
      await markSent(enquiry.id, true)
    } catch (error) {
      console.error('Meta lead failed', error.message)
      await markSent(enquiry.id, false)
    }
  }

  async function retryLeads() {
    const config = await readConfig()
    if (!config.pixel) return
    const { items } = await store.read('enquiries', { items: [] })
    const due = items.filter(
      (item) => item.share && item.sent === false && Date.now() - Date.parse(item.createdAt) < MAX_EVENT_AGE_MS,
    )
    for (const item of due) await deliver(item)
  }

  setInterval(() => {
    retryLeads().catch((error) => console.error('Meta retry failed', error.message))
  }, RETRY_MS).unref()

  async function addEnquiry(req, body) {
    // A filled hidden field means a bot. Say thank you and keep nothing.
    if (text(body.company, 80)) return { ok: true }
    if (!allowEnquiry(req)) throw new MetaError(429, 'Too many enquiries just now. Please try again later, or call.')
    const name = text(body.name, 80)
    const phone = text(body.phone, 30)
    const email = text(body.email, 120)
    if (name.length < 2) throw new MetaError(400, 'Please type your name.')
    if (!phone && !email) throw new MetaError(400, 'Please leave a phone number or an email address.')
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new MetaError(400, 'That email address does not look right.')
    const config = await readConfig()
    const share = Boolean(config.pixel) && body.share === true
    const fbclid = share ? text(body.fbclid, 500) : ''
    const clickedAt = Number(body.clickedAt)
    const clickFresh = Number.isFinite(clickedAt) && clickedAt > Date.now() - 8 * 86_400_000
    const page = pageUrl(req)
    const enquiry = {
      id: randomUUID(),
      name,
      phone,
      email,
      dogs: text(body.dogs, 80),
      area: text(body.area, 80),
      message: text(body.message, 1000),
      status: 'new',
      createdAt: new Date().toISOString(),
      share,
      sent: share ? false : undefined,
      ...(share && /^[\w-]{8,500}$/.test(fbclid) && clickFresh
        ? {
            fbclid,
            clickedAt: Math.min(clickedAt, Date.now()),
            ip: visitorKey(req),
            userAgent: text(req.headers['user-agent'], 300),
            page,
          }
        : share
          ? { ip: visitorKey(req), userAgent: text(req.headers['user-agent'], 300), page }
          : {}),
    }
    await store.update('enquiries', { items: [] }, (current) => ({
      items: [...current.items, enquiry].slice(-MAX_ENQUIRIES),
    }))
    const dogs = enquiry.dogs ? ` about ${enquiry.dogs}` : ''
    void notify(`New enquiry from ${enquiry.name}`, `${enquiry.name} got in touch${dogs}.`, '/').catch(() => {})
    if (share) void deliver(enquiry)
    return { ok: true }
  }

  async function enquiryPage() {
    const { data } = await store.loadState()
    const config = await readConfig()
    return {
      businessName: data?.settings?.businessName || 'Wags & Walks',
      walkerName: data?.settings?.walkerName || '',
      contactPhone: data?.settings?.contactPhone || '',
      contactEmail: data?.settings?.contactEmail || '',
      askShare: Boolean(config.pixel),
    }
  }

  async function privacyPage() {
    const page = await enquiryPage()
    return { ...page, sharesWithMeta: page.askShare }
  }

  function enquiryView(item) {
    return {
      id: item.id,
      name: item.name,
      phone: item.phone,
      email: item.email,
      dogs: item.dogs,
      area: item.area,
      message: item.message,
      status: item.status,
      createdAt: item.createdAt,
    }
  }

  async function route(req, url) {
    const name = `${req.method} ${url.pathname}`

    if (name === 'GET /api/public/enquiry') return enquiryPage()
    if (name === 'GET /api/public/privacy') return privacyPage()
    if (name === 'POST /api/public/enquiry') return addEnquiry(req, await readBody(req))

    const needsKey = url.pathname === '/api/meta' || url.pathname.startsWith('/api/meta/') || url.pathname === '/api/enquiries' || url.pathname.startsWith('/api/enquiries/')
    if (!needsKey) return undefined
    if (!(await authorized(req))) throw new MetaError(401, 'Unauthorized')

    if (name === 'GET /api/meta') return publicStatus(await readConfig())
    if (name === 'POST /api/meta/ads') return connectAds(await readBody(req))
    if (name === 'POST /api/meta/pixel') return connectPixel(await readBody(req))
    if (name === 'POST /api/meta/ads/spend') {
      const { addSpend } = await readBody(req)
      const config = await readConfig()
      if (!config.ads) throw new MetaError(404, 'Meta ads are not connected.')
      const next = { ...config, ads: { ...config.ads, addSpend: addSpend === true } }
      await store.write('meta', next)
      return publicStatus(next)
    }
    if (name === 'DELETE /api/meta/ads') {
      const config = await readConfig()
      const next = { ...config }
      delete next.ads
      await store.write('meta', next)
      insightsCache.clear()
      return publicStatus(next)
    }
    if (name === 'DELETE /api/meta/pixel') {
      const config = await readConfig()
      const next = { ...config }
      delete next.pixel
      await store.write('meta', next)
      return publicStatus(next)
    }
    if (name === 'GET /api/meta/insights') {
      return insights(url.searchParams.get('from') || '', url.searchParams.get('to') || '')
    }
    if (name === 'GET /api/enquiries') {
      const { items } = await store.read('enquiries', { items: [] })
      return items.filter((item) => item.status === 'new').map(enquiryView).reverse()
    }
    const done = url.pathname.match(/^\/api\/enquiries\/([\w-]+)$/)
    if (done && req.method === 'POST') {
      const { status } = await readBody(req)
      if (status !== 'done') throw new MetaError(400, 'Unknown reply.')
      await store.update('enquiries', { items: [] }, (current) => ({
        items: current.items.map((item) => (item.id === done[1] ? { ...item, status: 'done' } : item)),
      }))
      return { ok: true }
    }
    return undefined
  }

  async function handle(req, res, url) {
    if (!url.pathname.startsWith('/api/public/enquiry') && !url.pathname.startsWith('/api/public/privacy') && !url.pathname.startsWith('/api/meta') && !url.pathname.startsWith('/api/enquiries')) {
      return false
    }
    try {
      const result = await route(req, url)
      if (result === undefined) {
        send(res, 404, { error: 'Not found' })
        return true
      }
      send(res, 200, result)
    } catch (error) {
      if (!(error instanceof MetaError)) throw error
      send(res, error.status, { error: error.message })
    }
    return true
  }

  return { handle, retryLeads }
}
