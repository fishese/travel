import { useEffect, useRef, useState } from 'react'
import {
  defaultProtectedForCategory,
  deleteFile,
  getFile,
  openVaultFile,
  saveFile,
  setFileProtected,
  updateFileMeta,
  useVaultFiles,
  type VaultCategory,
  type VaultFileMeta,
} from '../lib/fileVault'
import { useSavedFlights } from '../lib/flights'
import { useSavedHotels } from '../lib/hotels'
import { useSavedBookings } from '../lib/bookings'
import { localDateStr, localTomorrowStr } from '../lib/dateUtils'
import { cleanFileLabel } from '../lib/tripPack/schema'
import { SwipeToDelete } from './SwipeToDelete'
import { requestOpen } from '../lib/swipeCoordinator'
import { useActiveTrip, tripMatches, tripIdForNewRecord } from '../lib/trips'
import { VaultLockPanel } from './VaultLockPanel'
import { useVaultLock, VaultLockedError } from '../lib/vaultCrypto'
import { TripAssignment } from './TripAssignment'
import { hapticConfirm } from '../lib/haptics'

const CATEGORIES: { value: VaultCategory; label: string }[] = [
  { value: 'flight', label: 'Flight' },
  { value: 'hotel', label: 'Hotel' },
  { value: 'booking', label: 'Booking' },
  { value: 'itinerary', label: 'Itinerary' },
  { value: 'identity', label: 'Passport / ID' },
  { value: 'insurance', label: 'Insurance / visa' },
  { value: 'other', label: 'Other' },
]

