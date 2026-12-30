# Google Maps Platform Deployment & Cost Guardrails

Coridawn integrates Google Maps Platform sparingly across Party profiles, Sales/Purchase/Challan/GRN detail headers, Godown detail drawers, Indian address autocomplete, and E-Way Bill distance lookup. All calls execute strictly server-side behind tenant authentication and per-operation daily PostgreSQL budgets (`maps_usage_daily` with `FORCE ROW LEVEL SECURITY`), falling back cleanly to zero-cost deterministic pincode vector corner maps whenever unconfigured, over budget, or expired.

## 1. Required APIs (Enable ONLY These 4 in GCP Console)

Project: `triple-skein-516314-m3` (or your billing-enabled GCP project)

Enable **only** these 4 APIs under **APIs & Services → Library**:

1. **Places API (New)** (`places.googleapis.com`) — India-restricted autocomplete (`includedRegionCodes: ["in"]`) & on-click Place Details
2. **Geocoding API** (`geocoding-backend.googleapis.com`) — one-shot geocode when a Party/Godown address is saved or explicitly refreshed
3. **Maps Static API** (`static-maps-backend.googleapis.com`) — server-proxied muted corner map images (`<= 480x270`, zoom `14`)
4. **Routes API** (`routes.googleapis.com`) — on-click E-Way Bill road distance (`X-Goog-FieldMask: routes.distanceMeters`)

Do **not** enable Maps JavaScript SDK, Street View, or Elevation unless explicitly required.

## 2. Server-Only API Key & Restrictions

Coridawn uses a **single server-only** API key (`GOOGLE_MAPS_SERVER_API_KEY`) on Vercel (`apps/app`). No client `NEXT_PUBLIC_*` Maps key is used or accepted.

| Env Variable                 | Scope                                             | Where Set                                             | Required GCP Key Restrictions                                                                                                                                                                                      |
| :--------------------------- | :------------------------------------------------ | :---------------------------------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GOOGLE_MAPS_SERVER_API_KEY` | **Server-only** (never exposed in client bundles) | Vercel Desktop (`apps/app`) server env / local `.env` | **Application restrictions:** Server IP / None (HTTP referrer restrictions **block** server fetch calls). **API restrictions:** Restrict strictly to Places API (New), Geocoding API, Maps Static API, Routes API. |

> **Security invariant:** `LocationCornerMap` never requests `maps.googleapis.com` directly from the browser. Every Google Maps Platform call routes through authenticated server endpoints using `GOOGLE_MAPS_SERVER_API_KEY`, and client bundles never contain the key.

## 3. Caching & Data Retention Policy (Terms Compliance)

Per [Google Maps Platform Service Specific Terms §3.2.3(b)](https://cloud.google.com/maps-platform/terms/maps-service-terms):

- **`place_id`** (`account.place_id`, `godown.place_id`): stored **indefinitely** to identify locations across edits.
- **`latitude`, `longitude`, `geo_refreshed_at`**: cached for up to **`GEO_COORDS_TTL_DAYS = 30`** days. When expired (`>= 30` days), `/api/integrations/maps/static` returns `204 No Content`, rendering falls back to the zero-cost deterministic pincode vector SVG, and coordinates refresh only on an explicit address change or manual **Refresh location** click.
- **Static Map PNGs**: **never persisted** on disk, object storage, or public CDN. `/api/integrations/maps/static` streams upstream PNG bytes directly with `Cache-Control: private, max-age=86400`, and the browser loads it lazily via `IntersectionObserver` at most once per entity per browser session/day.

## 4. Per-Operation Budget Guards, Quota Caps & Kill Switch

Set these server environment variables in Vercel (`apps/app`):

| Env Variable                     | Default | Counting Rule & Behavior                                                                                                                                                                                |
| :------------------------------- | :------ | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `MAPS_DAILY_BUDGET_AUTOCOMPLETE` | `100`   | Autocomplete **sessions** per tenant/day. Deduplicated by `sessionToken` so multiple keystrokes in one autocomplete session count **once**, never per keystroke.                                        |
| `MAPS_DAILY_BUDGET_STATIC`       | `200`   | Server-proxied Static Map PNG streams per tenant/day (`Cache-Control: private, max-age=86400`).                                                                                                         |
| `MAPS_DAILY_BUDGET_DETAILS`      | `100`   | On-click Place Details resolutions per tenant/day.                                                                                                                                                      |
| `MAPS_DAILY_BUDGET_ROUTES`       | `50`    | Explicit on-click E-Way distance lookups per tenant/day.                                                                                                                                                |
| `MAPS_DAILY_BUDGET_GEOCODE`      | `50`    | Address-save / manual refresh / backfill geocodes per tenant/day.                                                                                                                                       |
| `MAPS_KILL_SWITCH`               | `false` | Set to `true` (or `1`) to immediately disable all outbound Google Maps Platform requests across every tenant while keeping all UI pages, vector corner maps, and `"Open in Google Maps"` links working. |

All counters are enforced atomically in PostgreSQL (`maps_usage_daily` keyed by `(company_id, usage_date, operation)` with `ENABLE` + `FORCE ROW LEVEL SECURITY`). When any budget is exhausted, routes degrade silently to deterministic pincode vector mode without breaking pages or throwing 5xx.

### Recommended GCP Console Quotas & Billing Alerts

1. **Quotas (`APIs & Services → Quotas`):**
   - Places API (New) Autocomplete & Details: cap at `500` requests/day
   - Maps Static API: cap at `500` requests/day
   - Geocoding API & Routes API: cap at `300` requests/day each
2. **Budget Alert (`Billing → Budgets & alerts`):**
   - Create a monthly Google Maps Platform budget below the monthly free credit (`$200/month`) with alerts at `25%`, `50%`, `85%`, and `100%`.

## 5. Initial Coordinate Backfill & Live Smoke Verification

```powershell
# Preview candidate party & godown addresses needing initial/expired coordinates
pnpm exec tsx scripts/backfill-geocode.ts --dry-run --max-calls 50

# Apply updates for up to 50 missing/expired addresses (~5 req/s rate limit)
pnpm exec tsx scripts/backfill-geocode.ts --apply --max-calls 50

# Verify all 5 Google Maps flows live against GOOGLE_MAPS_SERVER_API_KEY
pnpm exec tsx scripts/release/maps-live-smoke.ts
```
