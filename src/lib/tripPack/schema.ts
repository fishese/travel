import { redactSensitive, type SensitiveKind } from '../bookingImport/sensitive'
import { validDate, optionalDateValid, optionalTimeValid } from '../bookingImport/validation'
import type { BookingCategory } from '../bookings'
import type { VaultCategory } from '../fileVault'
import type {
  TripPackAttachmentRef,
  TripPackBooking,
  TripPackDocumentRef,
  TripPackFlight,
  TripPackHotel,
  TripPackItinerary,
  TripPackManifest,
  TripPackParseResult,
} from './types'

const BOOKING_CATEGORIES: BookingCategory[] = ['flight', 'train', 'tour', 'restaurant', 'show', 'car', 'other']
const VAULT_CATEGORIES: VaultCategory[] = ['flight', 'hotel', 'booking', 'identity', 'insurance', 'dive-cert', 'itinerary', 'other']

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

export function isTripPackJson(text: string): boolean {
  const trimmed = text.trim()
  if (!trimmed.startsWith('{')) return false
  try {
    const parsed = JSON.parse(trimmed) as unknown
    return isRecord(parsed) && parsed.format === 'travel-toolkit-pack'
  } catch {
    return false
  }
}

/** Normalizes a relative pack path and rejects absolute paths or traversal. */
export function normalizePackPath(raw: string): string | null {
  const slash = raw.replace(/\\/g, '/').trim()
  const stripped = slash.replace(/^\.\/+/, '')
  if (!stripped || stripped.startsWith('/') || /^[a-zA-Z]:/.test(stripped)) return null
  const parts = stripped.split('/')
  if (parts.some((p) => !p || p === '..' || p === '.')) {
    // Allow internal '.' segments cleanly, reject '..'
    if (parts.some((p) => p === '..')) return null
    const cleaned = parts.filter((p) => p && p !== '.')
    return cleaned.length > 0 ? cleaned.join('/') : null
  }
  return parts.join('/')
}

export function cleanFileLabel(path: string): string {
  const base = path.split('/').at(-1) ?? path
  return base.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ').trim() || base
}

function readOptionalString(
  obj: Record<string, unknown>,
  key: string,
  ctx: string,
  findings: Set<SensitiveKind>,
): { ok: true; value?: string } | { ok: false; error: string } {
  const raw = obj[key]
  if (raw === undefined || raw === null || raw === '') return { ok: true, value: undefined }
  if (typeof raw !== 'string') return { ok: false, error: `${ctx}.${key} must be a string.` }
  const scanned = redactSensitive(raw)
  for (const kind of scanned.findings) findings.add(kind)
  const trimmed = scanned.text.trim()
  return { ok: true, value: trimmed || undefined }
}

function readOptionalDate(obj: Record<string, unknown>, key: string, ctx: string): { ok: true; value?: string } | { ok: false; error: string } {
  const raw = obj[key]
  if (raw === undefined || raw === null || raw === '') return { ok: true, value: undefined }
  if (typeof raw !== 'string' || !optionalDateValid(raw)) {
    return { ok: false, error: `${ctx}.${key} must be a valid YYYY-MM-DD date.` }
  }
  return { ok: true, value: raw }
}

function readOptionalTime(obj: Record<string, unknown>, key: string, ctx: string): { ok: true; value?: string } | { ok: false; error: string } {
  const raw = obj[key]
  if (raw === undefined || raw === null || raw === '') return { ok: true, value: undefined }
  if (typeof raw !== 'string' || !optionalTimeValid(raw)) {
    return { ok: false, error: `${ctx}.${key} must be HH:mm in 24-hour time.` }
  }
  return { ok: true, value: raw }
}

