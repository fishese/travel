import type { Booking } from '../bookings'
import type { SavedFlight } from '../flights'
import type { SavedHotel } from '../hotels'
import { countTripFiles, listFiles, type VaultFile } from '../fileVault'
import type { Trip } from '../trips'
import { buildZipBytes } from './zip'
import type { TripPackAttachmentRef, TripPackManifest } from './types'

function slugify(name: string, fallback = 'attachment'): string {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || fallback
}

function extForMime(mimeType: string, fallback = ''): string {
  if (mimeType === 'application/pdf') return '.pdf'
  if (mimeType.includes('html')) return '.html'
  if (mimeType === 'image/png') return '.png'
  if (mimeType === 'image/jpeg') return '.jpg'
  if (mimeType === 'image/webp') return '.webp'
  if (mimeType === 'application/json') return '.json'
  if (mimeType === 'text/plain') return '.txt'
  return fallback
}

function packPathForFile(file: VaultFile, used: Set<string>): string {
  const isItinerary = file.category === 'itinerary'
  const folder = isItinerary ? '' : 'attachments/'
  const base = isItinerary ? 'itinerary' : slugify(file.label, 'attachment')
  const ext = isItinerary ? '.html' : extForMime(file.mimeType, '')
  let candidate = `${folder}${base}${ext}`
  let counter = 2
  while (used.has(candidate)) {
    candidate = `${folder}${base}-${counter}${ext}`
    counter++
  }
  used.add(candidate)
  return candidate
}

function readList<T>(key: string): T[] {
  try {
    const raw = localStorage.getItem(key)
    const parsed = raw ? (JSON.parse(raw) as unknown) : []
    return Array.isArray(parsed) ? (parsed as T[]) : []
  } catch {
    return []
  }
}

export async function exportTripAsPack(tripId: string): Promise<{ filename: string; fileCount: number; skippedLocked: number }> {
  const trips = readList<Trip>('travel_trips')
  const trip = trips.find((t) => t.id === tripId)
  if (!trip) throw new Error('Trip not found.')

  const flights = readList<SavedFlight>('travel_flights').filter((f) => f.tripId === tripId)
  const hotels = readList<SavedHotel>('travel_hotels').filter((h) => h.tripId === tripId)
  const bookings = readList<Booking>('travel_bookings').filter((b) => b.tripId === tripId)
  const totalMetaCount = await countTripFiles(tripId)
  const files = await listFiles(undefined, tripId)
  const skippedLocked = Math.max(0, totalMetaCount - files.length)

  const usedPaths = new Set<string>(['trip.json'])
  const filePathById = new Map<string, string>()
  const zipEntries: Record<string, Uint8Array> = {}

  for (const file of files) {
    const path = packPathForFile(file, usedPaths)
    filePathById.set(file.id, path)
    zipEntries[path] = new Uint8Array(await file.blob.arrayBuffer())
  }

  const recordIds = new Set([...flights.map((f) => f.id), ...hotels.map((h) => h.id), ...bookings.map((b) => b.id)])

  function refsFor(recordId: string): TripPackAttachmentRef[] | undefined {
    const matched = files.filter((f) => f.linkedId === recordId || f.linkedIds?.includes(recordId))
    if (matched.length === 0) return undefined
    return matched.map((f) => ({
      file: filePathById.get(f.id)!,
      label: f.label,
      protected: f.protected || undefined,
    }))
  }

  const itineraryFile = files.find((f) => f.category === 'itinerary')
  const documents = files
    .filter((f) => {
      if (itineraryFile && f.id === itineraryFile.id) return false
      const hasLiveLink = Boolean(
        (f.linkedId && recordIds.has(f.linkedId)) || f.linkedIds?.some((id) => recordIds.has(id)),
      )
      return !hasLiveLink
    })
    .map((f) => ({
      file: filePathById.get(f.id)!,
      label: f.label,
      category: f.category,
      protected: f.protected || undefined,
    }))

  const manifest: TripPackManifest = {
    format: 'travel-toolkit-pack',
    version: 2,
    trip: {
      name: trip.name,
      destination: trip.destination,
      countryIso2: trip.countryIso2,
      currency: trip.currency,
      startDate: trip.startDate,
      endDate: trip.endDate,
      notes: trip.notes,
    },
    itinerary: itineraryFile
      ? { file: filePathById.get(itineraryFile.id)!, title: itineraryFile.label }
      : undefined,
    flights: flights.map((f) => ({
      flightNumber: f.flightIata,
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
      attachments: refsFor(f.id),
    })),
    hotels: hotels.map((h) => ({
      name: h.name,
      city: h.city || undefined,
      address: h.address || undefined,
      phone: h.phone || undefined,
      checkIn: h.checkIn,
      checkOut: h.checkOut,
      checkInTime: h.checkInTime,
      checkOutTime: h.checkOutTime,
      confirmation: h.confirmation,
      guests: h.guests,
      price: h.price,
      notes: h.notes || undefined,
      attachments: refsFor(h.id),
    })),
    bookings: bookings.map((b) => ({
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
      attachments: refsFor(b.id),
    })),
    documents,
    checklist: (trip.checklist ?? []).map((item) => item.text),
  }

  zipEntries['trip.json'] = new TextEncoder().encode(JSON.stringify(manifest, null, 2))
  const zipBytes = buildZipBytes(zipEntries)
  const blobCopy = new Uint8Array(zipBytes.byteLength)
  blobCopy.set(zipBytes)
  const filename = `${slugify(trip.name, 'trip')}.travelpack.zip`
  const blob = new Blob([blobCopy], { type: 'application/zip' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)

  return { filename, fileCount: files.length, skippedLocked }
}
