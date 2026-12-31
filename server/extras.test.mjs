// Run with: pnpm test
import assert from 'node:assert/strict'
import { createHash, generateKeyPairSync, randomBytes, sign } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, before, test } from 'node:test'

const KEY = 'test-sync-key-0001'
const HOST = 'wags.test'
const PORT = 4899
const base = `http://127.0.0.1:${PORT}`
const dir = mkdtempSync(join(tmpdir(), 'wags-test-'))
delete process.env.DATABASE_URL
process.env.DATA_DIR = dir
process.env.PORT = String(PORT)

const today = new Date().toLocaleDateString('en-CA', { timeZone: 'UTC' })
const portal = 'portal-token-aaaaaaaaaaaa'
const state = {
  clients: [
    { id: 'c1', name: 'Maya', address: '1 Road', accessNotes: 'SECRET-CODE', phone: '0777', rate: 20, dogs: [{ name: 'Bean', breed: 'Cockapoo', age: '4', medical: 'SECRET-MED' }], portalToken: portal },
    { id: 'c2', name: 'Owen', address: '2 Road', accessNotes: 'OTHER-SECRET', rate: 20, dogs: [{ name: 'Pip' }] },
  ],
  walks: [
    { id: 'w1', clientId: 'c1', date: '2999-01-01', startTime: '09:00', durationMin: 30, status: 'scheduled', notes: 'PRIVATE' },
    { id: 'w2', clientId: 'c2', date: '2999-01-01', startTime: '09:00', durationMin: 30, status: 'scheduled', notes: '' },
    { id: 'w3', clientId: 'c1', date: '2020-01-01', startTime: '09:00', durationMin: 30, price: 20, payment: 'unpaid', status: 'completed', notes: 'Good girl', report: { wee: true }, photoIds: ['11111111-1111-4111-8111-111111111111'], reportToken: 'report-token-aaaaaaaaaaaa' },
  ],
  invoices: [{ id: 'i1', number: 'INV-001', token: 'invoice-token-aaaaaaaaaaa', clientId: 'c1', status: 'sent', dueDate: '2020-01-01', issuedDate: '2020-01-01', lines: [], total: 20 }],
  settings: { businessName: 'Wags & Walks', currency: 'GBP', timezone: 'UTC', reminderMinutes: 30 },
  holidays: [
    { id: 'h1', from: '2999-05-01', to: '2999-05-07', note: 'PRIVATE trip' },
    { id: 'h2', clientId: 'c2', from: '2999-06-01', to: '2999-06-02', note: 'PRIVATE' },
  ],
}

async function call(method, path, body, { key, headers } = {}) {
  const response = await fetch(base + path, {
    method,
    headers: { 'x-forwarded-host': HOST, 'x-forwarded-proto': 'https', ...(key ? { Authorization: `Bearer ${key}` } : {}), ...headers },
    body: body ? JSON.stringify(body) : undefined,
  })
  const type = response.headers.get('content-type') ?? ''
  return { status: response.status, body: type.includes('json') ? await response.json() : Buffer.from(await response.arrayBuffer()) }
}

before(async () => {
  await import('./index.mjs')
  for (let i = 0; i < 50; i += 1) {
    if (await fetch(`${base}/api/none`).catch(() => null)) break
    await new Promise((resolve) => setTimeout(resolve, 50))
  }
  assert.equal((await call('POST', '/api/setup', { key: KEY })).status, 200)
  assert.equal((await call('PUT', '/api/state', state, { key: KEY })).status, 200)
})

after(() => {
  rmSync(dir, { recursive: true, force: true })
  setTimeout(() => process.exit(), 50)
})

test('customer pages hold nothing private', async () => {
  for (const path of [`portal/${portal}`, 'report/report-token-aaaaaaaaaaaa', 'invoice/invoice-token-aaaaaaaaaaa']) {
    const page = await call('GET', `/api/public/${path}`)
    assert.equal(page.status, 200, path)
    assert.doesNotMatch(JSON.stringify(page.body), /SECRET|PRIVATE|1 Road|0777|Owen|Pip/, path)
  }
  assert.equal((await call('GET', '/api/public/portal/portal-token-wrong-aaaaaa')).status, 404)
  const page = await call('GET', `/api/public/portal/${portal}`)
  assert.equal(page.body.owed, 20)
  assert.equal(page.body.walksDone, 1)
  assert.equal(page.body.history[0].notes, 'Good girl')
  assert.deepEqual(page.body.history[0].photoIds, ['11111111-1111-4111-8111-111111111111'])
  assert.equal(page.body.dogCards[0].breed, 'Cockapoo')
  assert.equal(JSON.stringify(page.body.walks).includes('PRIVATE'), false)
})

test('walker routes need the key', async () => {
  for (const [method, path] of [['GET', '/api/requests'], ['POST', '/api/photos'], ['POST', '/api/push/test'], ['POST', '/api/passkey/register/options']]) {
    assert.equal((await call(method, path)).status, 401, path)
  }
})