function readAttachments(
  raw: unknown,
  ctx: string,
  findings: Set<SensitiveKind>,
): { ok: true; value: TripPackAttachmentRef[] } | { ok: false; error: string } {
  if (raw === undefined || raw === null) return { ok: true, value: [] }
  if (!Array.isArray(raw)) return { ok: false, error: `${ctx}.attachments must be an array.` }
  const out: TripPackAttachmentRef[] = []
  for (let i = 0; i < raw.length; i++) {
    const entry = raw[i]
    if (typeof entry === 'string') {
      const normalized = normalizePackPath(entry)
      if (!normalized) return { ok: false, error: `${ctx}.attachments[${i}] has an invalid file path.` }
      out.push({ file: normalized, label: cleanFileLabel(normalized) })
      continue
    }
    if (!isRecord(entry) || typeof entry.file !== 'string') {
      return { ok: false, error: `${ctx}.attachments[${i}] must be a path string or { file }.` }
    }
    const normalized = normalizePackPath(entry.file)
    if (!normalized) return { ok: false, error: `${ctx}.attachments[${i}].file has an invalid path.` }
    const labelRes = readOptionalString(entry, 'label', `${ctx}.attachments[${i}]`, findings)
    if (!labelRes.ok) return labelRes
    if (entry.protected !== undefined && typeof entry.protected !== 'boolean') {
      return { ok: false, error: `${ctx}.attachments[${i}].protected must be a boolean.` }
    }
    out.push({
      file: normalized,
      label: labelRes.value ?? cleanFileLabel(normalized),
      protected: entry.protected as boolean | undefined,
    })
  }
  return { ok: true, value: out }
}

function readStringList(
  raw: unknown,
  ctx: string,
  findings: Set<SensitiveKind>,
): { ok: true; value: string[] } | { ok: false; error: string } {
  if (raw === undefined || raw === null) return { ok: true, value: [] }
  if (!Array.isArray(raw) || raw.some((x) => typeof x !== 'string')) {
    return { ok: false, error: `${ctx} must be an array of strings.` }
  }
  const out: string[] = []
  for (const item of raw as string[]) {
    const scanned = redactSensitive(item)
    for (const kind of scanned.findings) findings.add(kind)
    const trimmed = scanned.text.trim()
    if (trimmed) out.push(trimmed)
  }
  return { ok: true, value: out }
}

