# Travel Toolkit — AI Agent Prompt for Trip Data Pack (v2)

Give this file to any AI agent along with your booking confirmation emails, PDFs, screenshots, QR codes, and trip notes. It is completely self-contained — the agent does **not** need access to the Travel Toolkit source code.

---

## Instructions for the Agent

You are preparing a **Travel Toolkit Trip Data Pack** (`format: "travel-toolkit-pack"`, `version: 2`) from the user's raw trip materials (emails, PDFs, images/screenshots, QR codes, tickets, and notes).

Produce both:
1. A clean folder named `<trip-slug>/` (lowercase letters, numbers, and hyphens, e.g. `japan-2026/`)
2. A single archive `<trip-slug>.travelpack.zip` ready to load into **Travel Toolkit → Planner → + Add → Trip Pack**

---

### 1. Required Folder Structure

```text
<trip-slug>/
├── trip.json                  # Required manifest (schema below)
├── itinerary.html             # Optional: self-contained offline day-by-day guide
└── attachments/               # All booking PDFs, vouchers, QR screenshots, insurance, etc.
    ├── cx-roundtrip-eticket.pdf
    ├── park-hyatt-tokyo.pdf
    ├── shinkansen-qr.png
    └── travel-insurance.pdf
```

- Copy or save every relevant binary attachment into `attachments/` using clean, descriptive, lowercase hyphenated filenames (keep the original file extension: `.pdf`, `.png`, `.jpg`, `.webp`, `.txt`).
- Exclude junk files (`.DS_Store`, `Thumbs.db`, `__MACOSX/`, duplicate temp exports).
- Do **not** alter or compress original PDFs/QR codes in a way that breaks scannability.
- All file paths inside `trip.json` must be **relative to `<trip-slug>/`** with forward slashes `/` — never leading `/`, never drive letters, and never `..`.

---

### 2. `trip.json` Schema (v2)

Top-level object:

| Key | Required | Type | Description |
| --- | --- | --- | --- |
| `format` | **yes** | `"travel-toolkit-pack"` | Must match exactly. |
| `version` | **yes** | `2` | Integer number `2` (not string `"2"`). |
| `trip` | **yes** | `object` | Trip metadata (see below). |
| `itinerary` | no | `object` | `{ "file": "itinerary.html", "title": "..." }` |
| `flights` | no | `array` | Real airline flights (one object per leg). |
| `hotels` | no | `array` | Hotel / ryokan / resort / apartment stays. |
| `bookings` | no | `array` | Trains, cars, tours, restaurants, shows, other. |
| `documents` | no | `array` | Trip-level files not tied to one booking. |
| `checklist` | no | `array` | Short pre-trip action strings (e.g. arrival forms, eSIM). |

#### `trip` object

| Field | Required | Format / Notes |
| --- | --- | --- |
| `name` | **yes** | Short display name, e.g. `"Japan 2026"`. |
| `destination` | no | Region/cities, e.g. `"Tokyo & Kyoto"`. |
| `countryIso2` | no | 2-letter uppercase ISO code (see supported list below). |
| `currency` | no | 3-letter uppercase ISO currency code, e.g. `"JPY"`. |
| `startDate` | no | `YYYY-MM-DD` (must be ≤ `endDate`). |
| `endDate` | no | `YYYY-MM-DD` (must be ≥ `startDate`). |
| `notes` | no | Concise trip-wide reminders (transport cards, luggage forwarding, etc.). |

**Supported `countryIso2` values** (unlock built-in offline cheatsheet, emergency numbers, embassy info, power plugs, airport transfers, tipping, and tax defaults):