function categoryLabel(category: VaultCategory): string {
  return CATEGORIES.find((c) => c.value === category)?.label ?? 'Other'
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

function LazyThumb({ meta }: { meta: VaultFileMeta }) {
  const ref = useRef<HTMLDivElement>(null)
  const [url, setUrl] = useState<string | null>(null)
  const isImage = meta.mimeType.startsWith('image/')

  useEffect(() => {
    if (!isImage || meta.protected) return
    const node = ref.current
    if (!node) return
    let cancelled = false
    let objectUrl: string | null = null

    const load = () => {
      void getFile(meta.id)
        .then((loaded) => {
          if (cancelled || !loaded) return
          objectUrl = URL.createObjectURL(loaded.blob)
          setUrl(objectUrl)
        })
        .catch(() => {
          // ignore thumb failure
        })
    }

    if (typeof IntersectionObserver !== 'undefined') {
      const obs = new IntersectionObserver(
        (entries) => {
          if (entries.some((e) => e.isIntersecting)) {
            obs.disconnect()
            load()
          }
        },
        { rootMargin: '120px' },
      )
      obs.observe(node)
      return () => {
        cancelled = true
        obs.disconnect()
        if (objectUrl) URL.revokeObjectURL(objectUrl)
      }
    }

    load()
    return () => {
      cancelled = true
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [meta.id, meta.protected, isImage])

  const icon =
    meta.protected
      ? '🔒'
      : meta.category === 'itinerary'
        ? '🗺️'
        : meta.mimeType === 'application/pdf'
          ? '📄'
          : isImage
            ? '🖼️'
            : '📎'

  return (
    <div
      ref={ref}
      className="w-11 h-11 rounded-lg bg-[var(--color-pine-dim)]/40 flex items-center justify-center text-lg overflow-hidden shrink-0"
    >
      {url ? <img src={url} alt="" className="w-full h-full object-cover" /> : <span aria-hidden>{icon}</span>}
    </div>
  )
}

interface StagedFile {
  key: string
  file: File
  label: string
  category: VaultCategory
  linkedId: string
  protected: boolean
}

function guessCategoryFromFile(file: File): VaultCategory {
  const lower = file.name.toLowerCase()
  if (/\.html?$/.test(lower)) return 'itinerary'
  if (/passport|visa|\bid\b|identity/.test(lower)) return 'identity'
  if (/insur|policy/.test(lower)) return 'insurance'
  if (/flight|ticket|boarding|eticket|e-ticket/.test(lower)) return 'flight'
  if (/hotel|stay|agoda|booking\.com|expedia/.test(lower)) return 'hotel'
  return 'booking'
}

interface Props {
  onMoveUp?: () => void
  onMoveDown?: () => void
  protectedOnly?: boolean
}

export function DocumentVault({ protectedOnly = false }: Props) {
  const { files, loading, refresh } = useVaultFiles()
  const vault = useVaultLock()
  const [flights] = useSavedFlights()
  const [hotels] = useSavedHotels()
  const [bookings] = useSavedBookings()
  const { activeTripId } = useActiveTrip()

  const scopedFlights = flights.filter((f) => tripMatches(f, activeTripId))
  const scopedHotels = hotels.filter((h) => tripMatches(h, activeTripId))
  const scopedBookings = bookings.filter((b) => tripMatches(b, activeTripId))

  const [filter, setFilter] = useState<'all' | 'itinerary' | 'protected' | 'unlinked'>(
    protectedOnly ? 'protected' : 'all',
  )
  const [staged, setStaged] = useState<StagedFile[]>([])
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [editingId, setEditingId] = useState<string | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)

  const today = localDateStr()
  const tomorrow = localTomorrowStr()

  const tripFiles = files
    .filter((f) => f.category !== 'dive-cert')
    .filter((f) => tripMatches(f, activeTripId))
    .filter((f) => {
      if (filter === 'itinerary') return f.category === 'itinerary'
      if (filter === 'protected') return f.protected
      if (filter === 'unlinked') return !f.linkedId && (!f.linkedIds || f.linkedIds.length === 0) && f.category !== 'itinerary'
      return true
    })

  function getLinkedSummary(file: VaultFileMeta): { label: string; date?: string } | null {
    const ids = [...new Set([...(file.linkedIds ?? []), ...(file.linkedId ? [file.linkedId] : [])])]
    if (ids.length === 0) return null
    const first = ids[0]
    const f = scopedFlights.find((item) => item.id === first) ?? flights.find((item) => item.id === first)
    if (f) return { label: `${f.flightIata}${ids.length > 1 ? ` +${ids.length - 1}` : ''}`, date: f.date }
    const h = scopedHotels.find((item) => item.id === first) ?? hotels.find((item) => item.id === first)
    if (h) return { label: `${h.name}${ids.length > 1 ? ` +${ids.length - 1}` : ''}`, date: h.checkIn }
    const b = scopedBookings.find((item) => item.id === first) ?? bookings.find((item) => item.id === first)
    if (b) return { label: `${b.label}${ids.length > 1 ? ` +${ids.length - 1}` : ''}`, date: b.date }
    return null
  }

  const sorted = [...tripFiles].sort((a, b) => {
    const da = getLinkedSummary(a)?.date
    const db = getLinkedSummary(b)?.date
    const rank = (d?: string) => (!d ? 3 : d === today ? 0 : d === tomorrow ? 1 : d > today ? 2 : 3)
    const ra = rank(da)
    const rb = rank(db)
    if (ra !== rb) return ra - rb
    if (ra === 2) return (da ?? '').localeCompare(db ?? '')
    return b.savedAt.localeCompare(a.savedAt)
  })

  function stageFiles(fileList: FileList | null) {
    if (!fileList || fileList.length === 0) return
    setError('')
    const next = Array.from(fileList).map((file, idx) => {
      const cat = guessCategoryFromFile(file)
      return {
        key: `${Date.now()}-${idx}-${file.name}`,
        file,
        label: cleanFileLabel(file.name),
        category: cat,
        linkedId: '',
        protected: protectedOnly ? true : defaultProtectedForCategory(cat),
      }
    })
    setStaged((prev) => [...prev, ...next])
    if (fileInputRef.current) fileInputRef.current.value = ''
  }

  async function saveStaged() {
    if (staged.length === 0) return
    setSaving(true)
    setError('')
    const savedKeys = new Set<string>()
    try {
      const tripId = tripIdForNewRecord(activeTripId)
      for (const item of staged) {
        let finalLabel = item.label.trim() || cleanFileLabel(item.file.name)
        if (item.category === 'itinerary' && item.label === cleanFileLabel(item.file.name)) {
          const text = await item.file.text()
          const htmlTitle = text.match(/<title[^>]*>([^<]*)<\/title>/i)?.[1]?.trim()
          if (htmlTitle) finalLabel = htmlTitle
        }
        await saveFile(item.file, finalLabel, item.category, {
          tripId,
          protected: item.protected,
          linkedIds: item.linkedId ? [item.linkedId] : undefined,
        })
        savedKeys.add(item.key)
      }
      setStaged([])
      hapticConfirm()
      void refresh()
    } catch (err) {
      if (savedKeys.size > 0) {
        setStaged((prev) => prev.filter((item) => !savedKeys.has(item.key)))
        void refresh()
      }
      setError(
        err instanceof VaultLockedError
          ? 'Unlock the protected vault first to save protected files. Unsaved files remain staged.'
          : err instanceof Error
            ? err.message
            : 'Could not save files.',
      )
    } finally {
      setSaving(false)
    }
  }

  async function toggleProtection(meta: VaultFileMeta) {
    try {
      await setFileProtected(meta.id, !meta.protected)
      hapticConfirm()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unlock the vault first to change protection.')
    }
  }

  function renderLinkSelect(value: string, onChange: (next: string) => void, ariaLabel: string) {
    return (
      <select
        value={value}
        aria-label={ariaLabel}
        onChange={(e) => onChange(e.target.value)}
        className="w-full rounded-lg border border-[var(--color-border)] bg-[var(--color-surface)] px-2 py-1.5 text-xs"
      >
        <option value="">Trip file (not linked to one item)</option>
        {scopedFlights.length > 0 && (
          <optgroup label="Flights">
            {scopedFlights.map((f) => (
              <option key={f.id} value={f.id}>
                {f.flightIata} · {f.date}
              </option>
            ))}
          </optgroup>
        )}
        {scopedHotels.length > 0 && (
          <optgroup label="Hotels">
            {scopedHotels.map((h) => (
              <option key={h.id} value={h.id}>
                {h.name}{h.checkIn ? ` · ${h.checkIn}` : ''}
              </option>
            ))}
          </optgroup>
        )}
        {scopedBookings.length > 0 && (
          <optgroup label="Bookings">
            {scopedBookings.map((b) => (
              <option key={b.id} value={b.id}>
                {b.label} · {b.date}
              </option>
            ))}
          </optgroup>
        )}
      </select>
    )
  }

  return (
    <div className="space-y-3">
      {vault.locked && <VaultLockPanel />}

      {/* Filter pills + batch upload button */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1.5">
          {([
            ['all', 'All'],
            ['itinerary', 'Itinerary'],
            ['unlinked', 'Unlinked'],
            ['protected', 'Protected'],
          ] as const).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setFilter(key)}
              className={
                'rounded-full px-2.5 py-1 text-xs border ' +
                (filter === key
                  ? 'bg-[var(--color-pine)] text-white border-[var(--color-pine)]'
                  : 'border-[var(--color-border)] text-[var(--color-muted)] bg-[var(--color-surface)]')
              }
            >
              {label}
            </button>
          ))}
        </div>

        <div>
          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept="application/pdf,image/*,.html,.htm,text/html,text/plain"
            onChange={(e) => stageFiles(e.target.files)}
            className="sr-only"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="rounded-lg bg-[var(--color-pine)] text-white px-3 py-1.5 text-xs font-medium"
          >
            + Upload files
          </button>
        </div>
      </div>

      {/* Batch staging queue */}
      {staged.length > 0 && (
        <div className="rounded-xl border border-[var(--color-pine)] bg-[var(--color-surface)] p-3 space-y-2.5">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold">
              Ready to save ({staged.length} file{staged.length === 1 ? '' : 's'})
            </h3>
            <button
              type="button"
              onClick={() => setStaged([])}
              className="text-xs text-[var(--color-muted)] underline"
            >
              Clear
            </button>
          </div>
          {staged.map((item) => (
            <div key={item.key} className="rounded-lg border border-[var(--color-border)] p-2 space-y-1.5">
              <div className="flex items-center gap-2">
                <input
                  value={item.label}
                  onChange={(e) =>
                    setStaged((prev) => prev.map((s) => (s.key === item.key ? { ...s, label: e.target.value } : s)))
                  }
                  aria-label="Document label"
                  className="flex-1 min-w-0 rounded-lg border border-[var(--color-border)] px-2 py-1 text-xs"
                />
                <button
                  type="button"
                  aria-label="Remove staged file"
                  onClick={() => setStaged((prev) => prev.filter((s) => s.key !== item.key))}
                  className="text-xs text-[var(--color-muted)] px-1"
                >
                  ✕
                </button>
              </div>
              <div className="flex gap-2">
                <select
                  value={item.category}
                  aria-label="Document category"
                  onChange={(e) => {
                    const cat = e.target.value as VaultCategory
                    setStaged((prev) =>
                      prev.map((s) =>
                        s.key === item.key
                          ? { ...s, category: cat, protected: defaultProtectedForCategory(cat) || s.protected }
                          : s,
                      ),
                    )
                  }}
                  className="rounded-lg border border-[var(--color-border)] bg-[var(--color-surface)] px-2 py-1 text-xs shrink-0"
                >
                  {CATEGORIES.map((c) => (
                    <option key={c.value} value={c.value}>
                      {c.label}
                    </option>
                  ))}
                </select>
                <div className="flex-1 min-w-0">
                  {renderLinkSelect(
                    item.linkedId,
                    (linkedId) =>
                      setStaged((prev) => prev.map((s) => (s.key === item.key ? { ...s, linkedId } : s))),
                    'Link to record',
                  )}
                </div>
              </div>
              <label className="flex items-center gap-1.5 text-[11px] text-[var(--color-muted)]">
                <input
                  type="checkbox"
                  checked={item.protected}
                  onChange={(e) =>
                    setStaged((prev) =>
                      prev.map((s) => (s.key === item.key ? { ...s, protected: e.target.checked } : s)),
                    )
                  }
                />
                Protect with vault password
              </label>
            </div>
          ))}
          <button
            type="button"
            disabled={saving}
            onClick={() => void saveStaged()}
            className="w-full rounded-lg bg-[var(--color-pine)] text-white py-2 text-sm font-medium disabled:opacity-50"
          >
            {saving ? 'Saving…' : `Save ${staged.length} file${staged.length === 1 ? '' : 's'}`}
          </button>
        </div>
      )}

      {error && <p className="text-xs text-[var(--color-danger)]">{error}</p>}

      {loading ? (
        <p className="text-sm text-[var(--color-muted)]">Loading files…</p>
      ) : sorted.length === 0 ? (
        <div className="rounded-xl border border-dashed border-[var(--color-border)] p-5 text-center space-y-1">
          <p className="text-sm text-[var(--color-muted)]">No files here yet.</p>
          <p className="text-xs text-[var(--color-muted)]">
            Upload PDFs, screenshots, or an HTML itinerary above — or attach them directly from any flight, hotel, or booking.
          </p>
        </div>
      ) : (
        <div className="space-y-2">
          {sorted.map((f) => {
            const linked = getLinkedSummary(f)
            const urgent = linked?.date === today || linked?.date === tomorrow
            const isEditing = editingId === f.id
            return (
              <SwipeToDelete
                key={f.id}
                id={f.id}
                label={f.label}
                onDelete={() => deleteFile(f.id)}
                rightPanel={
                  <TripAssignment
                    tripId={f.tripId}
                    onChange={(tripId) => {
                      void updateFileMeta(f.id, { tripId })
                    }}
                  />
                }
              >
                <div className="rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-2 space-y-2">
                  <div className="flex items-center gap-2.5">
                    <button type="button" onClick={() => openVaultFile(f)} className="shrink-0">
                      <LazyThumb meta={f} />
                    </button>
                    <button
                      type="button"
                      onClick={() => openVaultFile(f)}
                      className="min-w-0 flex-1 text-left"
                    >
                      <p className="text-sm font-medium truncate">{f.label}</p>
                      <p className="text-xs text-[var(--color-muted)] truncate">
                        {categoryLabel(f.category)} · {formatBytes(f.size)}
                        {linked && (
                          <span className={urgent ? ' text-[var(--color-pine)] font-semibold' : ''}>
                            {' '}· {linked.label}
                          </span>
                        )}
                      </p>
                    </button>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => setEditingId(isEditing ? null : f.id)}
                        className="text-xs text-[var(--color-pine)] underline"
                      >
                        {isEditing ? 'Done' : 'Edit'}
                      </button>
                      <button
                        type="button"
                        onClick={() => requestOpen(f.id)}
                        className="text-xs text-[var(--color-amber)]"
                      >
                        Remove
                      </button>
                    </div>
                  </div>
                  {isEditing && (
                    <div className="pt-2 border-t border-dashed border-[var(--color-border)] space-y-1.5">
                      <input
                        defaultValue={f.label}
                        onBlur={(e) => {
                          if (e.target.value.trim() && e.target.value.trim() !== f.label) {
                            void updateFileMeta(f.id, { label: e.target.value })
                          }
                        }}
                        aria-label="Rename file"
                        className="w-full rounded-lg border border-[var(--color-border)] px-2 py-1 text-xs"
                      />
                      {renderLinkSelect(
                        f.linkedId ?? '',
                        (next) => {
                          void updateFileMeta(f.id, {
                            linkedId: next || undefined,
                            linkedIds: next ? [next] : undefined,
                          })
                        },
                        'Link file to record',
                      )}
                      <div className="flex items-center justify-between text-xs pt-0.5">
                        <button
                          type="button"
                          onClick={() => void toggleProtection(f)}
                          className="text-[var(--color-pine)] underline"
                        >
                          {f.protected ? 'Remove vault password lock' : 'Move to protected vault'}
                        </button>
                        <button
                          type="button"
                          onClick={() => requestOpen(f.id, 'trip')}
                          className="text-[var(--color-muted)] underline"
                        >
                          Change trip
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </SwipeToDelete>
            )
          })}
        </div>
      )}
    </div>
  )
}
