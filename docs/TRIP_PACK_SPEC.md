# Trip Data Pack Specification (v2)

A **Trip Data Pack** bundles everything for a single trip into one portable
folder or `.travelpack.zip` file. You (or an AI assistant) can prepare it on a
computer and load it into **Travel Toolkit → Planner → + Add / Import → Trip Pack**
in one step. You can also export any trip back out from the Trip Switcher as a
`.travelpack.zip`.

## Directory layout

```text
japan-2026/                      # Folder on desktop, or japan-2026.travelpack.zip on mobile
├── trip.json                    # Required manifest
├── itinerary.html               # Optional self-contained day-by-day HTML itinerary
└── attachments/                 # Booking PDFs, QR screenshots, vouchers, insurance, etc.
    ├── cx500-eticket.pdf
    ├── park-hyatt-tokyo.pdf
    ├── shinkansen-qr.png
    └── travel-insurance.pdf
```

All paths inside `trip.json` are relative to the pack root (no leading `/` and
no `..`). When importing a `.zip` or folder with a single top-level wrapper
directory, Travel Toolkit automatically strips that wrapper folder.

## Manifest format

- `format`: `"travel-toolkit-pack"` (required)
- `version`: `2` (number, required)
- `trip`: required object with `name` (required), plus optional `destination`,
  `countryIso2` (2-letter ISO code like `"JP"`), `currency` (3-letter code like
  `"JPY"`), `startDate`, `endDate` (`YYYY-MM-DD`), and `notes`.
- `itinerary`: optional `{ "file": "itinerary.html", "title": "..." }`.
- `flights`: array of flights with `flightNumber`, `date`, optional `origin`,
  `destination`, `departureTime`, `arrivalTime`, `arrivalDate`, `confirmation`,
  `terminal`, `gate`, `seat`, `passengers`, `notes`, and `attachments`.
- `hotels`: array of hotels with `name`, optional `city`, `address`, `phone`,
  `checkIn`, `checkOut`, `checkInTime`, `checkOutTime`, `confirmation`,
  `guests`, `price`, `notes`, and `attachments`.
- `bookings`: array of bookings with `category` (`flight`, `train`, `tour`,
  `restaurant`, `show`, `car`, `other`), `label`, `date`, optional `time`,
  `operator`, `serviceNumber`, `origin`, `destination`, `arrivalDate`,
  `arrivalTime`, `coach`, `seat`, `confirmation`, `location`, `notes`, and
  `attachments`.
- `documents`: standalone trip-level files with `file`, `label`, optional
  `category`, and optional `protected` boolean.
- `checklist`: array of short pre-trip reminder strings.

## Attachments & protection

Each `attachment` entry links a file directly to its flight, hotel, or booking:

```json
{ "file": "attachments/cx500-eticket.pdf", "label": "CX500 E-Ticket", "protected": false }
```

- If the same PDF is referenced by multiple flights (for example a round-trip
  e-ticket), Travel Toolkit stores it **once** and links it to every referencing
  record.
- Setting `protected: true` encrypts that file with the vault password. Identity
  and insurance documents default to `protected: true`; ordinary booking
  confirmations default to `false` so they remain readable without unlocking.
- **Privacy rule**: never put passport numbers, payment card numbers, or CVVs
  into `trip.json` text fields. The importer automatically redacts them from JSON
  text if found.

## Schema & example

- JSON Schema: [`trip-pack.schema.json`](trip-pack.schema.json)
- Example pack: [`examples/japan-2026-pack/`](examples/japan-2026-pack/)
- AI assistant prompt: [`AI_AGENT_PROMPT.md`](AI_AGENT_PROMPT.md)

## Validating and zipping from CLI

```sh
# Validate a folder, .zip, or standalone trip.json (counts only, never prints field values)
npm run --silent pack:check -- ./docs/examples/japan-2026-pack

# Validate a folder AND package it into a .travelpack.zip
npm run --silent pack:check -- ./my-trip-folder --zip ./my-trip.travelpack.zip
```

Exit status is `0` when valid and all referenced files exist, or `2` otherwise.