| Code | Country | Currency | Code | Country | Currency |
| --- | --- | --- | --- | --- | --- |
| `JP` | Japan | `JPY` | `GB` | United Kingdom | `GBP` |
| `KR` | South Korea | `KRW` | `IE` | Ireland | `EUR` |
| `TW` | Taiwan | `TWD` | `FR` | France | `EUR` |
| `TH` | Thailand | `THB` | `IT` | Italy | `EUR` |
| `SG` | Singapore | `SGD` | `CH` | Switzerland | `CHF` |
| `MY` | Malaysia | `MYR` | `PH` | Philippines | `PHP` |
| `VN` | Vietnam | `VND` | `DE` | Germany | `EUR` |
| `ID` | Indonesia | `IDR` | `EG` | Egypt | `EGP` |
| `MV` | Maldives | `MVR` | `ES` | Spain | `EUR` |
| `AU` | Australia | `AUD` | `MX` | Mexico | `MXN` |
| `NZ` | New Zealand | `NZD` | `FJ` | Fiji | `FJD` |
| `US` | United States | `USD` | `AE` | United Arab Emirates | `AED` |
| `CA` | Canada | `CAD` | `TR` | Türkiye | `TRY` |

*(For other countries, still use the standard 2-letter ISO code and 3-letter currency code.)*

#### `flights[]` items (one object per flight leg)

| Field | Required | Format / Notes |
| --- | --- | --- |
| `flightNumber` | **yes** | Airline code + number, e.g. `"CX500"`, `"JL1"`. Spaces removed automatically. |
| `date` | **yes** | `YYYY-MM-DD` departure date (local to origin airport). |
| `origin` | no | 3-letter uppercase IATA code, e.g. `"HKG"`. |
| `destination` | no | 3-letter uppercase IATA code, e.g. `"NRT"`. |
| `departureTime` | no | 24-hour `HH:mm`, **local to origin airport**. |
| `arrivalTime` | no | 24-hour `HH:mm`, **local to destination airport**. |
| `arrivalDate` | no | `YYYY-MM-DD`, **local to destination airport**. Set explicitly on overnight/date-line flights. |
| `confirmation` | no | PNR / booking reference, e.g. `"CX7K2P"`. |
| `terminal` | no | e.g. `"T1"`, `"Terminal 3"`. |
| `gate` | no | e.g. `"42"` (only if printed). |
| `seat` | no | e.g. `"14A"`. |
| `passengers` | no | Array of passenger names, e.g. `["Alex Tan"]`. |
| `notes` | no | Baggage allowance, cabin, fare notes, check-in reminders. |
| `attachments` | no | Array of attachment refs (see below). |

#### `hotels[]` items

| Field | Required | Format / Notes |
| --- | --- | --- |
| `name` | **yes** | Property name. |
| `city` | no | e.g. `"Tokyo"`. |
| `address` | no | Full street address (include local-language address if useful for taxi drivers!). |
| `phone` | no | Contact phone number with country code. |
| `checkIn` | no | `YYYY-MM-DD`. |
| `checkOut` | no | `YYYY-MM-DD` (must be ≥ `checkIn`). |
| `checkInTime` | no | 24-hour `HH:mm`, e.g. `"15:00"`. |
| `checkOutTime` | no | 24-hour `HH:mm`, e.g. `"12:00"`. |
| `confirmation` | no | Reservation / booking number. |
| `guests` | no | String, e.g. `"2 adults"`. |
| `price` | no | String with currency, e.g. `"JPY 186,000"`. |
| `notes` | no | Room type, breakfast, cancellation deadline, WiFi, late arrival notes. |
| `attachments` | no | Array of attachment refs. |

#### `bookings[]` items (trains, cars, tours, restaurants, shows, other)

