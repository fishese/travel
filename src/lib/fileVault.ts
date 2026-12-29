import { useMemo, useSyncExternalStore } from 'react'
import { openDB, type DBSchema, type IDBPDatabase } from 'idb'
import { VaultLockedError, getVaultKey, useVaultLock, type VaultKeyScope } from './vaultCrypto'
import { getDeviceEncryptionKey, getPublicEncryptionKey } from './deviceCrypto'
import { openDocument } from './docViewer'

export type VaultCategory =
  | 'flight'
  | 'hotel'
  | 'booking'
  | 'identity'
  | 'insurance'
  | 'dive-cert'
  | 'itinerary'
  | 'other'

export interface VaultFileMeta {
  id: string
  tripId?: string
  mimeType: string
  label: string
  category: VaultCategory
  protected: boolean
  linkedId?: string
  linkedIds?: string[]
  size: number
  savedAt: string
}

export interface VaultFile extends VaultFileMeta {
  blob: Blob
}

export interface StoredVaultBlob {
  id: string
  blob: Blob
  encrypted: boolean
  iv?: Uint8Array
  keyScope: VaultKeyScope
  legacy?: boolean
}

export interface LegacyVaultRecord {
  id?: string
  tripId?: string
  blob?: Blob
  mimeType?: string
  label?: string
  category?: string
  linkedId?: string
  linkedIds?: string[]
  savedAt?: string
  encrypted?: boolean
  iv?: Uint8Array
  keyScope?: VaultKeyScope
}

/**
 * Pure converter used during the IndexedDB v2 → v3 upgrade to keep only
 * dive-cert card photos while dropping all other legacy trip files.
 */
export function convertLegacyDiveCertRecord(
  rec: LegacyVaultRecord | null | undefined,
): { meta: VaultFileMeta; blob: StoredVaultBlob } | null {
  if (!rec || rec.category !== 'dive-cert' || !rec.id || !rec.blob) return null
  return {
    meta: {
      id: rec.id,
      mimeType: rec.mimeType || 'image/jpeg',
      label: rec.label || 'Dive cert',
      category: 'dive-cert',
      protected: false,
      linkedId: rec.linkedId,
      linkedIds: rec.linkedIds,
      size: rec.blob.size ?? 0,
      savedAt: rec.savedAt || new Date().toISOString(),
    },
    blob: {
      id: rec.id,
      blob: rec.blob,
      encrypted: Boolean(rec.encrypted && rec.iv),
      iv: rec.iv ?? new Uint8Array(0),
      keyScope: rec.keyScope ?? 'device',
      legacy: true,
    },
  }
}

interface VaultSchema extends DBSchema {
  meta: {
    key: string
    value: VaultFileMeta
  }
  blobs: {
    key: string
    value: StoredVaultBlob
  }
}

let dbPromise: Promise<IDBPDatabase<VaultSchema>> | null = null

function getDB() {
  if (!dbPromise) {
    dbPromise = openDB<VaultSchema>('travel-toolkit-vault', 3, {
      async upgrade(db, _oldVersion, _newVersion, tx) {
        if (!db.objectStoreNames.contains('meta')) {
          db.createObjectStore('meta', { keyPath: 'id' })
        }
        if (!db.objectStoreNames.contains('blobs')) {
          db.createObjectStore('blobs', { keyPath: 'id' })
        }
        if ((db.objectStoreNames as unknown as DOMStringList).contains('files')) {
          // Stay strictly within IDB operations during versionchange (no Web Crypto here).
          const legacyStore = tx.objectStore('files' as never) as unknown as {
            getAll: () => Promise<LegacyVaultRecord[]>
          }
          const legacyRecords = await legacyStore.getAll()
          const metaStore = tx.objectStore('meta')
          const blobStore = tx.objectStore('blobs')
          for (const rec of legacyRecords) {
            const converted = convertLegacyDiveCertRecord(rec)
            if (!converted) continue
            await metaStore.put(converted.meta)
            await blobStore.put(converted.blob)
          }
          db.deleteObjectStore('files' as never)
        }
      },
    }).catch((err) => {
      dbPromise = null
      throw err
    })
  }
  return dbPromise
}

