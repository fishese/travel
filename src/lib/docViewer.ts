import { useSyncExternalStore } from 'react'

export interface OpenDocState {
  fileId: string
  page?: number
  scrollTop?: number
}

const STORAGE_KEY = 'travel_open_doc_v1'
const HASH_PREFIX = '#doc='

type Listener = () => void
const listeners = new Set<Listener>()

function readInitialState(): OpenDocState | null {
  if (typeof window === 'undefined') return null
  const hash = window.location.hash
  if (hash.startsWith(HASH_PREFIX)) {
    const fileId = decodeURIComponent(hash.slice(HASH_PREFIX.length))
    if (fileId) {
      try {
        const raw = sessionStorage.getItem(STORAGE_KEY)
        if (raw) {
          const saved = JSON.parse(raw) as OpenDocState
          if (saved && saved.fileId === fileId) return saved
        }
      } catch {
        // ignore storage errors
      }
      return { fileId }
    }
  }
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY)
    if (!raw) return null
    const saved = JSON.parse(raw) as OpenDocState
    if (saved && typeof saved.fileId === 'string' && saved.fileId) {
      return saved
    }
  } catch {
    // ignore storage errors
  }
  return null
}

let currentState: OpenDocState | null = readInitialState()
let popstateBound = false

function notify() {
  for (const listener of listeners) listener()
}

function persist(state: OpenDocState | null) {
  try {
    if (state) sessionStorage.setItem(STORAGE_KEY, JSON.stringify(state))
    else sessionStorage.removeItem(STORAGE_KEY)
  } catch {
    // ignore quota / privacy-mode errors
  }
}

function ensurePopstateListener() {
  if (popstateBound || typeof window === 'undefined') return
  popstateBound = true
  window.addEventListener('popstate', () => {
    const hash = window.location.hash
    if (hash.startsWith(HASH_PREFIX)) {
      const fileId = decodeURIComponent(hash.slice(HASH_PREFIX.length))
      if (fileId) {
        if (!currentState || currentState.fileId !== fileId) {
          currentState = { fileId }
          persist(currentState)
          notify()
        }
        return
      }
    }
    if (currentState !== null) {
      currentState = null
      persist(null)
      notify()
    }
  })
}

export function getOpenDocument(): OpenDocState | null {
  ensurePopstateListener()
  return currentState
}

export function openDocument(fileId: string): void {
  if (!fileId) return
  ensurePopstateListener()
  const next: OpenDocState = { fileId }
  currentState = next
  persist(next)
  if (typeof window !== 'undefined') {
    const targetHash = `${HASH_PREFIX}${encodeURIComponent(fileId)}`
    if (window.location.hash !== targetHash) {
      if (window.location.hash.startsWith(HASH_PREFIX)) {
        window.history.replaceState({ docViewer: fileId }, '', targetHash)
      } else {
        window.history.pushState({ docViewer: fileId }, '', targetHash)
      }
    }
  }
  notify()
}

export function updateOpenDocumentPosition(patch: Pick<OpenDocState, 'page' | 'scrollTop'>): void {
  if (!currentState) return
  currentState = { ...currentState, ...patch }
  persist(currentState)
}

export function closeDocument(): void {
  ensurePopstateListener()
  if (currentState === null && (typeof window === 'undefined' || !window.location.hash.startsWith(HASH_PREFIX))) {
    return
  }
  currentState = null
  persist(null)
  if (typeof window !== 'undefined' && window.location.hash.startsWith(HASH_PREFIX)) {
    const state = window.history.state as { docViewer?: string } | null
    if (state?.docViewer) {
      window.history.back()
    } else {
      window.history.replaceState(null, '', window.location.pathname + window.location.search)
    }
  }
  notify()
}

function subscribe(listener: Listener): () => void {
  ensurePopstateListener()
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function useOpenDocument(): OpenDocState | null {
  return useSyncExternalStore(subscribe, getOpenDocument, () => null)
}
