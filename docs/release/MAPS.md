# Google Maps Platform Deployment & Cost Guardrails

Coridawn integrates Google Maps Platform sparingly across Party profiles, Sales/Purchase/Challan/GRN detail headers, Godown detail drawers, Indian address autocomplete, and E-Way Bill distance lookup. To keep API spend strictly bounded and compliant with Google Maps Platform Service Specific Terms §3.2.3(b), follow this key split and quota setup.

## 1. Required APIs (Enable ONLY These in GCP Console)

Project: `triple-skein-516314-m3` (or your billing-enabled GCP project)

Enable **only** these 4 APIs under **APIs & Services → Library**:

1. **Places API (New)** (`places.googleapis.com`) — India-restricted autocomplete & on-click Place Details
2. **Geocoding API** (`geocoding-backend.googleapis.com`) — one-shot geocode when a Party/Godown address is saved or explicitly refreshed
3. **Maps Static API** (`static-maps-backend.googleapis.com`) — server-proxied muted corner map images (`<= 480x270`, zoom `14`)
4. **Routes API** (`routes.googleapis.com`) — on-click E-Way Bill road distance (`routes.distanceMeters` field mask)

Do **not** enable Maps JavaScript SDK, Street View, or Elevation unless explicitly needed.

## 2. Two Separate Keys (Strict Restrictions)

| Env Variable | Scope | Where Set | Required GCP Key Restrictions |
| :--- | :--- | :--- | :--- |
| `GOOGLE_MAPS_SERVER_API_KEY` | **Server-only** (never `NEXT_PUBLIC_`) | Vercel Desktop (`apps/app`) server env / local `.env` | **API restrictions:** Places API (New), Geocoding API, Maps Static API, Routes API. **Application restrictions:** IP / server-side only (no HTTP referrer). |
| `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY` | **Optional browser-only** (not required for Static corner maps or autocomplete) | Only set if/when a browser Maps JS widget is added | **Application restrictions:** HTTP referrers (`https://app.coridawn.com/*`, `https://accounts.coridawn.com/*`, `http://localhost:3000/*`). **API restrictions:** Browser-only APIs; NEVER grant Static Maps / Geocoding / Routes to this key. |

> **Security invariant:** Coridawn's `LocationCornerMap` never requests `maps.googleapis.com` directly from the browser and never reads `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY`. Every Google Maps Platform call routes through authenticated server endpoints using `GOOGLE_MAPS_SERVER_API_KEY`.

## 3. Caching & Data Retention Policy (Terms Compliance)

Per [Google Maps Platform Service Specific Terms §3.2.3(b)](https://cloud.google.com/maps-platform/terms/maps-service-terms):

- **`place_id`** (`account.place_id`, `godown.place_id`): stored **indefinitely** to identify locations across edits.
- **`latitude`, `longitude`, `geo_refreshed_at`**: cached for up to **`GEO_COORDS_TTL_DAYS = 30`** days. When expired (`>= 30` days), `/api/integrations/maps/static` returns `204 No Content`, rendering falls back to the zero-cost deterministic pincode vector SVG, and coordinates refresh only on an explicit address change or manual **Refresh location** click.
- **Static Map PNGs**: **never persisted** on disk, object storage, or public CDN. `/api/integrations/maps/static` streams upstream PNG bytes directly with `Cache-Control: private, max-age=86400`, and the browser loads it lazily via `IntersectionObserver` at most once per entity per day.

## 4. Budget Guards, Quota Caps & Kill Switch

Set these server environment variables in Vercel (`apps/app`):

| Env Variable | Default | Purpose |
| :--- | :--- | :--- |
| `MAPS_DAILY_BUDGET_CALLS` | `200` | Per-tenant daily call ceiling enforced atomically in PostgreSQL (`maps_usage_daily` with FORCE RLS). When exhausted, API routes degrade silently to deterministic pincode vector mode without breaking pages or throwing 5xx. |
| `MAPS_KILL_SWITCH` | `false` | Set to `true` (or `1`) to immediately disable all outbound Google Maps Platform requests across every tenant while keeping all UI pages, vector corner maps, and `"Open in Google Maps"` links working. |

### Recommended GCP Console Quotas & Billing Alerts

1. **Quotas (`APIs & Services → Quotas`):**
   - Places API (New) Autocomplete / Details: cap at `500` requests/day (or per project traffic)
   - Maps Static API: cap at `500` requests/day
   - Geocoding API & Routes API: cap at `300` requests/day each
2. **Budget Alert (`Billing → Budgets & alerts`):**
   - Create a monthly Maps budget capped below free-tier credit (`$200/month`) with alerts at `25%`, `50%`, `85%`, and `100%`.

## 5. Initial Coordinate Backfill

Run the idempotent backfill script (defaults to `--dry-run`; safe to re-run):

```powershell
# Preview candidate party & godown addresses needing initial/expired coordinates
pnpm exec tsx scripts/backfill-geocode.ts --dry-run --max-calls 50

# Apply updates for up to 50 missing/expired addresses (~5 req/s rate limit)
pnpm exec tsx scripts/backfill-geocode.ts --apply --max-calls 50
```
