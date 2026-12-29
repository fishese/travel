import { useCallback } from 'react'
import { useSetting } from './useSetting'

export interface TripChecklistItem {
  id: string
  text: string
  done: boolean
}

export interface Trip {
  id: string
  name: string
  destination?: string
  countryIso2?: string
  currency?: string
  startDate?: string
  endDate?: string
  notes?: string
  checklist?: TripChecklistItem[]
  createdAt: string
}

const EMPTY_TRIPS: Trip[] = []

export function useSavedTrips() {
  return useSetting<Trip[]>('travel_trips', EMPTY_TRIPS)
}

/** Sentinel stored in travel_active_trip — show every record, assigned or not. */
export const ALL_TRIPS_FILTER = 'all'

export function isConcreteTripId(id: string): boolean {
  return Boolean(id) && id !== ALL_TRIPS_FILTER
}

/** New records inherit the selected trip, but not the All/Unassigned filters. */
export function tripIdForNewRecord(activeTripId: string): string | undefined {
  return isConcreteTripId(activeTripId) ? activeTripId : undefined
}

export function useActiveTrip() {
  const [activeTripId, setActiveTripId] = useSetting('travel_active_trip', ALL_TRIPS_FILTER)
  const [trips] = useSavedTrips()
  const activeTrip = trips.find((trip) => trip.id === activeTripId) ?? null

  const selectTrip = useCallback((id: string) => setActiveTripId(id), [setActiveTripId])
  return { activeTripId, activeTrip, selectTrip }
}

export function newChecklistItem(text: string, done = false): TripChecklistItem {
  return {
    id: crypto.randomUUID?.() ?? Math.random().toString(36).slice(2, 10),
    text: text.trim(),
    done,
  }
}

export function newTrip(
  fields: Pick<Trip, 'name' | 'destination' | 'countryIso2' | 'currency' | 'startDate' | 'endDate' | 'notes' | 'checklist'>,
): Trip {
  return {
    id: crypto.randomUUID?.() ?? Math.random().toString(36).slice(2, 10),
    name: fields.name.trim(),
    destination: fields.destination?.trim() || undefined,
    countryIso2: fields.countryIso2?.trim().toUpperCase() || undefined,
    currency: fields.currency?.trim().toUpperCase() || undefined,
    startDate: fields.startDate || undefined,
    endDate: fields.endDate || undefined,
    notes: fields.notes?.trim() || undefined,
    checklist: fields.checklist && fields.checklist.length > 0 ? fields.checklist : undefined,
    createdAt: new Date().toISOString(),
  }
}

export function updateTrip(
  trips: Trip[],
  id: string,
  patch: Partial<Omit<Trip, 'id' | 'createdAt'>>,
): Trip[] {
  return trips.map((trip) =>
    trip.id === id
      ? {
          ...trip,
          ...patch,
          name: patch.name !== undefined ? patch.name.trim() || trip.name : trip.name,
          destination: 'destination' in patch ? patch.destination?.trim() || undefined : trip.destination,
          countryIso2: 'countryIso2' in patch ? patch.countryIso2?.trim().toUpperCase() || undefined : trip.countryIso2,
          currency: 'currency' in patch ? patch.currency?.trim().toUpperCase() || undefined : trip.currency,
          startDate: 'startDate' in patch ? patch.startDate || undefined : trip.startDate,
          endDate: 'endDate' in patch ? patch.endDate || undefined : trip.endDate,
          notes: 'notes' in patch ? patch.notes?.trim() || undefined : trip.notes,
        }
      : trip,
  )
}

export function tripMatches(item: { tripId?: string }, activeTripId: string): boolean {
  if (activeTripId === ALL_TRIPS_FILTER) return true
  return activeTripId ? item.tripId === activeTripId : !item.tripId
}

export function tripDateLabel(trip: Trip): string {
  if (trip.startDate && trip.endDate) return `${trip.startDate} → ${trip.endDate}`
  return trip.startDate ?? trip.endDate ?? ''
}