export function parseTripPackManifest(input: string): TripPackParseResult {
  let data: unknown
  try {
    data = JSON.parse(input)
  } catch {
    return { ok: false, error: 'trip.json is not valid JSON.' }
  }

  if (!isRecord(data) || data.format !== 'travel-toolkit-pack') {
    return { ok: false, error: 'Expected format "travel-toolkit-pack".' }
  }
  if (data.version !== 2) {
    return { ok: false, error: 'Unsupported pack version. Expected version 2.' }
  }
  if (!isRecord(data.trip)) {
    return { ok: false, error: 'Missing required "trip" object.' }
  }

  const findings = new Set<SensitiveKind>()
  const warnings: string[] = []

  const tripName = readOptionalString(data.trip, 'name', 'trip', findings)
  if (!tripName.ok) return tripName
  if (!tripName.value) return { ok: false, error: 'trip.name is required.' }
  const tripDest = readOptionalString(data.trip, 'destination', 'trip', findings)
  if (!tripDest.ok) return tripDest
  const tripCountry = readOptionalString(data.trip, 'countryIso2', 'trip', findings)
  if (!tripCountry.ok) return tripCountry
  const tripCurrency = readOptionalString(data.trip, 'currency', 'trip', findings)
  if (!tripCurrency.ok) return tripCurrency
  const tripStart = readOptionalDate(data.trip, 'startDate', 'trip')
  if (!tripStart.ok) return tripStart
  const tripEnd = readOptionalDate(data.trip, 'endDate', 'trip')
  if (!tripEnd.ok) return tripEnd
  const tripNotes = readOptionalString(data.trip, 'notes', 'trip', findings)
  if (!tripNotes.ok) return tripNotes

  if (tripStart.value && tripEnd.value && tripEnd.value < tripStart.value) {
    return { ok: false, error: 'trip.endDate must be on or after trip.startDate.' }
  }
  if (tripCountry.value && !/^[A-Za-z]{2}$/.test(tripCountry.value)) {
    warnings.push('trip.countryIso2 should be a 2-letter ISO code (e.g. JP).')
  }
  if (tripCurrency.value && !/^[A-Za-z]{3}$/.test(tripCurrency.value)) {
    warnings.push('trip.currency should be a 3-letter currency code (e.g. JPY).')
  }

  let itinerary: TripPackItinerary | undefined
  if (data.itinerary !== undefined && data.itinerary !== null) {
    if (!isRecord(data.itinerary) || typeof data.itinerary.file !== 'string') {
      return { ok: false, error: 'itinerary must be an object with a file path.' }
    }
    const normalized = normalizePackPath(data.itinerary.file)
    if (!normalized) return { ok: false, error: 'itinerary.file has an invalid path.' }
    const titleRes = readOptionalString(data.itinerary, 'title', 'itinerary', findings)
    if (!titleRes.ok) return titleRes
    itinerary = { file: normalized, title: titleRes.value }
  }

  const flights: TripPackFlight[] = []
  if (data.flights !== undefined) {
    if (!Array.isArray(data.flights)) return { ok: false, error: 'flights must be an array.' }
    for (let i = 0; i < data.flights.length; i++) {
      const f = data.flights[i]
      const ctx = `flights[${i}]`
      if (!isRecord(f)) return { ok: false, error: `${ctx} must be an object.` }
      const flightNumber = readOptionalString(f, 'flightNumber', ctx, findings)
      if (!flightNumber.ok) return flightNumber
      if (!flightNumber.value) return { ok: false, error: `${ctx}.flightNumber is required.` }
      if (typeof f.date !== 'string' || !validDate(f.date)) {
        return { ok: false, error: `${ctx}.date must be a valid YYYY-MM-DD date.` }
      }
      const origin = readOptionalString(f, 'origin', ctx, findings)
      if (!origin.ok) return origin
      const destination = readOptionalString(f, 'destination', ctx, findings)
      if (!destination.ok) return destination
      const departureTime = readOptionalTime(f, 'departureTime', ctx)
      if (!departureTime.ok) return departureTime
      const arrivalTime = readOptionalTime(f, 'arrivalTime', ctx)
      if (!arrivalTime.ok) return arrivalTime
      const arrivalDate = readOptionalDate(f, 'arrivalDate', ctx)
      if (!arrivalDate.ok) return arrivalDate
      const confirmation = readOptionalString(f, 'confirmation', ctx, findings)
      if (!confirmation.ok) return confirmation
      const terminal = readOptionalString(f, 'terminal', ctx, findings)
      if (!terminal.ok) return terminal
      const gate = readOptionalString(f, 'gate', ctx, findings)
      if (!gate.ok) return gate
      const seat = readOptionalString(f, 'seat', ctx, findings)
      if (!seat.ok) return seat
      const passengers = readStringList(f.passengers, `${ctx}.passengers`, findings)
      if (!passengers.ok) return passengers
      const notes = readOptionalString(f, 'notes', ctx, findings)
      if (!notes.ok) return notes
      const attachments = readAttachments(f.attachments, ctx, findings)
      if (!attachments.ok) return attachments

      const originCode = origin.value?.toUpperCase()
      const destCode = destination.value?.toUpperCase()
      if (originCode && !/^[A-Z]{3}$/.test(originCode)) warnings.push(`${ctx}.origin should be a 3-letter airport code.`)
      if (destCode && !/^[A-Z]{3}$/.test(destCode)) warnings.push(`${ctx}.destination should be a 3-letter airport code.`)

      flights.push({
        flightNumber: flightNumber.value.toUpperCase().replace(/\s+/g, ''),
        date: f.date,
        origin: originCode && /^[A-Z]{3}$/.test(originCode) ? originCode : undefined,
        destination: destCode && /^[A-Z]{3}$/.test(destCode) ? destCode : undefined,
        departureTime: departureTime.value,
        arrivalTime: arrivalTime.value,
        arrivalDate: arrivalDate.value,
        confirmation: confirmation.value,
        terminal: terminal.value,
        gate: gate.value,
        seat: seat.value,
        passengers: passengers.value.length > 0 ? passengers.value : undefined,
        notes: notes.value,
        attachments: attachments.value.length > 0 ? attachments.value : undefined,
      })
    }
  }

  const hotels: TripPackHotel[] = []
  if (data.hotels !== undefined) {
    if (!Array.isArray(data.hotels)) return { ok: false, error: 'hotels must be an array.' }
    for (let i = 0; i < data.hotels.length; i++) {
      const h = data.hotels[i]
      const ctx = `hotels[${i}]`
      if (!isRecord(h)) return { ok: false, error: `${ctx} must be an object.` }
      const name = readOptionalString(h, 'name', ctx, findings)
      if (!name.ok) return name
      if (!name.value) return { ok: false, error: `${ctx}.name is required.` }
      const city = readOptionalString(h, 'city', ctx, findings)
      if (!city.ok) return city
      const address = readOptionalString(h, 'address', ctx, findings)
      if (!address.ok) return address
      const phone = readOptionalString(h, 'phone', ctx, findings)
      if (!phone.ok) return phone
      const checkIn = readOptionalDate(h, 'checkIn', ctx)
      if (!checkIn.ok) return checkIn
      const checkOut = readOptionalDate(h, 'checkOut', ctx)
      if (!checkOut.ok) return checkOut
      if (checkIn.value && checkOut.value && checkOut.value < checkIn.value) {
        return { ok: false, error: `${ctx}.checkOut must be on or after checkIn.` }
      }
      const checkInTime = readOptionalTime(h, 'checkInTime', ctx)
      if (!checkInTime.ok) return checkInTime
      const checkOutTime = readOptionalTime(h, 'checkOutTime', ctx)
      if (!checkOutTime.ok) return checkOutTime
      const confirmation = readOptionalString(h, 'confirmation', ctx, findings)
      if (!confirmation.ok) return confirmation
      const guests = readOptionalString(h, 'guests', ctx, findings)
      if (!guests.ok) return guests
      const price = readOptionalString(h, 'price', ctx, findings)
      if (!price.ok) return price
      const notes = readOptionalString(h, 'notes', ctx, findings)
      if (!notes.ok) return notes
      const attachments = readAttachments(h.attachments, ctx, findings)
      if (!attachments.ok) return attachments

      hotels.push({
        name: name.value,
        city: city.value,
        address: address.value,
        phone: phone.value,
        checkIn: checkIn.value,
        checkOut: checkOut.value,
        checkInTime: checkInTime.value,
        checkOutTime: checkOutTime.value,
        confirmation: confirmation.value,
        guests: guests.value,
        price: price.value,
        notes: notes.value,
        attachments: attachments.value.length > 0 ? attachments.value : undefined,
      })
    }
  }

  const bookings: TripPackBooking[] = []
  if (data.bookings !== undefined) {
    if (!Array.isArray(data.bookings)) return { ok: false, error: 'bookings must be an array.' }
    for (let i = 0; i < data.bookings.length; i++) {
      const b = data.bookings[i]
      const ctx = `bookings[${i}]`
      if (!isRecord(b)) return { ok: false, error: `${ctx} must be an object.` }
      const category = typeof b.category === 'string' ? b.category : ''
      if (!BOOKING_CATEGORIES.includes(category as BookingCategory)) {
        return { ok: false, error: `${ctx}.category "${category}" is not supported.` }
      }
      const label = readOptionalString(b, 'label', ctx, findings)
      if (!label.ok) return label
      if (!label.value) return { ok: false, error: `${ctx}.label is required.` }
      if (typeof b.date !== 'string' || !validDate(b.date)) {
        return { ok: false, error: `${ctx}.date must be a valid YYYY-MM-DD date.` }
      }
      const time = readOptionalTime(b, 'time', ctx)
      if (!time.ok) return time
      const operator = readOptionalString(b, 'operator', ctx, findings)
      if (!operator.ok) return operator
      const serviceNumber = readOptionalString(b, 'serviceNumber', ctx, findings)
      if (!serviceNumber.ok) return serviceNumber
      const origin = readOptionalString(b, 'origin', ctx, findings)
      if (!origin.ok) return origin
      const destination = readOptionalString(b, 'destination', ctx, findings)
      if (!destination.ok) return destination
      const arrivalDate = readOptionalDate(b, 'arrivalDate', ctx)
      if (!arrivalDate.ok) return arrivalDate
      const arrivalTime = readOptionalTime(b, 'arrivalTime', ctx)
      if (!arrivalTime.ok) return arrivalTime
      const coach = readOptionalString(b, 'coach', ctx, findings)
      if (!coach.ok) return coach
      const seat = readOptionalString(b, 'seat', ctx, findings)
      if (!seat.ok) return seat
      const confirmation = readOptionalString(b, 'confirmation', ctx, findings)
      if (!confirmation.ok) return confirmation
      const location = readOptionalString(b, 'location', ctx, findings)
      if (!location.ok) return location
      const notes = readOptionalString(b, 'notes', ctx, findings)
      if (!notes.ok) return notes
      const attachments = readAttachments(b.attachments, ctx, findings)
      if (!attachments.ok) return attachments

      bookings.push({
        category: category as BookingCategory,
        label: label.value,
        date: b.date,
        time: time.value,
        operator: operator.value,
        serviceNumber: serviceNumber.value,
        origin: origin.value,
        destination: destination.value,
        arrivalDate: arrivalDate.value,
        arrivalTime: arrivalTime.value,
        coach: coach.value,
        seat: seat.value,
        confirmation: confirmation.value,
        location: location.value,
        notes: notes.value,
        attachments: attachments.value.length > 0 ? attachments.value : undefined,
      })
    }
  }

  const documents: TripPackDocumentRef[] = []
  if (data.documents !== undefined) {
    if (!Array.isArray(data.documents)) return { ok: false, error: 'documents must be an array.' }
    for (let i = 0; i < data.documents.length; i++) {
      const d = data.documents[i]
      const ctx = `documents[${i}]`
      if (!isRecord(d) || typeof d.file !== 'string') {
        return { ok: false, error: `${ctx} must be an object with a file path.` }
      }
      const normalized = normalizePackPath(d.file)
      if (!normalized) return { ok: false, error: `${ctx}.file has an invalid path.` }
      const labelRes = readOptionalString(d, 'label', ctx, findings)
      if (!labelRes.ok) return labelRes
      let category: VaultCategory = 'other'
      if (d.category !== undefined && d.category !== null) {
        if (typeof d.category !== 'string' || !VAULT_CATEGORIES.includes(d.category as VaultCategory)) {
          return { ok: false, error: `${ctx}.category "${String(d.category)}" is not supported.` }
        }
        category = d.category as VaultCategory
      }
      if (d.protected !== undefined && typeof d.protected !== 'boolean') {
        return { ok: false, error: `${ctx}.protected must be a boolean.` }
      }
      documents.push({
        file: normalized,
        label: labelRes.value ?? cleanFileLabel(normalized),
        category,
        protected: d.protected as boolean | undefined,
      })
    }
  }

  const checklistRes = readStringList(data.checklist, 'checklist', findings)
  if (!checklistRes.ok) return checklistRes

  const sensitiveFindings = [...findings]
  if (sensitiveFindings.includes('passport')) warnings.push('Passport numbers were redacted from JSON text fields.')
  if (sensitiveFindings.includes('payment-card')) warnings.push('Payment card numbers were redacted from JSON text fields.')
  if (sensitiveFindings.includes('security-code')) warnings.push('Card security codes were redacted from JSON text fields.')

  const manifest: TripPackManifest = {
    format: 'travel-toolkit-pack',
    version: 2,
    trip: {
      name: tripName.value,
      destination: tripDest.value,
      countryIso2: tripCountry.value?.toUpperCase(),
      currency: tripCurrency.value?.toUpperCase(),
      startDate: tripStart.value,
      endDate: tripEnd.value,
      notes: tripNotes.value,
    },
    itinerary,
    flights,
    hotels,
    bookings,
    documents,
    checklist: checklistRes.value,
  }

  return { ok: true, manifest, sensitiveFindings, warnings }
}
