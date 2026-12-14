import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { generateText } from "ai";
import { sql } from "drizzle-orm";
import {
  acquireAiLane,
  coalesceBackgroundTask,
  resolveScoutModel,
} from "@coridawn/ai/server";
import { createSql, withTenantTx } from "@coridawn/db";
import { resolveTenant } from "@/lib/tenant-context";

export const dynamic = "force-dynamic";

const db = createSql();
const CACHE_TTL_MS = 5 * 60 * 1000;

export interface ProactiveSuggestionItem {
  id: string;
  title: string;
  detail: string;
  ctaLabel: string;
  prompt: string;
  href?: string;
  severity: "info" | "warning" | "high";
}

type SuggestionCacheEntry = {
  stateHash: string;
  items: ProactiveSuggestionItem[];
  expiresAt: number;
};

const globalForSuggestions = globalThis as unknown as {
  __coridawnSuggestionCache?: Map<string, SuggestionCacheEntry>;
};

const suggestionCache =
  globalForSuggestions.__coridawnSuggestionCache ??
  (globalForSuggestions.__coridawnSuggestionCache = new Map<
    string,
    SuggestionCacheEntry
  >());

export async function GET(request?: Request) {
  const resolution = await resolveTenant();
  if (!resolution.ok) {
    return NextResponse.json(
      { ok: false, error: "Unauthorized" },
      { status: 401 },
    );
  }

  const { companyId, userId, costProfitCentresEnabled } = resolution.tenant;

  const signals = await withTenantTx(db, companyId, userId, async (tx) => {
    const [draftRows, lowStockRows, unallocatedRows] = await Promise.all([
      tx
        .execute<{ cnt: number }>(
          sql`
          SELECT COUNT(*)::int AS cnt
          FROM voucher
          WHERE company_id = ${companyId}::uuid
            AND status = 'draft'
            AND is_cancelled = false
        `,
        )
        .catch(() => [{ cnt: 0 }]),
      tx
        .execute<{ cnt: number }>(
          sql`
          SELECT COUNT(*)::int AS cnt
          FROM stock_item
          WHERE company_id = ${companyId}::uuid
            AND is_active = true
            AND item_type = 'stock'
            AND reorder_level IS NOT NULL
            AND COALESCE(opening_quantity, 0) <= reorder_level
        `,
        )
        .catch(() => [{ cnt: 0 }]),
      costProfitCentresEnabled
        ? tx
            .execute<{ cnt: number }>(
              sql`
              SELECT COUNT(*)::int AS cnt
              FROM voucher_line vl
              JOIN voucher v ON v.id = vl.voucher_id
              JOIN account a ON a.id = vl.account_id
              JOIN account_group g ON g.id = a.account_group_id
              WHERE vl.company_id = ${companyId}::uuid
                AND v.is_cancelled = false
                AND v.status = 'posted'
                AND g.nature IN ('income', 'expense')
                AND vl.profit_centre_id IS NULL
            `,
            )
            .catch(() => [{ cnt: 0 }])
        : Promise.resolve([{ cnt: 0 }]),
    ]);

    return {
      draftCount: Number(draftRows[0]?.cnt ?? 0),
      lowStockCount: Number(lowStockRows[0]?.cnt ?? 0),
      unallocatedCount: Number(unallocatedRows[0]?.cnt ?? 0),
    };
  });

  const deterministic: ProactiveSuggestionItem[] = [];
  if (signals.draftCount > 0) {
    deterministic.push({
      id: "drafts",
      title: `${signals.draftCount} unposted draft ${signals.draftCount === 1 ? "voucher" : "vouchers"}`,
      detail:
        "Review and verify pending drafts so they reflect in ledgers and GST returns.",
      ctaLabel: "Review drafts",
      href: "/vouchers?status=draft",
      prompt:
        "Review my unposted draft vouchers, flag any missing GST/HSN fields, and help me finalize or fix them.",
      severity: "warning",
    });
  }
  if (signals.unallocatedCount > 0) {
    deterministic.push({
      id: "cpc-unallocated",
      title: `${signals.unallocatedCount} unallocated P&L ${signals.unallocatedCount === 1 ? "entry" : "entries"}`,
      detail:
        "Assign cost or profit centres for accurate branch and segment margins.",
      ctaLabel: "Auto-allocate",
      href: "/reports/needs-allocation",
      prompt:
        "Inspect my unallocated P&L entries and stage Cost/Profit Centre allocations for review.",
      severity: "warning",
    });
  }
  if (signals.lowStockCount > 0) {
    deterministic.push({
      id: "low-stock",
      title: `${signals.lowStockCount} low-stock ${signals.lowStockCount === 1 ? "item" : "items"} below reorder level`,
      detail: "Stage draft purchase bills to replenish fast-moving stock.",
      ctaLabel: "Check inventory",
      href: "/items",
      prompt:
        "Show my low-stock items below reorder level and suggest reorder quantities.",
      severity: "info",
    });
  }

  const stateHash = createHash("sha256")
    .update(`${companyId}:${JSON.stringify(signals)}`)
    .digest("hex")
    .slice(0, 16);
  const etag = `"sug-${stateHash}"`;
  const responseHeaders = {
    ETag: etag,
    "Cache-Control": "private, max-age=300, stale-while-revalidate=300",
  };

  if (request?.headers.get("if-none-match") === etag) {
    return new NextResponse(null, { status: 304, headers: responseHeaders });
  }

  const cached = suggestionCache.get(companyId);
  if (
    cached &&
    cached.stateHash === stateHash &&
    cached.expiresAt > Date.now()
  ) {
    return NextResponse.json(
      {
        ok: true,
        cached: true,
        stateHash,
        signals,
        items: cached.items,
      },
      { headers: responseHeaders },
    );
  }

  // Optional Tier-0 enrichment strictly on background lane, persisted on globalThis across HMR/StrictMode reloads
  let enriched = deterministic;
  if (deterministic.length > 0 && process.env.AI_PROVIDER_KILL_SWITCH !== "1") {
    enriched = await coalesceBackgroundTask(
      `suggest:${companyId}:${stateHash}`,
      async () => {
        const lease = acquireAiLane(companyId, "background");
        if (!lease.acquired) return deterministic;
        try {
          const lite = await resolveScoutModel("lite", undefined, {
            workload: "search",
            thinkingLevel: "MINIMAL",
            enableThoughts: false,
          });
          if (!lite) return deterministic;
          const res = await generateText({
            model: lite.model,
            maxOutputTokens: 120,
            providerOptions: lite.providerOptions as never,
            abortSignal: AbortSignal.timeout(1_500),
            system:
              "Rewrite each accounting priority detail into <=14 crisp action-oriented words for an Indian SMB owner. Return a JSON array of strings matching the input order.",
            prompt: JSON.stringify(
              deterministic.map((d) => ({ title: d.title, detail: d.detail })),
            ),
          });
          const cleaned = res.text
            .trim()
            .replace(/^```(?:json)?\s*/i, "")
            .replace(/\s*```$/i, "");
          const parsed = JSON.parse(cleaned) as unknown;
          if (
            Array.isArray(parsed) &&
            parsed.length === deterministic.length &&
            parsed.every((s) => typeof s === "string" && s.trim().length > 0)
          ) {
            return deterministic.map((item, idx) => ({
              ...item,
              detail: (parsed[idx] as string).trim().slice(0, 140),
            }));
          }
        } catch {
          // Fall back silently to deterministic signals
        } finally {
          lease.release();
        }
        return deterministic;
      },
    );
  }

  suggestionCache.set(companyId, {
    stateHash,
    items: enriched,
    expiresAt: Date.now() + CACHE_TTL_MS,
  });

  return NextResponse.json(
    {
      ok: true,
      cached: false,
      stateHash,
      signals,
      items: enriched,
    },
    { headers: responseHeaders },
  );
}
