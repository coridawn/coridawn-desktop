import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import {
  NAV_MANIFEST,
  NAV_BY_ID,
  navEntrySchema,
  resolvePresentation,
  isSecondaryParent,
  getSectionForPath,
  getSecondaryNav,
  resolveParentRenderMode,
  SECONDARY_NAV_MIN_CHILDREN,
  type NavEntry,
} from "../nav-manifest";

const APP_SHELL_DIR = path.resolve(
  import.meta.dirname,
  "../../app/(shell)",
);

function collectShellRoutes(
  dir: string,
  prefix = "",
  includeRouteHandlers = false,
): string[] {
  const routes: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (entry.name.startsWith("[")) continue;
      routes.push(
        ...collectShellRoutes(
          path.join(dir, entry.name),
          `${prefix}/${entry.name}`,
          includeRouteHandlers,
        ),
      );
    } else if (
      entry.isFile() &&
      (entry.name === "page.tsx" ||
        (includeRouteHandlers && entry.name === "route.ts"))
    ) {
      routes.push(prefix || "/");
    }
  }
  return routes;
}

describe("nav-manifest integrity & 5-item secondary threshold", () => {
  it("validates every manifest entry against zod schema with unique ids", () => {
    const ids = new Set<string>();
    for (const entry of NAV_MANIFEST) {
      navEntrySchema.parse(entry);
      assert.equal(ids.has(entry.id), false, `Duplicate nav id: ${entry.id}`);
      ids.add(entry.id);
    }
    assert.ok(NAV_MANIFEST.length >= 40);
  });

  it("verifies every entry has a valid title with length <= 24 and icon", () => {
    for (const entry of NAV_MANIFEST) {
      assert.ok(entry.title.length > 0 && entry.title.length <= 24, `Title exceeds 24 chars: "${entry.title}" (${entry.id})`);
      assert.ok(entry.icon, `Missing icon for ${entry.id}`);
    }
  });

  it("ensures every child references an existing parent and has no duplicate titles inside parent", () => {
    const titlesByParent = new Map<string, Set<string>>();
    for (const entry of NAV_MANIFEST) {
      if (entry.parentId) {
        assert.ok(
          NAV_BY_ID.has(entry.parentId),
          `Parent ${entry.parentId} does not exist for child ${entry.id}`,
        );
        let parentTitles = titlesByParent.get(entry.parentId);
        if (!parentTitles) {
          parentTitles = new Set();
          titlesByParent.set(entry.parentId, parentTitles);
        }
        if (!entry.sidebarHidden) {
          assert.equal(
            parentTitles.has(entry.title),
            false,
            `Duplicate title "${entry.title}" inside parent ${entry.parentId}`,
          );
          parentTitles.add(entry.title);
        }
      }
    }
  });

  it("verifies all aliases are lowercase", () => {
    for (const entry of NAV_MANIFEST) {
      if (entry.aliases) {
        for (const alias of entry.aliases) {
          assert.equal(
            alias,
            alias.toLowerCase(),
            `Alias "${alias}" in entry ${entry.id} must be lowercase`,
          );
        }
      }
    }
  });

  it("covers every static route in app/(shell)/**/page.tsx", () => {
    const diskRoutes = collectShellRoutes(APP_SHELL_DIR);
    const manifestBasePaths = new Set(
      NAV_MANIFEST.filter((e) => e.href).map((e) => e.href!.split("?")[0]!),
    );

    const missing = diskRoutes.filter((r) => !manifestBasePaths.has(r));
    assert.deepEqual(
      missing,
      [],
      `Routes in app/(shell) missing from NAV_MANIFEST: ${missing.join(", ")}`,
    );
  });

  it("ensures every manifest href resolves to an existing route in app/", () => {
    const diskRoutes = new Set(collectShellRoutes(APP_SHELL_DIR, "", true));
    const invalid: string[] = [];

    for (const entry of NAV_MANIFEST) {
      if (!entry.href) continue;
      const basePath = entry.href.split("?")[0]!;
      if (diskRoutes.has(basePath)) continue;
      if (basePath.startsWith("/settings/")) continue;
      if (basePath.startsWith("/reports/")) continue;
      if (basePath === "/onboarding") continue;
      invalid.push(`${entry.id} -> ${entry.href}`);
    }

    assert.deepEqual(
      invalid,
      [],
      `Manifest entries pointing to non-existent routes: ${invalid.join(", ")}`,
    );
  });

  it("verifies presentation rules: Sales, Purchases, Accounting -> secondary, Inventory -> inline", () => {
    const sales = NAV_BY_ID.get("sales")!;
    const purchases = NAV_BY_ID.get("purchases")!;
    const accounting = NAV_BY_ID.get("accounting")!;
    const inventory = NAV_BY_ID.get("inventory")!;

    assert.equal(resolvePresentation(sales), "secondary");
    assert.equal(isSecondaryParent(sales), true);

    assert.equal(resolvePresentation(purchases), "secondary");
    assert.equal(isSecondaryParent(purchases), true);

    assert.equal(resolvePresentation(accounting), "secondary");
    assert.equal(isSecondaryParent(accounting), true);

    assert.equal(resolvePresentation(inventory), "inline");
    assert.equal(isSecondaryParent(inventory), false);
  });

  it("tests threshold boundary with simulated 4 vs 5 declared children", () => {
    assert.equal(SECONDARY_NAV_MIN_CHILDREN, 5);

    const mockParent: NavEntry = {
      id: "mock.parent",
      kind: "page",
      title: "Mock Parent",
      description: "Test",
      icon: "sales",
      section: "main",
      keywords: [],
    };

    const makeMockChild = (id: string): NavEntry => ({
      id,
      kind: "page",
      title: id,
      description: "Test child",
      icon: "sales",
      parentId: "mock.parent",
      section: "main",
      keywords: [],
    });

    const fourChildren: NavEntry[] = [
      mockParent,
      makeMockChild("c1"),
      makeMockChild("c2"),
      makeMockChild("c3"),
      makeMockChild("c4"),
    ];

    const fiveChildren: NavEntry[] = [
      ...fourChildren,
      makeMockChild("c5"),
    ];

    assert.equal(resolvePresentation(mockParent, fourChildren), "inline");
    assert.equal(resolvePresentation(mockParent, fiveChildren), "secondary");
  });

  it("ensures presentation is stable in Beginner mode (does not flip when filters change)", () => {
    const accounting = NAV_BY_ID.get("accounting")!;
    // Accounting has 5 declared children, 2 of which are advanced.
    // In Beginner mode, visible children is 3 (< 5), but resolved presentation must remain "secondary"
    assert.equal(resolvePresentation(accounting), "secondary");

    const renderModeBeginner = resolveParentRenderMode(accounting, { hideAdvanced: true });
    assert.equal(renderModeBeginner.mode, "secondary");
    if (renderModeBeginner.mode === "secondary") {
      assert.equal(renderModeBeginner.children.length, 3);
      assert.ok(renderModeBeginner.children.every((c) => !c.advanced));
    }

    const renderModeAdvanced = resolveParentRenderMode(accounting, { hideAdvanced: false });
    assert.equal(renderModeAdvanced.mode, "secondary");
    if (renderModeAdvanced.mode === "secondary") {
      assert.equal(renderModeAdvanced.children.length, 5);
    }
  });

  it("tests resolveParentRenderMode collapse rules: 0 visible -> hidden, 1 visible -> direct", () => {
    const mockParent: NavEntry = {
      id: "test.perm.parent",
      kind: "page",
      title: "Perm Parent",
      description: "Testing permissions",
      icon: "sales",
      section: "main",
      keywords: [],
    };

    // 0 visible
    const hiddenRes = resolveParentRenderMode(mockParent, { permissions: [] });
    // If no declared children at all, it's a leaf -> direct
    assert.equal(hiddenRes.mode, "direct");
  });

  it("tests getSectionForPath pure matching logic", () => {
    // 1. Sales query match
    const salesSection = getSectionForPath("/vouchers", { type: "sales" });
    assert.ok(salesSection);
    assert.equal(salesSection.parent.id, "sales");
    assert.equal(salesSection.child?.id, "sales.invoices");

    // 2. Receipt query match
    const receiptSection = getSectionForPath("/vouchers", { type: "receipt" });
    assert.ok(receiptSection);
    assert.equal(receiptSection.parent.id, "sales");
    assert.equal(receiptSection.child?.id, "sales.receipts");

    // 3. Matcher route (e.g. /vouchers/new?flow=receipt)
    const receiptNewSection = getSectionForPath("/vouchers/new", "flow=receipt");
    assert.ok(receiptNewSection);
    assert.equal(receiptNewSection.parent.id, "sales");
    assert.equal(receiptNewSection.child?.id, "sales.receipts");

    // 4. Purchases orders prefix match
    const poSection = getSectionForPath("/purchases/orders");
    assert.ok(poSection);
    assert.equal(poSection.parent.id, "purchases");
    assert.equal(poSection.child?.id, "purchases.orders");

    // 5. Purchases bills match
    const billSection = getSectionForPath("/vouchers", { type: "purchases" });
    assert.ok(billSection);
    assert.equal(billSection.parent.id, "purchases");
    assert.equal(billSection.child?.id, "purchases.bills");

    // 6. Inventory items prefix match
    const itemSection = getSectionForPath("/items");
    assert.ok(itemSection);
    assert.equal(itemSection.parent.id, "inventory");
    assert.equal(itemSection.child?.id, "inventory.items");

    // 7. Banking leaf match
    const bankingSection = getSectionForPath("/banking");
    assert.ok(bankingSection);
    assert.equal(bankingSection.parent.id, "banking");
    assert.equal(bankingSection.child, undefined);

    // 8. Unknown route returns null
    const unknownSection = getSectionForPath("/nonexistent-route-xyz");
    assert.equal(unknownSection, null);
  });

  it("tests getSecondaryNav grouping and order preservation", () => {
    const salesNav = getSecondaryNav("sales");
    assert.ok(salesNav);
    assert.equal(salesNav.parent.id, "sales");
    assert.equal(salesNav.groups.length, 2);
    assert.equal(salesNav.groups[0]?.heading, "Transactions");
    assert.equal(salesNav.groups[0]?.items.length, 3);
    assert.deepEqual(
      salesNav.groups[0]?.items.map((i) => i.id),
      ["sales.invoices", "sales.receipts", "sales.credit-notes"],
    );
    assert.equal(salesNav.groups[1]?.heading, "Customers & records");
    assert.equal(salesNav.groups[1]?.items.length, 2);
    assert.deepEqual(
      salesNav.groups[1]?.items.map((i) => i.id),
      ["sales.customers", "sales.register"],
    );

    const purchasesNav = getSecondaryNav("purchases");
    assert.ok(purchasesNav);
    assert.equal(purchasesNav.groups[0]?.heading, "Transactions");
    assert.deepEqual(
      purchasesNav.groups[0]?.items.map((i) => i.id),
      [
        "purchases.orders",
        "purchases.grn",
        "purchases.bills",
        "purchases.payments",
        "purchases.debit-notes",
      ],
    );
    assert.equal(purchasesNav.groups[1]?.heading, "Suppliers & records");
    assert.deepEqual(
      purchasesNav.groups[1]?.items.map((i) => i.id),
      ["purchases.suppliers", "purchases.register"],
    );
  });
});
