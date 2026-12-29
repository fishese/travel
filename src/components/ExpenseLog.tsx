import { useEffect, useMemo, useState } from 'react'
import { useSavedExpenses } from '../lib/expenses'
import { useActiveTrip, tripIdForNewRecord, tripMatches } from '../lib/trips'
import { useCurrentCountry } from '../lib/currentCountry'
import { getCountry } from '../lib/countries'
import { useSetting } from '../lib/useSetting'
import { localDateStr } from '../lib/dateUtils'

const COMMON_CURRENCIES = ['HKD', 'USD', 'EUR', 'GBP', 'JPY', 'SGD', 'TWD', 'THB', 'KRW', 'AUD', 'CAD']

export function ExpenseLog() {
  const [expenses, setExpenses] = useSavedExpenses()
  const { activeTripId, activeTrip } = useActiveTrip()
  const { iso2 } = useCurrentCountry()
  const country = iso2 ? getCountry(iso2) : undefined
  const [homeCurrency] = useSetting('travel_home_currency', 'HKD')

  const defaultCurrency = activeTrip?.currency ?? country?.currency ?? homeCurrency
  const [amount, setAmount] = useState('')
  const [currency, setCurrency] = useState(defaultCurrency)
  const [note, setNote] = useState('')
  const [showAll, setShowAll] = useState(false)

  useEffect(() => {
    setCurrency(defaultCurrency)
  }, [defaultCurrency])

  const scoped = useMemo(() => expenses.filter((e) => tripMatches(e, activeTripId)), [expenses, activeTripId])

  const currencyOptions = useMemo(
    () => (COMMON_CURRENCIES.includes(currency) ? COMMON_CURRENCIES : [currency, ...COMMON_CURRENCIES]),
    [currency],
  )

  const totals = useMemo(() => {
    const result: Record<string, number> = {}
    for (const expense of scoped) result[expense.currency] = (result[expense.currency] ?? 0) + expense.amount
    return Object.entries(result)
  }, [scoped])

  function addExpense() {
    const value = Number(amount)
    if (!Number.isFinite(value) || value <= 0) return
    setExpenses((prev) => [
      {
        id: crypto.randomUUID?.() ?? Math.random().toString(36).slice(2, 9),
        tripId: tripIdForNewRecord(activeTripId),
        date: localDateStr(),
        amount: value,
        currency,
        note: note.trim(),
      },
      ...prev,
    ])
    setAmount('')
    setNote('')
  }

  const visible = showAll ? scoped : scoped.slice(0, 8)

  return (
    <section className="rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-3 mt-2">
      <div className="flex items-center justify-between mb-1">
        <h2 className="text-sm font-semibold">Expense log</h2>
        {activeTrip && <span className="text-xs text-[var(--color-muted)]">{activeTrip.name}</span>}
      </div>
      <p className="text-xs text-[var(--color-muted)] mb-2">
        Quickly log spending. Totals stay grouped by currency{activeTrip ? ' for this trip' : ''}.
      </p>
      <div className="flex gap-2">
        <input
          value={amount}
          onChange={(e) => setAmount(e.target.value.replace(/[^0-9.]/g, ''))}
          inputMode="decimal"
          placeholder="Amount"
          aria-label="Expense amount"
          className="flex-1 min-w-0 rounded-lg border border-[var(--color-border)] px-3 py-2 text-sm"
        />
        <select
          value={currency}
          onChange={(e) => setCurrency(e.target.value)}
          aria-label="Expense currency"
          className="rounded-lg border border-[var(--color-border)] bg-[var(--color-surface)] px-2 text-sm"
        >
          {currencyOptions.map((code) => (
            <option key={code}>{code}</option>
          ))}
        </select>
      </div>
      <div className="flex gap-2 mt-2">
        <input
          value={note}
          onChange={(e) => setNote(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && addExpense()}
          placeholder="What was it? (optional)"
          className="flex-1 min-w-0 rounded-lg border border-[var(--color-border)] px-3 py-2 text-sm"
        />
        <button
          type="button"
          onClick={addExpense}
          disabled={!amount}
          className="rounded-lg bg-[var(--color-pine)] text-white px-3 py-2 text-sm disabled:opacity-50"
        >
          Add
        </button>
      </div>
      {totals.length > 0 && (
        <p className="text-xs text-[var(--color-pine)] mt-2 tabular">
          Totals: {totals.map(([code, total]) => `${total.toLocaleString(undefined, { maximumFractionDigits: 2 })} ${code}`).join(' · ')}
        </p>
      )}
      {visible.length > 0 && (
        <div className="mt-2 space-y-1">
          {visible.map((expense) => (
            <div key={expense.id} className="flex items-center justify-between gap-2 text-xs">
              <span className="truncate">
                {expense.note || 'Expense'} <span className="text-[var(--color-muted)]">· {expense.date}</span>
              </span>
              <span className="tabular shrink-0">
                {expense.amount.toLocaleString(undefined, { maximumFractionDigits: 2 })} {expense.currency}
              </span>
              <button
                type="button"
                aria-label={`Delete ${expense.note || 'expense'}`}
                onClick={() => setExpenses((prev) => prev.filter((item) => item.id !== expense.id))}
                className="text-[var(--color-muted)]"
              >
                ×
              </button>
            </div>
          ))}
        </div>
      )}
      {scoped.length > 8 && (
        <button
          type="button"
          onClick={() => setShowAll((v) => !v)}
          className="text-xs text-[var(--color-pine)] underline mt-2"
        >
          {showAll ? 'Show less' : `Show all (${scoped.length})`}
        </button>
      )}
    </section>
  )
}
