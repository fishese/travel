import { useState } from 'react'
import type { FlightFieldInput } from '../lib/flights'
import { flightReady } from '../lib/bookingImport/storage'

interface Props {
  initial: FlightFieldInput
  onSave: (fields: FlightFieldInput) => void
  onCancel: () => void
}

export function FlightEditForm({ initial, onSave, onCancel }: Props) {
  const [flightIata, setFlightIata] = useState(initial.flightIata)
  const [date, setDate] = useState(initial.date)
  const [origin, setOrigin] = useState(initial.origin ?? '')
  const [destination, setDestination] = useState(initial.destination ?? '')
  const [departureTime, setDepartureTime] = useState(initial.departureTime ?? '')
  const [arrivalTime, setArrivalTime] = useState(initial.arrivalTime ?? '')
  const [arrivalDate, setArrivalDate] = useState(initial.arrivalDate ?? '')
  const [confirmation, setConfirmation] = useState(initial.confirmation ?? '')
  const [terminal, setTerminal] = useState(initial.terminal ?? '')
  const [gate, setGate] = useState(initial.gate ?? '')
  const [seat, setSeat] = useState(initial.seat ?? '')
  const [notes, setNotes] = useState(initial.notes ?? '')

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        <input
          value={flightIata}
          onChange={(e) => setFlightIata(e.target.value)}
          placeholder="Flight # (e.g. CX500)"
          className="flex-1 min-w-0 rounded-lg border border-[var(--color-border)] px-3 py-2 text-sm"
        />
        <input
          type="date"
          value={date}
          aria-label="Departure date"
          onChange={(e) => setDate(e.target.value)}
          className="flex-1 min-w-0 rounded-lg border border-[var(--color-border)] px-3 py-2 text-sm"
        />
      </div>
      <div className="flex flex-wrap gap-2">
        <input
          value={origin}
          onChange={(e) => setOrigin(e.target.value)}
          placeholder="From (e.g. HKG)"
          className="flex-1 min-w-0 rounded-lg border border-[var(--color-border)] px-3 py-2 text-sm"
        />
        <input
          type="time"
          value={departureTime}
          onChange={(e) => setDepartureTime(e.target.value)}
          aria-label="Departure time, local to origin"
          className="flex-1 min-w-0 rounded-lg border border-[var(--color-border)] px-3 py-2 text-sm"
        />
      </div>
      <div className="flex flex-wrap gap-2">
        <input
          value={destination}
          onChange={(e) => setDestination(e.target.value)}
          placeholder="To (e.g. NRT)"
          className="flex-1 min-w-0 rounded-lg border border-[var(--color-border)] px-3 py-2 text-sm"
        />
        <input
          type="time"
          value={arrivalTime}
          onChange={(e) => setArrivalTime(e.target.value)}
          aria-label="Arrival time, local to destination"
          className="flex-1 min-w-0 rounded-lg border border-[var(--color-border)] px-3 py-2 text-sm"
        />
        <input
          type="date"
          value={arrivalDate}
          onChange={(e) => setArrivalDate(e.target.value)}
          aria-label="Arrival date, local to destination"
          className="flex-1 min-w-0 rounded-lg border border-[var(--color-border)] px-3 py-2 text-sm"
        />
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        <input
          value={confirmation}
          onChange={(e) => setConfirmation(e.target.value)}
          placeholder="PNR / Ref"
          className="min-w-0 rounded-lg border border-[var(--color-border)] px-2.5 py-1.5 text-sm"
        />
        <input
          value={terminal}
          onChange={(e) => setTerminal(e.target.value)}
          placeholder="Terminal"
          className="min-w-0 rounded-lg border border-[var(--color-border)] px-2.5 py-1.5 text-sm"
        />
        <input
          value={gate}
          onChange={(e) => setGate(e.target.value)}
          placeholder="Gate"
          className="min-w-0 rounded-lg border border-[var(--color-border)] px-2.5 py-1.5 text-sm"
        />
        <input
          value={seat}
          onChange={(e) => setSeat(e.target.value)}
          placeholder="Seat"
          className="min-w-0 rounded-lg border border-[var(--color-border)] px-2.5 py-1.5 text-sm"
        />
      </div>
      <input
        value={notes}
        onChange={(e) => setNotes(e.target.value)}
        placeholder="Notes (optional)"
        className="w-full rounded-lg border border-[var(--color-border)] px-3 py-2 text-sm"
      />
      <div className="flex gap-2">
        <button
          type="button"
          onClick={() =>
            onSave({
              flightIata,
              date,
              origin,
              destination,
              departureTime,
              arrivalTime,
              arrivalDate,
              confirmation,
              terminal,
              gate,
              seat,
              passengers: initial.passengers,
              notes,
            })
          }
          disabled={!flightReady({ flightIata, date, departureTime, arrivalTime, arrivalDate })}
          className="flex-1 rounded-lg bg-[var(--color-pine)] text-white px-3 py-2 text-sm disabled:opacity-50"
        >
          Save
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="flex-1 rounded-lg border border-[var(--color-border)] px-3 py-2 text-sm"
        >
          Cancel
        </button>
      </div>
    </div>
  )
}
