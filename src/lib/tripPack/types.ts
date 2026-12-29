import type { BookingCategory } from '../bookings'
import type { VaultCategory } from '../fileVault'
import type { SensitiveKind } from '../bookingImport/sensitive'

export interface TripPackAttachmentRef {
  file: string
  label?: string
  protected?: boolean
}

export interface TripPackDocumentRef {
  file: string
  label: string
  category?: VaultCategory
  protected?: boolean
}

export interface TripPackTripMeta {
  name: string
  destination?: string
  countryIso2?: string
  currency?: string
  startDate?: string
  endDate?: string
  notes?: string
}

export interface TripPackFlight {
  flightNumber: string
  date: string
  origin?: string
  destination?: string
  departureTime?: string
  arrivalTime?: string
  arrivalDate?: string
  confirmation?: string
  terminal?: string
  gate?: string
  seat?: string
  passengers?: string[]
  notes?: string
  attachments?: TripPackAttachmentRef[]
}

export interface TripPackHotel {
  name: string
  city?: string
  address?: string
  phone?: string
  checkIn?: string
  checkOut?: string
  checkInTime?: string
  checkOutTime?: string
  confirmation?: string
  guests?: string
  price?: string
  notes?: string
  attachments?: TripPackAttachmentRef[]
}

export interface TripPackBooking {
  category: BookingCategory
  label: string
  date: string
  time?: string
  operator?: string
  serviceNumber?: string
  origin?: string
  destination?: string
  arrivalDate?: string
  arrivalTime?: string
  coach?: string
  seat?: string
  confirmation?: string
  location?: string
  notes?: string
  attachments?: TripPackAttachmentRef[]
}

export interface TripPackItinerary {
  file: string
  title?: string
}

export interface TripPackManifest {
  format: 'travel-toolkit-pack'
  version: 2
  trip: TripPackTripMeta
  itinerary?: TripPackItinerary
  flights: TripPackFlight[]
  hotels: TripPackHotel[]
  bookings: TripPackBooking[]
  documents: TripPackDocumentRef[]
  checklist: string[]
}

export interface ResolvedPackFile {
  path: string
  file: File
  name: string
  mimeType: string
}

export interface LoadedTripPack {
  manifest: TripPackManifest
  files: Map<string, ResolvedPackFile>
  missingFiles: string[]
  unreferencedFiles: ResolvedPackFile[]
  sensitiveFindings: SensitiveKind[]
  suggestVault: boolean
  warnings: string[]
}

export type TripPackParseResult =
  | { ok: true; manifest: TripPackManifest; sensitiveFindings: SensitiveKind[]; warnings: string[] }
  | { ok: false; error: string }
