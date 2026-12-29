import { describe, expect, it } from 'vitest'
import { normalizePackPath, parseTripPackManifest } from './schema'
import { buildZipBytes, extractZipEntries } from './zip'
import { loadTripPackFromEntries } from './loader'

const SAMPLE_MANIFEST = {
  format: 'travel-toolkit-pack',
  version: 2,
  trip: {
    name: 'Test Trip 2026',
    destination: 'Kyoto',
    countryIso2: 'JP',
    currency: 'JPY',
    startDate: '2026-10-01',
    endDate: '2026-10-05',
  },
  itinerary: { file: 'itinerary.html', title: 'Kyoto Plan' },
  flights: [
    {
      flightNumber: 'CX 500',
      date: '2026-10-01',
      origin: 'hkg',
      destination: 'kix',
      departureTime: '09:00',
      arrivalTime: '13:45',
      confirmation: 'PNR123',
      terminal: 'T1',
      seat: '12A',
      attachments: [{ file: 'attachments/cx500.pdf', label: 'CX500 Ticket' }],
    },
  ],
  hotels: [
    {
      name: 'Kyoto Ryokan',
      checkIn: '2026-10-01',
      checkOut: '2026-10-05',
      attachments: ['attachments/missing.pdf'],
    },
  ],
  bookings: [
    {
      category: 'train',
      label: 'Haruka Express',
      date: '2026-10-01',
      time: '14:30',
    },
  ],
  documents: [
    {
      file: 'attachments/insurance.pdf',
      label: 'Insurance',
      category: 'insurance',
      protected: true,
    },
  ],
  checklist: ['Pack adapter'],
}

describe('Trip Data Pack v2', () => {
  it('validates a v2 manifest and normalizes flight/country codes', () => {
    const res = parseTripPackManifest(JSON.stringify(SAMPLE_MANIFEST))
    expect(res.ok).toBe(true)
    if (!res.ok) return
    expect(res.manifest.flights[0].flightNumber).toBe('CX500')
    expect(res.manifest.flights[0].origin).toBe('HKG')
    expect(res.manifest.flights[0].destination).toBe('KIX')
    expect(res.manifest.trip.countryIso2).toBe('JP')
  })

  it('rejects path traversal and unsupported versions', () => {
    expect(normalizePackPath('../secret.txt')).toBeNull()
    expect(normalizePackPath('/etc/passwd')).toBeNull()
    expect(normalizePackPath('./attachments/ticket.pdf')).toBe('attachments/ticket.pdf')

    const bad = parseTripPackManifest(JSON.stringify({ ...SAMPLE_MANIFEST, version: 1 }))
    expect(bad.ok).toBe(false)

    const traversal = parseTripPackManifest(
      JSON.stringify({
        ...SAMPLE_MANIFEST,
        documents: [{ file: '../escape.pdf', label: 'Bad' }],
      }),
    )
    expect(traversal.ok).toBe(false)
  })

  it('redacts sensitive passport/card numbers inside JSON text fields', () => {
    const sensitive = {
      ...SAMPLE_MANIFEST,
      trip: { ...SAMPLE_MANIFEST.trip, notes: 'Passport: AB1234567' },
    }
    const res = parseTripPackManifest(JSON.stringify(sensitive))
    expect(res.ok).toBe(true)
    if (!res.ok) return
    expect(res.sensitiveFindings).toContain('passport')
    expect(res.manifest.trip.notes).not.toContain('AB1234567')
  })

  it('round-trips a zip with wrapper folder, ignores __MACOSX, and reports missing/unreferenced files', () => {
    const enc = new TextEncoder()
    const zipBytes = buildZipBytes({
      'kyoto-trip/trip.json': enc.encode(JSON.stringify(SAMPLE_MANIFEST)),
      'kyoto-trip/itinerary.html': enc.encode('<title>Kyoto</title>'),
      'kyoto-trip/attachments/cx500.pdf': enc.encode('%PDF-1.4 mock'),
      'kyoto-trip/attachments/insurance.pdf': enc.encode('%PDF-1.4 ins'),
      'kyoto-trip/attachments/extra-map.png': enc.encode('pngdata'),
      '__MACOSX/kyoto-trip/._trip.json': enc.encode('junk'),
      'kyoto-trip/.DS_Store': enc.encode('junk'),
    })

    const entries = extractZipEntries(zipBytes)
    expect(entries.has('trip.json')).toBe(true)
    expect(entries.has('attachments/cx500.pdf')).toBe(true)
    expect([...entries.keys()].some((k) => k.includes('__MACOSX') || k.includes('.DS_Store'))).toBe(false)

    const loaded = loadTripPackFromEntries(entries)
    expect(loaded.missingFiles).toEqual(['attachments/missing.pdf'])
    expect(loaded.unreferencedFiles.map((f) => f.path)).toEqual(['attachments/extra-map.png'])
  })
})
