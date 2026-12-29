import { createServer } from 'node:http'
import { randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(fileURLToPath(new URL('.', import.meta.url)), '..')
const dataDir =
  process.env.DATA_DIR ||
  process.env.RAILWAY_VOLUME_MOUNT_PATH ||
  join(root, 'server-data')
const dbPath = join(dataDir, 'invites.json')
const configPath = join(dataDir, 'config.json')
const distDir = join(root, 'dist')
const apiOnly = process.env.PAWS_API_ONLY === '1'
const port = Number(process.env.PORT || (apiOnly ? 8787 : 4173))
const MAX_BODY = 2_000_000

mkdirSync(dataDir, { recursive: true })

function readJson(path, fallback) {
  try {
    return JSON.parse(readFileSync(path, 'utf8'))
  } catch {
    return fallback
  }
}

function writeJson(path, value) {
  writeFileSync(path, JSON.stringify(value, null, 2))
}

function loadDb() {
  return readJson(dbPath, { invites: [] })
}

function saveDb(db) {
  writeJson(dbPath, db)
}

function loadConfig() {
  return readJson(configPath, { walkerKey: '' })
}

function saveConfig(config) {
  writeJson(configPath, config)
}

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

function walkerAuthorized(req) {
  const config = loadConfig()
  const header = req.headers.authorization || ''
  const key = header.startsWith('Bearer ') ? header.slice(7) : ''
  return Boolean(config.walkerKey) && key === config.walkerKey
}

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
    if (req.method === 'POST' && url.pathname === '/api/setup') {
      const body = await readBody(req)
      const key = String(body.key || '').trim()
      if (key.length < 8) {
        send(res, 400, { error: 'A sync key is required.' })
        return
      }
      const config = loadConfig()
      if (!config.walkerKey) {
        saveConfig({ walkerKey: key })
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

    if (req.method === 'POST' && url.pathname === '/api/invites') {
      if (!walkerAuthorized(req)) {
        send(res, 401, { error: 'Unauthorized' })
        return
      }
      const body = await readBody(req)
      if (!body.clientId || !body.title || !body.body || !Array.isArray(body.clauses)) {
        send(res, 400, { error: 'Invite is missing agreement details.' })
        return
      }
      const db = loadDb()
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
      saveDb(db)
      send(res, 200, { token: invite.token, createdAt: invite.createdAt })
      return
    }

    if (req.method === 'GET' && url.pathname === '/api/signed') {
      if (!walkerAuthorized(req)) {
        send(res, 401, { error: 'Unauthorized' })
        return
      }
      const db = loadDb()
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
      const db = loadDb()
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
      const db = loadDb()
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
      saveDb(db)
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
  console.log(`Paws Walks server listening on http://0.0.0.0:${port}`)
})
