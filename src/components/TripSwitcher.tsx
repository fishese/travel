import { useState } from 'react'
import {
  ALL_TRIPS_FILTER,
  newTrip,
  tripDateLabel,
  updateTrip,
  useActiveTrip,
  useSavedTrips,
  type Trip,
} from '../lib/trips'
import { listCountries } from '../lib/countries'
import { assignUnassignedFiles, unassignTripFiles } from '../lib/fileVault'
import { writeSettingExternally } from '../lib/useSetting'
import { exportTripAsPack } from '../lib/tripPack/exporter'
import { hapticConfirm } from '../lib/haptics'

function assignUnassigned(key: string, tripId: string) {
  try {
    const raw = localStorage.getItem(key)
    const records = raw ? (JSON.parse(raw) as Array<{ tripId?: string }>) : []
    writeSettingExternally(
      key,
      records.map((record) => (record.tripId ? record : { ...record, tripId })),
    )
  } catch {
    // leave malformed list untouched
  }
}

function unassignTrip(key: string, tripId: string) {
  try {
    const raw = localStorage.getItem(key)
    const records = raw ? (JSON.parse(raw) as Array<{ tripId?: string }>) : []
    writeSettingExternally(
      key,
      records.map((record) => (record.tripId === tripId ? { ...record, tripId: undefined } : record)),
    )
  } catch {
    // leave malformed list untouched
  }
}

interface Props {
  onOpenImportPack?: () => void
}

