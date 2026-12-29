import { listCountries } from '../lib/countries'
import { useCurrentCountry } from '../lib/currentCountry'

export function CountrySelector() {
  const { iso2, source, setIso2, isOverridden, tripIso2, locationIso2, clearOverride } = useCurrentCountry()
  const countries = listCountries()

  return (
    <div className="mb-2">
      <label className="block">
        <span className="block text-xs text-[var(--color-muted)] mb-1">
          Where are you? (unlocks tip/tax defaults + cheatsheet)
        </span>
        <select
          value={iso2}
          onChange={(e) => setIso2(e.target.value)}
          className="w-full rounded-lg border border-[var(--color-border)] bg-[var(--color-surface)] px-3 py-2 text-sm"
        >
          <option value="">Not set — generic defaults</option>
          {countries.map((c) => (
            <option key={c.iso2} value={c.iso2}>
              {c.name_en}
            </option>
          ))}
        </select>
      </label>

      <div className="flex items-center justify-between mt-1 gap-2">
        <p className="text-xs text-[var(--color-muted)]">
          {source === 'override'
            ? 'Picked for this session — resets on reload.'
            : source === 'trip'
              ? 'Linked from your active trip.'
              : source === 'weather'
                ? 'Following your weather location.'
                : 'Set a weather location, assign a trip country, or pick manually.'}
        </p>
        {isOverridden && (tripIso2 || locationIso2) && (
          <button
            type="button"
            onClick={clearOverride}
            className="text-xs text-[var(--color-pine)] underline shrink-0"
          >
            Reset to {tripIso2 ? 'trip' : 'weather'}
          </button>
        )}
      </div>
    </div>
  )
}
