import assert from 'node:assert/strict'
import { test } from 'node:test'
import { adAdvice } from '../src/lib/adAdvice.ts'
import { AD_NOTE, adExpenses, adTotals } from '../src/lib/ads.ts'

const days = [
  { date: '2026-12-28', spend: 10, impressions: 200, clicks: 3, leads: 1 },
  { date: '2026-12-29', spend: 2.5, impressions: 40, clicks: 1, leads: 0 },
  { date: '2026-12-30', spend: 0, impressions: 0, clicks: 0, leads: 0 },
]

test('ad totals follow the period and the weekday filter', () => {
  assert.deepEqual(adTotals(days, '2026-12-28', '2026-12-30'), { spend: 12.5, impressions: 240, clicks: 4, leads: 1 })
  // 28 December 2026 is a Monday.
  assert.equal(adTotals(days, '2026-12-28', '2026-12-30', [1]).spend, 10)
})

test('ad spend becomes one expense a day and does not overwrite a hand edit', () => {
  const first = adExpenses(days, [])
  assert.deepEqual(first.map((item) => item.id), ['ad-2026-12-28', 'ad-2026-12-29'])
  assert.equal(adExpenses(days, first).length, 0)
  const edited = [{ ...first[0], amount: 9, note: 'Boosted a post' }]
  const later = adExpenses([{ ...days[0], spend: 11 }, days[1]], edited)
  assert.deepEqual(later.map((item) => item.id), ['ad-2026-12-29'])
  assert.equal(later[0].note, AD_NOTE)
})

test('suggestions follow the ad figures', () => {
  const quiet = adAdvice({
    adsConnected: true,
    pixelConnected: true,
    hasContact: true,
    spend: 20,
    clicks: 0,
    leads: 0,
    enquiries: 0,
    walkPrice: 22,
    campaigns: [],
  })
  assert.match(quiet.join(' '), /nobody tapped/)
  const costly = adAdvice({
    adsConnected: true,
    pixelConnected: true,
    hasContact: true,
    spend: 80,
    clicks: 10,
    leads: 1,
    enquiries: 1,
    walkPrice: 22,
    campaigns: [],
  })
  assert.match(costly.join(' '), /more than two walks/)
})