export function TripSwitcher({ onOpenImportPack }: Props) {
  const [trips, setTrips] = useSavedTrips()
  const { activeTripId, activeTrip, selectTrip } = useActiveTrip()
  const countries = listCountries()

  const [open, setOpen] = useState(false)
  const [mode, setMode] = useState<'list' | 'create' | 'edit'>('list')
  const [status, setStatus] = useState('')
  const [exporting, setExporting] = useState(false)

  const [name, setName] = useState('')
  const [destination, setDestination] = useState('')
  const [countryIso2, setCountryIso2] = useState('')
  const [currency, setCurrency] = useState('')
  const [startDate, setStartDate] = useState('')
  const [endDate, setEndDate] = useState('')
  const [notes, setNotes] = useState('')

  function openCreate() {
    setName('')
    setDestination('')
    setCountryIso2('')
    setCurrency('')
    setStartDate('')
    setEndDate('')
    setNotes('')
    setStatus('')
    setMode('create')
  }

  function openEdit(trip: Trip) {
    setName(trip.name)
    setDestination(trip.destination ?? '')
    setCountryIso2(trip.countryIso2 ?? '')
    setCurrency(trip.currency ?? '')
    setStartDate(trip.startDate ?? '')
    setEndDate(trip.endDate ?? '')
    setNotes(trip.notes ?? '')
    setStatus('')
    setMode('edit')
  }

  function handleSaveTrip() {
    if (!name.trim()) return
    if (mode === 'create') {
      const trip = newTrip({ name, destination, countryIso2, currency, startDate, endDate, notes })
      setTrips((prev) => [...prev, trip])
      selectTrip(trip.id)
      hapticConfirm()
      setMode('list')
      setOpen(false)
    } else if (mode === 'edit' && activeTrip) {
      setTrips((prev) =>
        updateTrip(prev, activeTrip.id, { name, destination, countryIso2, currency, startDate, endDate, notes }),
      )
      hapticConfirm()
      setMode('list')
    }
  }

  async function handleDeleteActive() {
    if (!activeTrip) return
    if (!window.confirm(`Delete trip “${activeTrip.name}”? Its flights, hotels, bookings, expenses, and files will become unassigned.`)) {
      return
    }
    for (const key of ['travel_flights', 'travel_hotels', 'travel_bookings', 'travel_expenses']) {
      unassignTrip(key, activeTrip.id)
    }
    await unassignTripFiles(activeTrip.id)
    setTrips((prev) => prev.filter((t) => t.id !== activeTrip.id))
    selectTrip(ALL_TRIPS_FILTER)
    setMode('list')
  }

  async function handleExportPack() {
    if (!activeTrip) return
    setExporting(true)
    setStatus('')
    try {
      const { filename, fileCount, skippedLocked } = await exportTripAsPack(activeTrip.id)
      const lockedNote = skippedLocked > 0 ? ` (${skippedLocked} locked vault file${skippedLocked === 1 ? '' : 's'} skipped — unlock vault to include.)` : ''
      setStatus(`Exported ${filename} (${fileCount} file${fileCount === 1 ? '' : 's'}).${lockedNote}`)
    } catch (err) {
      setStatus(err instanceof Error ? err.message : 'Export failed.')
    } finally {
      setExporting(false)
    }
  }

  const pillLabel =
    activeTripId === ALL_TRIPS_FILTER
      ? 'All trips'
      : activeTrip
        ? activeTrip.name
        : 'Unassigned'

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setMode('list')
          setStatus('')
          setOpen(true)
        }}
        className="inline-flex items-center gap-1 rounded-full border border-[var(--color-border)] bg-[var(--color-surface)] px-2.5 py-1 text-xs font-medium max-w-[11rem] hover:border-[var(--color-pine)]"
        aria-label="Switch active trip"
      >
        <span aria-hidden>🧳</span>
        <span className="truncate">{pillLabel}</span>
        <span aria-hidden className="text-[var(--color-muted)] text-[10px]">▾</span>
      </button>

      {open && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Trips"
          className="fixed inset-0 z-50 bg-black/40 flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setOpen(false)}
        >
          <div
            className="w-full max-w-md max-h-[88vh] overflow-y-auto rounded-t-2xl sm:rounded-2xl bg-[var(--color-surface)] border border-[var(--color-border)] p-4 space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold">
                {mode === 'create' ? 'New trip' : mode === 'edit' ? 'Edit trip' : 'Select trip'}
              </h2>
              <button
                type="button"
                onClick={() => (mode === 'list' ? setOpen(false) : setMode('list'))}
                className="text-xs text-[var(--color-muted)] underline"
              >
                {mode === 'list' ? 'Close' : 'Back'}
              </button>
            </div>

            {mode === 'list' ? (
              <>
                <div className="space-y-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      selectTrip(ALL_TRIPS_FILTER)
                      setOpen(false)
                    }}
                    className={
                      'w-full text-left rounded-xl border px-3 py-2 text-sm flex items-center justify-between ' +
                      (activeTripId === ALL_TRIPS_FILTER
                        ? 'border-[var(--color-pine)] bg-[var(--color-pine-dim)]/30 font-semibold'
                        : 'border-[var(--color-border)]')
                    }
                  >
                    <span>All trips</span>
                    {activeTripId === ALL_TRIPS_FILTER && <span className="text-xs text-[var(--color-pine)]">Active</span>}
                  </button>

                  {trips.map((trip) => {
                    const selected = trip.id === activeTripId
                    const dates = tripDateLabel(trip)
                    return (
                      <button
                        key={trip.id}
                        type="button"
                        onClick={() => {
                          selectTrip(trip.id)
                          setOpen(false)
                        }}
                        className={
                          'w-full text-left rounded-xl border px-3 py-2 text-sm flex items-center justify-between gap-2 ' +
                          (selected
                            ? 'border-[var(--color-pine)] bg-[var(--color-pine-dim)]/30 font-semibold'
                            : 'border-[var(--color-border)]')
                        }
                      >
                        <div className="min-w-0">
                          <p className="truncate">{trip.name}</p>
                          {(trip.destination || dates) && (
                            <p className="text-xs font-normal text-[var(--color-muted)] truncate">
                              {[trip.destination, dates].filter(Boolean).join(' · ')}
                            </p>
                          )}
                        </div>
                        {selected && <span className="text-xs text-[var(--color-pine)] shrink-0">Active</span>}
                      </button>
                    )
                  })}

                  <button
                    type="button"
                    onClick={() => {
                      selectTrip('')
                      setOpen(false)
                    }}
                    className={
                      'w-full text-left rounded-xl border px-3 py-2 text-sm flex items-center justify-between ' +
                      (activeTripId === ''
                        ? 'border-[var(--color-pine)] bg-[var(--color-pine-dim)]/30 font-semibold'
                        : 'border-[var(--color-border)]')
                    }
                  >
                    <span>Unassigned records</span>
                    {activeTripId === '' && <span className="text-xs text-[var(--color-pine)]">Active</span>}
                  </button>
                </div>

                <div className="flex gap-2 pt-1">
                  <button
                    type="button"
                    onClick={openCreate}
                    className="flex-1 rounded-xl bg-[var(--color-pine)] text-white px-3 py-2 text-sm font-medium"
                  >
                    + New trip
                  </button>
                  {onOpenImportPack && (
                    <button
                      type="button"
                      onClick={() => {
                        setOpen(false)
                        onOpenImportPack()
                      }}
                      className="flex-1 rounded-xl border border-[var(--color-border)] px-3 py-2 text-sm"
                    >
                      Import pack
                    </button>
                  )}
                </div>

                {activeTrip && (
                  <div className="pt-2 border-t border-[var(--color-border)] space-y-2">
                    <p className="text-xs font-semibold text-[var(--color-muted)]">
                      Active: {activeTrip.name}
                    </p>
                    <div className="flex flex-wrap gap-2 text-xs">
                      <button
                        type="button"
                        onClick={() => openEdit(activeTrip)}
                        className="rounded-lg border border-[var(--color-border)] px-2.5 py-1.5"
                      >
                        Edit details
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleExportPack()}
                        disabled={exporting}
                        className="rounded-lg border border-[var(--color-border)] px-2.5 py-1.5 text-[var(--color-pine)] disabled:opacity-50"
                      >
                        {exporting ? 'Exporting…' : 'Export pack (.zip)'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          void (async () => {
                            for (const key of ['travel_flights', 'travel_hotels', 'travel_bookings', 'travel_expenses']) {
                              assignUnassigned(key, activeTrip.id)
                            }
                            await assignUnassignedFiles(activeTrip.id)
                            setStatus('Assigned all unassigned records and files to this trip.')
                          })()
                        }}
                        className="rounded-lg border border-[var(--color-border)] px-2.5 py-1.5"
                      >
                        Assign unassigned here
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDeleteActive()}
                        className="rounded-lg border border-[var(--color-border)] px-2.5 py-1.5 text-[var(--color-danger)]"
                      >
                        Delete trip
                      </button>
                    </div>
                  </div>
                )}

                {status && <p className="text-xs text-[var(--color-pine)]">{status}</p>}
              </>
            ) : (
              <div className="space-y-2">
                <label className="block text-xs text-[var(--color-muted)]">
                  Trip name
                  <input
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. Japan 2026"
                    className="w-full rounded-lg border border-[var(--color-border)] bg-[var(--color-paper)] px-3 py-2 text-sm text-[var(--color-ink)] mt-0.5"
                  />
                </label>
                <label className="block text-xs text-[var(--color-muted)]">
                  Destination (optional)
                  <input
                    value={destination}
                    onChange={(e) => setDestination(e.target.value)}
                    placeholder="e.g. Tokyo & Kyoto"
                    className="w-full rounded-lg border border-[var(--color-border)] bg-[var(--color-paper)] px-3 py-2 text-sm text-[var(--color-ink)] mt-0.5"
                  />
                </label>
                <div className="flex gap-2">
                  <label className="flex-1 min-w-0 text-xs text-[var(--color-muted)]">
                    Country (links cheatsheet)
                    <select
                      value={countryIso2}
                      onChange={(e) => {
                        const code = e.target.value
                        setCountryIso2(code)
                        const match = countries.find((c) => c.iso2 === code)
                        if (match && !currency) setCurrency(match.currency)
                      }}
                      className="w-full rounded-lg border border-[var(--color-border)] bg-[var(--color-paper)] px-2 py-2 text-sm text-[var(--color-ink)] mt-0.5"
                    >
                      <option value="">Auto / none</option>
                      {countries.map((c) => (
                        <option key={c.iso2} value={c.iso2}>
                          {c.name_en}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="w-24 shrink-0 text-xs text-[var(--color-muted)]">
                    Currency
                    <input
                      value={currency}
                      onChange={(e) => setCurrency(e.target.value.toUpperCase().slice(0, 3))}
                      placeholder="JPY"
                      className="w-full rounded-lg border border-[var(--color-border)] bg-[var(--color-paper)] px-2 py-2 text-sm text-[var(--color-ink)] mt-0.5"
                    />
                  </label>
                </div>
                <div className="flex gap-2">
                  <label className="flex-1 min-w-0 text-xs text-[var(--color-muted)]">
                    Start date
                    <input
                      type="date"
                      value={startDate}
                      onChange={(e) => setStartDate(e.target.value)}
                      className="w-full rounded-lg border border-[var(--color-border)] bg-[var(--color-paper)] px-2 py-2 text-sm text-[var(--color-ink)] mt-0.5"
                    />
                  </label>
                  <label className="flex-1 min-w-0 text-xs text-[var(--color-muted)]">
                    End date
                    <input
                      type="date"
                      value={endDate}
                      onChange={(e) => setEndDate(e.target.value)}
                      className="w-full rounded-lg border border-[var(--color-border)] bg-[var(--color-paper)] px-2 py-2 text-sm text-[var(--color-ink)] mt-0.5"
                    />
                  </label>
                </div>
                <label className="block text-xs text-[var(--color-muted)]">
                  Notes (optional)
                  <textarea
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    rows={2}
                    placeholder="Luggage forwarding, transport cards, key reminders…"
                    className="w-full rounded-lg border border-[var(--color-border)] bg-[var(--color-paper)] px-3 py-2 text-sm text-[var(--color-ink)] mt-0.5"
                  />
                </label>
                <button
                  type="button"
                  onClick={handleSaveTrip}
                  disabled={!name.trim()}
                  className="w-full rounded-xl bg-[var(--color-pine)] text-white px-3 py-2 text-sm font-medium disabled:opacity-50"
                >
                  {mode === 'create' ? 'Create trip' : 'Save changes'}
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  )
}
