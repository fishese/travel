import { newBooking, type Booking } from '../bookings'
import { newFlight, type SavedFlight } from '../flights'
import { newHotel, type SavedHotel } from '../hotels'
import { defaultProtectedForCategory, deleteFile, saveFile, type VaultCategory } from '../fileVault'
import { newChecklistItem, newTrip, updateTrip, type Trip } from '../trips'
import { writeSettingsExternally } from '../useSetting'
import { bookingIdentity, flightIdentity, hotelIdentity } from '../bookingImport/duplicates'
import { cleanFileLabel } from './schema'
import type { LoadedTripPack } from './types'

export interface UnreferencedPackAssignment {
  path: string
  include: boolean
  label: string
  category: VaultCategory
  protected: boolean
}

export interface CommitTripPackOptions {
  targetTripId: 'create-new' | string
  includeFlights: boolean[]
  includeHotels: boolean[]
  includeBookings: boolean[]
  includeDocuments: boolean[]
  includeItinerary: boolean
  includeChecklist: boolean
  keepDuplicates: boolean
  unreferencedAssignments?: UnreferencedPackAssignment[]
}

export interface CommitTripPackResult {
  tripId: string
  tripName: string
  flightsAdded: number
  hotelsAdded: number
  bookingsAdded: number
  filesAdded: number
  skippedDuplicates: number
}

function readArray<T>(key: string): T[] {
  try {
    const raw = localStorage.getItem(key)
    const parsed = raw ? (JSON.parse(raw) as unknown) : []
    return Array.isArray(parsed) ? (parsed as T[]) : []
  } catch {
    return []
  }
}