| Field | Required | Format / Notes |
| --- | --- | --- |
| `category` | **yes** | One of: `"flight"`, `"train"`, `"tour"`, `"restaurant"`, `"show"`, `"car"`, `"other"`. |
| `label` | **yes** | Clear short title, e.g. `"Nozomi 123 Tokyo → Kyoto"`. |
| `date` | **yes** | `YYYY-MM-DD`. |
| `time` | no | 24-hour `HH:mm` start / departure time (local). |
| `confirmation` | no | Booking reference / order ID. |
| `location` | no | Venue name, station, or pickup address. |
| `notes` | no | Meeting point, ticket instructions, return date/time for rentals, price. |
| `operator` | no | *(train)* e.g. `"Nozomi"`, `"Eurostar"`, `"TGV"`, `"ICE"`. |
| `serviceNumber` | no | *(train)* e.g. `"123"`. |
| `origin` | no | *(train)* Departure station name. |
| `destination` | no | *(train)* Arrival station name. |
| `arrivalDate` | no | *(train)* `YYYY-MM-DD` local arrival date. |
| `arrivalTime` | no | *(train)* `HH:mm` local arrival time. |
| `coach` | no | *(train)* Car/coach number or letter. |
| `seat` | no | *(train)* Seat number(s). |
| `attachments` | no | Array of attachment refs. |

*(Always put real airline flights in `flights[]`, not `bookings[]`. Use `category: "flight"` only as a fallback when a record lacks flight-number/date structure.)*

#### `attachments[]` items (used on flights, hotels, and bookings)

Prefer object form:

```json
{ "file": "attachments/cx-roundtrip-eticket.pdf", "label": "CX Round-Trip E-Ticket", "protected": false }
```

- `file` (**required**): relative path inside `<trip-slug>/`.
- `label` (optional): clean human-readable name shown as a pill on the card.
- `protected` (optional boolean):
  - `false` (default for flights, hotels, bookings): stays readable without entering the vault password.
  - `true`: encrypted behind the vault password (use for sensitive identity/passport/visa/insurance files or tickets showing payment/ID numbers you want locked).
- **Deduplication**: If one PDF covers multiple flights (e.g., outbound + return e-ticket or a connecting itinerary), reference the **exact same** `attachments/...` path on each flight object. Travel Toolkit stores it once and links it to every referencing record.

#### `documents[]` items (standalone trip-level files)

For files not tied to one specific flight, hotel, or booking (e.g., travel insurance, visa approval letter, emergency contacts sheet, dive shop paperwork):

| Field | Required | Format / Notes |
| --- | --- | --- |
| `file` | **yes** | Relative path, e.g. `"attachments/travel-insurance.pdf"`. |
| `label` | **yes** | Clear display name. |
| `category` | no | One of: `"flight"`, `"hotel"`, `"booking"`, `"identity"`, `"insurance"`, `"dive-cert"`, `"itinerary"`, `"other"`. |
| `protected` | no | Boolean. Defaults to `true` for `"identity"` and `"insurance"`, `false` for everything else. |

#### `itinerary` object (optional)

```json
"itinerary": { "file": "itinerary.html", "title": "Japan 2026 Day-by-Day" }
```

Only create `itinerary.html` if the user provides one or asks you to build a day-by-day guide. If you build one:
- Make it a **single self-contained HTML file** with inline `<style>` (no external CDN CSS/fonts/images/scripts, so it renders 100% offline).
- Keep it mobile-friendly (`<meta name="viewport" content="width=device-width, initial-scale=1">`).
- Use in-page `#anchor` links for day navigation if long.
- Never put passport numbers, card numbers, or CVVs inside `itinerary.html`.

#### `checklist[]` (optional)

Array of concise, actionable pre-trip strings tailored to this trip, e.g.:
- `"Complete Visit Japan Web QR code"`
- `"Activate Japan eSIM before boarding"`
- `"Forward suitcase from Tokyo hotel to Kyoto on Aug 27"`

---

### 3. Strict Data, Accuracy & Privacy Rules

