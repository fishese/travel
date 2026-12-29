# Travel Toolkit

Offline-first travel PWA. No backend: trip data lives in the browser
(localStorage/IndexedDB). Network calls are read-only requests to free
third-party APIs for rates, weather, location, hotel lookup and optional flight
status; results are cached locally with visible staleness indicators.

## Deploying (GitHub Pages)

This project is configured for the custom domain `traveltools.fishese.cc` at
the site root. Keep `base` in `vite.config.ts` and the PWA `start_url`/`scope`
at `/` when using that domain. A project-pages prefix such as `/travel/` will
make the asset URLs wrong after the custom domain is attached.

1. Push this folder to the repository's `main` branch.
2. In GitHub, choose Settings -> Pages -> GitHub Actions.
3. Push again or re-run the deploy workflow.

Once deployed, use Add to Home Screen to install the standalone app. Production
hosting should use HTTPS so Web Crypto and persistent storage are available.

## Local development

```text
npm install
npm run dev
npm run build
npm run lint
npm test
npm run preview
```

## Features

Currency conversion with per-base offline caches, markup profiles, shopping
math, gratuity and VAT/tax tools, weather and location lookup, flight records
and optional live status, hotel records with map lookup and driver view,
generic bookings, dive certificates, trip grouping, a travel-day dashboard,
encrypted local document storage, personally-authored itinerary HTML, reminders,
country cheatsheets, airport transfer guidance, an offline-readiness checklist,
a grouped-currency expense log, PWA offline caching, backup/restore, and
offline import of flight, hotel, and other booking confirmations.

## Importing trips & bookings

Use the **Trip Switcher** pill in the header to create/edit trips (including
linked country and default currency) or export any trip as a portable
`.travelpack.zip`.

In **Planner → + Add**, you have three options:

1. **Trip Pack** — load an AI-prepared folder or `.travelpack.zip` (`trip.json`
   + `itinerary.html` + `attachments/`). All files link automatically to their
   exact flights, hotels, and bookings. See
   [docs/TRIP_PACK_SPEC.md](docs/TRIP_PACK_SPEC.md),
   [docs/trip-pack.schema.json](docs/trip-pack.schema.json), and the
   copy-pasteable [docs/AI_AGENT_PROMPT.md](docs/AI_AGENT_PROMPT.md).
2. **Paste / PDFs** — paste confirmations or drop multiple PDFs/TXT/v1 JSON
   files (`docs/IMPORT_FORMAT.md`) with editable preview before saving.
3. **Quick Add** — add flights, hotels, or bookings manually (with multi-leg
   flight paste support and inline multi-file attachments).

Validate and zip a Trip Data Pack offline with:

```text
npm run --silent pack:check -- ./my-trip-folder --zip ./my-trip.travelpack.zip
```

Documents (PDFs, images, and HTML itineraries) open inside a built-in resumable
viewer that re-hydrates automatically from IndexedDB when switching back from
other apps instead of relying on ephemeral browser blob tabs.

The bundled country database contains 26 destinations and 28 airport records.
Visa, tax, arrival-form and emergency information is reference material: every
country shows a last-verified date and official-source links. Re-check it before
relying on it for a real trip.

## Privacy, storage and backups

Vault files are encrypted at rest with a random AES-GCM key held in a separate
device-local database. By default that key is device-local, so the rest of the
app opens normally without a password. You can optionally set a vault password:
it wraps the encryption key, removes the automatic device unlock, and protects
passport copies, identity documents and insurance/visa files while leaving
currency, bookings and the planner usable. Dive
certificate details and attached card photos, itinerary files, and booking
documents intentionally remain available with the device key, even while the
protected document vault is locked. Lock or unlock it from the dedicated
Protected Vault section; ordinary booking documents and itinerary files stay
outside that lock. Removing the password restores
device-only automatic unlock. Clearing browser/site data also clears the key,
so those files cannot be recovered without a backup. The app requests
persistent storage where supported, but browsers may still evict site data;
export before each trip and test a restore.

Backups include all app settings and attached files, including the Aviationstack
key. Export with an optional password to encrypt the complete backup using
PBKDF2-SHA-256 and AES-GCM. Leave the password blank for an ordinary JSON
backup. Keep a password-protected backup and its password separately.

Itinerary HTML is intentionally opened with full browser trust so navigation
scripts and other features in personally-authored files continue to work. Only
open itinerary files you built or trust: arbitrary HTML can read or change data
available to its document context. If active scripts are unnecessary, prefer a
PDF or static HTML file.

Trips can be created and selected from the Dashboard. Records are assigned to
the active trip when created, and existing ungrouped flights, hotels and
bookings can be assigned in one tap. Dive certificates remain visible across
trips. The travel-day dashboard
summarises today's flights, hotel changes and bookings, plus the next-flight
countdown for the active trip.
