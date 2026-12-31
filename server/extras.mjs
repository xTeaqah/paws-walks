import { randomBytes, randomUUID, scrypt, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'
import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
} from '@simplewebauthn/server'
import * as webpush from 'web-push'

const CHALLENGE_MS = 5 * 60_000
const MAX_PENDING_REQUESTS = 10
const DAY_MS = 86_400_000
const PASSWORD_MIN = 8
const PASSWORD_TRIES = 10
const PASSWORD_WINDOW_MS = 15 * 60_000

const hashPassword = promisify(scrypt)

class HttpError extends Error {
  constructor(status, message) {
    super(message)
    this.status = status
  }
}

const text = (value, max) => String(value ?? '').trim().slice(0, max)

function localNow(timeZone) {
  let zone = 'Europe/London'
  try {
    new Intl.DateTimeFormat('en-GB', { timeZone })
    if (timeZone) zone = timeZone
  } catch {
    // An unknown zone falls back to the UK.
  }
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-GB', {
      timeZone: zone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    })
      .formatToParts(new Date())
      .map((part) => [part.type, part.value]),
  )
  return {
    date: `${parts.year}-${parts.month}-${parts.day}`,
    minutes: Number(parts.hour) * 60 + Number(parts.minute),
  }
}

const toMinutes = (time) => {
  const [hours, minutes] = String(time).split(':').map(Number)
  return hours * 60 + minutes
}

const dogNames = (client) =>
  (client?.dogs ?? []).map((dog) => dog.name).filter(Boolean).join(' & ') || 'your dog'

const VISIT_WORDS = { dropin: 'drop-in', meet: 'meet and greet' }
const REMINDER_PREFIX = { dropin: 'Drop-in: ', meet: 'Meet and greet: ' }
const visitWord = (visit) => VISIT_WORDS[visit?.visitType] ?? 'walk'

/** Who a visit is for: a saved client, or the details typed in for someone new. */
const whoFor = (data, walk) =>
  walk.guest
    ? { ...walk.guest, dogs: [{ name: walk.guest.dogs }] }
    : data.clients.find((item) => item.id === walk.clientId)

