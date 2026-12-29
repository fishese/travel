import { readdir, readFile, stat, writeFile } from 'node:fs/promises'
import { join, relative, resolve } from 'node:path'
import { createServer } from 'vite'

// Offline Trip Data Pack validator & zipper.
// Outputs counts, status, and missing path names only — never field values.
const args = process.argv.slice(2)
const zipFlagIdx = args.indexOf('--zip')
let zipOutPath = null
if (zipFlagIdx >= 0) {
  zipOutPath = args[zipFlagIdx + 1]
  args.splice(zipFlagIdx, 2)
}
const targetPath = args[0]

if (!targetPath || args.length !== 1 || (zipFlagIdx >= 0 && !zipOutPath)) {
  console.error('Usage: npm run pack:check -- <pack-folder | pack.zip | trip.json> [--zip <output.zip>]')
  process.exitCode = 2
} else {
  const server = await createServer({
    configFile: false,
    logLevel: 'silent',
    server: { middlewareMode: true },
    appType: 'custom',
  })

  async function walkDir(dir, root) {
    const out = new Map()
    const items = await readdir(dir, { withFileTypes: true })
    for (const item of items) {
      if (item.name === '.DS_Store' || item.name === 'Thumbs.db' || item.name === '__MACOSX') continue
      const full = join(dir, item.name)
      if (item.isDirectory()) {
        const nested = await walkDir(full, root)
        for (const [k, v] of nested) out.set(k, v)
      } else {
        const rel = relative(root, full).replace(/\\/g, '/')
        out.set(rel, new Uint8Array(await readFile(full)))
      }
    }
    return out
  }

  try {
    const { parseTripPackManifest } = await server.ssrLoadModule('/src/lib/tripPack/schema.ts')
    const { extractZipEntries, buildZipBytes } = await server.ssrLoadModule('/src/lib/tripPack/zip.ts')
    const { flightReady, hotelReady, bookingReady } = await server.ssrLoadModule('/src/lib/bookingImport/storage.ts')

    const abs = resolve(targetPath)
    const info = await stat(abs)
    let entries = null
    let manifestJson = ''

    if (info.isDirectory()) {
      entries = await walkDir(abs, abs)
      const manifestEntry = entries.get('trip.json')
      if (!manifestEntry) {
        console.error('Pack validation failed: missing trip.json at folder root.')
        process.exitCode = 2
      } else {
        manifestJson = new TextDecoder().decode(manifestEntry)
      }
    } else if (/\.zip$/i.test(abs)) {
      entries = extractZipEntries(new Uint8Array(await readFile(abs)))
      const manifestEntry = entries.get('trip.json')
      if (!manifestEntry) {
        console.error('Pack validation failed: missing trip.json in zip archive.')
        process.exitCode = 2
      } else {
        manifestJson = new TextDecoder().decode(manifestEntry)
      }
    } else {
      manifestJson = await readFile(abs, 'utf8')
    }

    if (manifestJson) {
      const parsed = parseTripPackManifest(manifestJson)
      if (!parsed.ok) {
        console.error(`Pack validation failed: ${parsed.error}`)
        process.exitCode = 2
      } else {
        const m = parsed.manifest
        const missingFiles = []
        const referenced = new Set()
        const checkRef = (p) => {
          referenced.add(p)
          if (entries && !entries.has(p)) missingFiles.push(p)
        }
        if (m.itinerary) checkRef(m.itinerary.file)
        for (const f of m.flights) for (const a of f.attachments ?? []) checkRef(a.file)
        for (const h of m.hotels) for (const a of h.attachments ?? []) checkRef(a.file)
        for (const b of m.bookings) for (const a of b.attachments ?? []) checkRef(a.file)
        for (const d of m.documents) checkRef(d.file)

        const unreferencedCount = entries
          ? [...entries.keys()].filter((k) => k.toLowerCase() !== 'trip.json' && !referenced.has(k)).length
          : 0

        const invalid =
          m.flights.filter((f) => !flightReady({ ...f, flightIata: f.flightNumber })).length +
          m.hotels.filter((h) => !hotelReady(h)).length +
          m.bookings.filter((b) => !bookingReady(b)).length

        const summary = {
          valid: invalid === 0 && missingFiles.length === 0,
          flights: m.flights.length,
          hotels: m.hotels.length,
          bookings: m.bookings.length,
          documents: m.documents.length,
          hasItinerary: Boolean(m.itinerary),
          checklistItems: m.checklist.length,
          referencedFiles: referenced.size,
          missingFiles,
          unreferencedFiles: unreferencedCount,
          needCorrection: invalid,
          warnings: parsed.warnings.length,
          sensitiveFindings: parsed.sensitiveFindings.length,
        }
        console.log(JSON.stringify(summary, null, 2))

        if (!summary.valid) {
          process.exitCode = 2
        } else if (zipOutPath) {
          if (!entries) {
            console.error('Cannot create --zip from a standalone trip.json without a folder.')
            process.exitCode = 2
          } else {
            const obj = {}
            for (const [k, v] of entries) obj[k] = v
            const zipBytes = buildZipBytes(obj)
            await writeFile(resolve(zipOutPath), zipBytes)
            console.log(JSON.stringify({ zipped: zipOutPath, entries: entries.size }))
          }
        }
      }
    }
  } catch {
    console.error('Could not read or validate the trip pack.')
    process.exitCode = 2
  } finally {
    await server.close()
  }
}
