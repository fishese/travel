const MIGRATED_FLAG = 'travel_v3_migrated'

const LEGACY_EXACT_KEYS = [
  'travel_trips',
  'travel_active_trip',
  'travel_flights',
  'travel_hotels',
  'travel_bookings',
  'travel_expenses',
  'travel_dismissed_reminders',
  'travel_prep_checks',
  'travel_section_order',
]

const LEGACY_PREFIX_KEYS = [
  'travel_section_open_',
  'travel_flight_status_',
  'travel_flight_last_attempt_',
]

/**
 * One-time cleanup when upgrading to the v3 storage layout.
 * Clears legacy trip data while preserving dive certificates and user preferences.
 */
export function runV3StorageMigration(storage: Storage = localStorage): {
  migrated: boolean
  removedKeys: string[]
} {
  try {
    if (storage.getItem(MIGRATED_FLAG) === '1') {
      return { migrated: false, removedKeys: [] }
    }

    const keys: string[] = []
    for (let i = 0; i < storage.length; i++) {
      const k = storage.key(i)
      if (k !== null) keys.push(k)
    }

    const toRemove = keys.filter(
      (k) => LEGACY_EXACT_KEYS.includes(k) || LEGACY_PREFIX_KEYS.some((prefix) => k.startsWith(prefix)),
    )

    for (const key of toRemove) {
      storage.removeItem(key)
    }

    storage.setItem(MIGRATED_FLAG, '1')
    return { migrated: true, removedKeys: toRemove }
  } catch {
    return { migrated: false, removedKeys: [] }
  }
}