test('requests can be made, answered and are limited to own walks', async () => {
  const url = `/api/public/portal/${portal}/request`
  assert.equal((await call('POST', url, { type: 'cancel', walkId: 'w2' })).status, 404)
  assert.equal((await call('POST', url, { type: 'book', date: '2020-01-01', startTime: '10:00' })).status, 400)
  assert.equal((await call('POST', url, { type: 'move', walkId: 'w1', date: '2999-02-02', startTime: '10:00' })).status, 200)
  assert.equal((await call('POST', url, { type: 'cancel', walkId: 'w1' })).status, 409)
  const listed = await call('GET', '/api/requests', null, { key: KEY })
  assert.equal(listed.body.length, 1)
  assert.equal((await call('POST', `/api/requests/${listed.body[0].id}`, { status: 'accepted' }, { key: KEY })).status, 200)
  assert.equal((await call('GET', '/api/requests', null, { key: KEY })).body[0].status, 'accepted')
  const many = await Promise.all(Array.from({ length: 14 }, () => call('POST', url, { type: 'book', date: '2999-03-03', startTime: '10:00' })))
  assert.equal(many.filter((item) => item.status === 200).length, 10)
})

test('customers see the walker is away and cannot book those days', async () => {
  const url = `/api/public/portal/${portal}`
  assert.deepEqual((await call('GET', url)).body.away, [{ from: '2999-05-01', to: '2999-05-07' }])
  assert.equal((await call('POST', `${url}/request`, { type: 'book', date: '2999-05-07', startTime: '10:00' })).status, 409)
})

test('photos upload, load and delete', async () => {
  const image = Buffer.from('fake jpeg bytes')
  const made = await call('POST', '/api/photos', { dataUrl: `data:image/jpeg;base64,${image.toString('base64')}` }, { key: KEY })
  assert.equal(made.status, 200)
  assert.deepEqual((await call('GET', `/api/photos/${made.body.id}`)).body, image)
  assert.equal((await call('DELETE', `/api/photos/${made.body.id}`)).status, 401)
  assert.equal((await call('DELETE', `/api/photos/${made.body.id}`, null, { key: KEY })).status, 200)
  assert.equal((await call('GET', `/api/photos/${made.body.id}`)).status, 404)
  assert.equal((await call('POST', '/api/photos', { dataUrl: 'data:text/html;base64,AAAA' }, { key: KEY })).status, 400)
})

