import assert from 'node:assert/strict'
import { test } from 'node:test'
import { isOwed, splitDogNames, switchVisits, visitsToSwitch, whoFor } from '../src/lib/visits.ts'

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

test('switching a client leaves their meet and greet alone', () => {
  const withMeet = { ...data, walks: [walk('meet', 'c1', today, { visitType: 'meet' })] }
  assert.equal(visitsToSwitch(withMeet, 'c1', 'dropin', today).length, 0)
  assert.equal(switchVisits(withMeet, 'c1', 'dropin', today).walks[0].visitType, 'meet')
})

test('a visit can be for someone who is not a client', () => {
  const clients = [{ id: 'c1', name: 'Olive', dogs: [] }]
  const guest = { name: 'Sam', dogs: '', phone: '1', address: '2 Road' }
  assert.equal(whoFor({ clients }, walk('a', 'c1', today)).name, 'Olive')
  assert.equal(whoFor({ clients }, walk('b', '', today)), undefined)
  assert.deepEqual(whoFor({ clients }, walk('c', '', today, { guest })), { name: 'Sam', phone: '1', address: '2 Road', dogs: [{ name: 'New dog' }] })
  assert.deepEqual(splitDogNames('Rex, Sandy and Max & Bo'), ['Rex', 'Sandy', 'Max', 'Bo'])
  assert.deepEqual(splitDogNames(''), [])
})

test('a free visit is never owed', () => {
  const done = { status: 'completed', payment: 'unpaid' }
  assert.equal(isOwed(walk('a', 'c1', today, done)), true)
  assert.equal(isOwed(walk('b', 'c1', today, { ...done, price: 0 })), false)
})