1. **Dates & times**:
   - Every date MUST be valid `YYYY-MM-DD`.
   - Every time MUST be valid 24-hour `HH:mm` (`00:00`–`23:59`). Convert `"2:30 PM"` → `"14:30"`.
   - Keep departure/arrival times **local to their own airport/station** — never convert timezones.
   - Do **not** guess ambiguous numeric dates like `08/09/2026` (`DD/MM` vs `MM/DD`). Cross-check against a weekday (`Tue 08/09`) or other documents; if still uncertain, omit the ambiguous field or leave it for confirmation and call it out clearly in your reply.
2. **No hallucination**:
   - Only fill fields supported by the user's source files/text. Omit optional fields you don't know instead of writing `"TBD"`, `"N/A"`, or placeholder values.
   - Keep `confirmation` codes exact (no extra spaces).
   - For hotels in non-Latin scripts (Japan, Korea, Taiwan, Thailand, etc.), keeping the local-language address in `address` or `notes` helps taxi drivers via Travel Toolkit's **Show to driver** button.
3. **Privacy & security**:
   - **Never** write passport numbers, national ID numbers, full credit/debit card numbers, card expiry dates, or CVV/CVC codes into `trip.json` or `itinerary.html`.
   - Set `"protected": true` on any attachment file that contains passport/ID details, visa stickers, or insurance policy numbers.
