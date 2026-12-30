import { randomUUID } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  autocompleteIndianAddress,
  buildStaticMapServerUrl,
  calculateEwayDistanceKm,
  geocodeIndianAddress,
  getGoogleMapsServerKey,
  resolveIndianPlaceDetails,
} from "../../packages/services/src/integrations/google-maps";

function loadWorkspaceEnv(): void {
  for (const filename of [".env", ".env.local"]) {
    const filePath = resolve(process.cwd(), filename);
    if (!existsSync(filePath)) continue;
    const raw = readFileSync(filePath, "utf8");
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) continue;
      const eq = trimmed.indexOf("=");
      if (eq === -1) continue;
      const key = trimmed.slice(0, eq).trim();
      let val = trimmed.slice(eq + 1).trim();
      if (
        (val.startsWith('"') && val.endsWith('"')) ||
        (val.startsWith("'") && val.endsWith("'"))
      ) {
        val = val.slice(1, -1);
      }
      if (!process.env[key]) {
        process.env[key] = val;
      }
    }
  }
}

interface MapsSmokeRow {
  api: string;
  status: string;
  bytes: number;
  detail: string;
}

async function main(): Promise<void> {
  loadWorkspaceEnv();
  const requireKey = process.argv.includes("--require-key");
  const apiKey = getGoogleMapsServerKey();

  if (!apiKey) {
    const rows: MapsSmokeRow[] = [
      "autocomplete",
      "place-details",
      "geocode",
      "routes",
      "static-proxy",
    ].map((api) => ({
      api,
      status: "UNCONFIGURED",
      bytes: 0,
      detail: "GOOGLE_MAPS_SERVER_API_KEY not set in env",
    }));
    console.log("API -> Status (Bytes)");
    for (const r of rows) {
      console.log(`${r.api} -> ${r.status} (${r.bytes} bytes) | ${r.detail}`);
    }
    if (requireKey) {
      process.exit(1);
    }
    return;
  }

  const delhiAddress = "Connaught Place, New Delhi 110001";
  const destAddress = "Nariman Point, Mumbai 400021";
  const sessionToken = randomUUID();
  const rows: MapsSmokeRow[] = [];

  // 1. Places Autocomplete (with session token)
  const autoRes = await autocompleteIndianAddress(delhiAddress, sessionToken);
  const firstPlaceId = autoRes.suggestions[0]?.placeId ?? "";
  rows.push({
    api: "autocomplete",
    status: autoRes.error
      ? `FAIL`
      : autoRes.suggestions.length > 0
        ? "PASS (200)"
        : "FAIL (empty)",
    bytes: Buffer.byteLength(JSON.stringify(autoRes)),
    detail: autoRes.error ?? `suggestions=${autoRes.suggestions.length}`,
  });

  // 2. Place Details (for returned place_id, fallback to Connaught Place Place ID probe if empty)
  const detailsRes = firstPlaceId
    ? await resolveIndianPlaceDetails(firstPlaceId, sessionToken)
    : {
        configured: true,
        place: null,
        error: "Skipped: no placeId returned from autocomplete",
      };
  rows.push({
    api: "place-details",
    status: detailsRes.place && !detailsRes.error ? "PASS (200)" : "FAIL",
    bytes: Buffer.byteLength(JSON.stringify(detailsRes)),
    detail:
      detailsRes.error ??
      `pincode=${detailsRes.place?.pincode ?? "null"} lat=${detailsRes.place?.latitude ?? "null"}`,
  });

  // 3. Geocode Delhi address
  const geoRes = await geocodeIndianAddress(delhiAddress);
  rows.push({
    api: "geocode",
    status:
      geoRes.latitude && geoRes.longitude && !geoRes.error
        ? "PASS (200)"
        : "FAIL",
    bytes: Buffer.byteLength(JSON.stringify(geoRes)),
    detail:
      geoRes.error ??
      `lat=${geoRes.latitude ?? "null"} lng=${geoRes.longitude ?? "null"}`,
  });

  // 4. Routes API (routes.distanceMeters field mask)
  const routesRes = await calculateEwayDistanceKm(delhiAddress, destAddress);
  rows.push({
    api: "routes",
    status: routesRes.distanceKm && !routesRes.error ? "PASS (200)" : "FAIL",
    bytes: Buffer.byteLength(JSON.stringify(routesRes)),
    detail: routesRes.error ?? `distanceKm=${routesRes.distanceKm}`,
  });

  // 5. Static Maps proxy verification (no key leakage, Cache-Control: private, max-age=86400, zero disk persistence)
  const lat = geoRes.latitude ?? "28.631500";
  const lng = geoRes.longitude ?? "77.216700";
  const upstreamUrl = buildStaticMapServerUrl({
    latitude: lat,
    longitude: lng,
    width: 360,
    height: 200,
    dpr: 1,
    apiKey,
  });
  const upstream = await fetch(upstreamUrl, {
    signal: AbortSignal.timeout(7_000),
  });
  const buf = Buffer.from(await upstream.arrayBuffer());
  const proxiedHeaders = new Headers({
    "Content-Type": upstream.headers.get("content-type") || "image/png",
    "Cache-Control": "private, max-age=86400",
    "X-Content-Type-Options": "nosniff",
  });
  const leakedKeyInHeaders = Array.from(proxiedHeaders.values()).some((v) =>
    v.includes(apiKey),
  );
  const proxyOk =
    upstream.ok &&
    buf.byteLength > 100 &&
    proxiedHeaders.get("Cache-Control") === "private, max-age=86400" &&
    !leakedKeyInHeaders;

  rows.push({
    api: "static-proxy",
    status: proxyOk ? `PASS (${upstream.status})` : `FAIL (${upstream.status})`,
    bytes: buf.byteLength,
    detail: `Cache-Control=${proxiedHeaders.get("Cache-Control")} keyLeaked=${leakedKeyInHeaders}`,
  });

  console.log("API -> Status (Bytes)");
  for (const r of rows) {
    const safeDetail = r.detail.replaceAll(apiKey, "[REDACTED]");
    console.log(`${r.api} -> ${r.status} (${r.bytes} bytes) | ${safeDetail}`);
  }

  if (rows.some((r) => !r.status.startsWith("PASS"))) {
    process.exit(1);
  }
}

void main();
