import { useRef, useState } from 'react'
import { TripPackImport } from './TripPackImport'
import { ImportBookingSection } from './ImportBookingSection'
import { PasteParseBox } from './PasteParseBox'
import { TrainFields, type TrainDetails } from './TrainFields'
import { parseBookingDocument } from '../lib/bookingImport/textParse'
import { bookingReady, flightReady, hotelReady } from '../lib/bookingImport/storage'
import { hotelDateDefaults, trainDateDefaults } from '../lib/bookingImport/dateDefaults'
import type { DraftFlight } from '../lib/bookingImport/types'
import { newFlight, useSavedFlights } from '../lib/flights'
import { newHotel, useSavedHotels } from '../lib/hotels'
import { CATEGORY_EMOJI, CATEGORY_LABELS, newBooking, useSavedBookings, type BookingCategory } from '../lib/bookings'
import { saveFile, type VaultCategory } from '../lib/fileVault'
import { cleanFileLabel } from '../lib/tripPack/schema'
import { tripIdForNewRecord, useActiveTrip } from '../lib/trips'
import { localDateStr } from '../lib/dateUtils'
import { hapticConfirm } from '../lib/haptics'

export type AddSheetTab = 'pack' | 'paste' | 'manual'

interface Props {
  initialTab?: AddSheetTab
  onClose: () => void
  onToast?: (message: string) => void
}

const BOOKING_CATEGORIES = Object.keys(CATEGORY_EMOJI) as BookingCategory[]

async function attachFilesToRecord(files: File[], recordId: string, category: VaultCategory, tripId?: string) {
  for (const file of files) {
    await saveFile(file, cleanFileLabel(file.name), category, {
      tripId,
      linkedIds: [recordId],
      protected: false,
    })
  }
}