export async function createExtras({ store, authorized, send, readBody, sendPush = webpush.sendNotification }) {
  const challenges = new Map()

  let vapid = await store.read('vapid', null)
  if (!vapid) {
    vapid = webpush.generateVAPIDKeys()
    await store.write('vapid', vapid)
  }
  webpush.setVapidDetails('https://github.com/xTeaqah/paws-walks', vapid.publicKey, vapid.privateKey)

  async function notify(title, body, url = '/') {
    const { items } = await store.read('push', { items: [] })
    const gone = []
    await Promise.all(
      items.map(async (subscription) => {
        try {
          await sendPush(subscription, JSON.stringify({ title, body, url }), {
            TTL: 3600,
            timeout: 10_000,
          })
        } catch (error) {
          if (error.statusCode === 404 || error.statusCode === 410) gone.push(subscription.endpoint)
          else console.error('Push failed', error.statusCode ?? error.message)
        }
      }),
    )
    if (gone.length) {
      await store.update('push', { items: [] }, (current) => ({
        items: current.items.filter((item) => !gone.includes(item.endpoint)),
      }))
    }
    return items.length - gone.length
  }

  async function checkReminders() {
    const { items } = await store.read('push', { items: [] })
    if (!items.length) return
    const { data } = await store.loadState()
    if (!data) return
    const now = localNow(data.settings.timezone)
    const lead = Number(data.settings.reminderMinutes ?? 30)
    const sent = await store.read('reminders', {})
    const due = []

    if (lead > 0) {
      for (const walk of data.walks) {
        if (walk.status !== 'scheduled' || walk.date !== now.date) continue
        const wait = toMinutes(walk.startTime) - now.minutes
        const id = `walk:${walk.id}:${walk.startTime}`
        if (wait <= 0 || wait > lead || sent[id]) continue
        const client = whoFor(data, walk)
        const title = walk.guest && !walk.guest.dogs ? client.name : dogNames(client)
        due.push([id, `${REMINDER_PREFIX[walk.visitType] ?? ''}${title} in ${wait} min`, `${walk.startTime} · ${client?.address || client?.name || ''}`])
      }
    }

    const overdue = (data.invoices ?? []).filter((item) => item.status === 'sent' && item.dueDate < now.date)
    const overdueId = `overdue:${now.date}`
    if (overdue.length && now.minutes >= 540 && !sent[overdueId]) {
      due.push([
        overdueId,
        overdue.length === 1 ? '1 invoice is overdue' : `${overdue.length} invoices are overdue`,
        'Open Money to send a reminder.',
      ])
    }

    if (!due.length) return
    await store.update('reminders', {}, (current) => {
      const kept = Object.fromEntries(Object.entries(current).filter(([, at]) => at > Date.now() - 3 * DAY_MS))
      for (const [id] of due) kept[id] = Date.now()
      return kept
    })
    for (const [, title, body] of due) await notify(title, body)
  }

  setInterval(() => {
    checkReminders().catch((error) => console.error('Reminder check failed', error.message))
  }, 60_000).unref()

  // Passkeys

  function site(req) {
    const host = String(req.headers['x-forwarded-host'] || req.headers.host || '')
    const proto = String(req.headers['x-forwarded-proto'] || 'http').split(',')[0]
    return { rpID: host.split(':')[0], origin: `${proto}://${host}` }
  }

  function remember(challenge) {
    for (const [id, item] of challenges) if (item.expiresAt < Date.now()) challenges.delete(id)
    if (challenges.size > 500) challenges.clear()
    const id = randomUUID()
    challenges.set(id, { challenge, expiresAt: Date.now() + CHALLENGE_MS })
    return id
  }

  function recall(id) {
    const item = challenges.get(id)
    challenges.delete(id)
    if (!item || item.expiresAt < Date.now()) throw new HttpError(400, 'That took too long. Please try again.')
    return item.challenge
  }

  const passkeyRoutes = {
    'POST /api/passkey/register/options': async (req) => {
      const { rpID } = site(req)
      const { items } = await store.read('passkeys', { items: [] })
      const options = await generateRegistrationOptions({
        rpName: 'Wags & Walks',
        rpID,
        userName: 'Wags & Walks',
        userID: new TextEncoder().encode('wags-and-walks-owner'),
        excludeCredentials: items.map(({ id, transports }) => ({ id, transports })),
        authenticatorSelection: { residentKey: 'required', userVerification: 'required' },
      })
      return { challengeId: remember(options.challenge), options }
    },
    'POST /api/passkey/register/verify': async (req) => {
      const body = await readBody(req)
      const { rpID, origin } = site(req)
      const result = await verifyRegistrationResponse({
        response: body.response,
        expectedChallenge: recall(body.challengeId),
        expectedOrigin: origin,
        expectedRPID: rpID,
        requireUserVerification: true,
      })
      if (!result.verified) throw new HttpError(400, 'Face ID could not be set up.')
      const { credential } = result.registrationInfo
      await store.update('passkeys', { items: [] }, (current) => ({
        items: [
          ...current.items.filter((item) => item.id !== credential.id),
          {
            id: credential.id,
            publicKey: Buffer.from(credential.publicKey).toString('base64url'),
            counter: credential.counter,
            transports: credential.transports,
            createdAt: new Date().toISOString(),
          },
        ],
      }))
      return { ok: true }
    },
    'POST /api/passkey/login/options': async (req) => {
      const { items } = await store.read('passkeys', { items: [] })
      if (!items.length) throw new HttpError(404, 'Face ID has not been set up on a linked device yet.')
      const options = await generateAuthenticationOptions({ rpID: site(req).rpID, userVerification: 'required' })
      return { challengeId: remember(options.challenge), options }
    },
    'POST /api/passkey/login/verify': async (req) => {
      const body = await readBody(req)
      const { rpID, origin } = site(req)
      const expectedChallenge = recall(body.challengeId)
      const { items } = await store.read('passkeys', { items: [] })
      const saved = items.find((item) => item.id === body.response?.id)
      if (!saved) throw new HttpError(403, 'That passkey is not linked to this app.')
      const result = await verifyAuthenticationResponse({
        response: body.response,
        expectedChallenge,
        expectedOrigin: origin,
        expectedRPID: rpID,
        requireUserVerification: true,
        credential: {
          id: saved.id,
          publicKey: new Uint8Array(Buffer.from(saved.publicKey, 'base64url')),
          counter: saved.counter,
          transports: saved.transports,
        },
      })
      if (!result.verified) throw new HttpError(403, 'Face ID was not accepted.')
      await store.update('passkeys', { items: [] }, (current) => ({
        items: current.items.map((item) =>
          item.id === saved.id ? { ...item, counter: result.authenticationInfo.newCounter } : item,
        ),
      }))
      return { key: (await store.loadConfig()).walkerKey }
    },
  }

  const publicPasskey = new Set(['POST /api/passkey/login/options', 'POST /api/passkey/login/verify'])

  // Password. It is only stored hashed, and guesses are limited across all visitors together.

  let guesses = { count: 0, resetAt: 0 }

  const readPassword = async (req) => {
    const { password } = await readBody(req)
    if (typeof password !== 'string' || password.length > 200) throw new HttpError(400, 'Please type a password.')
    return password
  }

  const passwordRoutes = {
    'GET /api/password': async () => ({ set: Boolean(await store.read('password', null)) }),
    'POST /api/password/login': async (req) => {
      const password = await readPassword(req)
      const saved = await store.read('password', null)
      if (!saved) throw new HttpError(404, 'No password has been chosen yet.')
      if (guesses.resetAt < Date.now()) guesses = { count: 0, resetAt: Date.now() + PASSWORD_WINDOW_MS }
      if (guesses.count >= PASSWORD_TRIES) {
        throw new HttpError(429, 'Too many wrong passwords. Wait 15 minutes, or use another way in.')
      }
      // Counted before checking, so guesses sent at the same moment cannot slip past the limit.
      guesses.count += 1
      const hash = await hashPassword(password, Buffer.from(saved.salt, 'hex'), 64)
      if (!timingSafeEqual(hash, Buffer.from(saved.hash, 'hex'))) throw new HttpError(403, 'That password is not right.')
      guesses.count = 0
      return { key: (await store.loadConfig()).walkerKey }
    },
  }

  // Walker routes

  const walkerRoutes = {
    'POST /api/password': async (req) => {
      const password = await readPassword(req)
      if (password.length < PASSWORD_MIN) throw new HttpError(400, `Use at least ${PASSWORD_MIN} characters.`)
      const salt = randomBytes(16)
      const hash = await hashPassword(password, salt, 64)
      await store.write('password', { salt: salt.toString('hex'), hash: hash.toString('hex') })
      guesses = { count: 0, resetAt: 0 }
      return { ok: true }
    },
    'GET /api/push/key': async () => ({ key: vapid.publicKey }),
    'POST /api/push/subscribe': async (req) => {
      const { subscription } = await readBody(req)
      let endpoint
      try {
        endpoint = new URL(subscription.endpoint)
      } catch {
        throw new HttpError(400, 'Notifications could not be turned on.')
      }
      if (endpoint.protocol !== 'https:' || !subscription.keys?.p256dh || !subscription.keys?.auth) {
        throw new HttpError(400, 'Notifications could not be turned on.')
      }
      await store.update('push', { items: [] }, (current) => ({
        items: [
          ...current.items.filter((item) => item.endpoint !== subscription.endpoint),
          { endpoint: subscription.endpoint, keys: subscription.keys },
        ].slice(-10),
      }))
      return { ok: true }
    },
    'POST /api/push/unsubscribe': async (req) => {
      const { endpoint } = await readBody(req)
      await store.update('push', { items: [] }, (current) => ({
        items: current.items.filter((item) => item.endpoint !== endpoint),
      }))
      return { ok: true }
    },
    'POST /api/push/test': async () => ({
      sent: await notify('Notifications are on', 'You will hear about upcoming walks, requests and signatures.'),
    }),
    'POST /api/photos': async (req) => {
      const { dataUrl } = await readBody(req)
      const match = /^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/.exec(String(dataUrl || ''))
      if (!match) throw new HttpError(400, 'That photo could not be read.')
      const id = randomUUID()
      await store.savePhoto(id, Buffer.from(match[1], 'base64'))
      return { id }
    },
    'GET /api/requests': async () => (await store.read('requests', { items: [] })).items,
  }

  // Customer pages. Every view is built field by field so private notes never leave the server.

  function invoiceView(data, invoice) {
    const client = data.clients.find((item) => item.id === invoice.clientId)
    return {
      number: invoice.number,
      issuedDate: invoice.issuedDate,
      dueDate: invoice.dueDate,
      status: invoice.status,
      lines: invoice.lines,
      total: invoice.total,
      clientName: client?.name ?? invoice.clientName,
      businessName: data.settings.businessName,
      currency: data.settings.currency,
      paymentDetails: data.settings.paymentDetails ?? '',
      paymentLink: data.settings.paymentLink ?? '',
    }
  }

  function reportView(data, walk) {
    const client = whoFor(data, walk)
    return {
      businessName: data.settings.businessName,
      walkerName: data.settings.walkerName,
      dogs: dogNames(client),
      visitType: walk.visitType,
      date: walk.date,
      startTime: walk.startTime,
      durationMin: walk.durationMin,
      startedAt: walk.startedAt ?? null,
      finishedAt: walk.finishedAt ?? null,
      notes: walk.notes,
      report: walk.report ?? {},
      photoIds: walk.photoIds ?? [],
    }
  }

  const ownHolidays = (data) => (data.holidays ?? []).filter((item) => !item.clientId)

  async function publicPage(kind, token) {
    const { data } = await store.loadState()
    const missing = new HttpError(404, 'This link is no longer valid.')
    if (!data) throw missing
    if (kind === 'invoice') {
      const invoice = (data.invoices ?? []).find((item) => item.token === token)
      if (!invoice) throw missing
      return invoiceView(data, invoice)
    }
    if (kind === 'report') {
      const walk = data.walks.find((item) => item.reportToken === token)
      if (!walk) throw missing
      return reportView(data, walk)
    }
    const client = data.clients.find((item) => item.portalToken === token)
    if (!client) throw missing
    const today = localNow(data.settings.timezone).date
    const requests = (await store.read('requests', { items: [] })).items
    const byDate = (a, b) => `${a.date}${a.startTime}`.localeCompare(`${b.date}${b.startTime}`)
    const mine = data.walks.filter((walk) => walk.clientId === client.id)
    const done = mine.filter((walk) => walk.status === 'completed')
    const owedWalks = done.filter((walk) => walk.payment !== 'paid' && Number(walk.price) > 0)
    const out = mine.find((walk) => walk.startedAt && !walk.finishedAt && walk.status !== 'cancelled')
    return {
      businessName: data.settings.businessName,
      walkerName: data.settings.walkerName ?? '',
      currency: data.settings.currency,
      clientName: client.name,
      dogs: dogNames(client),
      dogCards: (client.dogs ?? []).map((dog) => ({
        name: text(dog.name, 40) || 'Dog',
        breed: text(dog.breed, 60),
        age: text(dog.age, 20),
      })),
      visitType: client.visitType,
      today,
      contactPhone: data.settings.contactPhone ?? '',
      contactEmail: data.settings.contactEmail ?? '',
      paymentDetails: data.settings.paymentDetails ?? '',
      paymentLink: String(data.settings.paymentLink ?? '').startsWith('https://') ? data.settings.paymentLink : '',
      owed: owedWalks.reduce((sum, walk) => sum + Number(walk.price), 0),
      walksDone: done.length,
      outNow: out
        ? { visitType: out.visitType, date: out.date, startTime: out.startTime, startedAt: out.startedAt }
        : null,
      away: ownHolidays(data)
        .filter((item) => item.to >= today)
        .map(({ from, to }) => ({ from, to }))
        .sort((a, b) => a.from.localeCompare(b.from)),
      walks: mine
        .filter((walk) => walk.status === 'scheduled' && walk.date >= today)
        .sort(byDate)
        .slice(0, 20)
        .map(({ id, visitType, date, startTime, durationMin }) => ({ id, visitType, date, startTime, durationMin })),
      history: done
        .sort(byDate)
        .reverse()
        .slice(0, 40)
        .map((walk) => ({
          id: walk.id,
          visitType: walk.visitType,
          date: walk.date,
          startTime: walk.startTime,
          durationMin: walk.durationMin,
          price: Number(walk.price) || 0,
          payment: walk.payment === 'paid' ? 'paid' : 'unpaid',
          notes: text(walk.notes, 1000),
          report: walk.report ?? {},
          photoIds: (walk.photoIds ?? []).filter((id) => /^[0-9a-f-]{36}$/.test(id)).slice(0, 8),
          startedAt: walk.startedAt ?? null,
          finishedAt: walk.finishedAt ?? null,
        })),
      reports: mine
        .filter((walk) => walk.reportToken)
        .sort(byDate)
        .reverse()
        .slice(0, 10)
        .map(({ date, reportToken }) => ({ date, token: reportToken })),
      invoices: (data.invoices ?? [])
        .filter((item) => item.clientId === client.id)
        .slice(-10)
        .reverse()
        .map(({ number, total, dueDate, status, token: invoiceToken }) => ({
          number,
          total,
          dueDate,
          status,
          token: invoiceToken,
        })),
      requests: requests
        .filter((item) => item.clientId === client.id && item.status === 'pending')
        .map(({ id, type, date, startTime, walkId }) => ({ id, type, date, startTime, walkId })),
    }
  }

  async function addRequest(token, body) {
    const { data } = await store.loadState()
    const client = data?.clients.find((item) => item.portalToken === token)
    if (!client) throw new HttpError(404, 'This link is no longer valid.')
    const today = localNow(data.settings.timezone).date
    const type = body.type
    let { date, startTime } = body
    let walkId
    let visit = client
    if (type === 'cancel' || type === 'move') {
      const walk = data.walks.find(
        (item) => item.id === body.walkId && item.clientId === client.id && item.status === 'scheduled',
      )
      if (!walk) throw new HttpError(404, 'That visit is no longer booked.')
      walkId = walk.id
      visit = walk
      if (type === 'cancel') ({ date, startTime } = walk)
    } else if (type !== 'book') {
      throw new HttpError(400, 'Unknown request.')
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(startTime) || date < today) {
      throw new HttpError(400, 'Please choose a date from today onwards and a time.')
    }
    if (type !== 'cancel' && ownHolidays(data).some((item) => item.from <= date && date <= item.to)) {
      throw new HttpError(409, 'We are away on that day. Please choose another date.')
    }
    const request = {
      id: randomUUID(),
      clientId: client.id,
      type,
      date,
      startTime,
      walkId,
      note: text(body.note, 500),
      status: 'pending',
      createdAt: new Date().toISOString(),
    }
    await store.update('requests', { items: [] }, (current) => {
      const waiting = current.items.filter((item) => item.clientId === client.id && item.status === 'pending')
      if (waiting.length >= MAX_PENDING_REQUESTS) {
        throw new HttpError(429, 'You already have several requests waiting for a reply.')
      }
      if (walkId && waiting.some((item) => item.walkId === walkId)) {
        throw new HttpError(409, 'You have already sent a request about this visit.')
      }
      return { items: [...current.items, request].slice(-300) }
    })
    const verb = {
      book: `would like a ${visitWord(visit)}`,
      move: `would like to move a ${visitWord(visit)} to`,
      cancel: `would like to cancel a ${visitWord(visit)}`,
    }[type]
    void notify(`Request from ${client.name}`, `${client.name} ${verb}: ${date} at ${startTime}`).catch(() => {})
    return { ok: true }
  }

  async function route(req, url) {
    const name = `${req.method} ${url.pathname}`

    if (passkeyRoutes[name]) {
      if (!publicPasskey.has(name) && !(await authorized(req))) throw new HttpError(401, 'Unauthorized')
      return passkeyRoutes[name](req)
    }
    if (passwordRoutes[name]) return passwordRoutes[name](req)
    if (walkerRoutes[name]) {
      if (!(await authorized(req))) throw new HttpError(401, 'Unauthorized')
      return walkerRoutes[name](req)
    }

    let match = url.pathname.match(/^\/api\/public\/(invoice|report|portal)\/([\w-]{20,})$/)
    if (match && req.method === 'GET') return publicPage(match[1], match[2])

    match = url.pathname.match(/^\/api\/public\/portal\/([\w-]{20,})\/request$/)
    if (match && req.method === 'POST') return addRequest(match[1], await readBody(req))

    match = url.pathname.match(/^\/api\/requests\/([\w-]+)$/)
    if (match && req.method === 'POST') {
      if (!(await authorized(req))) throw new HttpError(401, 'Unauthorized')
      const { status } = await readBody(req)
      if (status !== 'accepted' && status !== 'declined') throw new HttpError(400, 'Unknown reply.')
      await store.update('requests', { items: [] }, (current) => ({
        items: current.items.map((item) => (item.id === match[1] ? { ...item, status } : item)),
      }))
      return { ok: true }
    }
    return undefined
  }

  /** Returns true when the request was one of these routes. */
  async function handle(req, res, url) {
    const photo = url.pathname.match(/^\/api\/photos\/([0-9a-f-]{36})$/)
    if (photo && req.method === 'GET') {
      const image = await store.loadPhoto(photo[1])
      if (!image) {
        send(res, 404, { error: 'Photo not found' })
        return true
      }
      res.writeHead(200, {
        'Content-Type': 'image/jpeg',
        'Cache-Control': 'private, max-age=31536000, immutable',
        'X-Content-Type-Options': 'nosniff',
      })
      res.end(image)
      return true
    }
    try {
      if (photo && req.method === 'DELETE') {
        if (!(await authorized(req))) throw new HttpError(401, 'Unauthorized')
        await store.deletePhoto(photo[1])
        send(res, 200, { ok: true })
        return true
      }
      const result = await route(req, url)
      if (result === undefined) return false
      send(res, 200, result)
    } catch (error) {
      if (!(error instanceof HttpError)) throw error
      send(res, error.status, { error: error.message })
    }
    return true
  }

  return { handle, notify, checkReminders }
}
