// Run with: pnpm test
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { createServer } from 'node:http'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import { normalPhone, normalPostcode, userDataFor } from './meta.mjs'

const KEY = 'test-sync-key-0001'
const PORT = 4901
const GRAPH_PORT = 4902
const base = `http://127.0.0.1:${PORT}`
const dir = mkdtempSync(join(tmpdir(), 'wags-meta-'))
delete process.env.DATABASE_URL
process.env.DATA_DIR = dir
process.env.PORT = String(PORT)
process.env.META_GRAPH_URL = `http://127.0.0.1:${GRAPH_PORT}`

const ADS_TOKEN = 'ads-token-aaaaaaaaaaaaaaaa'
const PIXEL_TOKEN = 'pixel-token-bbbbbbbbbbbbbb'
const sha = (value) => createHash('sha256').update(value).digest('hex')

const seen = []

function graph(req, res) {
  const url = new URL(req.url, 'http://graph.test')
  const token = String(req.headers.authorization || '').replace(/^Bearer /, '')
  const chunks = []
  req.on('data', (chunk) => chunks.push(chunk))
  req.on('end', () => {
    const body = chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : null
    seen.push({ method: req.method, path: url.pathname, token, query: url.searchParams, body })
    const reply = (status, payload) => {
      res.writeHead(status, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify(payload))
    }
    if (token !== ADS_TOKEN && token !== PIXEL_TOKEN) {
      reply(401, { error: { code: 190, message: 'bad token' } })
      return
    }
    if (url.pathname === '/act_555555/insights' && token === ADS_TOKEN) {
      if (url.searchParams.get('level') === 'campaign') {
        reply(200, {
          data: [{ campaign_name: 'Spring walks', spend: '12.50', inline_link_clicks: '4', actions: [{ action_type: 'lead', value: '1' }] }],
        })
        return
      }
      reply(200, {
        data: [
          {
            date_start: '2026-12-28',
            spend: '10.00',
            impressions: '200',
            inline_link_clicks: '3',
            clicks: '9',
            actions: [
              { action_type: 'lead', value: '1' },
              { action_type: 'offsite_conversion.fb_pixel_lead', value: '1' },
            ],
          },
          { date_start: '2026-12-29', spend: '2.50', impressions: '40', inline_link_clicks: '1', actions: [] },
        ],
      })
      return
    }
    if (url.pathname === '/act_555555' && token === ADS_TOKEN) {
      reply(200, { name: 'Wags ads', currency: 'GBP', account_status: 1 })
      return
    }
    if (url.pathname === '/777777/events' && token === PIXEL_TOKEN && req.method === 'POST') {
      if (!body?.data?.length) {
        reply(400, { error: { code: 100, message: 'Invalid parameter' } })
        return
      }
      reply(200, { events_received: body.data.length })
      return
    }
    reply(400, { error: { code: 100, message: 'Unsupported post request' } })
  })
}

