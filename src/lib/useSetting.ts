import { useCallback, useSyncExternalStore } from 'react'

// A localStorage-backed setting shared across every component that reads
// the same key — e.g. multiple components reading the same weather
// location or FX markup profile all need to see updates from each other
// immediately. A plain per-component useState can't do that (each
// instance is isolated); this uses a module-level store shared by every
// hook call for the same key, wired through useSyncExternalStore so React
// re-renders every subscriber when any one of them writes.
//
// Note: doesn't listen for the native `storage` event, so changes made in
// another browser tab won't sync live here — acceptable for a single-tab
// mobile PWA, worth revisiting if that usage pattern changes.

type Listener = () => void
const listeners = new Map<string, Set<Listener>>()
const store = new Map<string, unknown>()

function ensureLoaded<T>(key: string, defaultValue: T): T {
  if (store.has(key)) return store.get(key) as T
  const raw = localStorage.getItem(key)
  let value: T = defaultValue
  if (raw !== null) {
    try {
      value = JSON.parse(raw) as T
    } catch {
      // keep default
    }
  }
  store.set(key, value)
  return value
}

function notify(key: string) {
  listeners.get(key)?.forEach((l) => l())
}

/** Writes a setting's value from outside any component — e.g. session
 * import's merge mode, which touches several localStorage keys at once
 * without being any single useSetting call's own setter. Goes through the
 * same store+notify path setValue below uses, so every component
 * currently reading that key re-renders immediately, same as if the
 * change had come from its own hook. */
export function writeSettingExternally<T>(key: string, value: T) {
  const json = JSON.stringify(value)
  localStorage.setItem(key, json)
  store.set(key, value)
  notify(key)
}

/** Commit a multi-list import before publishing any React store updates. */
export function writeSettingsExternally(values: Record<string, unknown>) {
  const entries = Object.entries(values).map(([key, value]) => ({ key, value, json: JSON.stringify(value), before: localStorage.getItem(key) }))
  const written: typeof entries = []
  try {
    for (const entry of entries) {
      localStorage.setItem(entry.key, entry.json)
      written.push(entry)
    }
  } catch (error) {
    for (const entry of written.reverse()) {
      if (entry.before === null) localStorage.removeItem(entry.key)
      else localStorage.setItem(entry.key, entry.before)
    }
    throw error
  }
  for (const { key, value } of entries) store.set(key, value)
  for (const { key } of entries) notify(key)
}

export function useSetting<T>(key: string, defaultValue: T) {
  const subscribe = useCallback(
    (callback: Listener) => {
      let set = listeners.get(key)
      if (!set) {
        set = new Set()
        listeners.set(key, set)
      }
      set.add(callback)
      return () => set!.delete(callback)
    },
    [key],
  )

  // Safe to depend on defaultValue directly: every call site passes either
  // a primitive (stable by value) or a module-level constant (stable by
  // reference), never a fresh inline object/array literal.
  const getSnapshot = useCallback(() => ensureLoaded(key, defaultValue), [key, defaultValue])

  const value = useSyncExternalStore(subscribe, getSnapshot)

  const setValue = useCallback(
    (next: T | ((prev: T) => T)) => {
      const prev = ensureLoaded(key, defaultValue)
      const resolved = typeof next === 'function' ? (next as (prev: T) => T)(prev) : next
      const json = JSON.stringify(resolved)
      try {
        localStorage.setItem(key, json)
      } catch (err) {
        const isQuota = err instanceof DOMException && (err.name === 'QuotaExceededError' || err.name === 'NS_ERROR_DOM_QUOTA_REACHED')
        throw new Error(isQuota ? 'Device storage is full. Export a backup or delete old records.' : 'Could not save this setting.')
      }
      store.set(key, resolved)
      notify(key)
    },
    [key, defaultValue],
  )

  return [value, setValue] as const
}
