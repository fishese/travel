import { describe, expect, it } from 'vitest'
import { runV3StorageMigration } from './migrateV3'
import { convertLegacyDiveCertRecord } from './fileVault'

function makeMemoryStorage(initial: Record<string, string>): Storage {
  const map = new Map<string, string>(Object.entries(initial))
  return {
    get length() {
      return map.size
    },
    clear() {
      map.clear()
    },
    getItem(key: string) {
      return map.get(key) ?? null
    },
    key(index: number) {
      return [...map.keys()][index] ?? null
    },
    removeItem(key: string) {
      map.delete(key)
    },
    setItem(key: string, value: string) {
      map.set(key, value)
    },
  }
}

describe('runV3StorageMigration', () => {
  it('clears legacy trip keys while preserving dive certs and preferences', () => {
    const storage = makeMemoryStorage({
      travel_dive_certs: JSON.stringify([{ id: 'c1', agency: 'PADI', level: 'OW', certNumber: '123' }]),
      travel_home_currency: '"HKD"',
      travel_home_timezone: '"Asia/Hong_Kong"',
      travel_theme: '"dark"',
      travel_aviationstack_key: '"secret"',
      travel_weather_location: '{"lat":22,"lon":114}',
      travel_markup_profiles: '[]',
      travel_active_markup_profile: '"0"',
      travel_active_tab: '"planner"',
      travel_trips: '[{"id":"t1"}]',
      travel_active_trip: '"t1"',
      travel_flights: '[{"id":"f1"}]',
      travel_hotels: '[{"id":"h1"}]',
      travel_bookings: '[{"id":"b1"}]',
      travel_expenses: '[{"id":"e1"}]',
      travel_dismissed_reminders: '["r1"]',
      travel_prep_checks: '{"backup":true}',
      travel_section_order: '["flights"]',
      travel_section_open_flights: 'true',
      travel_flight_status_f1: '{}',
      travel_flight_last_attempt_f1: '"2026-08-01"',
    })

    const first = runV3StorageMigration(storage)
    expect(first.migrated).toBe(true)
    expect(first.removedKeys).toEqual(
      expect.arrayContaining([
        'travel_trips',
        'travel_active_trip',
        'travel_flights',
        'travel_hotels',
        'travel_bookings',
        'travel_expenses',
        'travel_dismissed_reminders',
        'travel_prep_checks',
        'travel_section_order',
        'travel_section_open_flights',
        'travel_flight_status_f1',
        'travel_flight_last_attempt_f1',
      ]),
    )

    // Preserved keys
    expect(storage.getItem('travel_dive_certs')).toContain('PADI')
    expect(storage.getItem('travel_home_currency')).toBe('"HKD"')
    expect(storage.getItem('travel_home_timezone')).toBe('"Asia/Hong_Kong"')
    expect(storage.getItem('travel_theme')).toBe('"dark"')
    expect(storage.getItem('travel_aviationstack_key')).toBe('"secret"')
    expect(storage.getItem('travel_weather_location')).toBe('{"lat":22,"lon":114}')
    expect(storage.getItem('travel_markup_profiles')).toBe('[]')
    expect(storage.getItem('travel_active_markup_profile')).toBe('"0"')
    expect(storage.getItem('travel_active_tab')).toBe('"planner"')
    expect(storage.getItem('travel_v3_migrated')).toBe('1')

    // Second run must be a no-op and never remove newly added trip data
    storage.setItem('travel_trips', '[{"id":"new-trip"}]')
    storage.setItem('travel_flights', '[{"id":"new-flight"}]')
    const second = runV3StorageMigration(storage)
    expect(second.migrated).toBe(false)
    expect(second.removedKeys).toEqual([])
    expect(storage.getItem('travel_trips')).toBe('[{"id":"new-trip"}]')
    expect(storage.getItem('travel_flights')).toBe('[{"id":"new-flight"}]')
  })
})

describe('convertLegacyDiveCertRecord', () => {
  it('preserves dive-cert records as unprotected legacy blobs', () => {
    const blob = new Blob(['cert-image-bytes'], { type: 'image/png' })
    const iv = new Uint8Array(12).fill(7)
    const converted = convertLegacyDiveCertRecord({
      id: 'cert-file-1',
      blob,
      mimeType: 'image/png',
      label: 'PADI Open Water cert',
      category: 'dive-cert',
      encrypted: true,
      iv,
      keyScope: 'device',
      savedAt: '2026-05-01T00:00:00.000Z',
    })
    expect(converted).not.toBeNull()
    expect(converted!.meta).toMatchObject({
      id: 'cert-file-1',
      category: 'dive-cert',
      protected: false,
      mimeType: 'image/png',
      label: 'PADI Open Water cert',
      size: blob.size,
      savedAt: '2026-05-01T00:00:00.000Z',
    })
    expect(converted!.blob).toMatchObject({
      id: 'cert-file-1',
      encrypted: true,
      keyScope: 'device',
      legacy: true,
    })
  })

  it('skips non-dive-cert legacy files', () => {
    const blob = new Blob(['pdf-bytes'], { type: 'application/pdf' })
    for (const category of ['flight', 'hotel', 'booking', 'identity', 'insurance', 'itinerary', 'other']) {
      expect(convertLegacyDiveCertRecord({ id: `f-${category}`, blob, category })).toBeNull()
    }
    expect(convertLegacyDiveCertRecord(null)).toBeNull()
    expect(convertLegacyDiveCertRecord({ id: 'no-blob', category: 'dive-cert' })).toBeNull()
  })
})
