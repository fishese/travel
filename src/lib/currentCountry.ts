import { useCallback, useSyncExternalStore } from 'react'
import { useSetting } from './useSetting'
import { getCountry } from './countries'
import type { GeoLocation } from './location'
import { useActiveTrip } from './trips'

type Listener = () => void
const listeners = new Set<Listener>()
let overrideIso2: string | null = null

function notify() {
  listeners.forEach((l) => l())
}
function subscribe(callback: Listener) {
  listeners.add(callback)
  return () => listeners.delete(callback)
}
function getSnapshot() {
  return overrideIso2
}

export type CountrySource = 'override' | 'trip' | 'weather' | 'none'

export interface CurrentCountry {
  iso2: string
  source: CountrySource
  setIso2: (iso2: string) => void
  isOverridden: boolean
  tripIso2: string
  locationIso2: string
  useWeatherLocation: () => void
  clearOverride: () => void
}

export function useCurrentCountry(): CurrentCountry {
  const [location] = useSetting<GeoLocation | null>('travel_weather_location', null)
  const { activeTrip } = useActiveTrip()
  const override = useSyncExternalStore(subscribe, getSnapshot)

  const tripIso2 = activeTrip?.countryIso2 && getCountry(activeTrip.countryIso2) ? activeTrip.countryIso2 : ''
  const locationIso2 = location?.countryCode && getCountry(location.countryCode) ? location.countryCode : ''

  let iso2 = ''
  let source: CountrySource = 'none'
  if (override !== null) {
    iso2 = override
    source = 'override'
  } else if (tripIso2) {
    iso2 = tripIso2
    source = 'trip'
  } else if (locationIso2) {
    iso2 = locationIso2
    source = 'weather'
  }

  const setIso2 = useCallback((next: string) => {
    overrideIso2 = next
    notify()
  }, [])

  const clearOverride = useCallback(() => {
    overrideIso2 = null
    notify()
  }, [])

  return {
    iso2,
    source,
    setIso2,
    isOverridden: override !== null,
    tripIso2,
    locationIso2,
    useWeatherLocation: clearOverride,
    clearOverride,
  }
}
