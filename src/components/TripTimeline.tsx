import { useMemo, useState } from 'react'
import { useSavedFlights, type SavedFlight } from '../lib/flights'
import { useSavedHotels, type SavedHotel } from '../lib/hotels'
import { CATEGORY_EMOJI, useSavedBookings, type Booking } from '../lib/bookings'
import { openVaultFile, useVaultFiles } from '../lib/fileVault'
import { tripMatches, useActiveTrip } from '../lib/trips'
import { formatFriendlyDate, localDateStr, localTomorrowStr } from '../lib/dateUtils'
import { CopyPill } from './CopyPill'
import { LinkedFiles } from './LinkedFiles'
import { InlineAttachButton } from './InlineAttachButton'
import { ShowToDriver } from './ShowToDriver'

type TimelineEntry =
  | { kind: 'flight'; date: string; time: string; id: string; item: SavedFlight }
  | { kind: 'hotel-in'; date: string; time: string; id: string; item: SavedHotel }
  | { kind: 'hotel-out'; date: string; time: string; id: string; item: SavedHotel }
  | { kind: 'booking'; date: string; time: string; id: string; item: Booking }

interface Props {
  onOpenAdd: () => void
}

export function TripTimeline({ onOpenAdd }: Props) {
  const [flights] = useSavedFlights()
  const [hotels] = useSavedHotels()
  const [bookings] = useSavedBookings()
  const { files } = useVaultFiles()
  const { activeTripId, activeTrip } = useActiveTrip()
  const [showPast, setShowPast] = useState(false)
  const [driverView, setDriverView] = useState<{ name: string; address: string; mapsUrl?: string } | null>(null)

  const today = localDateStr()
  const tomorrow = localTomorrowStr()

  const itineraries = useMemo(
    () =>
      files
        .filter((f) => f.category === 'itinerary' && tripMatches(f, activeTripId))
        .sort((a, b) => b.savedAt.localeCompare(a.savedAt)),
    [files, activeTripId],
  )

  const entries = useMemo(() => {
    const out: TimelineEntry[] = []
    for (const f of flights) {
      if (!tripMatches(f, activeTripId)) continue
      out.push({ kind: 'flight', date: f.date, time: f.departureTime ?? '99:99', id: `f-${f.id}`, item: f })
    }
    for (const h of hotels) {
      if (!tripMatches(h, activeTripId)) continue
      if (h.checkIn) {
        out.push({ kind: 'hotel-in', date: h.checkIn, time: h.checkInTime ?? '15:00', id: `hi-${h.id}`, item: h })
      }
      if (h.checkOut) {
        out.push({ kind: 'hotel-out', date: h.checkOut, time: h.checkOutTime ?? '11:00', id: `ho-${h.id}`, item: h })
      }
    }
    for (const b of bookings) {
      if (!tripMatches(b, activeTripId)) continue
      out.push({ kind: 'booking', date: b.date, time: b.time ?? '99:99', id: `b-${b.id}`, item: b })
    }
    out.sort((a, b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time))
    return out
  }, [flights, hotels, bookings, activeTripId])

  const upcomingGroups = useMemo(() => {
    const map = new Map<string, TimelineEntry[]>()
    for (const e of entries) {
      if (e.date < today) continue
      const list = map.get(e.date) ?? []
      list.push(e)
      map.set(e.date, list)
    }
    return [...map.entries()]
  }, [entries, today])

  const pastGroups = useMemo(() => {
    const map = new Map<string, TimelineEntry[]>()
    for (const e of entries) {
      if (e.date >= today) continue
      const list = map.get(e.date) ?? []
      list.push(e)
      map.set(e.date, list)
    }
    return [...map.entries()].reverse()
  }, [entries, today])

  function renderEntry(entry: TimelineEntry) {
    if (entry.kind === 'flight') {
      const f = entry.item
      return (
        <div key={entry.id} className="rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-2.5 space-y-1">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="text-sm font-semibold tabular">
                <span aria-hidden>✈️</span> {f.flightIata}
                {(f.origin || f.destination) && (
                  <span className="font-normal text-[var(--color-muted)]"> · {f.origin || '?'} → {f.destination || '?'}</span>
                )}
              </p>
              <p className="text-xs text-[var(--color-muted)] tabular">
                {f.departureTime || '—'} → {f.arrivalTime || '—'}
                {f.arrivalDate && f.arrivalDate !== f.date ? ` (arr. ${f.arrivalDate})` : ''}
              </p>
            </div>
            <InlineAttachButton recordId={f.id} category="flight" tripId={f.tripId} />
          </div>
          {(f.confirmation || f.terminal || f.gate || f.seat) && (
            <div className="flex flex-wrap gap-1.5">
              {f.confirmation && <CopyPill value={f.confirmation} label="PNR" />}
              {f.terminal && <span className="rounded-full border border-[var(--color-border)] px-2 py-0.5 text-[11px]">T{f.terminal.replace(/^T/i, '')}</span>}
              {f.gate && <span className="rounded-full border border-[var(--color-border)] px-2 py-0.5 text-[11px]">Gate {f.gate}</span>}
              {f.seat && <span className="rounded-full border border-[var(--color-border)] px-2 py-0.5 text-[11px]">Seat {f.seat}</span>}
            </div>
          )}
          <LinkedFiles linkedId={f.id} />
        </div>
      )
    }

    if (entry.kind === 'hotel-in' || entry.kind === 'hotel-out') {
      const h = entry.item
      const isIn = entry.kind === 'hotel-in'
      return (
        <div key={entry.id} className="rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-2.5 space-y-1">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="text-sm font-semibold truncate">
                <span aria-hidden>🏨</span> {isIn ? 'Check in' : 'Check out'} · {h.name}
              </p>
              <p className="text-xs text-[var(--color-muted)] truncate">
                {isIn ? (h.checkInTime ? `From ${h.checkInTime}` : 'Check-in') : (h.checkOutTime ? `By ${h.checkOutTime}` : 'Check-out')}
                {h.city ? ` · ${h.city}` : ''}
              </p>
            </div>
            {isIn && <InlineAttachButton recordId={h.id} category="hotel" tripId={h.tripId} />}
          </div>
          {isIn && (
            <>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                {h.confirmation && <CopyPill value={h.confirmation} label="Ref" />}
                {h.address && (
                  <button
                    type="button"
                    onClick={() => setDriverView({ name: h.name, address: h.address, mapsUrl: h.mapsUrl })}
                    className="text-[var(--color-pine)] underline"
                  >
                    Show to driver
                  </button>
                )}
                {h.mapsUrl && (
                  <a href={h.mapsUrl} target="_blank" rel="noreferrer" className="text-[var(--color-pine)] underline">
                    Maps
                  </a>
                )}
              </div>
              <LinkedFiles linkedId={h.id} />
            </>
          )}
        </div>
      )
    }

    const b = entry.item
    return (
      <div key={entry.id} className="rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-2.5 space-y-1">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="text-sm font-semibold">
              <span aria-hidden>{CATEGORY_EMOJI[b.category]}</span>{' '}
              {b.time && <span className="tabular font-normal text-[var(--color-muted)]">{b.time} </span>}
              {b.label}
            </p>
            {b.category === 'train' && (b.origin || b.destination || b.coach || b.seat) && (
              <p className="text-xs text-[var(--color-muted)]">
                {[
                  b.origin || b.destination ? `${b.origin || '?'} → ${b.destination || '?'}` : '',
                  b.arrivalTime ? `arr. ${b.arrivalTime}` : '',
                  b.coach ? `Coach ${b.coach}` : '',
                  b.seat ? `Seat ${b.seat}` : '',
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </p>
            )}
            {b.location && <p className="text-xs text-[var(--color-muted)]">{b.location}</p>}
          </div>
          <InlineAttachButton recordId={b.id} category="booking" tripId={b.tripId} />
        </div>
        {b.confirmation && <CopyPill value={b.confirmation} label="Ref" />}
        <LinkedFiles linkedId={b.id} />
      </div>
    )
  }

  function dayHeading(date: string) {
    const badge = date === today ? 'Today' : date === tomorrow ? 'Tomorrow' : null
    return (
      <div className="flex items-center gap-2 pt-1 pb-1">
        <h3 className="text-xs font-semibold text-[var(--color-muted)] uppercase tracking-wide">
          {formatFriendlyDate(date)}
        </h3>
        {badge && (
          <span className="rounded-full bg-[var(--color-pine)] text-white px-2 py-0.5 text-[10px] font-medium">
            {badge}
          </span>
        )}
      </div>
    )
  }

  return (
    <div className="space-y-3">
      {itineraries.map((it) => (
        <button
          key={it.id}
          type="button"
          onClick={() => openVaultFile(it)}
          className="w-full rounded-xl border border-[var(--color-pine)] bg-[var(--color-pine-dim)]/25 p-3 flex items-center justify-between gap-2 text-left"
        >
          <div className="min-w-0">
            <p className="text-sm font-semibold truncate">🗺️ {it.label}</p>
            <p className="text-xs text-[var(--color-muted)]">Open offline day-by-day itinerary</p>
          </div>
          <span className="text-xs font-medium text-[var(--color-pine)] shrink-0">Open →</span>
        </button>
      ))}

      {entries.length === 0 ? (
        <div className="rounded-xl border border-dashed border-[var(--color-border)] p-6 text-center space-y-2">
          <p className="text-sm font-medium">
            {activeTrip ? `Nothing in “${activeTrip.name}” yet` : 'Your timeline is empty'}
          </p>
          <p className="text-xs text-[var(--color-muted)]">
            Load an AI-prepared Trip Data Pack (.zip / folder), paste confirmations, or add bookings manually.
          </p>
          <button
            type="button"
            onClick={onOpenAdd}
            className="rounded-xl bg-[var(--color-pine)] text-white px-4 py-2 text-sm font-medium"
          >
            + Add / Import
          </button>
        </div>
      ) : (
        <>
          {upcomingGroups.length === 0 && (
            <p className="text-xs text-[var(--color-muted)]">No upcoming dates. Expand past items below.</p>
          )}
          {upcomingGroups.map(([date, list]) => (
            <div key={date} className="space-y-1.5">
              {dayHeading(date)}
              {list.map(renderEntry)}
            </div>
          ))}

          {pastGroups.length > 0 && (
            <div className="pt-2">
              <button
                type="button"
                onClick={() => setShowPast((v) => !v)}
                className="text-xs text-[var(--color-muted)] underline"
              >
                {showPast ? 'Hide past dates' : `Show past (${pastGroups.reduce((n, [, l]) => n + l.length, 0)})`}
              </button>
              {showPast && (
                <div className="space-y-2 mt-2 opacity-80">
                  {pastGroups.map(([date, list]) => (
                    <div key={date} className="space-y-1.5">
                      {dayHeading(date)}
                      {list.map(renderEntry)}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </>
      )}

      {driverView && (
        <ShowToDriver
          name={driverView.name}
          address={driverView.address}
          mapsUrl={driverView.mapsUrl}
          onClose={() => setDriverView(null)}
        />
      )}
    </div>
  )
}
