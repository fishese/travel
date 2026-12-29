import { normalizePackPath, parseTripPackManifest } from './schema'
import { extractZipEntries, mimeTypeForPath, stripCommonRoot } from './zip'
import type { LoadedTripPack, ResolvedPackFile } from './types'

function collectReferencedPaths(pack: LoadedTripPack['manifest']): string[] {
  const refs: string[] = []
  if (pack.itinerary) refs.push(pack.itinerary.file)
  for (const f of pack.flights) {
    for (const a of f.attachments ?? []) refs.push(a.file)
  }
  for (const h of pack.hotels) {
    for (const a of h.attachments ?? []) refs.push(a.file)
  }
  for (const b of pack.bookings) {
    for (const a of b.attachments ?? []) refs.push(a.file)
  }
  for (const d of pack.documents) refs.push(d.file)
  return [...new Set(refs)]
}

function buildLoadedPack(
  manifestJson: string,
  fileMap: Map<string, ResolvedPackFile>,
): LoadedTripPack {
  const parsed = parseTripPackManifest(manifestJson)
  if (!parsed.ok) throw new Error(parsed.error)

  const referenced = collectReferencedPaths(parsed.manifest)
  const referencedSet = new Set<string>()
  const missingFiles: string[] = []

  // Case-insensitive lookup fallback while preserving exact keys.
  const lowerMap = new Map<string, string>()
  for (const key of fileMap.keys()) lowerMap.set(key.toLowerCase(), key)

  for (const ref of referenced) {
    if (fileMap.has(ref)) {
      referencedSet.add(ref)
      continue
    }
    const ciKey = lowerMap.get(ref.toLowerCase())
    if (ciKey) {
      const resolved = fileMap.get(ciKey)!
      fileMap.set(ref, resolved)
      referencedSet.add(ref)
      referencedSet.add(ciKey)
      continue
    }
    missingFiles.push(ref)
  }

  const unreferencedFiles: ResolvedPackFile[] = []
  for (const [path, entry] of fileMap) {
    if (path.toLowerCase() === 'trip.json') continue
    if (!referencedSet.has(path)) unreferencedFiles.push(entry)
  }

  return {
    manifest: parsed.manifest,
    files: fileMap,
    missingFiles,
    unreferencedFiles,
    sensitiveFindings: parsed.sensitiveFindings,
    suggestVault: parsed.sensitiveFindings.length > 0,
    warnings: parsed.warnings,
  }
}

export function loadTripPackFromEntries(entries: Map<string, Uint8Array>): LoadedTripPack {
  let manifestPath: string | undefined
  for (const key of entries.keys()) {
    if (key.toLowerCase() === 'trip.json') {
      manifestPath = key
      break
    }
  }
  if (!manifestPath) {
    throw new Error('This pack is missing trip.json at its root.')
  }

  const manifestBytes = entries.get(manifestPath)!
  const manifestJson = new TextDecoder().decode(manifestBytes)

  const fileMap = new Map<string, ResolvedPackFile>()
  for (const [path, data] of entries) {
    const name = path.split('/').at(-1) ?? path
    const mimeType = mimeTypeForPath(path)
    const copy = new Uint8Array(data.byteLength)
    copy.set(data)
    const file = new File([copy], name, { type: mimeType })
    fileMap.set(path, { path, file, name, mimeType })
  }

  return buildLoadedPack(manifestJson, fileMap)
}

export async function loadTripPackFromFiles(files: readonly File[]): Promise<LoadedTripPack> {
  if (files.length === 0) throw new Error('Choose a Trip Data Pack (.zip), folder, or trip.json.')

  // Single .zip / .travelpack.zip
  if (files.length === 1 && /\.zip$/i.test(files[0].name)) {
    const bytes = new Uint8Array(await files[0].arrayBuffer())
    const entries = extractZipEntries(bytes)
    return loadTripPackFromEntries(entries)
  }

  // Single standalone JSON manifest
  if (files.length === 1 && /\.json$/i.test(files[0].name)) {
    const json = await files[0].text()
    return buildLoadedPack(json, new Map())
  }

  // Folder upload or multi-file drop
  const rawEntries: Array<{ rawPath: string; file: File }> = []
  for (const file of files) {
    const rel = (file as File & { webkitRelativePath?: string }).webkitRelativePath
    const normalized = normalizePackPath(rel && rel.length > 0 ? rel : file.name)
    if (!normalized) continue
    const lower = normalized.toLowerCase()
    if (lower.endsWith('.ds_store') || lower.includes('__macosx/')) continue
    rawEntries.push({ rawPath: normalized, file })
  }

  const stripped = stripCommonRoot(rawEntries.map((e) => e.rawPath))
  const fileMap = new Map<string, ResolvedPackFile>()
  let manifestFile: File | undefined

  for (const { rawPath, file } of rawEntries) {
    const path = stripped.get(rawPath) ?? rawPath
    const mimeType = file.type || mimeTypeForPath(path)
    const resolved: ResolvedPackFile = { path, file, name: file.name, mimeType }
    fileMap.set(path, resolved)
    if (path.toLowerCase() === 'trip.json') manifestFile = file
  }

  if (!manifestFile) {
    throw new Error('No trip.json found in the selected folder or files.')
  }

  const json = await manifestFile.text()
  return buildLoadedPack(json, fileMap)
}

export async function loadTripPackFromJsonText(jsonText: string): Promise<LoadedTripPack> {
  return buildLoadedPack(jsonText, new Map())
}
