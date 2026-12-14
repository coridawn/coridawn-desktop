import { NextResponse } from "next/server";
import { createPartyService } from "@coridawn/services/parties";
import { createStockMasters } from "@coridawn/services/stock";
import { listMentionVouchers } from "@coridawn/services/ai";
import {
  APP_ROUTE_ATLAS,
  sanitizeForAssistant,
  stripUuidsFromText,
} from "@coridawn/ai";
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

  const matchedParties = partyRows.slice(0, 4).map((p, idx) => ({
    kind: "party" as const,
    mentionKey: `party:${idx}:${stripUuidsFromText(p.name).slice(0, 24)}`,
    label: stripUuidsFromText(p.name) || "Party",
    meta: p.side === "debtor" ? "Customer" : "Supplier",
  }));

  const matchedItems = itemRows.slice(0, 4).map((i, idx) => ({
    kind: "item" as const,
    mentionKey: `item:${idx}:${stripUuidsFromText(i.name).slice(0, 24)}`,
    label: stripUuidsFromText(i.name) || "Item",
    meta: i.hsnSac ? `HSN ${i.hsnSac}` : "Item",
  }));

  const matchedVouchers = voucherRows.slice(0, 4).map((v, idx) => ({
    kind: "voucher" as const,
    mentionKey: `voucher:${idx}:${stripUuidsFromText(v.voucherNumber || v.date).slice(0, 24)}`,
    label:
      stripUuidsFromText(
        `${v.voucherNumber}${v.partyName ? ` · ${v.partyName}` : ""}`,
      ) || "Voucher",
    meta: v.date,
  }));

  const sanitized = sanitizeForAssistant([
    ...matchedParties,
    ...matchedItems,
    ...matchedVouchers,
    ...matchedReports,
    ...matchedPages,
  ]).slice(0, 15);

  const items = sanitized.map((item, idx) => {
    const rec = item as {
      kind: "page" | "table_row" | "item" | "party" | "voucher" | "report";
      id?: string;
      mentionKey?: string;
      label: string;
      meta?: string;
      href?: string;
    };
    return {
      kind: rec.kind,
      id: rec.id || rec.mentionKey || `${rec.kind}:${idx}`,
      label: rec.label,
      ...(rec.meta ? { meta: rec.meta } : {}),
      ...(rec.href ? { href: rec.href } : {}),
    };
  });

  return NextResponse.json({
    ok: true,
    items,
  });
}
