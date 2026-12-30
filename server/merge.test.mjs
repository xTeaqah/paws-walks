import assert from 'node:assert/strict'
import { test } from 'node:test'
import { indexRecords, mergeRecords } from '../src/lib/merge.ts'

const start = () => ({
  clients: [{ id: 'c1', name: 'Maya', phone: '1' }, { id: 'c2', name: 'Owen', phone: '2' }],
  walks: [
    { id: 'w1', clientId: 'c1', date: '2026-12-30', status: 'scheduled', notes: '' },
    { id: 'w2', clientId: 'c2', date: '2026-12-30', status: 'scheduled', notes: '', recurringId: 'r1' },
  ],
  recurring: [{ id: 'r1', clientId: 'c2' }],
  expenses: [{ id: 'e1', amount: 5 }],
  agreements: [], invites: [], invoices: [], mileage: [], incidents: [], holidays: [], tips: [],
  settings: { walkerName: '', defaultRate: 20 },
  agreementTemplate: { version: 1, title: 'A', body: '', clauses: [] },
})

function devices(changeMine, changeTheirs) {
  const base = indexRecords(start())
  const mine = start()
  const theirs = start()
  changeMine(mine)
  changeTheirs(theirs)
  return mergeRecords(base, mine, theirs)
}
const ids = (list) => list.map((item) => item.id).sort()

test('new records from both devices are kept', () => {
  const merged = devices(
    (d) => d.clients.push({ id: 'c3', name: 'Phone' }),
    (d) => d.clients.push({ id: 'c4', name: 'Computer' }),
  )
  assert.deepEqual(ids(merged.clients), ['c1', 'c2', 'c3', 'c4'])
})

test('edits to different records and settings are both kept', () => {
  const merged = devices(
    (d) => { d.walks[0].status = 'completed'; d.settings.walkerName = 'Jo' },
    (d) => { d.clients[1].phone = '99'; d.settings.defaultRate = 25 },
  )
  assert.equal(merged.walks[0].status, 'completed')
  assert.equal(merged.clients[1].phone, '99')
  assert.deepEqual(merged.settings, { walkerName: 'Jo', defaultRate: 25 })
})

test('the saving device wins when both changed one record', () => {
  const merged = devices((d) => { d.clients[0].phone = 'mine' }, (d) => { d.clients[0].phone = 'theirs' })
  assert.equal(merged.clients[0].phone, 'mine')
})

test('deletions carry over from either side, but not over a later edit', () => {
  assert.deepEqual(devices((d) => { d.expenses = [] }, () => {}).expenses, [])
  assert.deepEqual(devices(() => {}, (d) => { d.expenses = [] }).expenses, [])
  assert.equal(devices((d) => { d.expenses = [] }, (d) => { d.expenses[0].amount = 9 }).expenses[0].amount, 9)
})

test('deleting a client or regular walk leaves nothing behind', () => {
  const merged = devices(
    (d) => { d.walks[1].notes = 'edited here'; d.walks.push({ id: 'w3', clientId: 'c2', status: 'scheduled', recurringId: 'r1' }) },
    (d) => { d.clients.pop(); d.walks.pop(); d.recurring = [] },
  )
  assert.deepEqual(ids(merged.walks), ['w1'])
  const noRegular = devices(
    (d) => d.walks.push({ id: 'w3', clientId: 'c2', status: 'scheduled', recurringId: 'r1' }),
    (d) => { d.walks.pop(); d.recurring = [] },
  )
  assert.deepEqual(ids(noRegular.walks), ['w1'])
})

test('tips added on both devices are kept', () => {
  const merged = devices((d) => d.tips.push({ id: 't1', amount: 5 }), (d) => d.tips.push({ id: 't2', amount: 2, clientId: 'c1' }))
  assert.deepEqual(ids(merged.tips), ['t1', 't2'])
})

test('key order does not count as a change', () => {
  const merged = devices(() => {}, (d) => { d.clients[0] = { phone: '1', name: 'New name', id: 'c1' } })
  assert.equal(merged.clients[0].name, 'New name')
  const reordered = start()
  reordered.clients[0] = { phone: '1', name: 'Maya', id: 'c1' }
  assert.deepEqual(indexRecords(reordered), indexRecords(start()))
})

test('visits for someone who is not a client survive from both devices', () => {
  const visit = (id) => ({ id, clientId: '', guest: { name: id }, status: 'scheduled' })
  const merged = devices((d) => d.walks.push(visit('g1')), (d) => d.walks.push(visit('g2')))
  assert.deepEqual(ids(merged.walks), ['g1', 'g2', 'w1', 'w2'])
})
