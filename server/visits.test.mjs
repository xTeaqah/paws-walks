import assert from 'node:assert/strict'
import { test } from 'node:test'
import { switchVisits, visitsToSwitch } from '../src/lib/visits.ts'

const today = '2027-01-05'
const walk = (id, clientId, date, extra) => ({ id, clientId, date, status: 'scheduled', price: 20, ...extra })
const data = {
  walks: [
    walk('past', 'c1', '2027-01-04'),
    walk('done', 'c1', today, { status: 'completed' }),
    walk('started', 'c1', today, { startedAt: 'x' }),
    walk('today', 'c1', today),
    walk('later', 'c1', '2027-02-01'),
    walk('other', 'c2', today),
  ],
  recurring: [{ id: 'r1', clientId: 'c1' }, { id: 'r2', clientId: 'c2' }],
}
const dropIns = (list) => list.filter((item) => item.visitType === 'dropin').map((item) => item.id)

test('switching a client changes only their upcoming visits and regular slots', () => {
  assert.equal(visitsToSwitch(data, 'c1', 'dropin', today).length, 2)
  const next = switchVisits(data, 'c1', 'dropin', today)
  assert.deepEqual(dropIns(next.walks), ['today', 'later'])
  assert.deepEqual(dropIns(next.recurring), ['r1'])
  assert.ok(next.walks.every((item) => item.price === 20))
})

test('switching back returns them to walks', () => {
  const back = switchVisits(switchVisits(data, 'c1', 'dropin', today), 'c1', undefined, today)
  assert.deepEqual(JSON.parse(JSON.stringify(back)), data)
})
