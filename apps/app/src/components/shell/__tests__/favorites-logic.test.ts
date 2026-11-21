import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type {
  RawNavFavoriteRow,
  ResolvedRecordMeta,
} from "@indisoftpro/services/nav-favorites";
import {
  isEntryStarrable,
  NAV_BY_ID,
  normalizeNavPath,
  resolveActiveNav,
  resolveEntryHref,
} from "@/config/nav-manifest";
import { reportCatalogue } from "@/lib/report-catalogue";
import { resolveFavoriteRowsPure } from "@/lib/nav-favorites";

function resolveCandidatePure(pathname: string) {
  const norm = normalizeNavPath(pathname);
  if (norm.startsWith("/reports/")) {
    const slug = norm.slice("/reports/".length).split("/")[0];
    if (slug) {
      const def = reportCatalogue.find((r) => r.id === slug);
      if (def) {
        return {
          targetKey: `report:${def.id}`,
          label: def.name,
          href: def.href ?? `/reports/${def.id}`,
          icon: "reports",
          parentLabel: "Reports",
        };
      }
    }
  }
  const active = resolveActiveNav(norm);
  if (!active) return null;
  const entryId = active.childId ?? active.parentId;
  const entry = NAV_BY_ID.get(entryId);
  if (!entry || !isEntryStarrable(entry)) return null;
  const parent = entry.parentId ? NAV_BY_ID.get(entry.parentId) : undefined;
  return {
    targetKey: `nav:${entry.id}`,
    label: entry.title,
    href: resolveEntryHref(entry),
    icon: entry.icon,
    parentLabel: parent?.title,
  };
}

function makeRawRow(
  partial: Partial<RawNavFavoriteRow> & {
    targetType: RawNavFavoriteRow["targetType"];
    targetKey: string;
  },
): RawNavFavoriteRow {
  return {
    id: partial.id ?? "00000000-0000-4000-8000-000000000001",
    companyId: partial.companyId ?? "00000000-0000-4000-8000-000000000010",
    userId: partial.userId ?? "user-1",
    targetType: partial.targetType,
    targetKey: partial.targetKey,
    customLabel: partial.customLabel ?? null,
    position: partial.position ?? 0,
    createdAt: partial.createdAt ?? new Date("2026-11-20T00:00:00Z"),
  };
}

describe("Starred / Favorites Pure Resolution & Starrable Eligibility", () => {
  it("enforces starrable rules: leaf pages, section children, and reports are starrable; Home, parents with children, and Settings are not", () => {
    assert.equal(isEntryStarrable(NAV_BY_ID.get("home")!), false);
    assert.equal(isEntryStarrable(NAV_BY_ID.get("sales")!), false);
    assert.equal(isEntryStarrable(NAV_BY_ID.get("purchases")!), false);
    assert.equal(isEntryStarrable(NAV_BY_ID.get("inventory")!), false);
    assert.equal(isEntryStarrable(NAV_BY_ID.get("accounting")!), false);
    assert.equal(isEntryStarrable(NAV_BY_ID.get("settings.profile")!), false);

    assert.equal(isEntryStarrable(NAV_BY_ID.get("sales.invoices")!), true);
    assert.equal(isEntryStarrable(NAV_BY_ID.get("sales.receipts")!), true);
    assert.equal(isEntryStarrable(NAV_BY_ID.get("purchases.bills")!), true);
    assert.equal(isEntryStarrable(NAV_BY_ID.get("banking")!), true);
    assert.equal(isEntryStarrable(NAV_BY_ID.get("reports")!), true);
    assert.equal(isEntryStarrable(NAV_BY_ID.get("report.profit-loss")!), true);
  });

  it("resolves nav, report, view, and record favorites with custom labels, Simple mode, permissions, and missing statuses", () => {
    const raw: RawNavFavoriteRow[] = [
      makeRawRow({
        id: "fav-1",
        targetType: "nav",
        targetKey: "nav:sales.invoices",
        position: 0,
      }),
      makeRawRow({
        id: "fav-2",
        targetType: "nav",
        targetKey: "nav:accounting.accounts",
        customLabel: "COA",
        position: 1,
      }),
      makeRawRow({
        id: "fav-3",
        targetType: "report",
        targetKey: "report:profit-loss",
        position: 2,
      }),
      makeRawRow({
        id: "fav-4",
        targetType: "record",
        targetKey: "record:customer:00000000-0000-4000-8000-000000000099",
        position: 3,
      }),
      makeRawRow({
        id: "fav-5",
        targetType: "nav",
        targetKey: "nav:deleted.nonexistent",
        position: 4,
      }),
    ];

    const recordsByKey = new Map<string, ResolvedRecordMeta>([
      [
        "record:customer:00000000-0000-4000-8000-000000000099",
        {
          entityKind: "customer",
          entityId: "00000000-0000-4000-8000-000000000099",
          label: "Acme Traders",
          href: "/sales/customers/00000000-0000-4000-8000-000000000099",
          icon: "parties",
          parentLabel: "Customers",
        },
      ],
    ]);

    // 1. Advanced mode (hideAdvanced = false)
    const resolvedFull = resolveFavoriteRowsPure(raw, {
      hideAdvanced: false,
      recordsByKey,
    });
    assert.equal(resolvedFull[0]?.label, "Invoices");
    assert.equal(resolvedFull[0]?.parentLabel, "Sales");
    assert.equal(resolvedFull[0]?.status, "ok");

    assert.equal(resolvedFull[1]?.label, "COA");
    assert.equal(resolvedFull[1]?.defaultLabel, "Chart of accounts");
    assert.equal(resolvedFull[1]?.status, "ok");

    assert.equal(resolvedFull[2]?.href, "/reports/profit-loss");
    assert.equal(resolvedFull[2]?.status, "ok");

    assert.equal(resolvedFull[3]?.label, "Acme Traders");
    assert.equal(resolvedFull[3]?.status, "ok");

    assert.equal(resolvedFull[4]?.status, "missing");

    // 2. Simple mode (hideAdvanced = true) hides advanced nav entries without deleting them
    const resolvedSimple = resolveFavoriteRowsPure(raw, {
      hideAdvanced: true,
      recordsByKey,
    });
    assert.equal(resolvedSimple[1]?.status, "hidden_simple_mode");
  });

  it("maps active pathnames to starrable page candidates and returns null for non-starrable routes", () => {
    assert.equal(resolveCandidatePure("/"), null);
    assert.equal(resolveCandidatePure("/settings/profile"), null);

    const invoices = resolveCandidatePure("/sales/invoices");
    assert.ok(invoices);
    assert.equal(invoices.targetKey, "nav:sales.invoices");
    assert.equal(invoices.label, "Invoices");
    assert.equal(invoices.parentLabel, "Sales");

    const report = resolveCandidatePure("/reports/balance-sheet");
    assert.ok(report);
    assert.equal(report.targetKey, "report:balance-sheet");
    assert.equal(report.parentLabel, "Reports");
  });
});