test('a passkey signs in, and forged or replayed ones do not', async () => {
  const sha = (value) => createHash('sha256').update(value).digest()
  const { publicKey, privateKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' })
  const jwk = publicKey.export({ format: 'jwk' })
  const id = randomBytes(32)
  const bytes = (value) => Buffer.concat([Buffer.from([0x58, value.length]), value])
  const cose = Buffer.concat([
    Buffer.from([0xa5, 0x01, 0x02, 0x03, 0x26, 0x20, 0x01, 0x21]),
    bytes(Buffer.from(jwk.x, 'base64url')),
    Buffer.from([0x22]),
    bytes(Buffer.from(jwk.y, 'base64url')),
  ])
  const clientData = (type, challenge, origin = `https://${HOST}`) => Buffer.from(JSON.stringify({ type, challenge, origin, crossOrigin: false }))
  const credential = (response) => ({ id: id.toString('base64url'), rawId: id.toString('base64url'), type: 'public-key', clientExtensionResults: {}, response })

  assert.equal((await call('POST', '/api/passkey/login/options')).status, 404)
  const setup = (await call('POST', '/api/passkey/register/options', null, { key: KEY })).body
  assert.equal(setup.options.rp.id, HOST)
  const authData = Buffer.concat([sha(HOST), Buffer.from([0x45, 0, 0, 0, 0]), Buffer.alloc(16), Buffer.from([0, 32]), id, cose])
  const attestation = Buffer.concat([
    Buffer.from([0xa3, 0x63]), Buffer.from('fmt'), Buffer.from([0x64]), Buffer.from('none'),
    Buffer.from([0x67]), Buffer.from('attStmt'), Buffer.from([0xa0]),
    Buffer.from([0x68]), Buffer.from('authData'), bytes(authData),
  ])
  const registered = await call('POST', '/api/passkey/register/verify', {
    challengeId: setup.challengeId,
    response: credential({
      clientDataJSON: clientData('webauthn.create', setup.options.challenge).toString('base64url'),
      attestationObject: attestation.toString('base64url'),
      transports: ['internal'],
    }),
  }, { key: KEY })
  assert.equal(registered.status, 200, JSON.stringify(registered.body))

  const login = async ({ origin, signer = privateKey } = {}) => {
    const { challengeId, options } = (await call('POST', '/api/passkey/login/options')).body
    const data = clientData('webauthn.get', options.challenge, origin)
    const auth = Buffer.concat([sha(HOST), Buffer.from([0x05, 0, 0, 0, 0])])
    const body = {
      challengeId,
      response: credential({
        clientDataJSON: data.toString('base64url'),
        authenticatorData: auth.toString('base64url'),
        signature: sign('sha256', Buffer.concat([auth, sha(data)]), signer).toString('base64url'),
      }),
    }
    return { body, result: await call('POST', '/api/passkey/login/verify', body) }
  }
  const good = await login()
  assert.equal(good.result.status, 200, JSON.stringify(good.result.body))
  assert.equal(good.result.body.key, KEY)
  assert.notEqual((await call('POST', '/api/passkey/login/verify', good.body)).status, 200)
  assert.notEqual((await login({ origin: 'https://evil.test' })).result.status, 200)
  const other = generateKeyPairSync('ec', { namedCurve: 'P-256' }).privateKey
  const forged = await login({ signer: other })
  assert.notEqual(forged.result.status, 200)
  assert.equal(forged.result.body.key, undefined)
})

test('the password signs in, and guessing is limited', async () => {
  const login = (password) => call('POST', '/api/password/login', { password })
  assert.equal((await call('GET', '/api/password')).body.set, false)
  assert.equal((await login('anything')).status, 404)
  assert.equal((await call('POST', '/api/password', { password: 'walkies-2026' })).status, 401)
  assert.equal((await call('POST', '/api/password', { password: 'short' }, { key: KEY })).status, 400)
  assert.equal((await call('POST', '/api/password', { password: 'walkies-2026' }, { key: KEY })).status, 200)
  assert.deepEqual((await call('GET', '/api/password')).body, { set: true })
  const good = await login('walkies-2026')
  assert.equal(good.status, 200)
  assert.equal(good.body.key, KEY)
  const wrong = await Promise.all(Array.from({ length: 14 }, () => login('Walkies-2026')))
  assert.equal(wrong.filter((item) => item.status === 403).length, 10)
  assert.equal(wrong.filter((item) => item.status === 429).length, 4)
  assert.ok(wrong.every((item) => item.body.key === undefined))
  assert.equal((await login('walkies-2026')).status, 429)
  assert.equal((await call('POST', '/api/password', { password: 'new-walkies-2026' }, { key: KEY })).status, 200)
  assert.equal((await login('walkies-2026')).status, 403)
  assert.equal((await login('new-walkies-2026')).status, 200)
})

test('a save cannot replace changes the device has not seen', async () => {
  const save = (name, seen) => call('PUT', '/api/state', { ...state, settings: { ...state.settings, walkerName: name } }, { key: KEY, headers: seen ? { 'x-last-seen': seen } : {} })
  const seen = (await call('GET', '/api/state', null, { key: KEY })).body.updatedAt
  await new Promise((resolve) => setTimeout(resolve, 20))
  const both = await Promise.all([save('Phone', seen), save('Computer', seen)])
  assert.deepEqual(both.map((item) => item.status).sort(), [200, 409])
  const refused = both.find((item) => item.status === 409).body
  assert.ok(['Phone', 'Computer'].includes(refused.data.settings.walkerName))
  assert.equal((await save('Combined', refused.updatedAt)).status, 200)
})

test('reminders are sent once', async (t) => {
  const { createExtras } = await import('./extras.mjs')
  const soon = new Date(Date.now() + 10 * 60_000)
  const date = soon.toLocaleDateString('en-CA', { timeZone: 'UTC' })
  if (date !== today) return t.skip('too close to midnight')
  const startTime = soon.toISOString().slice(11, 16)
  const walk = { id: 'soon', clientId: 'c1', date, startTime, status: 'scheduled' }
  const guest = { name: 'Sam', dogs: '', phone: '', address: '2 Road' }
  const meet = { ...walk, id: 'meet', clientId: '', guest, visitType: 'meet' }
  const saved = new Map([['push', { items: [{ endpoint: 'https://push.test/1' }] }]])
  const read = async (key, fallback) => saved.get(key) ?? fallback
  const store = {
    read,
    write: async (key, value) => saved.set(key, value),
    update: async (key, fallback, change) => saved.set(key, await change(await read(key, fallback))),
    loadState: async () => ({ data: { ...state, walks: [walk, meet], invoices: [] } }),
  }
  const sent = []
  const sendPush = async (_, payload) => sent.push(JSON.parse(payload))
  const { checkReminders } = await createExtras({ store, sendPush })
  await checkReminders()
  await checkReminders()
  assert.equal(sent.length, 2)
  assert.match(sent[1].title, /^Meet and greet: Sam in (9|10) min$/)
  assert.match(sent[1].body, /2 Road$/)
  assert.match(sent[0].title, /^Bean in (9|10) min$/)
})
