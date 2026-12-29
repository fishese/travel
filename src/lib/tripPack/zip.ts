import { unzipSync, zipSync } from 'fflate'
import { normalizePackPath } from './schema'

const MIME_MAP: Record<string, string> = {
  pdf: 'application/pdf',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif',
  svg: 'image/svg+xml',
  html: 'text/html',
  htm: 'text/html',
  txt: 'text/plain',
  json: 'application/json',
  csv: 'text/csv',
  md: 'text/markdown',
}

export function mimeTypeForPath(path: string): string {
  const ext = path.split('.').at(-1)?.toLowerCase() ?? ''
  return MIME_MAP[ext] ?? 'application/octet-stream'
}

export function stripCommonRoot(paths: string[]): Map<string, string> {
  const map = new Map<string, string>()
  if (paths.length === 0) return map
  const split = paths.map((p) => p.split('/'))
  const first = split[0][0]
  const hasCommonRoot = split.every((parts) => parts.length > 1 && parts[0] === first)
  for (const original of paths) {
    map.set(original, hasCommonRoot ? original.slice(first.length + 1) : original)
  }
  return map
}

function shouldIgnoreEntry(path: string): boolean {
  if (!path || path.endsWith('/')) return true
  const lower = path.toLowerCase()
  if (lower.startsWith('__macosx/') || lower.includes('/__macosx/')) return true
  const name = lower.split('/').at(-1) ?? ''
  if (name === '.ds_store' || name === 'thumbs.db') return true
  return false
}

export function extractZipEntries(bytes: Uint8Array): Map<string, Uint8Array> {
  const raw = unzipSync(bytes)
  const kept: Array<[string, Uint8Array]> = []
  for (const [rawPath, data] of Object.entries(raw)) {
    if (shouldIgnoreEntry(rawPath)) continue
    const normalized = normalizePackPath(rawPath)
    if (!normalized) continue
    kept.push([normalized, data])
  }
  const stripped = stripCommonRoot(kept.map(([p]) => p))
  const out = new Map<string, Uint8Array>()
  for (const [path, data] of kept) {
    const finalPath = stripped.get(path) ?? path
    out.set(finalPath, data)
  }
  return out
}

export function buildZipBytes(entries: Record<string, Uint8Array>): Uint8Array {
  return zipSync(entries, { level: 6 })
}