async function call(method, path, body, { key } = {}) {
  const response = await fetch(base + path, {
    method,
    headers: {
      'x-forwarded-host': 'wags.test',
      'x-forwarded-proto': 'https',
      'user-agent': 'Test Browser',
      ...(key ? { Authorization: `Bearer ${key}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  })
  return { status: response.status, body: await response.json() }
}

before(async () => {
  createServer(graph).listen(GRAPH_PORT, '127.0.0.1')
  await import('./index.mjs')
  for (let i = 0; i < 50; i += 1) {
    if (await fetch(`${base}/api/none`).catch(() => null)) break
    await new Promise((resolve) => setTimeout(resolve, 50))
  }
  assert.equal((await call('POST', '/api/setup', { key: KEY })).status, 200)
  assert.equal(
    (
      await call(
        'PUT',
        '/api/state',
        {
          clients: [],
          walks: [],
          settings: { businessName: 'Wags & Walks', walkerName: 'Alex', currency: 'GBP', contactPhone: '07700900123', contactEmail: 'alex@example.com' },
        },
        { key: KEY },
      )
    ).status,
    200,
  )
})

after(() => {
  rmSync(dir, { recursive: true, force: true })
  setTimeout(() => process.exit(), 50)
})

test('phone numbers and postcodes are shaped the way Meta asks', () => {
  assert.equal(normalPhone('07700 900123'), '447700900123')
  assert.equal(normalPhone('+44 7700 900123'), '447700900123')
  assert.equal(normalPostcode('M1 1AE'), 'm11ae')
  assert.equal(normalPostcode('Manchester'), '')
  const hashed = userDataFor(
    { name: 'Maya Chen', email: ' Maya@Example.com ', phone: '07700900123', area: 'M1 1AE', fbclid: 'AbCdEfGh', clickedAt: 1000 },
    { ip: '203.0.113.4', userAgent: 'Test Browser' },
  )
  assert.deepEqual(hashed.em, [sha('maya@example.com')])
  assert.deepEqual(hashed.ph, [sha('447700900123')])
  assert.deepEqual(hashed.fn, [sha('maya')])
  assert.deepEqual(hashed.ln, [sha('chen')])
  assert.deepEqual(hashed.zp, [sha('m11ae')])
  assert.equal(hashed.fbc, 'fb.1.1000.AbCdEfGh')
  assert.equal(hashed.client_ip_address, '203.0.113.4')
})

test('Meta routes need the key, and tokens never come back', async () => {
  assert.equal((await call('GET', '/api/meta')).status, 401)
  assert.equal((await call('GET', '/api/enquiries')).status, 401)
  assert.equal((await call('POST', '/api/meta/ads', { accountId: '555555', token: 'wrong-token-cccccccccccc' }, { key: KEY })).status, 400)
  const ads = await call('POST', '/api/meta/ads', { accountId: 'act_555555', token: ADS_TOKEN }, { key: KEY })
  assert.equal(ads.status, 200, JSON.stringify(ads.body))
  assert.equal(ads.body.ads.name, 'Wags ads')
  assert.equal(ads.body.ads.currency, 'GBP')
  assert.equal(JSON.stringify(ads.body).includes(ADS_TOKEN), false)
  const pixel = await call('POST', '/api/meta/pixel', { pixelId: '777777', token: PIXEL_TOKEN }, { key: KEY })
  assert.equal(pixel.status, 200, JSON.stringify(pixel.body))
  assert.equal(JSON.stringify(pixel.body).includes(PIXEL_TOKEN), false)
  const status = await call('GET', '/api/meta', null, { key: KEY })
  assert.equal(JSON.stringify(status.body).includes('token'), false)
  const saved = readFileSync(join(dir, 'meta.json'), 'utf8')
  assert.match(saved, new RegExp(ADS_TOKEN))
})

test('ad results are added up without counting a lead twice', async () => {
  const report = await call('GET', '/api/meta/insights?from=2026-12-28&to=2026-12-29', null, { key: KEY })
  assert.equal(report.status, 200, JSON.stringify(report.body))
  assert.equal(report.body.days.length, 2)
  assert.equal(report.body.days[0].spend, 10)
  assert.equal(report.body.days[0].clicks, 3)
  assert.equal(report.body.days[0].leads, 1)
  assert.equal(report.body.campaigns[0].name, 'Spring walks')
  assert.equal(report.body.enquiries, 0)
  const insightCalls = seen.filter((item) => item.path === '/act_555555/insights').length
  await call('GET', '/api/meta/insights?from=2026-12-28&to=2026-12-29', null, { key: KEY })
  assert.equal(seen.filter((item) => item.path === '/act_555555/insights').length, insightCalls)
})

test('an enquiry is kept, and Meta only hears about it when the person agreed', async () => {
  const open = await call('GET', '/api/public/enquiry')
  assert.equal(open.body.businessName, 'Wags & Walks')
  assert.equal(open.body.askShare, true)
  assert.equal(JSON.stringify(open.body).includes(PIXEL_TOKEN), false)

  assert.equal((await call('POST', '/api/public/enquiry', { name: 'A', phone: '07700900111' })).status, 400)
  const quiet = await call('POST', '/api/public/enquiry', {
    name: 'Quiet Person',
    phone: '07700900111',
    dogs: 'Nell',
    area: 'Leeds',
    message: 'Two walks a week',
    share: false,
    fbclid: 'ShouldNotBeSent1',
    clickedAt: Date.now(),
  })
  assert.equal(quiet.status, 200)
  await new Promise((resolve) => setTimeout(resolve, 80))
  assert.equal(seen.some((item) => item.path === '/777777/events' && item.body?.data?.[0]?.event_name === 'Lead'), false)

  const agreed = await call('POST', '/api/public/enquiry', {
    name: 'Maya Chen',
    email: 'maya@example.com',
    phone: '07700900123',
    area: 'M1 1AE',
    share: true,
    fbclid: 'AbCdEfGhIj',
    clickedAt: Date.now(),
    company: '',
  })
  assert.equal(agreed.status, 200)
  for (let i = 0; i < 20; i += 1) {
    if (seen.some((item) => item.body?.data?.[0]?.event_name === 'Lead')) break
    await new Promise((resolve) => setTimeout(resolve, 50))
  }
  const lead = seen.find((item) => item.body?.data?.[0]?.event_name === 'Lead')
  assert.ok(lead, 'Meta was not told about the enquiry')
  assert.equal(lead.token, PIXEL_TOKEN)
  const event = lead.body.data[0]
  assert.equal(event.action_source, 'website')
  assert.equal(event.event_source_url, 'https://wags.test/enquire')
  assert.equal(event.user_data.em[0], sha('maya@example.com'))
  assert.match(event.user_data.fbc, /^fb\.1\.\d+\.AbCdEfGhIj$/)
  assert.equal(event.user_data.client_user_agent, 'Test Browser')
  assert.equal(JSON.stringify(event).includes('maya@example.com'), false)

  const listed = await call('GET', '/api/enquiries', null, { key: KEY })
  assert.equal(listed.body.length, 2)
  assert.equal(listed.body[0].name, 'Maya Chen')
  assert.equal(JSON.stringify(listed.body).includes('AbCdEfGhIj'), false)
  assert.equal((await call('POST', `/api/enquiries/${listed.body[0].id}`, { status: 'done' }, { key: KEY })).status, 200)
  assert.equal((await call('GET', '/api/enquiries', null, { key: KEY })).body.length, 1)

  const bot = await call('POST', '/api/public/enquiry', { name: 'Bot', phone: '07700900999', company: 'spam' })
  assert.equal(bot.status, 200)
  assert.equal((await call('GET', '/api/enquiries', null, { key: KEY })).body.length, 1)
})

test('the privacy page names who to contact', async () => {
  const page = await call('GET', '/api/public/privacy')
  assert.equal(page.body.contactEmail, 'alex@example.com')
  assert.equal(page.body.sharesWithMeta, true)
})

test('disconnecting forgets the token', async () => {
  assert.equal((await call('DELETE', '/api/meta/pixel', null, { key: KEY })).body.pixel, null)
  assert.equal((await call('GET', '/api/public/enquiry')).body.askShare, false)
  assert.equal((await call('DELETE', '/api/meta/ads', null, { key: KEY })).body.ads, null)
  assert.equal((await call('GET', '/api/meta/insights?from=2026-12-28&to=2026-12-29', null, { key: KEY })).status, 404)
})
