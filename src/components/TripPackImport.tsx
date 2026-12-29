import { useState, type InputHTMLAttributes } from 'react'
import { loadTripPackFromFiles, loadTripPackFromJsonText } from '../lib/tripPack/loader'
import { commitTripPack, type UnreferencedPackAssignment } from '../lib/tripPack/commit'
import { cleanFileLabel } from '../lib/tripPack/schema'
import type { LoadedTripPack } from '../lib/tripPack/types'
import { defaultProtectedForCategory, type VaultCategory } from '../lib/fileVault'
import { useActiveTrip, useSavedTrips } from '../lib/trips'
import { hapticConfirm } from '../lib/haptics'

const folderAttributes = { webkitdirectory: '', directory: '' } as InputHTMLAttributes<HTMLInputElement>

interface Props {
  onComplete?: (summary: string) => void
}

export function TripPackImport({ onComplete }: Props) {
  const [trips] = useSavedTrips()
  const { activeTripId } = useActiveTrip()
  const [loaded, setLoaded] = useState<LoadedTripPack | null>(null)
  const [jsonText, setJsonText] = useState('')
  const [showPaste, setShowPaste] = useState(false)
  const [targetTripId, setTargetTripId] = useState<'create-new' | string>('create-new')
  const [includeFlights, setIncludeFlights] = useState<boolean[]>([])
  const [includeHotels, setIncludeHotels] = useState<boolean[]>([])
  const [includeBookings, setIncludeBookings] = useState<boolean[]>([])
  const [includeDocuments, setIncludeDocuments] = useState<boolean[]>([])
  const [includeItinerary, setIncludeItinerary] = useState(true)
  const [includeChecklist, setIncludeChecklist] = useState(true)
  const [keepDuplicates, setKeepDuplicates] = useState(false)
  const [unreferenced, setUnreferenced] = useState<UnreferencedPackAssignment[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')

  function applyLoaded(pack: LoadedTripPack) {
    setLoaded(pack)
    setIncludeFlights(pack.manifest.flights.map(() => true))
    setIncludeHotels(pack.manifest.hotels.map(() => true))
    setIncludeBookings(pack.manifest.bookings.map(() => true))
    setIncludeDocuments(pack.manifest.documents.map(() => true))
    setIncludeItinerary(Boolean(pack.manifest.itinerary))
    setIncludeChecklist(pack.manifest.checklist.length > 0)
    setUnreferenced(
      pack.unreferencedFiles.map((u) => ({
        path: u.path,
        include: false,
        label: cleanFileLabel(u.path),
        category: /\.html?$/i.test(u.path) ? 'itinerary' : 'other',
        protected: false,
      })),
    )
    setTargetTripId('create-new')
    setError('')
    setSuccess('')
  }

  async function handleFiles(files: FileList | File[]) {
    const list = Array.from(files)
    if (list.length === 0) return
    setBusy(true)
    setError('')
    setSuccess('')
    try {
      const pack = await loadTripPackFromFiles(list)
      applyLoaded(pack)
    } catch (err) {
      setLoaded(null)
      setError(err instanceof Error ? err.message : 'Could not read this Trip Data Pack.')
    } finally {
      setBusy(false)
    }
  }

  async function handleJsonPaste() {
    if (!jsonText.trim()) return
    setBusy(true)
    setError('')
    setSuccess('')
    try {
      const pack = await loadTripPackFromJsonText(jsonText)
      applyLoaded(pack)
    } catch (err) {
      setLoaded(null)
      setError(err instanceof Error ? err.message : 'Invalid trip.json.')
    } finally {
      setBusy(false)
    }
  }

  async function handleCommit() {
    if (!loaded) return
    setBusy(true)
    setError('')
    try {
      const result = await commitTripPack(loaded, {
        targetTripId,
        includeFlights,
        includeHotels,
        includeBookings,
        includeDocuments,
        includeItinerary,
        includeChecklist,
        keepDuplicates,
        unreferencedAssignments: unreferenced,
      })
      hapticConfirm()
      const summary =
        `Loaded “${result.tripName}”: ${result.flightsAdded} flight${result.flightsAdded === 1 ? '' : 's'}, ` +
        `${result.hotelsAdded} hotel${result.hotelsAdded === 1 ? '' : 's'}, ` +
        `${result.bookingsAdded} booking${result.bookingsAdded === 1 ? '' : 's'}, ` +
        `${result.filesAdded} file${result.filesAdded === 1 ? '' : 's'}` +
        (result.skippedDuplicates ? ` (${result.skippedDuplicates} duplicate${result.skippedDuplicates === 1 ? '' : 's'} skipped)` : '') +
        '.'
      setSuccess(summary)
      setLoaded(null)
      setJsonText('')
      onComplete?.(summary)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save this Trip Data Pack.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div
      className="space-y-3"
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault()
        if (!busy && e.dataTransfer.files.length > 0) void handleFiles(e.dataTransfer.files)
      }}
    >
      <p className="text-xs text-[var(--color-muted)]">
        Drop or choose an AI-prepared <code className="font-mono">.travelpack.zip</code>, folder, or{' '}
        <code className="font-mono">trip.json</code>. Everything stays on this device.
      </p>

      {!loaded && (
        <div className="space-y-2">
          <div className="grid grid-cols-2 gap-2">
            <label className="rounded-xl border border-dashed border-[var(--color-pine)] bg-[var(--color-pine-dim)]/20 p-3 text-center cursor-pointer text-xs font-medium text-[var(--color-pine)]">
              📦 Choose .zip / trip.json
              <input
                type="file"
                accept=".zip,.json,application/zip,application/json"
                onChange={(e) => e.target.files && void handleFiles(e.target.files)}
                className="sr-only"
              />
            </label>
            <label className="rounded-xl border border-dashed border-[var(--color-border)] bg-[var(--color-paper)] p-3 text-center cursor-pointer text-xs font-medium">
              📁 Choose pack folder
              <input
                {...folderAttributes}
                type="file"
                multiple
                onChange={(e) => e.target.files && void handleFiles(e.target.files)}
                className="sr-only"
              />
            </label>
          </div>

          <button
            type="button"
            onClick={() => setShowPaste((v) => !v)}
            className="text-xs text-[var(--color-pine)] underline"
          >
            {showPaste ? 'Hide JSON paste box' : 'Or paste trip.json directly'}
          </button>

          {showPaste && (
            <div className="space-y-1.5">
              <textarea
                value={jsonText}
                onChange={(e) => setJsonText(e.target.value)}
                rows={5}
                placeholder='{"format":"travel-toolkit-pack","version":2,"trip":{...}}'
                className="w-full rounded-lg border border-[var(--color-border)] bg-[var(--color-paper)] p-2 text-xs font-mono"
              />
              <button
                type="button"
                disabled={busy || !jsonText.trim()}
                onClick={() => void handleJsonPaste()}
                className="w-full rounded-lg border border-[var(--color-pine)] text-[var(--color-pine)] py-1.5 text-xs font-medium disabled:opacity-50"
              >
                Preview JSON
              </button>
            </div>
          )}
        </div>
      )}

      {busy && <p className="text-xs text-[var(--color-muted)]">Working…</p>}
      {error && <p role="alert" className="text-xs text-[var(--color-danger)]">{error}</p>}
      {success && <p role="status" className="text-xs text-[var(--color-pine)] font-medium">{success}</p>}

      {loaded && (
        <div className="space-y-3">
          <div className="rounded-xl border border-[var(--color-pine)] bg-[var(--color-pine-dim)]/20 p-3 space-y-1">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="text-sm font-semibold truncate">{loaded.manifest.trip.name}</p>
                <p className="text-xs text-[var(--color-muted)]">
                  {[
                    loaded.manifest.trip.destination,
                    loaded.manifest.trip.startDate && loaded.manifest.trip.endDate
                      ? `${loaded.manifest.trip.startDate} → ${loaded.manifest.trip.endDate}`
                      : loaded.manifest.trip.startDate,
                    loaded.manifest.trip.countryIso2,
                    loaded.manifest.trip.currency,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setLoaded(null)}
                className="text-xs text-[var(--color-muted)] underline shrink-0"
              >
                Change
              </button>
            </div>
            <p className="text-xs">
              {loaded.manifest.flights.length} flights · {loaded.manifest.hotels.length} hotels ·{' '}
              {loaded.manifest.bookings.length} bookings · {loaded.manifest.documents.length} docs
              {loaded.manifest.itinerary ? ' · itinerary.html' : ''}
              {loaded.manifest.checklist.length ? ` · ${loaded.manifest.checklist.length} checklist` : ''}
            </p>
          </div>

          <label className="block text-xs font-medium">
            Import into
            <select
              value={targetTripId}
              onChange={(e) => setTargetTripId(e.target.value)}
              className="w-full rounded-lg border border-[var(--color-border)] bg-[var(--color-surface)] px-2.5 py-2 text-sm mt-0.5"
            >
              <option value="create-new">Create new trip “{loaded.manifest.trip.name}”</option>
              {trips.map((t) => (
                <option key={t.id} value={t.id}>
                  Merge into {t.name}{t.id === activeTripId ? ' (active)' : ''}
                </option>
              ))}
            </select>
          </label>

          {loaded.missingFiles.length > 0 && (
            <div className="rounded-lg border border-[var(--color-amber)] bg-[var(--color-amber-dim)] p-2 text-xs">
              <p className="font-semibold">Missing referenced files ({loaded.missingFiles.length})</p>
              <ul className="list-disc pl-4">
                {loaded.missingFiles.map((p) => (
                  <li key={p} className="break-all">{p}</li>
                ))}
              </ul>
            </div>
          )}

          {loaded.warnings.map((w) => (
            <p key={w} className="text-xs text-[var(--color-amber)]">{w}</p>
          ))}

          {loaded.manifest.flights.length > 0 && (
            <div className="space-y-1">
              <p className="text-xs font-semibold text-[var(--color-muted)]">Flights</p>
              {loaded.manifest.flights.map((f, i) => (
                <label key={i} className="flex items-start gap-2 rounded-lg border border-[var(--color-border)] p-2 text-xs">
                  <input
                    type="checkbox"
                    checked={includeFlights[i] ?? true}
                    onChange={(e) => setIncludeFlights((prev) => prev.map((v, idx) => (idx === i ? e.target.checked : v)))}
                    className="mt-0.5"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold tabular">
                      {f.flightNumber} · {f.date} {f.origin && f.destination ? `· ${f.origin} → ${f.destination}` : ''}
                    </p>
                    {f.attachments && f.attachments.length > 0 && (
                      <p className="text-[var(--color-muted)] truncate">
                        📎 {f.attachments.map((a) => a.label ?? a.file).join(', ')}
                      </p>
                    )}
                  </div>
                </label>
              ))}
            </div>
          )}

          {loaded.manifest.hotels.length > 0 && (
            <div className="space-y-1">
              <p className="text-xs font-semibold text-[var(--color-muted)]">Hotels</p>
              {loaded.manifest.hotels.map((h, i) => (
                <label key={i} className="flex items-start gap-2 rounded-lg border border-[var(--color-border)] p-2 text-xs">
                  <input
                    type="checkbox"
                    checked={includeHotels[i] ?? true}
                    onChange={(e) => setIncludeHotels((prev) => prev.map((v, idx) => (idx === i ? e.target.checked : v)))}
                    className="mt-0.5"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold">
                      {h.name}{h.checkIn ? ` · ${h.checkIn}` : ''}{h.checkOut ? ` → ${h.checkOut}` : ''}
                    </p>
                    {h.attachments && h.attachments.length > 0 && (
                      <p className="text-[var(--color-muted)] truncate">
                        📎 {h.attachments.map((a) => a.label ?? a.file).join(', ')}
                      </p>
                    )}
                  </div>
                </label>
              ))}
            </div>
          )}

          {loaded.manifest.bookings.length > 0 && (
            <div className="space-y-1">
              <p className="text-xs font-semibold text-[var(--color-muted)]">Bookings</p>
              {loaded.manifest.bookings.map((b, i) => (
                <label key={i} className="flex items-start gap-2 rounded-lg border border-[var(--color-border)] p-2 text-xs">
                  <input
                    type="checkbox"
                    checked={includeBookings[i] ?? true}
                    onChange={(e) => setIncludeBookings((prev) => prev.map((v, idx) => (idx === i ? e.target.checked : v)))}
                    className="mt-0.5"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold">
                      {b.label} · {b.date}{b.time ? ` ${b.time}` : ''}
                    </p>
                    {b.attachments && b.attachments.length > 0 && (
                      <p className="text-[var(--color-muted)] truncate">
                        📎 {b.attachments.map((a) => a.label ?? a.file).join(', ')}
                      </p>
                    )}
                  </div>
                </label>
              ))}
            </div>
          )}

          {loaded.manifest.documents.length > 0 && (
            <div className="space-y-1">
              <p className="text-xs font-semibold text-[var(--color-muted)]">Trip documents</p>
              {loaded.manifest.documents.map((d, i) => (
                <label key={i} className="flex items-center gap-2 rounded-lg border border-[var(--color-border)] p-2 text-xs">
                  <input
                    type="checkbox"
                    checked={includeDocuments[i] ?? true}
                    onChange={(e) => setIncludeDocuments((prev) => prev.map((v, idx) => (idx === i ? e.target.checked : v)))}
                  />
                  <span className="truncate flex-1">{d.label}</span>
                  {(d.protected ?? defaultProtectedForCategory(d.category ?? 'other')) && (
                    <span className="text-[var(--color-muted)] shrink-0">🔒</span>
                  )}
                </label>
              ))}
            </div>
          )}

          {loaded.manifest.itinerary && loaded.files.has(loaded.manifest.itinerary.file) && (
            <label className="flex items-center gap-2 rounded-lg border border-[var(--color-border)] p-2 text-xs">
              <input
                type="checkbox"
                checked={includeItinerary}
                onChange={(e) => setIncludeItinerary(e.target.checked)}
              />
              <span>Include itinerary: {loaded.manifest.itinerary.title ?? loaded.manifest.itinerary.file}</span>
            </label>
          )}

          {loaded.manifest.checklist.length > 0 && (
            <label className="flex items-center gap-2 rounded-lg border border-[var(--color-border)] p-2 text-xs">
              <input
                type="checkbox"
                checked={includeChecklist}
                onChange={(e) => setIncludeChecklist(e.target.checked)}
              />
              <span>Add {loaded.manifest.checklist.length} pre-trip checklist items</span>
            </label>
          )}

          {unreferenced.length > 0 && (
            <div className="space-y-1 pt-1">
              <p className="text-xs font-semibold text-[var(--color-muted)]">
                Extra unreferenced files in pack ({unreferenced.length})
              </p>
              {unreferenced.map((u, i) => (
                <div key={u.path} className="flex items-center gap-2 rounded-lg border border-[var(--color-border)] p-2 text-xs">
                  <input
                    type="checkbox"
                    checked={u.include}
                    onChange={(e) =>
                      setUnreferenced((prev) => prev.map((item, idx) => (idx === i ? { ...item, include: e.target.checked } : item)))
                    }
                  />
                  <span className="truncate flex-1">{u.label}</span>
                  <select
                    value={u.category}
                    aria-label="Category"
                    onChange={(e) =>
                      setUnreferenced((prev) =>
                        prev.map((item, idx) =>
                          idx === i ? { ...item, category: e.target.value as VaultCategory } : item,
                        ),
                      )
                    }
                    className="rounded border border-[var(--color-border)] bg-[var(--color-surface)] px-1 py-0.5 text-[11px]"
                  >
                    <option value="other">Other</option>
                    <option value="booking">Booking</option>
                    <option value="flight">Flight</option>
                    <option value="hotel">Hotel</option>
                    <option value="insurance">Insurance</option>
                    <option value="identity">ID</option>
                    <option value="itinerary">Itinerary</option>
                  </select>
                </div>
              ))}
            </div>
          )}

          <label className="flex items-center gap-2 text-xs text-[var(--color-muted)]">
            <input
              type="checkbox"
              checked={keepDuplicates}
              onChange={(e) => setKeepDuplicates(e.target.checked)}
            />
            Keep duplicates as additional records
          </label>

          <button
            type="button"
            disabled={busy}
            onClick={() => void handleCommit()}
            className="w-full rounded-xl bg-[var(--color-pine)] text-white py-2.5 text-sm font-semibold disabled:opacity-50"
          >
            {busy ? 'Importing…' : 'Load Trip Pack'}
          </button>
        </div>
      )}
    </div>
  )
}
