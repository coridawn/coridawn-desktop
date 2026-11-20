import { NextResponse } from "next/server";
import { createPartyService } from "@indisoftpro/services/parties";
import { createStockMasters } from "@indisoftpro/services/stock";
import { listMentionVouchers } from "@indisoftpro/services/ai";
import { APP_ROUTE_ATLAS, sanitizeForAssistant } from "@indisoftpro/ai";
import { reportCatalogue } from "@/lib/report-catalogue";
import { scopeFor } from "@/lib/ai-context";
import { resolveTenant } from "@/lib/tenant-context";

export const dynamic = "force-dynamic";

const parties = createPartyService();
const masters = createStockMasters();

export async function GET(request: Request) {
  const resolution = await resolveTenant();
  if (!resolution.ok) {
    return NextResponse.json(
      { ok: false, error: "Unauthorized" },
      { status: 401 },
    );
  }

  const url = new URL(request.url);
  const q = (url.searchParams.get("q") ?? "").trim().toLowerCase();
  const scope = scopeFor(resolution.tenant);

  const [partyRows, itemRows, voucherRows] = await Promise.all([
    parties.listParties(scope, q ? { search: q } : undefined).catch(() => []),
    masters.listItems(scope, q || undefined).catch(() => []),
    listMentionVouchers(scope, q || undefined, 12).catch(() => []),
  ]);

  const matchedPages = APP_ROUTE_ATLAS.filter(
    (entry) =>
      !q ||
      entry.title.toLowerCase().includes(q) ||
      entry.module.toLowerCase().includes(q) ||
      entry.aliases.some((a) => a.toLowerCase().includes(q)),
  )
    .slice(0, 6)
    .map((entry) => ({
      kind: "page" as const,
      id: `page:${entry.route}`,
      label: entry.title,
      meta: "Page",
      href: entry.route,
    }));

  const matchedReports = reportCatalogue
    .filter(
      (r) =>
        !q ||
        r.name.toLowerCase().includes(q) ||
        r.id.toLowerCase().includes(q),
    )
    .slice(0, 4)
    .map((r) => ({
      kind: "report" as const,
      id: `report:${r.id}`,
      label: r.name,
      meta: r.group,
      href: r.href ?? `/reports/${r.id}`,
    }));

  const matchedParties = partyRows.slice(0, 4).map((p) => ({
    kind: "party" as const,
    id: `party:${p.accountId}`,
    label: p.name,
    meta: p.side === "debtor" ? "Customer" : "Supplier",
    href: `/parties/${p.accountId}`,
  }));

  const matchedItems = itemRows.slice(0, 4).map((i) => ({
    kind: "item" as const,
    id: `item:${i.id}`,
    label: i.name,
    meta: i.hsnSac ? `HSN ${i.hsnSac}` : "Item",
    href: `/items/${i.id}`,
  }));

  const matchedVouchers = voucherRows.slice(0, 4).map((v) => ({
    kind: "voucher" as const,
    id: `voucher:${v.id}`,
    label: `${v.voucherNumber}${v.partyName ? ` · ${v.partyName}` : ""}`,
    meta: v.date,
    href: `/vouchers/${v.id}`,
  }));

  return NextResponse.json({
    ok: true,
    items: sanitizeForAssistant([
      ...matchedParties,
      ...matchedItems,
      ...matchedVouchers,
      ...matchedReports,
      ...matchedPages,
    ]).slice(0, 15),
  });
}
