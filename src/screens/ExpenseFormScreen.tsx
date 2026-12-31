import { useState } from 'react'
import { useStore } from '../state/store'
import { Sheet } from '../components/Sheet'
import type { Expense } from '../types'

const CATEGORIES = ['Supplies', 'Treats', 'Travel', 'Insurance', 'Equipment', 'Advertising', 'Other']

export function ExpenseFormScreen({
  id,
  onClose,
}: {
  id?: string
  onClose: () => void
}) {
  const { data, newExpense, saveExpense, deleteExpense } = useStore()
  const existing = data.expenses.find((expense) => expense.id === id)
  const [expense, setExpense] = useState<Expense>(existing ?? newExpense())

  return (
    <Sheet title={existing ? 'Edit expense' : 'Add expense'} onClose={onClose}>
      <form
        className="form"
        onSubmit={(event) => {
          event.preventDefault()
          if (expense.amount <= 0) return
          saveExpense(expense)
          onClose()
        }}
      >
        <label>
          Amount
          <input
            type="number"
            min="0"
            step="0.01"
            value={expense.amount || ''}
            onChange={(event) => setExpense({ ...expense, amount: Number(event.target.value) })}
          />
        </label>
        <label>
          Date
          <input
            type="date"
            value={expense.date}
            onChange={(event) => setExpense({ ...expense, date: event.target.value })}
          />
        </label>
        <label>
          Category
          <select
            value={expense.category}
            onChange={(event) => setExpense({ ...expense, category: event.target.value })}
          >
            {CATEGORIES.map((category) => (
              <option key={category}>{category}</option>
            ))}
          </select>
        </label>
        <label>
          Note
          <input
            value={expense.note}
            onChange={(event) => setExpense({ ...expense, note: event.target.value })}
          />
        </label>
        <button type="submit" className="primary-btn">
          Save expense
        </button>
        {existing ? (
          <button
            type="button"
            className="danger-btn"
            onClick={() => {
              deleteExpense(existing.id)
              onClose()
            }}
          >
            Delete expense
          </button>
        ) : null}
      </form>
    </Sheet>
  )
}
