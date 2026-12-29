import assert from 'node:assert/strict'
import { test } from 'node:test'
import { holidayEffect, holidayFor, withoutHolidayWalks } from '../src/lib/holidays.ts'

const mine = { id: 'h1', from: '2027-01-04', to: '2027-01-10', note: '' }
const theirs = { id: 'h2', clientId: 'c1', from: '2027-01-04', to: '2027-01-10', note: '' }
const walk = (id, clientId, date, extra) => ({ id, clientId, date, status: 'scheduled', recurringId: 'r1', ...extra })

test('first and last day count, and a customer holiday covers only them', () => {
  assert.ok(holidayFor([mine], 'c2', '2027-01-04'))
  assert.ok(holidayFor([mine], 'c2', '2027-01-10'))
  assert.equal(holidayFor([mine], 'c2', '2027-01-11'), undefined)
  assert.ok(holidayFor([theirs], 'c1', '2027-01-05'))
  assert.equal(holidayFor([theirs], 'c2', '2027-01-05'), undefined)
})

test('only regular walks that have not happened come off', () => {
  const walks = [
    walk('regular', 'c1', '2027-01-05'),
    walk('other', 'c2', '2027-01-05'),
    walk('done', 'c1', '2027-01-05', { status: 'completed' }),
    walk('started', 'c1', '2027-01-05', { startedAt: 'x' }),
    walk('one-off', 'c1', '2027-01-05', { recurringId: undefined }),
    walk('later', 'c1', '2027-01-12'),
  ]
  const ids = (holiday) => withoutHolidayWalks(walks, [holiday]).map((item) => item.id)
  assert.deepEqual(ids(mine), ['done', 'started', 'one-off', 'later'])
  assert.deepEqual(ids(theirs), ['other', 'done', 'started', 'one-off', 'later'])
  assert.equal(withoutHolidayWalks(walks, []), walks)
})

test('the preview counts every regular slot, however far ahead', () => {
  const data = {
    recurring: [{ id: 'r1', clientId: 'c1', weekday: 1 }, { id: 'r2', clientId: 'c2', weekday: 0 }],
    walks: [walk('one-off', 'c1', '2027-01-05', { recurringId: undefined })],
  }
  assert.equal(holidayEffect(data, mine).regular, 2)
  assert.equal(holidayEffect(data, theirs).regular, 1)
  assert.equal(holidayEffect(data, { ...mine, to: '2027-01-31' }).regular, 8)
  assert.deepEqual(holidayEffect(data, mine).oneOffs.map((item) => item.id), ['one-off'])
  assert.equal(holidayEffect(data, { ...mine, from: '' }).regular, 0)
})
