import { useState } from 'react'
import { formatMoney } from '../lib/money'
import { splitPayment } from '../lib/tips'
import { visitWord } from '../lib/visits'
import { useStore } from '../state/store'
import type { Walk } from '../types'

export function PaymentForm({ walk, onPaid }: { walk: Walk; onPaid?: () => void }) {
  const { data, takePayment } = useStore()
  const [entered, setEntered] = useState(String(walk.price))
  const received = Number(entered)
  const { price, tip } = splitPayment(walk.price, received)
  const money = (amount: number) => formatMoney(amount, data.settings.currency)
  const invoice = data.invoices.find((item) => item.walkIds.includes(walk.id))

  return (
    <form
      className="form"
      onSubmit={(event) => {
        event.preventDefault()
        if (!(received > 0)) return
        takePayment(walk.id, received)
        onPaid?.()
      }}
    >
      <label>
        How much did they give you?
        <input
          type="number"
          inputMode="decimal"
          min="0.01"
          step="0.01"
          value={entered}
          onChange={(event) => setEntered(event.target.value)}
          required
        />
      </label>
      {tip > 0 ? (
        <p className="note">
          {money(price)} for the {visitWord(walk)} and a {money(tip)} tip.
        </p>
      ) : received > 0 && received < walk.price ? (
        <p className="note">
          The price of this {visitWord(walk)} changes from {money(walk.price)} to {money(price)}, so nothing is left to
          pay.{invoice ? ` Invoice ${invoice.number} does not change.` : ''}
        </p>
      ) : null}
      <button type="submit" className="primary-btn">
        Mark paid
      </button>
    </form>
  )
}