function makeId() {
  return crypto.randomUUID?.() ?? Math.random().toString(36).slice(2, 11)
}

export function defaultProtectedForCategory(category: VaultCategory): boolean {
  return category === 'identity' || category === 'insurance'
}

function keyScopeForProtected(isProtected: boolean): VaultKeyScope {
  return isProtected ? 'vault' : 'device'
}

function normalizeLinks(linkedId?: string, linkedIds?: string[]): { linkedId?: string; linkedIds?: string[] } {
  const combined = [...(linkedIds ?? []), ...(linkedId ? [linkedId] : [])].filter(Boolean)
  const unique = [...new Set(combined)]
  return {
    linkedId: unique[0],
    linkedIds: unique.length > 0 ? unique : undefined,
  }
}

// ---------------------------------------------------------------------------
// Shared reactive metadata cache (zero blob decryption on list renders)
// ---------------------------------------------------------------------------

interface VaultIndexSnapshot {
  files: VaultFileMeta[]
  loading: boolean
}

const vaultListeners = new Set<() => void>()
let indexSnapshot: VaultIndexSnapshot = { files: [], loading: true }
let indexLoaded = false
let indexInflight: Promise<VaultFileMeta[]> | null = null

function emitIndex(files: VaultFileMeta[]) {
  indexSnapshot = { files: [...files].sort((a, b) => b.savedAt.localeCompare(a.savedAt)), loading: false }
  indexLoaded = true
  for (const listener of vaultListeners) listener()
}

export function subscribeVaultChanges(listener: () => void): () => void {
  vaultListeners.add(listener)
  return () => vaultListeners.delete(listener)
}

export async function refreshVaultIndex(): Promise<VaultFileMeta[]> {
  if (indexInflight) return indexInflight
  indexInflight = (async () => {
    try {
      const db = await getDB()
      const all = await db.getAll('meta')
      emitIndex(all)
      return all
    } catch {
      indexSnapshot = { files: indexSnapshot.files, loading: false }
      for (const listener of vaultListeners) listener()
      return indexSnapshot.files
    } finally {
      indexInflight = null
    }
  })()
  return indexInflight
}

function ensureIndexLoaded() {
  if (!indexLoaded && !indexInflight && typeof indexedDB !== 'undefined') {
    void refreshVaultIndex()
  }
}

function getIndexSnapshot(): VaultIndexSnapshot {
  ensureIndexLoaded()
  return indexSnapshot
}

export function useVaultIndex() {
  const snap = useSyncExternalStore(
    subscribeVaultChanges,
    getIndexSnapshot,
    () => indexSnapshot,
  )
  return { files: snap.files, loading: snap.loading, refresh: refreshVaultIndex }
}

// ---------------------------------------------------------------------------
// Encryption helpers
// ---------------------------------------------------------------------------

async function encryptBlob(
  blob: Blob,
  isProtected: boolean,
): Promise<{ blob: Blob; iv: Uint8Array; keyScope: VaultKeyScope }> {
  const keyScope = keyScopeForProtected(isProtected)
  const key = await getVaultKey(keyScope)
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const ciphertext = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: Uint8Array.from(iv).buffer as ArrayBuffer },
    key,
    await blob.arrayBuffer(),
  )
  return {
    blob: new Blob([ciphertext], { type: 'application/octet-stream' }),
    iv,
    keyScope,
  }
}

async function reencryptLegacyBlob(id: string, plaintext: Blob): Promise<void> {
  try {
    const encrypted = await encryptBlob(plaintext, false)
    const db = await getDB()
    await db.put('blobs', {
      id,
      blob: encrypted.blob,
      encrypted: true,
      iv: encrypted.iv,
      keyScope: encrypted.keyScope,
      legacy: false,
    })
  } catch {
    // Non-fatal: the plaintext blob is still returned and will retry on next read.
  }
}

