import { pathToFileURL } from "node:url";
import { sql } from "drizzle-orm";
import { createSql, withTenantTx } from "../packages/db/src/index";
import {
  GEO_COORDS_TTL_DAYS,
  geocodeIndianAddress,
  getGoogleMapsServerKey,
  isMapsKillSwitched,
} from "../packages/services/src/integrations/google-maps";

export interface BackfillGeocodeOptions {
  apply: boolean;
  maxCalls: number;
  companyId?: string;
  rateLimitMs: number;
}

export function parseBackfillGeocodeArgs(
  argv: string[],
): BackfillGeocodeOptions {
  let apply = false;
  let maxCalls = 50;
  let companyId: string | undefined;
  let rateLimitMs = 200;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]!;
    if (arg === "--apply") {
      apply = true;
    } else if (arg === "--dry-run") {
      apply = false;
    } else if (arg === "--max-calls" && argv[i + 1]) {
      const parsed = Number.parseInt(argv[i + 1]!, 10);
      if (Number.isSafeInteger(parsed) && parsed > 0) maxCalls = parsed;
      i += 1;
    } else if (arg.startsWith("--max-calls=")) {
      const parsed = Number.parseInt(arg.slice("--max-calls=".length), 10);
      if (Number.isSafeInteger(parsed) && parsed > 0) maxCalls = parsed;
    } else if (arg === "--company-id" && argv[i + 1]) {
      companyId = argv[i + 1]!.trim() || undefined;
      i += 1;
    } else if (arg.startsWith("--company-id=")) {
      companyId = arg.slice("--company-id=".length).trim() || undefined;
    } else if (arg === "--rate-ms" && argv[i + 1]) {
      const parsed = Number.parseInt(argv[i + 1]!, 10);
      if (Number.isSafeInteger(parsed) && parsed >= 0) rateLimitMs = parsed;
      i += 1;
    }
  }

  return { apply, maxCalls, companyId, rateLimitMs };
}

