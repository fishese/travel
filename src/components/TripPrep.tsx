import { useState } from 'react'
import { useSetting } from '../lib/useSetting'
import { newChecklistItem, updateTrip, useActiveTrip, useSavedTrips } from '../lib/trips'

const DEFAULT_CHECKS = [
  ['backup', 'Exported a backup and tested restore'],
  ['itinerary', 'Saved the itinerary for offline use'],
  ['maps', 'Downloaded offline maps / transport info'],
  ['connectivity', 'Prepared eSIM, roaming or local SIM'],
  ['forms', 'Completed required arrival forms'],
  ['insurance', 'Saved insurance details or card in Files'],
  ['contacts', 'Saved emergency and embassy contacts'],
] as const

export function TripPrep() {
  const { activeTrip } = useActiveTrip()
  const [, setTrips] = useSavedTrips()
  const [globalChecks, setGlobalChecks] = useSetting<Record<string, boolean>>('travel_prep_checks', {})
  const [newItem, setNewItem] = useState('')

  if (activeTrip) {
    const items =
      activeTrip.checklist !== undefined
        ? activeTrip.checklist
        : DEFAULT_CHECKS.map(([, text]) => ({ id: text, text, done: false }))

    const completed = items.filter((item) => item.done).length

    function saveList(next: typeof items) {
      setTrips((prev) => updateTrip(prev, activeTrip!.id, { checklist: next }))
    }

    function toggle(id: string) {
      saveList(items.map((item) => (item.id === id ? { ...item, done: !item.done } : item)))
    }

    function remove(id: string) {
      saveList(items.filter((item) => item.id !== id))
    }

    function addItem() {
      if (!newItem.trim()) return
      saveList([...items, newChecklistItem(newItem)])
      setNewItem('')
    }

    return (
      <section className="rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-3 mt-2">
        <div className="flex items-center justify-between mb-1">
          <h2 className="text-sm font-semibold">Before you go · {activeTrip.name}</h2>
          <span className="text-xs text-[var(--color-muted)] tabular">{completed}/{items.length}</span>
        </div>
        <div className="space-y-1.5 mt-2">
          {items.length === 0 && (
            <div className="flex items-center justify-between text-xs text-[var(--color-muted)]">
              <span>No checklist items.</span>
              <button
                type="button"
                onClick={() => saveList(DEFAULT_CHECKS.map(([, text]) => newChecklistItem(text)))}
                className="text-[var(--color-pine)] underline"
              >
                Restore default checklist
              </button>
            </div>
          )}
          {items.map((item) => (
            <div key={item.id} className="flex items-start justify-between gap-2 text-sm">
              <label className="flex items-start gap-2 flex-1 min-w-0">
                <input
                  type="checkbox"
                  checked={item.done}
                  onChange={() => toggle(item.id)}
                  className="mt-0.5"
                />
                <span className={item.done ? 'line-through text-[var(--color-muted)]' : ''}>{item.text}</span>
              </label>
              <button
                type="button"
                aria-label={`Remove ${item.text}`}
                onClick={() => remove(item.id)}
                className="text-xs text-[var(--color-muted)] shrink-0 px-1"
              >
                ×
              </button>
            </div>
          ))}
        </div>
        <div className="flex gap-2 mt-2.5">
          <input
            value={newItem}
            onChange={(e) => setNewItem(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && addItem()}
            placeholder="Add checklist item…"
            className="flex-1 min-w-0 rounded-lg border border-[var(--color-border)] bg-[var(--color-paper)] px-2.5 py-1.5 text-xs"
          />
          <button
            type="button"
            onClick={addItem}
            disabled={!newItem.trim()}
            className="rounded-lg border border-[var(--color-border)] px-3 py-1.5 text-xs disabled:opacity-40"
          >
            Add
          </button>
        </div>
      </section>
    )
  }

  const completed = DEFAULT_CHECKS.filter(([id]) => globalChecks[id]).length

  return (
    <section className="rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-3 mt-2">
      <div className="flex items-center justify-between mb-1">
        <h2 className="text-sm font-semibold">Before you go</h2>
        <span className="text-xs text-[var(--color-muted)] tabular">{completed}/{DEFAULT_CHECKS.length}</span>
      </div>
      <p className="text-xs text-[var(--color-muted)] mb-2">
        Select a trip in the header for a trip-specific checklist.
      </p>
      <div className="space-y-1">
        {DEFAULT_CHECKS.map(([id, label]) => (
          <label key={id} className="flex items-start gap-2 text-sm">
            <input
              type="checkbox"
              checked={Boolean(globalChecks[id])}
              onChange={(e) => setGlobalChecks((prev) => ({ ...prev, [id]: e.target.checked }))}
              className="mt-0.5"
            />
            <span>{label}</span>
          </label>
        ))}
      </div>
    </section>
  )
}
