import { createServer } from 'node:http'
import { randomInt, randomUUID } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createExtras } from './extras.mjs'
import { createMeta } from './meta.mjs'
import { createStore } from './store.mjs'

const root = join(fileURLToPath(new URL('.', import.meta.url)), '..')
const dataDir =
  process.env.DATA_DIR ||
  process.env.RAILWAY_VOLUME_MOUNT_PATH ||
  join(root, 'server-data')
const distDir = join(root, 'dist')
const apiOnly = process.env.PAWS_API_ONLY === '1'
const port = Number(process.env.PORT || (apiOnly ? 8787 : 4173))
const MAX_BODY = 8_000_000

const PAIRING_MINUTES = 10
const PAIRING_ATTEMPTS = 5

const store = await createStore(dataDir)

// One short-lived code at a time, used to link a second device to the same records.
let pairing = null

function send(res, status, body, headers = {}) {
  const payload = typeof body === 'string' ? body : JSON.stringify(body)
  res.writeHead(status, {
    'Content-Type': typeof body === 'string' ? 'text/plain; charset=utf-8' : 'application/json',
    'Cache-Control': 'no-store',
    ...headers,
  })
  res.end(payload)
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = []
    let size = 0
    req.on('data', (chunk) => {
      size += chunk.length
      if (size > MAX_BODY) {
        reject(new Error('Payload too large'))
        req.destroy()
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => {
      if (!chunks.length) {
        resolve({})
        return
      }
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')))
      } catch {
        reject(new Error('Invalid JSON'))
      }
    })
    req.on('error', reject)
  })
}

async function walkerAuthorized(req) {
  const config = await store.loadConfig()
  const header = req.headers.authorization || ''
  const key = header.startsWith('Bearer ') ? header.slice(7) : ''
  return Boolean(config.walkerKey) && key === config.walkerKey
}

const extras = await createExtras({ store, authorized: walkerAuthorized, send, readBody })
const meta = createMeta({ store, authorized: walkerAuthorized, send, readBody, notify: extras.notify })

function publicInvite(invite) {
  return {
    token: invite.token,
    status: invite.status,
    title: invite.title,
    body: invite.body,
    templateVersion: invite.templateVersion,
    clauses: invite.clauses,
    businessName: invite.businessName,
    clientName: invite.clientName,
  }
}

// Saves run one at a time, so the check for a newer copy cannot be overtaken by another save.
let lastSave = Promise.resolve()

/** Refuses to replace a copy the device has not seen yet, and hands that copy back to be combined. */
function saveInTurn(data, lastSeen) {
  const run = lastSave.then(async () => {
    if (lastSeen) {
      const current = await store.loadState()
      if (current.data && current.updatedAt !== lastSeen) return { newer: current }
    }
    return { saved: await store.saveState(data) }
  })
  lastSave = run.catch(() => {})
  return run
}

function isAppData(value) {
  return Boolean(
    value &&
      Array.isArray(value.clients) &&
      Array.isArray(value.walks) &&
      value.settings &&
      typeof value.settings === 'object',
  )
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webmanifest': 'application/manifest+json',
  '.ico': 'image/x-icon',
}

