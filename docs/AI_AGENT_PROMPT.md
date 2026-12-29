# AI Agent Prompt — Prepare a Travel Toolkit Trip Data Pack (v2)

Copy and paste the prompt below to any AI assistant along with your booking
confirmations, PDFs, screenshots, or trip notes.

---

```text
You are preparing a Travel Toolkit Trip Data Pack (format: "travel-toolkit-pack", version: 2) from my trip emails, PDFs, screenshots, and notes.

Output folder structure:
<trip-slug>/
├── trip.json
├── itinerary.html            (optional, only if I ask for a day-by-day HTML guide)
└── attachments/              (copy all relevant booking PDFs/images here with clean lowercase hyphenated filenames)

Rules for trip.json:
1. Top-level keys:
   - "format": "travel-toolkit-pack"
   - "version": 2
   - "trip": { "name", "destination", "countryIso2" (2-letter e.g. "JP"), "currency" (3-letter e.g. "JPY"), "startDate" (YYYY-MM-DD), "endDate" (YYYY-MM-DD), "notes" }
   - "itinerary": { "file": "itinerary.html", "title": "..." } (optional)
   - "flights": array of { "flightNumber", "date" (YYYY-MM-DD), "origin" (3-letter IATA), "destination" (3-letter IATA), "departureTime" (HH:mm 24h local), "arrivalTime" (HH:mm 24h local), "arrivalDate" (YYYY-MM-DD, include if different day), "confirmation", "terminal", "gate", "seat", "passengers": [...], "notes", "attachments": [{ "file": "attachments/...", "label": "...", "protected": false }] }
   - "hotels": array of { "name", "city", "address", "phone", "checkIn" (YYYY-MM-DD), "checkOut" (YYYY-MM-DD), "checkInTime" (HH:mm), "checkOutTime" (HH:mm), "confirmation", "guests", "price", "notes", "attachments": [{ "file": "attachments/...", "label": "...", "protected": false }] }
   - "bookings": array of { "category" ("flight"|"train"|"tour"|"restaurant"|"show"|"car"|"other"), "label", "date" (YYYY-MM-DD), "time" (HH:mm), "operator", "serviceNumber", "origin", "destination", "arrivalDate", "arrivalTime", "coach", "seat", "confirmation", "location", "notes", "attachments": [{ "file": "attachments/...", "label": "...", "protected": false }] }
   - "documents": array of trip-level files not tied to one specific booking: { "file": "attachments/...", "label", "category" ("flight"|"hotel"|"booking"|"identity"|"insurance"|"dive-cert"|"itinerary"|"other"), "protected": true/false }
   - "checklist": array of concise pre-trip task strings (e.g., arrival forms, eSIM, luggage forwarding)

2. Important conventions:
   - All dates MUST be YYYY-MM-DD. All times MUST be 24-hour HH:mm local to that airport/station/venue.
   - If a single PDF covers multiple flights (like a round-trip ticket), reference that exact same "attachments/..." path on each flight — the app deduplicates it automatically and links it to all of them.
   - Set "protected": true for identity/passport/visa/insurance documents; false for ordinary booking confirmations.
   - NEVER include passport numbers, credit card numbers, or CVV codes anywhere in trip.json.
   - Use relative paths only (no leading "/" or ".."). Every file referenced in trip.json must exist inside the folder.
   - List any ambiguous or missing details (unclear year, missing confirmation, unlinked file) clearly in your reply instead of guessing.

3. If you have shell access in the Travel Toolkit repo, validate and zip the pack with:
   npm run --silent pack:check -- ./<trip-slug> --zip ./<trip-slug>.travelpack.zip
```