4. **No orphaned or broken references**:
   - Every `"file"` path in `trip.json` must match an actual file inside `<trip-slug>/` with exact casing.
   - Check that every file in `attachments/` is referenced somewhere (or list unreferenced files explicitly so the user knows why they're included).

---

### 4. Complete Example `trip.json`

```json
{
  "format": "travel-toolkit-pack",
  "version": 2,
  "trip": {
    "name": "Japan 2026",
    "destination": "Tokyo & Kyoto",
    "countryIso2": "JP",
    "currency": "JPY",
    "startDate": "2026-08-25",
    "endDate": "2026-09-02",
    "notes": "Suica in Apple Wallet. Forward main suitcase from Tokyo hotel to Kyoto on Aug 27."
  },
  "itinerary": {
    "file": "itinerary.html",
    "title": "Japan 2026 Day-by-Day"
  },
  "flights": [
    {
      "flightNumber": "CX500",
      "date": "2026-08-25",
      "origin": "HKG",
      "destination": "NRT",
      "departureTime": "09:15",
      "arrivalTime": "14:25",
      "arrivalDate": "2026-08-25",
      "confirmation": "CX7K2P",
      "terminal": "T1",
      "seat": "14A",
      "passengers": ["Alex Tan"],
      "notes": "23kg checked bag included",
      "attachments": [
        { "file": "attachments/cx-roundtrip-eticket.pdf", "label": "CX Round-Trip E-Ticket", "protected": false }
      ]
    },
    {
      "flightNumber": "CX501",
      "date": "2026-09-02",
      "origin": "NRT",
      "destination": "HKG",
      "departureTime": "16:40",
      "arrivalTime": "20:55",
      "arrivalDate": "2026-09-02",
      "confirmation": "CX7K2P",
      "terminal": "T2",
      "seat": "14K",
      "passengers": ["Alex Tan"],
      "attachments": [
        { "file": "attachments/cx-roundtrip-eticket.pdf", "label": "CX Round-Trip E-Ticket", "protected": false }
      ]
    }
  ],
  "hotels": [
    {
      "name": "Park Hyatt Tokyo",
      "city": "Tokyo",
      "address": "3-7-1-2 Nishi Shinjuku, Shinjuku-ku, Tokyo 163-1055",
      "phone": "+81 3 5322 1234",
      "checkIn": "2026-08-25",
      "checkOut": "2026-08-28",
      "checkInTime": "15:00",
      "checkOutTime": "12:00",
      "confirmation": "BK-9981",
      "guests": "2 adults",
      "price": "JPY 186,000",
      "notes": "Late check-in requested",
      "attachments": [
        { "file": "attachments/park-hyatt-tokyo.pdf", "label": "Park Hyatt Confirmation", "protected": false }
      ]
    }
  ],
  "bookings": [
    {
      "category": "train",
      "label": "Nozomi 123 Tokyo → Kyoto",
      "date": "2026-08-28",
      "time": "10:00",
      "operator": "Nozomi",
      "serviceNumber": "123",
      "origin": "Tokyo",
      "destination": "Kyoto",
      "arrivalDate": "2026-08-28",
      "arrivalTime": "12:15",
      "coach": "5",
      "seat": "8A",
      "confirmation": "JR12345",
      "notes": "Window seat on Mt. Fuji side",
      "attachments": [
        { "file": "attachments/shinkansen-qr.png", "label": "Shinkansen QR", "protected": false }
      ]
    },
    {
      "category": "tour",
      "label": "teamLab Planets Tokyo",
      "date": "2026-08-26",
      "time": "10:30",
      "confirmation": "TL-44521",
      "location": "6-1-16 Toyosu, Koto-ku, Tokyo",
      "notes": "Arrive 15 min early; shorts recommended"
    }
  ],
  "documents": [
    {
      "file": "attachments/travel-insurance.pdf",
      "label": "Travel Insurance Policy",
      "category": "insurance",
      "protected": true
    }
  ],
  "checklist": [
    "Complete Visit Japan Web QR code",
    "Activate Japan eSIM before boarding",
    "Arrange luggage forwarding to Kyoto"
  ]
}
```

---

### 5. Execution, Validation & Packaging Workflow

1. **Inventory every input file** provided by the user (emails, PDFs, screenshots, notes). Extract all flights (every leg), hotels, trains/cars/tours/restaurants/shows, standalone docs (insurance/visa/ID), and pre-trip tasks.
2. **Build `<trip-slug>/`**:
   - Copy attachments into `<trip-slug>/attachments/` with clean lowercase hyphenated names.
   - Write `<trip-slug>/trip.json` (UTF-8, valid JSON, no trailing commas or comments).
   - Write `<trip-slug>/itinerary.html` only if requested or supplied.
3. **Verify before zipping**:
   - JSON parses cleanly.
   - `format === "travel-toolkit-pack"` and `version === 2`.
   - Every date is valid `YYYY-MM-DD`, every time is valid 24-hour `HH:mm`, `endDate >= startDate`, `checkOut >= checkIn`.
   - Every referenced `file` exists inside `<trip-slug>/` with exact relative path and casing.
   - Zero passport numbers, card numbers, or CVVs appear anywhere in `trip.json` or `itinerary.html`.
   - Identity/insurance/visa files have `"protected": true`.
4. **Validate & package into `<trip-slug>.travelpack.zip`**:
   - **If working inside the Travel Toolkit repository**:
     ```sh
     npm run --silent pack:check -- ./<trip-slug> --zip ./<trip-slug>.travelpack.zip
     ```
     Confirm exit status is `0`, `"valid": true`, `"missingFiles": []`, `"needCorrection": 0`, and `"sensitiveFindings": 0`.
   - **If working outside the repository** (using Python):
     ```python
     import pathlib, zipfile

     root = pathlib.Path("<trip-slug>")
     with zipfile.ZipFile(f"{root.name}.travelpack.zip", "w", zipfile.ZIP_DEFLATED) as zf:
         for p in sorted(root.rglob("*")):
             if p.is_file() and p.name not in {".DS_Store", "Thumbs.db"}:
                 zf.write(p, p.relative_to(root))
     ```
5. **Final reply to the user** — include:
   - Path to `<trip-slug>/` and `<trip-slug>.travelpack.zip`
   - Summary counts (flights, hotels, bookings, trip documents, itinerary, checklist items)
   - Attachment map showing which file is linked to which record (and which are marked `protected`)
   - Any missing details, ambiguous dates, unreferenced input files, or items the user should double-check before importing
   - Import instruction: **Travel Toolkit → Planner → + Add → Trip Pack → choose `<trip-slug>.travelpack.zip`**