async function decryptWithKey(blob: Blob, iv: Uint8Array, key: CryptoKey, mimeType: string): Promise<Blob> {
  const plaintext = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: Uint8Array.from(iv).buffer as ArrayBuffer },
    key,
    await blob.arrayBuffer(),
  )
  return new Blob([plaintext], { type: mimeType })
}

async function decryptBlobRecord(stored: StoredVaultBlob, mimeType: string): Promise<Blob> {
  // Unencrypted pre-encryption legacy blob — return plaintext and lazily re-encrypt.
  if (!stored.encrypted || !stored.iv || stored.iv.length === 0) {
    const plain = new Blob([stored.blob], { type: mimeType })
    void reencryptLegacyBlob(stored.id, plain)
    return plain
  }

  let sawLocked = false
  try {
    const primaryKey = await getVaultKey(stored.keyScope)
    const plain = await decryptWithKey(stored.blob, stored.iv, primaryKey, mimeType)
    if (stored.legacy) {
      void reencryptLegacyBlob(stored.id, plain)
    }
    return plain
  } catch (err) {
    if (err instanceof VaultLockedError) sawLocked = true
    if (!stored.legacy) throw err
  }

  // Legacy v2 dive-cert blobs may have been encrypted with public, device, or vault key.
  const fallbackLoaders: Array<() => Promise<CryptoKey>> = [
    () => getPublicEncryptionKey(),
    () => getDeviceEncryptionKey(),
    () => getVaultKey('vault'),
  ]
  for (const loadKey of fallbackLoaders) {
    try {
      const key = await loadKey()
      const plain = await decryptWithKey(stored.blob, stored.iv, key, mimeType)
      void reencryptLegacyBlob(stored.id, plain)
      return plain
    } catch (err) {
      if (err instanceof VaultLockedError) sawLocked = true
    }
  }

  if (sawLocked) throw new VaultLockedError()
  throw new Error('Could not decrypt file.')
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

export interface SaveFileOptions {
  linkedId?: string
  linkedIds?: string[]
  tripId?: string
  protected?: boolean
}

export async function saveFile(
  file: File | Blob,
  label: string,
  category: VaultCategory,
  options: SaveFileOptions = {},
): Promise<VaultFileMeta> {
  const isProtected = options.protected ?? defaultProtectedForCategory(category)
  const { linkedId, linkedIds } = normalizeLinks(options.linkedId, options.linkedIds)
  const id = makeId()
  const meta: VaultFileMeta = {
    id,
    tripId: options.tripId || undefined,
    mimeType: file.type || 'application/octet-stream',
    label: label.trim() || (file instanceof File ? file.name : 'Document'),
    category,
    protected: isProtected,
    linkedId,
    linkedIds,
    size: file.size,
    savedAt: new Date().toISOString(),
  }

  const encrypted = await encryptBlob(file, isProtected)
  const blobRecord: StoredVaultBlob = {
    id,
    blob: encrypted.blob,
    encrypted: true,
    iv: encrypted.iv,
    keyScope: encrypted.keyScope,
  }

  const db = await getDB()
  const tx = db.transaction(['meta', 'blobs'], 'readwrite')
  await tx.objectStore('meta').put(meta)
  await tx.objectStore('blobs').put(blobRecord)
  await tx.done

  if (indexLoaded) {
    emitIndex([...indexSnapshot.files, meta])
  } else {
    await refreshVaultIndex()
  }
  return meta
}

export async function getFileMeta(id: string): Promise<VaultFileMeta | undefined> {
  if (indexLoaded) return indexSnapshot.files.find((f) => f.id === id)
  const db = await getDB()
  return db.get('meta', id)
}

/** Reads metadata and decrypts ONLY the requested file's blob on demand. */
export async function getFile(id: string): Promise<VaultFile | undefined> {
  const db = await getDB()
  const [meta, stored] = await Promise.all([db.get('meta', id), db.get('blobs', id)])
  if (!meta || !stored) return undefined
  const blob = await decryptBlobRecord(stored, meta.mimeType)
  return { ...meta, blob }
}

/** Full decrypting list — used ONLY for backup/pack export, never for card renders. */
export async function listFiles(category?: VaultCategory, tripId?: string): Promise<VaultFile[]> {
  const db = await getDB()
  const metas = (await db.getAll('meta')).filter(
    (m) => (!category || m.category === category) && (!tripId || m.tripId === tripId),
  )
  const results = await Promise.all(
    metas.map(async (meta) => {
      const stored = await db.get('blobs', meta.id)
      if (!stored) return null
      try {
        const blob = await decryptBlobRecord(stored, meta.mimeType)
        return { ...meta, blob }
      } catch (error) {
        if (error instanceof VaultLockedError) return null
        throw error
      }
    }),
  )
  return results.filter((item): item is VaultFile => item !== null)
}

export async function updateFileMeta(
  id: string,
  patch: Partial<Pick<VaultFileMeta, 'label' | 'category' | 'tripId' | 'linkedId' | 'linkedIds'>>,
): Promise<VaultFileMeta | undefined> {
  const db = await getDB()
  const existing = await db.get('meta', id)
  if (!existing) return undefined
  const hasLinks = 'linkedId' in patch || 'linkedIds' in patch
  const links = hasLinks
    ? normalizeLinks(patch.linkedId, patch.linkedIds)
    : { linkedId: existing.linkedId, linkedIds: existing.linkedIds }
  const updated: VaultFileMeta = {
    ...existing,
    ...patch,
    label: patch.label !== undefined ? patch.label.trim() || existing.label : existing.label,
    tripId: 'tripId' in patch ? patch.tripId || undefined : existing.tripId,
    linkedId: links.linkedId,
    linkedIds: links.linkedIds,
  }
  await db.put('meta', updated)
  await refreshVaultIndex()
  return updated
}

export async function setFileProtected(id: string, isProtected: boolean): Promise<VaultFileMeta | undefined> {
  const file = await getFile(id)
  if (!file) return undefined
  if (file.protected === isProtected) return file

  const encrypted = await encryptBlob(file.blob, isProtected)
  const meta: VaultFileMeta = {
    id: file.id,
    tripId: file.tripId,
    mimeType: file.mimeType,
    label: file.label,
    category: file.category,
    protected: isProtected,
    linkedId: file.linkedId,
    linkedIds: file.linkedIds,
    size: file.size,
    savedAt: file.savedAt,
  }
  const blobRecord: StoredVaultBlob = {
    id: file.id,
    blob: encrypted.blob,
    encrypted: true,
    iv: encrypted.iv,
    keyScope: encrypted.keyScope,
  }

  const db = await getDB()
  const tx = db.transaction(['meta', 'blobs'], 'readwrite')
  await tx.objectStore('meta').put(meta)
  await tx.objectStore('blobs').put(blobRecord)
  await tx.done
  await refreshVaultIndex()
  return meta
}

export async function linkFileToRecord(fileId: string, recordId: string): Promise<void> {
  const existing = await getFileMeta(fileId)
  if (!existing) return
  const nextIds = [...new Set([...(existing.linkedIds ?? []), ...(existing.linkedId ? [existing.linkedId] : []), recordId])]
  await updateFileMeta(fileId, { linkedId: nextIds[0], linkedIds: nextIds })
}

export async function unlinkRecordFromFiles(recordId: string): Promise<void> {
  const db = await getDB()
  const metas = await db.getAll('meta')
  const changed: VaultFileMeta[] = []
  for (const meta of metas) {
    const current = [...new Set([...(meta.linkedIds ?? []), ...(meta.linkedId ? [meta.linkedId] : [])])]
    if (!current.includes(recordId)) continue
    const next = current.filter((id) => id !== recordId)
    changed.push({
      ...meta,
      linkedId: next[0],
      linkedIds: next.length > 0 ? next : undefined,
    })
  }
  if (!changed.length) return
  const tx = db.transaction('meta', 'readwrite')
  for (const meta of changed) await tx.store.put(meta)
  await tx.done
  await refreshVaultIndex()
}

export async function countTripFiles(tripId: string): Promise<number> {
  const db = await getDB()
  const metas = await db.getAll('meta')
  return metas.filter((m) => m.tripId === tripId).length
}

export async function assignUnassignedFiles(tripId: string): Promise<void> {
  if (!tripId) return
  const db = await getDB()
  const metas = await db.getAll('meta')
  const affected = metas.filter((m) => !m.tripId && m.category !== 'dive-cert')
  if (!affected.length) return
  const tx = db.transaction('meta', 'readwrite')
  for (const meta of affected) {
    await tx.store.put({ ...meta, tripId })
  }
  await tx.done
  await refreshVaultIndex()
}

export async function unassignTripFiles(tripId: string): Promise<void> {
  if (!tripId) return
  const db = await getDB()
  const metas = await db.getAll('meta')
  const affected = metas.filter((m) => m.tripId === tripId)
  if (!affected.length) return
  const tx = db.transaction('meta', 'readwrite')
  for (const meta of affected) {
    await tx.store.put({ ...meta, tripId: undefined })
  }
  await tx.done
  await refreshVaultIndex()
}

export async function updateFileTrip(id: string, tripId: string | undefined): Promise<void> {
  await updateFileMeta(id, { tripId })
}

export async function recategorizeFile(id: string, category: VaultCategory): Promise<void> {
  await updateFileMeta(id, { category })
}

export async function deleteFile(id: string): Promise<void> {
  const db = await getDB()
  const tx = db.transaction(['meta', 'blobs'], 'readwrite')
  await tx.objectStore('meta').delete(id)
  await tx.objectStore('blobs').delete(id)
  await tx.done
  if (indexLoaded) {
    emitIndex(indexSnapshot.files.filter((f) => f.id !== id))
  } else {
    await refreshVaultIndex()
  }
}

export async function putFile(record: VaultFile): Promise<void> {
  const isProtected = record.protected ?? defaultProtectedForCategory(record.category)
  const { linkedId, linkedIds } = normalizeLinks(record.linkedId, record.linkedIds)
  const meta: VaultFileMeta = {
    id: record.id,
    tripId: record.tripId || undefined,
    mimeType: record.mimeType || 'application/octet-stream',
    label: record.label,
    category: record.category,
    protected: isProtected,
    linkedId,
    linkedIds,
    size: record.size ?? record.blob.size,
    savedAt: record.savedAt,
  }
  const encrypted = await encryptBlob(record.blob, isProtected)
  const blobRecord: StoredVaultBlob = {
    id: record.id,
    blob: encrypted.blob,
    encrypted: true,
    iv: encrypted.iv,
    keyScope: encrypted.keyScope,
  }
  const db = await getDB()
  const tx = db.transaction(['meta', 'blobs'], 'readwrite')
  await tx.objectStore('meta').put(meta)
  await tx.objectStore('blobs').put(blobRecord)
  await tx.done
  await refreshVaultIndex()
}

export async function replaceAllFiles(records: VaultFile[]): Promise<void> {
  const prepared: Array<{ meta: VaultFileMeta; blobRecord: StoredVaultBlob }> = []
  for (const record of records) {
    const isProtected = record.protected ?? defaultProtectedForCategory(record.category)
    const { linkedId, linkedIds } = normalizeLinks(record.linkedId, record.linkedIds)
    const encrypted = await encryptBlob(record.blob, isProtected)
    prepared.push({
      meta: {
        id: record.id,
        tripId: record.tripId || undefined,
        mimeType: record.mimeType || 'application/octet-stream',
        label: record.label,
        category: record.category,
        protected: isProtected,
        linkedId,
        linkedIds,
        size: record.size ?? record.blob.size,
        savedAt: record.savedAt,
      },
      blobRecord: {
        id: record.id,
        blob: encrypted.blob,
        encrypted: true,
        iv: encrypted.iv,
        keyScope: encrypted.keyScope,
      },
    })
  }
  const db = await getDB()
  const tx = db.transaction(['meta', 'blobs'], 'readwrite')
  await tx.objectStore('meta').clear()
  await tx.objectStore('blobs').clear()
  for (const item of prepared) {
    await tx.objectStore('meta').put(item.meta)
    await tx.objectStore('blobs').put(item.blobRecord)
  }
  await tx.done
  emitIndex(prepared.map((item) => item.meta))
}

export async function clearAllFiles(): Promise<void> {
  const db = await getDB()
  const tx = db.transaction(['meta', 'blobs'], 'readwrite')
  await tx.objectStore('meta').clear()
  await tx.objectStore('blobs').clear()
  await tx.done
  emitIndex([])
}

/** Ensures all unprotected (device-scoped) blobs are encrypted with targetKey. */
export async function migrateDeviceScopedFiles(sourceKey: CryptoKey, targetKey: CryptoKey): Promise<void> {
  const db = await getDB()
  const metas = await db.getAll('meta')
  const unprotected = metas.filter((m) => !m.protected)
  if (!unprotected.length) return

  const updates: StoredVaultBlob[] = []
  for (const meta of unprotected) {
    const stored = await db.get('blobs', meta.id)
    if (!stored) continue
    let plaintext: ArrayBuffer | null = null
    if (!stored.encrypted || !stored.iv || stored.iv.length === 0) {
      plaintext = await stored.blob.arrayBuffer()
    } else {
      const ivParam = { name: 'AES-GCM', iv: Uint8Array.from(stored.iv).buffer as ArrayBuffer }
      const ciphertext = await stored.blob.arrayBuffer()
      try {
        await crypto.subtle.decrypt(ivParam, targetKey, ciphertext)
        continue // already encrypted with targetKey
      } catch {
        // try sourceKey below
      }
      try {
        plaintext = await crypto.subtle.decrypt(ivParam, sourceKey, ciphertext)
      } catch {
        continue
      }
    }
    const nextIv = crypto.getRandomValues(new Uint8Array(12))
    const nextCipher = await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv: Uint8Array.from(nextIv).buffer as ArrayBuffer },
      targetKey,
      plaintext,
    )
    updates.push({
      id: meta.id,
      blob: new Blob([nextCipher], { type: 'application/octet-stream' }),
      encrypted: true,
      iv: nextIv,
      keyScope: 'device',
      legacy: false,
    })
  }

  if (!updates.length) return
  const tx = db.transaction('blobs', 'readwrite')
  for (const item of updates) await tx.store.put(item)
  await tx.done
}

/** Caller must URL.revokeObjectURL() this when done with it. */
export function fileObjectUrl(file: VaultFile): string {
  return URL.createObjectURL(file.blob)
}

/** Opens a file in the resumable in-app DocumentViewer instead of a raw blob tab. */
export function openVaultFile(fileOrId: VaultFileMeta | string): void {
  openDocument(typeof fileOrId === 'string' ? fileOrId : fileOrId.id)
}

/** Reactive metadata selector — zero blob decryption. */
export function useVaultFiles(category?: VaultCategory, tripId?: string) {
  const { files, loading, refresh } = useVaultIndex()
  const vault = useVaultLock()

  const filtered = useMemo(() => {
    const isLocked = vault.status === 'locked'
    return files.filter((f) => {
      if (isLocked && f.protected) return false
      if (category && f.category !== category) return false
      if (tripId && f.tripId !== tripId) return false
      return true
    })
  }, [files, category, tripId, vault.status])

  return { files: filtered, loading, locked: vault.status === 'locked', refresh }
}