export async function commitTripPack(
  loaded: LoadedTripPack,
  options: CommitTripPackOptions,
): Promise<CommitTripPackResult> {
  const { manifest, files } = loaded
  const existingTrips = readArray<Trip>('travel_trips')
  const existingFlights = readArray<SavedFlight>('travel_flights')
  const existingHotels = readArray<SavedHotel>('travel_hotels')
  const existingBookings = readArray<Booking>('travel_bookings')

  let targetTrip: Trip
  let nextTrips: Trip[]
  const checklistItems = options.includeChecklist ? manifest.checklist.map((text) => newChecklistItem(text)) : []

  if (options.targetTripId === 'create-new') {
    targetTrip = newTrip({
      name: manifest.trip.name,
      destination: manifest.trip.destination,
      countryIso2: manifest.trip.countryIso2,
      currency: manifest.trip.currency,
      startDate: manifest.trip.startDate,
      endDate: manifest.trip.endDate,
      notes: manifest.trip.notes,
      checklist: checklistItems.length > 0 ? checklistItems : undefined,
    })
    nextTrips = [...existingTrips, targetTrip]
  } else {
    const found = existingTrips.find((t) => t.id === options.targetTripId)
    if (!found) throw new Error('Selected trip could not be found.')
    const mergedChecklist = options.includeChecklist && checklistItems.length > 0
      ? [
          ...(found.checklist ?? []),
          ...checklistItems.filter((item) => !(found.checklist ?? []).some((e) => e.text.toLowerCase() === item.text.toLowerCase())),
        ]
      : found.checklist
    nextTrips = updateTrip(existingTrips, found.id, {
      destination: found.destination ?? manifest.trip.destination,
      countryIso2: found.countryIso2 ?? manifest.trip.countryIso2,
      currency: found.currency ?? manifest.trip.currency,
      startDate: found.startDate ?? manifest.trip.startDate,
      endDate: found.endDate ?? manifest.trip.endDate,
      notes: found.notes ?? manifest.trip.notes,
      checklist: mergedChecklist,
    })
    targetTrip = nextTrips.find((t) => t.id === found.id)!
  }

  const tripId = targetTrip.id
  const flightSeen = new Set(existingFlights.map(flightIdentity))
  const hotelSeen = new Set(existingHotels.map(hotelIdentity))
  const bookingSeen = new Set(existingBookings.map(bookingIdentity))

  let skippedDuplicates = 0
  const addedFlights: SavedFlight[] = []
  const addedHotels: SavedHotel[] = []
  const addedBookings: Booking[] = []

  // Group attachment links by file path so a single PDF referenced by two
  // flights is stored once with linkedIds: [flight1.id, flight2.id].
  interface PendingAttachment {
    path: string
    label: string
    category: VaultCategory
    protected: boolean
    linkedIds: string[]
  }
  const pendingAttachments = new Map<string, PendingAttachment>()

  function queueAttachment(path: string, category: VaultCategory, label?: string, isProtected?: boolean, linkedId?: string) {
    if (!files.has(path)) return
    const existing = pendingAttachments.get(path)
    if (existing) {
      if (linkedId && !existing.linkedIds.includes(linkedId)) existing.linkedIds.push(linkedId)
      if (isProtected) existing.protected = true
      return
    }
    pendingAttachments.set(path, {
      path,
      label: label?.trim() || cleanFileLabel(path),
      category,
      protected: isProtected ?? defaultProtectedForCategory(category),
      linkedIds: linkedId ? [linkedId] : [],
    })
  }

  manifest.flights.forEach((f, idx) => {
    if (!options.includeFlights[idx]) return
    const key = flightIdentity({ flightIata: f.flightNumber, date: f.date })
    if (!options.keepDuplicates && flightSeen.has(key)) {
      skippedDuplicates++
      return
    }
    flightSeen.add(key)
    const record = newFlight({
      tripId,
      flightIata: f.flightNumber,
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
      source: 'uploaded',
    })
    addedFlights.push(record)
    for (const att of f.attachments ?? []) {
      queueAttachment(att.file, 'flight', att.label, att.protected ?? false, record.id)
    }
  })

  manifest.hotels.forEach((h, idx) => {
    if (!options.includeHotels[idx]) return
    const key = hotelIdentity({ name: h.name, checkIn: h.checkIn })
    if (!options.keepDuplicates && hotelSeen.has(key)) {
      skippedDuplicates++
      return
    }
    hotelSeen.add(key)
    const record = newHotel({
      tripId,
      name: h.name,
      city: h.city ?? '',
      address: h.address,
      phone: h.phone,
      checkIn: h.checkIn,
      checkOut: h.checkOut,
      checkInTime: h.checkInTime,
      checkOutTime: h.checkOutTime,
      confirmation: h.confirmation,
      guests: h.guests,
      price: h.price,
      notes: h.notes,
      source: 'uploaded',
    })
    addedHotels.push(record)
    for (const att of h.attachments ?? []) {
      queueAttachment(att.file, 'hotel', att.label, att.protected ?? false, record.id)
    }
  })

  manifest.bookings.forEach((b, idx) => {
    if (!options.includeBookings[idx]) return
    const key = bookingIdentity({ category: b.category, label: b.label, date: b.date })
    if (!options.keepDuplicates && bookingSeen.has(key)) {
      skippedDuplicates++
      return
    }
    bookingSeen.add(key)
    const record = newBooking({
      tripId,
      category: b.category,
      label: b.label,
      date: b.date,
      time: b.time,
      operator: b.operator,
      serviceNumber: b.serviceNumber,
      origin: b.origin,
      destination: b.destination,
      arrivalDate: b.arrivalDate,
      arrivalTime: b.arrivalTime,
      coach: b.coach,
      seat: b.seat,
      confirmation: b.confirmation,
      location: b.location,
      notes: b.notes,
      source: 'uploaded',
    })
    addedBookings.push(record)
    for (const att of b.attachments ?? []) {
      queueAttachment(att.file, 'booking', att.label, att.protected ?? false, record.id)
    }
  })

  manifest.documents.forEach((d, idx) => {
    if (!options.includeDocuments[idx]) return
    const cat = d.category ?? 'other'
    queueAttachment(d.file, cat, d.label, d.protected ?? defaultProtectedForCategory(cat))
  })

  if (options.includeItinerary && manifest.itinerary && files.has(manifest.itinerary.file)) {
    const resolved = files.get(manifest.itinerary.file)!
    let title = manifest.itinerary.title
    if (!title) {
      const html = await resolved.file.text()
      title = html.match(/<title[^>]*>([^<]*)<\/title>/i)?.[1]?.trim() || cleanFileLabel(manifest.itinerary.file)
    }
    queueAttachment(manifest.itinerary.file, 'itinerary', title, false)
  }

  for (const extra of options.unreferencedAssignments ?? []) {
    if (!extra.include) continue
    queueAttachment(extra.path, extra.category, extra.label, extra.protected)
  }

  const uploadedIds: string[] = []
  try {
    for (const att of pendingAttachments.values()) {
      const resolved = files.get(att.path)
      if (!resolved) continue
      const saved = await saveFile(resolved.file, att.label, att.category, {
        tripId,
        protected: att.protected,
        linkedIds: att.linkedIds.length > 0 ? att.linkedIds : undefined,
      })
      uploadedIds.push(saved.id)
    }

    writeSettingsExternally({
      travel_trips: nextTrips,
      travel_flights: [...existingFlights, ...addedFlights],
      travel_hotels: [...existingHotels, ...addedHotels],
      travel_bookings: [...existingBookings, ...addedBookings],
      travel_active_trip: tripId,
    })
  } catch (err) {
    await Promise.allSettled(uploadedIds.map((id) => deleteFile(id)))
    throw err
  }

  return {
    tripId,
    tripName: targetTrip.name,
    flightsAdded: addedFlights.length,
    hotelsAdded: addedHotels.length,
    bookingsAdded: addedBookings.length,
    filesAdded: uploadedIds.length,
    skippedDuplicates,
  }
}