function serveStatic(req, res) {
  const url = new URL(req.url || '/', 'http://localhost')
  let filePath = normalize(join(distDir, url.pathname === '/' ? 'index.html' : url.pathname))
  if (!filePath.startsWith(distDir)) {
    send(res, 403, 'Forbidden')
    return
  }
  if (!existsSync(filePath) || !extname(filePath)) {
    filePath = join(distDir, 'index.html')
  }
  if (!existsSync(filePath)) {
    send(res, 404, 'Not found')
    return
  }
  const type = MIME[extname(filePath)] || 'application/octet-stream'
  res.writeHead(200, { 'Content-Type': type })
  res.end(readFileSync(filePath))
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url || '/', 'http://localhost')

  try {
    if (await meta.handle(req, res, url)) return
    if (await extras.handle(req, res, url)) return

    if (req.method === 'POST' && url.pathname === '/api/setup') {
      const body = await readBody(req)
      const key = String(body.key || '').trim()
      if (key.length < 8) {
        send(res, 400, { error: 'A sync key is required.' })
        return
      }
      const config = await store.loadConfig()
      if (!config.walkerKey) {
        await store.saveConfig({ walkerKey: key })
        send(res, 200, { ok: true })
        return
      }
      if (config.walkerKey !== key) {
        send(res, 403, { error: 'This app is already linked to another sync key.' })
        return
      }
      send(res, 200, { ok: true })
      return
    }

    if (req.method === 'POST' && url.pathname === '/api/pair') {
      if (!(await walkerAuthorized(req))) {
        send(res, 401, { error: 'Unauthorized' })
        return
      }
      pairing = {
        code: String(randomInt(0, 1_000_000)).padStart(6, '0'),
        expiresAt: Date.now() + PAIRING_MINUTES * 60_000,
        attemptsLeft: PAIRING_ATTEMPTS,
      }
      send(res, 200, { code: pairing.code, minutes: PAIRING_MINUTES })
      return
    }

    if (req.method === 'POST' && url.pathname === '/api/pair/claim') {
      const body = await readBody(req)
      if (pairing && (pairing.expiresAt < Date.now() || pairing.attemptsLeft <= 0)) pairing = null
      if (!pairing || String(body.code || '') !== pairing.code) {
        if (pairing) pairing.attemptsLeft -= 1
        send(res, 403, { error: 'That code is wrong or has expired. Get a new one and try again.' })
        return
      }
      pairing = null
      const config = await store.loadConfig()
      send(res, 200, { key: config.walkerKey })
      return
    }

    if (req.method === 'GET' && url.pathname === '/api/state') {
      if (!(await walkerAuthorized(req))) {
        send(res, 401, { error: 'Unauthorized' })
        return
      }
      send(res, 200, await store.loadState())
      return
    }

    if (req.method === 'PUT' && url.pathname === '/api/state') {
      if (!(await walkerAuthorized(req))) {
        send(res, 401, { error: 'Unauthorized' })
        return
      }
      const body = await readBody(req)
      if (!isAppData(body)) {
        send(res, 400, { error: 'App data is missing clients, walks, or settings.' })
        return
      }
      const { saved, newer } = await saveInTurn(body, req.headers['x-last-seen'])
      if (newer) send(res, 409, { error: 'Another device has saved since.', ...newer })
      else send(res, 200, saved)
      return
    }

    if (req.method === 'POST' && url.pathname === '/api/invites') {
      if (!(await walkerAuthorized(req))) {
        send(res, 401, { error: 'Unauthorized' })
        return
      }
      const body = await readBody(req)
      if (!body.clientId || !body.title || !body.body || !Array.isArray(body.clauses)) {
        send(res, 400, { error: 'Invite is missing agreement details.' })
        return
      }
      const db = await store.loadInvites()
      db.invites = db.invites.map((invite) =>
        invite.clientId === body.clientId && invite.status === 'pending'
          ? { ...invite, status: 'cancelled' }
          : invite,
      )
      const invite = {
        token: randomUUID(),
        clientId: body.clientId,
        status: 'pending',
        createdAt: new Date().toISOString(),
        title: body.title,
        body: body.body,
        templateVersion: Number(body.templateVersion) || 1,
        clauses: body.clauses,
        businessName: body.businessName || '',
        clientName: body.clientName || '',
        clientEmail: body.clientEmail || '',
        clientPhone: body.clientPhone || '',
      }
      db.invites.push(invite)
      await store.saveInvites(db)
      send(res, 200, { token: invite.token, createdAt: invite.createdAt })
      return
    }

    if (req.method === 'GET' && url.pathname === '/api/signed') {
      if (!(await walkerAuthorized(req))) {
        send(res, 401, { error: 'Unauthorized' })
        return
      }
      const db = await store.loadInvites()
      send(
        res,
        200,
        db.invites
          .filter((invite) => invite.status === 'signed' && invite.signed)
          .map((invite) => invite.signed),
      )
      return
    }

    const publicMatch = url.pathname.match(/^\/api\/invites\/([^/]+)$/)
    if (publicMatch && req.method === 'GET') {
      const db = await store.loadInvites()
      const invite = db.invites.find((item) => item.token === publicMatch[1])
      if (!invite || invite.status === 'cancelled') {
        send(res, 404, { error: 'This signing link is no longer valid.' })
        return
      }
      send(res, 200, publicInvite(invite))
      return
    }

    const signMatch = url.pathname.match(/^\/api\/invites\/([^/]+)\/sign$/)
    if (signMatch && req.method === 'POST') {
      const body = await readBody(req)
      const db = await store.loadInvites()
      const invite = db.invites.find((item) => item.token === signMatch[1])
      if (!invite || invite.status === 'cancelled') {
        send(res, 404, { error: 'This signing link is no longer valid.' })
        return
      }
      if (invite.status === 'signed') {
        send(res, 409, { error: 'This agreement has already been signed.' })
        return
      }
      const signerName = String(body.signerName || '').trim()
      const signatureDataUrl = String(body.signatureDataUrl || '')
      const ticks = body.ticks && typeof body.ticks === 'object' ? body.ticks : {}
      const requiredOk = invite.clauses
        .filter((clause) => clause.required)
        .every((clause) => ticks[clause.id])
      if (!requiredOk || signerName.length < 2 || !signatureDataUrl.startsWith('data:image')) {
        send(res, 400, { error: 'Please tick the required boxes, type your name, and sign.' })
        return
      }
      const signed = {
        id: `ag_${invite.token.slice(0, 8)}`,
        clientId: invite.clientId,
        templateVersion: invite.templateVersion,
        title: invite.title,
        body: invite.body,
        clauses: invite.clauses.map((clause) => ({
          ...clause,
          ticked: Boolean(ticks[clause.id]),
        })),
        signerName,
        signatureDataUrl,
        signedAt: new Date().toISOString(),
        clientName: invite.clientName,
        clientEmail: invite.clientEmail,
        clientPhone: invite.clientPhone,
      }
      invite.status = 'signed'
      invite.signed = signed
      await store.saveInvites(db)
      void extras.notify('Agreement signed', `${signerName} has signed their agreement.`).catch(() => {})
      send(res, 200, { ok: true, signedAt: signed.signedAt })
      return
    }

    if (url.pathname.startsWith('/api/')) {
      send(res, 404, { error: 'Not found' })
      return
    }

    if (!apiOnly) {
      serveStatic(req, res)
      return
    }

    send(res, 404, { error: 'Not found' })
  } catch (error) {
    send(res, 400, { error: error instanceof Error ? error.message : 'Request failed' })
  }
})

server.listen(port, '0.0.0.0', () => {
  console.log(`Wags & Walks server listening on http://0.0.0.0:${port}`)
})