function sleep(ms: number): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function runBackfillGeocode(options: BackfillGeocodeOptions) {
  const dbSql = createSql();
  const hasKey = Boolean(getGoogleMapsServerKey());
  const killed = isMapsKillSwitched();

  if (options.apply && (killed || !hasKey)) {
    throw new Error(
      killed
        ? "MAPS_KILL_SWITCH is active; cannot run --apply backfill."
        : "GOOGLE_MAPS_SERVER_API_KEY is not configured; cannot run --apply backfill.",
    );
  }

  const companyRows = await dbSql<{ id: string; legal_name: string }[]>`
    SELECT id::text, legal_name
    FROM company
    ${options.companyId ? dbSql`WHERE id = ${options.companyId}::uuid` : dbSql``}
    ORDER BY created_at ASC
  `;

  let callsMade = 0;
  let updatedParties = 0;
  let updatedGodowns = 0;
  let skippedFresh = 0;
  let plannedCandidates = 0;

  for (const company of companyRows) {
    if (callsMade >= options.maxCalls) break;

    const candidates = await withTenantTx(
      dbSql,
      company.id,
      "system",
      async (tx) => {
        const partyRows = await tx.execute<{
          id: string;
          name: string | null;
          locality: string | null;
          city: string | null;
          pincode: string | null;
          address_text: string;
          is_stale: boolean;
        }>(sql`
          SELECT
            id::text,
            name,
            address_line2 AS locality,
            city,
            pincode,
            CONCAT_WS(', ', NULLIF(TRIM(COALESCE(address_line1, address, '')), ''), NULLIF(TRIM(COALESCE(address_line2, '')), ''), NULLIF(TRIM(COALESCE(city, '')), ''), NULLIF(TRIM(COALESCE(pincode, '')), '')) AS address_text,
            (
              latitude IS NULL
              OR longitude IS NULL
              OR geo_refreshed_at IS NULL
              OR geo_refreshed_at <= NOW() - (${GEO_COORDS_TTL_DAYS}::int * INTERVAL '1 day')
            ) AS is_stale
          FROM account
          WHERE company_id = ${company.id}::uuid
            AND is_party = true
            AND NULLIF(TRIM(CONCAT_WS('', address_line1, address, city, pincode)), '') IS NOT NULL
        `);

        const godownRows = await tx.execute<{
          id: string;
          name: string | null;
          city: string | null;
          pincode: string | null;
          address_text: string;
          is_stale: boolean;
        }>(sql`
          SELECT
            id::text,
            name,
            city,
            pincode,
            CONCAT_WS(', ', NULLIF(TRIM(COALESCE(address, '')), ''), NULLIF(TRIM(COALESCE(city, '')), ''), NULLIF(TRIM(COALESCE(pincode, '')), '')) AS address_text,
            (
              latitude IS NULL
              OR longitude IS NULL
              OR geo_refreshed_at IS NULL
              OR geo_refreshed_at <= NOW() - (${GEO_COORDS_TTL_DAYS}::int * INTERVAL '1 day')
            ) AS is_stale
          FROM godown
          WHERE company_id = ${company.id}::uuid
            AND NULLIF(TRIM(CONCAT_WS('', address, city, pincode)), '') IS NOT NULL
        `);

        return { partyRows, godownRows };
      },
    );

    const pendingParties = candidates.partyRows.filter((r) => {
      if (!r.is_stale) {
        skippedFresh += 1;
        return false;
      }
      return Boolean(r.address_text.trim());
    });

    const pendingGodowns = candidates.godownRows.filter((r) => {
      if (!r.is_stale) {
        skippedFresh += 1;
        return false;
      }
      return Boolean(r.address_text.trim());
    });

    plannedCandidates += pendingParties.length + pendingGodowns.length;
    if (!options.apply) continue;

    for (const p of pendingParties) {
      if (callsMade >= options.maxCalls) break;
      callsMade += 1;
      const geo = await geocodeIndianAddress(p.address_text, {
        companyId: company.id,
        entityName: p.name,
        locality: p.locality,
        city: p.city,
        pincode: p.pincode,
      });
      if (geo.latitude && geo.longitude) {
        await withTenantTx(dbSql, company.id, "system", async (tx) => {
          await tx.execute(sql`
            UPDATE account
            SET place_id = COALESCE(${geo.placeId}, place_id),
                latitude = ${geo.latitude}::numeric,
                longitude = ${geo.longitude}::numeric,
                geo_refreshed_at = ${geo.geoRefreshedAt}::timestamptz,
                geocode_precision = ${geo.geocodePrecision ?? null},
                updated_at = NOW()
            WHERE company_id = ${company.id}::uuid AND id = ${p.id}::uuid
          `);
        });
        updatedParties += 1;
      }
      await sleep(options.rateLimitMs);
    }

    for (const g of pendingGodowns) {
      if (callsMade >= options.maxCalls) break;
      callsMade += 1;
      const geo = await geocodeIndianAddress(g.address_text, {
        companyId: company.id,
        entityName: g.name,
        city: g.city,
        pincode: g.pincode,
      });
      if (geo.latitude && geo.longitude) {
        await withTenantTx(dbSql, company.id, "system", async (tx) => {
          await tx.execute(sql`
            UPDATE godown
            SET place_id = COALESCE(${geo.placeId}, place_id),
                latitude = ${geo.latitude}::numeric,
                longitude = ${geo.longitude}::numeric,
                geo_refreshed_at = ${geo.geoRefreshedAt}::timestamptz,
                geocode_precision = ${geo.geocodePrecision ?? null},
                updated_at = NOW()
            WHERE company_id = ${company.id}::uuid AND id = ${g.id}::uuid
          `);
        });
        updatedGodowns += 1;
      }
      await sleep(options.rateLimitMs);
    }
  }

  return {
    dryRun: !options.apply,
    maxCalls: options.maxCalls,
    rateLimitMs: options.rateLimitMs,
    hasServerKey: hasKey,
    killSwitchActive: killed,
    companiesScanned: companyRows.length,
    plannedCandidates,
    skippedFresh,
    callsMade,
    updatedParties,
    updatedGodowns,
  };
}

const isEntrypoint =
  process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isEntrypoint) {
  const opts = parseBackfillGeocodeArgs(process.argv.slice(2));
  runBackfillGeocode(opts)
    .then((summary) => {
      console.log(JSON.stringify(summary, null, 2));
      process.exit(0);
    })
    .catch((err) => {
      console.error(err instanceof Error ? err.message : String(err));
      process.exit(1);
    });
}