export function AddOrImportSheet({ initialTab = 'pack', onClose, onToast }: Props) {
  const [tab, setTab] = useState<AddSheetTab>(initialTab)
  const [manualKind, setManualKind] = useState<'flight' | 'hotel' | 'booking'>('flight')
  const { activeTripId } = useActiveTrip()
  const tripId = tripIdForNewRecord(activeTripId)

  const [, setFlights] = useSavedFlights()
  const [, setHotels] = useSavedHotels()
  const [, setBookings] = useSavedBookings()

  // Shared inline attachments for manual add
  const [attachments, setAttachments] = useState<File[]>([])
  const attachRef = useRef<HTMLInputElement>(null)
  const [parseNote, setParseNote] = useState('')
  const [saveError, setSaveError] = useState('')
  const [saving, setSaving] = useState(false)

  // Flight fields + multi-leg support
  const [flightIata, setFlightIata] = useState('')
  const [fDate, setFDate] = useState(() => localDateStr())
  const [fOrigin, setFOrigin] = useState('')
  const [fDest, setFDest] = useState('')
  const [fDepTime, setFDepTime] = useState('')
  const [fArrTime, setFArrTime] = useState('')
  const [fArrDate, setFArrDate] = useState('')
  const [fConfirm, setFConfirm] = useState('')
  const [fTerminal, setFTerminal] = useState('')
  const [fGate, setFGate] = useState('')
  const [fSeat, setFSeat] = useState('')
  const [fNotes, setFNotes] = useState('')
  const [multiFlights, setMultiFlights] = useState<Array<DraftFlight & { include: boolean }>>([])

  // Hotel fields
  const [hName, setHName] = useState('')
  const [hCity, setHCity] = useState('')
  const [hAddress, setHAddress] = useState('')
  const [hPhone, setHPhone] = useState('')
  const [hCheckIn, setHCheckIn] = useState('')
  const [hCheckOut, setHCheckOut] = useState('')
  const [hCheckInTime, setHCheckInTime] = useState('')
  const [hConfirm, setHConfirm] = useState('')
  const [hNotes, setHNotes] = useState('')

  // Booking fields
  const [bCat, setBCat] = useState<BookingCategory>('train')
  const [bLabel, setBLabel] = useState('')
  const [bDate, setBDate] = useState(() => localDateStr())
  const [bTime, setBTime] = useState('')
  const [bConfirm, setBConfirm] = useState('')
  const [bLocation, setBLocation] = useState('')
  const [bNotes, setBNotes] = useState('')
  const [bJourney, setBJourney] = useState<TrainDetails>({})

  function handlePasteFlight(text: string) {
    const parsed = parseBookingDocument(text)
    if (parsed.flights.length === 0) {
      setMultiFlights([])
      setParseNote(parsed.warnings[0] ?? 'No flight found in that text.')
      return
    }
    if (parsed.flights.length > 1) {
      setMultiFlights(parsed.flights.map((f) => ({ ...f, include: true })))
      setParseNote(`Found ${parsed.flights.length} flights — review and save all legs below.`)
      return
    }
    const f = parsed.flights[0]
    setMultiFlights([])
    setFlightIata(f.flightIata)
    setFDate(f.date)
    setFOrigin(f.origin)
    setFDest(f.destination)
    setFDepTime(f.departureTime)
    setFArrTime(f.arrivalTime)
    setFArrDate(f.arrivalDate)
    setFConfirm(f.confirmation ?? '')
    setFTerminal(f.terminal ?? '')
    setFGate(f.gate ?? '')
    setFSeat(f.seat ?? '')
    setFNotes(f.notes)
    setParseNote(f.warnings.join(' '))
  }

  function handlePasteHotel(text: string) {
    const parsed = parseBookingDocument(text)
    const h = parsed.hotels[0] ? hotelDateDefaults(parsed.hotels[0]) : undefined
    if (!h) {
      setParseNote(parsed.warnings[0] ?? 'No hotel found in that text.')
      return
    }
    setHName(h.name)
    setHCity(h.city)
    setHAddress(h.address)
    setHPhone(h.phone)
    setHCheckIn(h.checkIn)
    setHCheckOut(h.checkOut)
    setHCheckInTime(h.checkInTime ?? '')
    setHConfirm(h.confirmation ?? '')
    setHNotes(h.notes)
    setParseNote(h.warnings.join(' '))
  }

  function handlePasteBooking(text: string) {
    const parsed = parseBookingDocument(text)
    const b = parsed.bookings[0]
    if (!b) {
      setParseNote(parsed.warnings[0] ?? 'No booking found in that text.')
      return
    }
    setBCat(b.category)
    setBLabel(b.label)
    setBDate(b.date)
    setBTime(b.time)
    setBConfirm(b.confirmation ?? '')
    setBNotes(b.notes)
    setBJourney(trainDateDefaults(b))
    setParseNote(b.warnings.join(' '))
  }

  async function saveManualFlight() {
    setSaving(true)
    setSaveError('')
    try {
      const selectedMulti = multiFlights.filter((f) => f.include)
      if (selectedMulti.length > 0) {
        if (!selectedMulti.every((f) => flightReady(f))) {
          setSaveError('Please fill a valid date and flight number for every selected leg.')
          return
        }
        const created = selectedMulti.map((f) =>
          newFlight({
            tripId,
            flightIata: f.flightIata,
            date: f.date,
            origin: f.origin,
            destination: f.destination,
            departureTime: f.departureTime,
            arrivalTime: f.arrivalTime,
            arrivalDate: f.arrivalDate,
            confirmation: f.confirmation,
            terminal: f.terminal,
            gate: f.gate,
            seat: f.seat,
            passengers: f.passengers,
            notes: f.notes,
            source: 'pasted',
          }),
        )
        setFlights((prev) => [...prev, ...created])
        if (attachments.length > 0) {
          for (const file of attachments) {
            await saveFile(file, cleanFileLabel(file.name), 'flight', {
              tripId,
              linkedIds: created.map((r) => r.id),
              protected: false,
            })
          }
        }
        hapticConfirm()
        onToast?.(`Added ${created.length} flight${created.length === 1 ? '' : 's'}.`)
        onClose()
        return
      }

      if (!flightReady({ flightIata, date: fDate, departureTime: fDepTime, arrivalTime: fArrTime, arrivalDate: fArrDate })) return
      const record = newFlight({
        tripId,
        flightIata,
        date: fDate,
        origin: fOrigin,
        destination: fDest,
        departureTime: fDepTime,
        arrivalTime: fArrTime,
        arrivalDate: fArrDate,
        confirmation: fConfirm,
        terminal: fTerminal,
        gate: fGate,
        seat: fSeat,
        notes: fNotes,
        source: parseNote ? 'pasted' : 'manual',
      })
      setFlights((prev) => [...prev, record])
      if (attachments.length > 0) await attachFilesToRecord(attachments, record.id, 'flight', tripId)
      hapticConfirm()
      onToast?.(`Added flight ${record.flightIata}.`)
      onClose()
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Could not save flight or attachment.')
    } finally {
      setSaving(false)
    }
  }

  async function saveManualHotel() {
    if (!hotelReady({ name: hName, checkIn: hCheckIn, checkOut: hCheckOut })) return
    setSaving(true)
    setSaveError('')
    try {
      const record = newHotel({
        tripId,
        name: hName,
        city: hCity,
        address: hAddress,
        phone: hPhone,
        checkIn: hCheckIn,
        checkOut: hCheckOut,
        checkInTime: hCheckInTime,
        confirmation: hConfirm,
        notes: hNotes,
        source: 'manual',
      })
      setHotels((prev) => [...prev, record])
      if (attachments.length > 0) await attachFilesToRecord(attachments, record.id, 'hotel', tripId)
      hapticConfirm()
      onToast?.(`Added hotel ${record.name}.`)
      onClose()
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Could not save hotel or attachment.')
    } finally {
      setSaving(false)
    }
  }

  async function saveManualBooking() {
    if (!bookingReady({ ...bJourney, label: bLabel, date: bDate, time: bTime })) return
    setSaving(true)
    setSaveError('')
    try {
      const record = newBooking({
        ...bJourney,
        tripId,
        category: bCat,
        label: bLabel,
        date: bDate,
        time: bTime,
        confirmation: bConfirm,
        location: bLocation,
        notes: bNotes,
        source: 'manual',
      })
      setBookings((prev) => [...prev, record])
      if (attachments.length > 0) await attachFilesToRecord(attachments, record.id, 'booking', tripId)
      hapticConfirm()
      onToast?.(`Added ${record.label}.`)
      onClose()
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Could not save booking or attachment.')
    } finally {
      setSaving(false)
    }
  }

  const inputClass = 'w-full min-w-0 rounded-lg border border-[var(--color-border)] bg-[var(--color-paper)] px-2.5 py-2 text-sm'

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Add or import"
      className="fixed inset-0 z-50 bg-black/40 flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md max-h-[90vh] overflow-y-auto rounded-t-2xl sm:rounded-2xl bg-[var(--color-surface)] border border-[var(--color-border)] p-4 space-y-3"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold">Add / Import</h2>
          <button type="button" onClick={onClose} className="text-xs text-[var(--color-muted)] underline">
            Close
          </button>
        </div>

        <div className="grid grid-cols-3 gap-1 rounded-xl bg-[var(--color-paper)] p-1 border border-[var(--color-border)]">
          {([
            ['pack', 'Trip Pack'],
            ['paste', 'Paste / PDFs'],
            ['manual', 'Quick Add'],
          ] as const).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setTab(key)}
              className={
                'rounded-lg py-1.5 text-xs font-medium transition-colors ' +
                (tab === key ? 'bg-[var(--color-pine)] text-white' : 'text-[var(--color-muted)]')
              }
            >
              {label}
            </button>
          ))}
        </div>

        {tab === 'pack' && (
          <TripPackImport
            onComplete={(summary) => {
              onToast?.(summary)
              onClose()
            }}
          />
        )}

        {tab === 'paste' && <ImportBookingSection embedded />}

        {tab === 'manual' && (
          <div className="space-y-2.5">
            <div className="flex gap-1.5">
              {([
                ['flight', '✈️ Flight'],
                ['hotel', '🏨 Hotel'],
                ['booking', '🎟️ Booking'],
              ] as const).map(([kind, label]) => (
                <button
                  key={kind}
                  type="button"
                  onClick={() => {
                    setManualKind(kind)
                    setParseNote('')
                    setMultiFlights([])
                  }}
                  className={
                    'flex-1 rounded-full border py-1 text-xs ' +
                    (manualKind === kind
                      ? 'bg-[var(--color-pine)] text-white border-[var(--color-pine)]'
                      : 'border-[var(--color-border)] text-[var(--color-muted)]')
                  }
                >
                  {label}
                </button>
              ))}
            </div>

            {manualKind === 'flight' && (
              <div className="space-y-2">
                <PasteParseBox
                  placeholder="Paste one or multiple flight legs…"
                  onParse={handlePasteFlight}
                />
                {parseNote && <p className="text-xs text-[var(--color-amber)]">{parseNote}</p>}

                {multiFlights.length > 0 ? (
                  <div className="space-y-1.5">
                    {multiFlights.map((leg, i) => {
                      const ready = flightReady(leg)
                      return (
                        <div
                          key={i}
                          className={
                            'flex items-start gap-2 rounded-lg border p-2 text-xs ' +
                            (leg.include && !ready ? 'border-[var(--color-amber)]' : 'border-[var(--color-border)]')
                          }
                        >
                          <input
                            type="checkbox"
                            checked={leg.include}
                            onChange={(e) =>
                              setMultiFlights((prev) =>
                                prev.map((row, idx) => (idx === i ? { ...row, include: e.target.checked } : row)),
                              )
                            }
                            className="mt-0.5"
                          />
                          <div className="min-w-0 flex-1 space-y-1">
                            <p className="font-semibold tabular">
                              {leg.flightIata} · {leg.origin || '?'} {leg.departureTime} → {leg.destination || '?'} {leg.arrivalTime}
                              {leg.confirmation ? ` · PNR ${leg.confirmation}` : ''}
                            </p>
                            <input
                              type="date"
                              value={leg.date}
                              aria-label={`Departure date for ${leg.flightIata}`}
                              onChange={(e) =>
                                setMultiFlights((prev) =>
                                  prev.map((row, idx) => (idx === i ? { ...row, date: e.target.value } : row)),
                                )
                              }
                              className="w-full rounded border border-[var(--color-border)] bg-[var(--color-paper)] px-2 py-1 text-xs"
                            />
                            {leg.include && !ready && (
                              <p className="text-[11px] text-[var(--color-amber)]">Enter a valid departure date to save this leg.</p>
                            )}
                          </div>
                        </div>
                      )
                    })}
                  </div>
                ) : (
                  <>
                    <div className="flex gap-2">
                      <input value={flightIata} onChange={(e) => setFlightIata(e.target.value)} placeholder="Flight # (e.g. CX500)" className={inputClass} />
                      <input type="date" value={fDate} aria-label="Departure date" onChange={(e) => setFDate(e.target.value)} className={inputClass} />
                    </div>
                    <div className="flex gap-2">
                      <input value={fOrigin} onChange={(e) => setFOrigin(e.target.value)} placeholder="From (HKG)" className={inputClass} />
                      <input type="time" value={fDepTime} aria-label="Departure time" onChange={(e) => setFDepTime(e.target.value)} className={inputClass} />
                    </div>
                    <div className="flex gap-2">
                      <input value={fDest} onChange={(e) => setFDest(e.target.value)} placeholder="To (NRT)" className={inputClass} />
                      <input type="time" value={fArrTime} aria-label="Arrival time" onChange={(e) => setFArrTime(e.target.value)} className={inputClass} />
                      <input type="date" value={fArrDate} aria-label="Arrival date" onChange={(e) => setFArrDate(e.target.value)} className={inputClass} />
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      <input value={fConfirm} onChange={(e) => setFConfirm(e.target.value)} placeholder="PNR" className={inputClass} />
                      <input value={fTerminal} onChange={(e) => setFTerminal(e.target.value)} placeholder="Terminal" className={inputClass} />
                      <input value={fGate} onChange={(e) => setFGate(e.target.value)} placeholder="Gate" className={inputClass} />
                      <input value={fSeat} onChange={(e) => setFSeat(e.target.value)} placeholder="Seat" className={inputClass} />
                    </div>
                    <input value={fNotes} onChange={(e) => setFNotes(e.target.value)} placeholder="Notes (optional)" className={inputClass} />
                  </>
                )}
              </div>
            )}

            {manualKind === 'hotel' && (
              <div className="space-y-2">
                <PasteParseBox placeholder="Paste a hotel confirmation…" onParse={handlePasteHotel} />
                {parseNote && <p className="text-xs text-[var(--color-amber)]">{parseNote}</p>}
                <div className="flex gap-2">
                  <input value={hName} onChange={(e) => setHName(e.target.value)} placeholder="Hotel name" className={inputClass} />
                  <input value={hCity} onChange={(e) => setHCity(e.target.value)} placeholder="City" className={inputClass} />
                </div>
                <input value={hAddress} onChange={(e) => setHAddress(e.target.value)} placeholder="Address" className={inputClass} />
                <div className="flex gap-2">
                  <input
                    type="date"
                    value={hCheckIn}
                    aria-label="Check-in"
                    onChange={(e) => {
                      const next = e.target.value
                      setHCheckIn(next)
                      setHCheckOut((prev) => hotelDateDefaults({ checkIn: next, checkOut: prev }).checkOut ?? '')
                    }}
                    className={inputClass}
                  />
                  <input type="date" value={hCheckOut} aria-label="Check-out" onChange={(e) => setHCheckOut(e.target.value)} className={inputClass} />
                </div>
                <div className="flex gap-2">
                  <input value={hConfirm} onChange={(e) => setHConfirm(e.target.value)} placeholder="Confirmation #" className={inputClass} />
                  <input type="time" value={hCheckInTime} aria-label="Check-in time" onChange={(e) => setHCheckInTime(e.target.value)} className={inputClass} />
                </div>
                <input value={hPhone} onChange={(e) => setHPhone(e.target.value)} placeholder="Phone (optional)" className={inputClass} />
                <input value={hNotes} onChange={(e) => setHNotes(e.target.value)} placeholder="Notes (optional)" className={inputClass} />
              </div>
            )}

            {manualKind === 'booking' && (
              <div className="space-y-2">
                <PasteParseBox placeholder="Paste a train, tour, restaurant, or ticket…" onParse={handlePasteBooking} />
                {parseNote && <p className="text-xs text-[var(--color-amber)]">{parseNote}</p>}
                <div className="flex flex-wrap gap-1.5">
                  {BOOKING_CATEGORIES.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => {
                        setBCat(c)
                        if (c === 'train') setBJourney((prev) => trainDateDefaults({ ...prev, category: c, date: bDate }))
                      }}
                      className={
                        'rounded-full px-2.5 py-0.5 text-xs border ' +
                        (bCat === c
                          ? 'bg-[var(--color-pine)] text-white border-[var(--color-pine)]'
                          : 'border-[var(--color-border)] text-[var(--color-muted)]')
                      }
                    >
                      {CATEGORY_EMOJI[c]} {CATEGORY_LABELS[c]}
                    </button>
                  ))}
                </div>
                <input value={bLabel} onChange={(e) => setBLabel(e.target.value)} placeholder="Title (e.g. Nozomi 123)" className={inputClass} />
                <div className="flex gap-2">
                  <input
                    type="date"
                    value={bDate}
                    aria-label="Booking date"
                    onChange={(e) => {
                      const next = e.target.value
                      setBDate(next)
                      setBJourney((prev) => trainDateDefaults({ ...prev, category: bCat, date: next }))
                    }}
                    className={inputClass}
                  />
                  <input type="time" value={bTime} aria-label="Booking time" onChange={(e) => setBTime(e.target.value)} className={inputClass} />
                </div>
                <div className="flex gap-2">
                  <input value={bConfirm} onChange={(e) => setBConfirm(e.target.value)} placeholder="Confirmation #" className={inputClass} />
                  <input value={bLocation} onChange={(e) => setBLocation(e.target.value)} placeholder="Location (optional)" className={inputClass} />
                </div>
                {bCat === 'train' && <TrainFields value={bJourney} onChange={setBJourney} />}
                <input value={bNotes} onChange={(e) => setBNotes(e.target.value)} placeholder="Notes (optional)" className={inputClass} />
              </div>
            )}

            {/* Inline multi-file attach right during creation */}
            <div className="rounded-lg border border-dashed border-[var(--color-border)] p-2.5 space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-xs text-[var(--color-muted)]">
                  {attachments.length > 0
                    ? `${attachments.length} file${attachments.length === 1 ? '' : 's'} attached`
                    : 'Attach PDFs or screenshots (optional)'}
                </span>
                <button
                  type="button"
                  onClick={() => attachRef.current?.click()}
                  className="text-xs text-[var(--color-pine)] underline"
                >
                  📎 Choose files
                </button>
              </div>
              <input
                ref={attachRef}
                type="file"
                multiple
                accept="application/pdf,image/*"
                onChange={(e) => {
                  if (e.target.files) setAttachments((prev) => [...prev, ...Array.from(e.target.files!)])
                  if (attachRef.current) attachRef.current.value = ''
                }}
                className="sr-only"
              />
              {attachments.length > 0 && (
                <div className="flex flex-wrap gap-1">
                  {attachments.map((f, idx) => (
                    <span
                      key={idx}
                      className="inline-flex items-center gap-1 rounded-full bg-[var(--color-paper)] border border-[var(--color-border)] px-2 py-0.5 text-[11px]"
                    >
                      <span className="max-w-[9rem] truncate">{f.name}</span>
                      <button
                        type="button"
                        onClick={() => setAttachments((prev) => prev.filter((_, i) => i !== idx))}
                        className="text-[var(--color-muted)]"
                      >
                        ✕
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>

            {saveError && (
              <p role="alert" className="text-xs text-[var(--color-danger)]">
                {saveError}
              </p>
            )}

            <button
              type="button"
              disabled={
                saving ||
                (manualKind === 'flight' &&
                  (multiFlights.length > 0
                    ? !multiFlights.some((f) => f.include) || !multiFlights.filter((f) => f.include).every((f) => flightReady(f))
                    : !flightReady({ flightIata, date: fDate, departureTime: fDepTime, arrivalTime: fArrTime, arrivalDate: fArrDate }))) ||
                (manualKind === 'hotel' && !hotelReady({ name: hName, checkIn: hCheckIn, checkOut: hCheckOut })) ||
                (manualKind === 'booking' && !bookingReady({ ...bJourney, label: bLabel, date: bDate, time: bTime }))
              }
              onClick={() =>
                void (manualKind === 'flight'
                  ? saveManualFlight()
                  : manualKind === 'hotel'
                    ? saveManualHotel()
                    : saveManualBooking())
              }
              className="w-full rounded-xl bg-[var(--color-pine)] text-white py-2.5 text-sm font-semibold disabled:opacity-50"
            >
              {saving
                ? 'Saving…'
                : manualKind === 'flight' && multiFlights.length > 0
                  ? `Save ${multiFlights.filter((f) => f.include).length} flight${multiFlights.filter((f) => f.include).length === 1 ? '' : 's'}`
                  : `Save ${manualKind}`}
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
