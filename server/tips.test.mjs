import assert from 'node:assert/strict'
import { test } from 'node:test'
import { splitPayment, takePayment, undoPayment, visitTip } from '../src/lib/tips.ts'

const data = {
  walks: [
    { id: 'w1', clientId: 'c1', date: '2027-01-05', price: 15, payment: 'unpaid', status: 'completed' },
    { id: 'w2', clientId: '', guest: { name: 'Sam' }, date: '2027-01-05', price: 15, payment: 'unpaid', status: 'completed' },
  ],
  tips: [{ id: 'other', amount: 3 }],
}

test('anything above the price is a tip', () => {
  const next = takePayment(data, 'w1', 20)
  assert.deepEqual(visitTip(next, 'w1'), { id: 'tip_w1', date: '2027-01-05', amount: 5, walkId: 'w1', clientId: 'c1', note: '' })
  assert.equal(next.walks[0].price, 15)
  assert.equal(next.walks[0].payment, 'paid')
  assert.equal(next.walks[1], data.walks[1])
  assert.deepEqual(splitPayment(12.1, 12.4), { price: 12.1, tip: 0.3 })
})

test('the exact price leaves no tip, and less lowers the price', () => {
  assert.deepEqual(takePayment(data, 'w1', 15).tips, data.tips)
  const less = takePayment(data, 'w1', 10)
  assert.equal(less.walks[0].price, 10)
  assert.deepEqual(less.tips, data.tips)
})

test('paying again replaces the tip, and undoing removes only that tip', () => {
  const twice = takePayment(takePayment(data, 'w2', 20), 'w2', 18)
  assert.equal(twice.tips.length, 2)
  assert.equal(visitTip(twice, 'w2').amount, 3)
  assert.equal('clientId' in visitTip(twice, 'w2'), false)
  assert.deepEqual(undoPayment(twice, 'w2'), data)
})

test('nothing happens without an amount', () => {
  assert.equal(takePayment(data, 'w1', 0), data)
  assert.equal(takePayment(data, 'w1', NaN), data)
})
