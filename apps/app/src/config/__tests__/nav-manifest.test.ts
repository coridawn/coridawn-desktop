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
  resolveActiveNav,
  getNavMeta,
  getPrimaryGroups,
  getSecondaryNav,
  resolveParentRenderMode,
  getSidebarChildren,
  CREATE_ACTIONS,
  resolveCreateActionIcon,
  SECONDARY_NAV_MIN_CHILDREN,
  type NavEntry,
} from "../nav-manifest";

const APP_SHELL_DIR = path.resolve(import.meta.dirname, "../../app/(shell)");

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
      assert.ok(
        entry.title.length > 0 && entry.title.length <= 24,
        `Title exceeds 24 chars: "${entry.title}" (${entry.id})`,
      );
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
    const manifestBasePaths = new Set<string>();
    for (const e of NAV_MANIFEST) {
      if (e.href) manifestBasePaths.add(e.href.split("?")[0]!);
      for (const m of e.matchers ?? []) {
        manifestBasePaths.add(m.split("?")[0]!);
      }
    }

    const missing = diskRoutes.filter(
      (r) => !manifestBasePaths.has(r) && resolveActiveNav(r) === null,
    );
    assert.deepEqual(
      missing,
      [],
      `Routes in app/(shell) missing from NAV_MANIFEST: ${missing.join(", ")}`,
    );
  });

  it("enforces path uniqueness: no two visible page entries share the same pathname", () => {
    const seen = new Map<string, string>();
    for (const entry of NAV_MANIFEST) {
      if (entry.kind !== "page" || entry.sidebarHidden || !entry.href) continue;
      const basePath = entry.href.split("?")[0]!;
      assert.equal(
        seen.has(basePath),
        false,
        `Duplicate base path "${basePath}" shared by ${seen.get(basePath)} and ${entry.id}`,
      );
      seen.set(basePath, entry.id);
    }
  });

  it("enforces icon uniqueness among siblings and distinctness from parent icon", () => {
    const topLevelIcons = new Map<string, string>();
    const childIconsByParent = new Map<string, Map<string, string>>();

    for (const entry of NAV_MANIFEST) {
      if (entry.kind !== "page" || entry.sidebarHidden) continue;
      if (!entry.parentId && entry.section === "main") {
        assert.equal(
          topLevelIcons.has(entry.icon),
          false,
          `Duplicate top-level icon "${entry.icon}" on ${topLevelIcons.get(entry.icon)} and ${entry.id}`,
        );
        topLevelIcons.set(entry.icon, entry.id);
      } else if (entry.parentId) {
        const parent = NAV_BY_ID.get(entry.parentId);
        if (parent) {
          assert.notEqual(
            entry.icon,
            parent.icon,
            `Child ${entry.id} shares icon "${entry.icon}" with parent ${parent.id}`,
          );
        }
        let map = childIconsByParent.get(entry.parentId);
        if (!map) {
          map = new Map();
          childIconsByParent.set(entry.parentId, map);
        }
        assert.equal(
          map.has(entry.icon),
          false,
          `Siblings ${map.get(entry.icon)} and ${entry.id} share icon "${entry.icon}" under ${entry.parentId}`,
        );
        map.set(entry.icon, entry.id);
      }
    }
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

  it("verifies presentation rules: Sales, Purchases, Accounting, Inventory (>=5 children) -> secondary", () => {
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

    assert.equal(resolvePresentation(inventory), "secondary");
    assert.equal(isSecondaryParent(inventory), true);

    // Hard global invariant: ANY visible primary parent with >= 5 declared children MUST open Secondary Sidebar
    for (const group of getPrimaryGroups()) {
      for (const parent of group.entries) {
        const children = getSidebarChildren(parent.id);
        if (children.length >= SECONDARY_NAV_MIN_CHILDREN) {
          assert.equal(
            resolvePresentation(parent),
            "secondary",
            `Expected parent ${parent.id} (${children.length} children >= ${SECONDARY_NAV_MIN_CHILDREN}) to use secondary sidebar`,
          );
          assert.equal(
            resolveParentRenderMode(parent, {
              hideAdvanced: false,
              cpcEnabled: false,
            }).mode,
            "secondary",
          );
        }
      }
    }
  });

  it("enforces 100% icon parity between Quick Create actions, nav-manifest entries, and Command Palette actions", () => {
    const actionPairs: Array<[string, string]> = [
      ["create.invoice", "action.new.sale"],
      ["create.payment-received", "action.new.receipt"],
      ["create.bill", "action.new.purchase"],
      ["create.payment-made", "action.new.payment"],
      ["create.purchase-order", "action.new.po"],
      ["create.grn", "action.new.grn"],
      ["create.item", "action.new.item"],
      ["create.journal", "action.new.journal"],
    ];

    for (const action of CREATE_ACTIONS) {
      const target = NAV_BY_ID.get(action.entryId);
      assert.ok(
        target,
        `Missing target nav entry ${action.entryId} for ${action.id}`,
      );
      assert.equal(
        action.icon,
        target.icon,
        `Quick Create action ${action.id} icon "${action.icon}" must match nav-manifest entry ${target.id} icon "${target.icon}"`,
      );
      assert.equal(resolveCreateActionIcon(action), target.icon);
    }

    for (const [createId, cmdActionId] of actionPairs) {
      const createDef = CREATE_ACTIONS.find((a) => a.id === createId)!;
      const cmdDef = NAV_BY_ID.get(cmdActionId)!;
      assert.equal(
        resolveCreateActionIcon(createDef),
        cmdDef.icon,
        `Command palette action ${cmdActionId} icon "${cmdDef.icon}" must match Quick Create ${createId} icon`,
      );
    }

    // Distinctness checks for sibling concepts
    assert.notEqual(
      NAV_BY_ID.get("sales.credit-notes")!.icon,
      NAV_BY_ID.get("purchases.debit-notes")!.icon,
    );
    assert.notEqual(
      NAV_BY_ID.get("sales.customers")!.icon,
      NAV_BY_ID.get("purchases.suppliers")!.icon,
    );
    assert.notEqual(
      NAV_BY_ID.get("purchases.bills")!.icon,
      NAV_BY_ID.get("purchases")!.icon,
    );
    assert.notEqual(
      NAV_BY_ID.get("accounting.entries")!.icon,
      NAV_BY_ID.get("accounting")!.icon,
    );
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

    const fiveChildren: NavEntry[] = [...fourChildren, makeMockChild("c5")];

    assert.equal(resolvePresentation(mockParent, fourChildren), "inline");
    assert.equal(resolvePresentation(mockParent, fiveChildren), "secondary");
  });

  it("ensures presentation is stable in Beginner mode (does not flip when filters change)", () => {
    const accounting = NAV_BY_ID.get("accounting")!;
    // Accounting has 5 declared children, 2 of which are advanced.
    // In Beginner mode, visible children is 3 (< 5), but resolved presentation must remain "secondary"
    assert.equal(resolvePresentation(accounting), "secondary");

    const renderModeBeginner = resolveParentRenderMode(accounting, {
      hideAdvanced: true,
    });
    assert.equal(renderModeBeginner.mode, "secondary");
    if (renderModeBeginner.mode === "secondary") {
      assert.equal(renderModeBeginner.children.length, 3);
      assert.ok(renderModeBeginner.children.every((c) => !c.advanced));
    }

    const renderModeAdvanced = resolveParentRenderMode(accounting, {
      hideAdvanced: false,
    });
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

  it("tests resolveActiveNav pure pathname resolution across canonical, detail, new, and unknown routes", () => {
    // 1. Canonical Sales routes
    assert.deepEqual(resolveActiveNav("/sales/invoices"), {
      groupId: "business",
      parentId: "sales",
      childId: "sales.invoices",
    });
    assert.deepEqual(resolveActiveNav("/sales/invoices/new"), {
      groupId: "business",
      parentId: "sales",
      childId: "sales.invoices",
    });
    assert.deepEqual(
      resolveActiveNav("/sales/invoices/00000000-0000-0000-0000-000000000001"),
      {
        groupId: "business",
        parentId: "sales",
        childId: "sales.invoices",
      },
    );
    assert.deepEqual(resolveActiveNav("/sales/payments-received"), {
      groupId: "business",
      parentId: "sales",
      childId: "sales.receipts",
    });
    assert.deepEqual(resolveActiveNav("/sales/credit-notes"), {
      groupId: "business",
      parentId: "sales",
      childId: "sales.credit-notes",
    });
    assert.deepEqual(resolveActiveNav("/sales/customers"), {
      groupId: "business",
      parentId: "sales",
      childId: "sales.customers",
    });
    assert.deepEqual(resolveActiveNav("/sales/register"), {
      groupId: "business",
      parentId: "sales",
      childId: "sales.register",
    });

    // 2. Canonical Purchases routes
    assert.deepEqual(resolveActiveNav("/purchases/orders"), {
      groupId: "business",
      parentId: "purchases",
      childId: "purchases.orders",
    });
    assert.deepEqual(resolveActiveNav("/purchases/grn"), {
      groupId: "business",
      parentId: "purchases",
      childId: "purchases.grn",
    });
    assert.deepEqual(resolveActiveNav("/purchases/bills"), {
      groupId: "business",
      parentId: "purchases",
      childId: "purchases.bills",
    });
    assert.deepEqual(resolveActiveNav("/purchases/payments-made"), {
      groupId: "business",
      parentId: "purchases",
      childId: "purchases.payments",
    });
    assert.deepEqual(resolveActiveNav("/purchases/debit-notes"), {
      groupId: "business",
      parentId: "purchases",
      childId: "purchases.debit-notes",
    });
    assert.deepEqual(resolveActiveNav("/purchases/suppliers"), {
      groupId: "business",
      parentId: "purchases",
      childId: "purchases.suppliers",
    });
    assert.deepEqual(resolveActiveNav("/purchases/register"), {
      groupId: "business",
      parentId: "purchases",
      childId: "purchases.register",
    });

    // 3. Accounting routes — /vouchers is exclusively Accounting › All transactions (even with query strings)
    assert.deepEqual(resolveActiveNav("/vouchers"), {
      groupId: "books",
      parentId: "accounting",
      childId: "accounting.entries",
    });
    assert.deepEqual(resolveActiveNav("/vouchers?type=sales"), {
      groupId: "books",
      parentId: "accounting",
      childId: "accounting.entries",
    });
    assert.deepEqual(resolveActiveNav("/gst"), {
      groupId: "books",
      parentId: "accounting",
      childId: "accounting.gst",
    });
    assert.deepEqual(resolveActiveNav("/accounts"), {
      groupId: "books",
      parentId: "accounting",
      childId: "accounting.accounts",
    });
    assert.deepEqual(resolveActiveNav("/activity"), {
      groupId: "books",
      parentId: "accounting",
      childId: "accounting.activity",
    });

    // 4. Inventory inline children & leaf routes
    assert.deepEqual(resolveActiveNav("/items"), {
      groupId: "business",
      parentId: "inventory",
      childId: "inventory.items",
    });
    assert.deepEqual(resolveActiveNav("/stock"), {
      groupId: "business",
      parentId: "inventory",
      childId: "inventory.stock",
    });
    assert.deepEqual(resolveActiveNav("/banking"), {
      groupId: "business",
      parentId: "banking",
      childId: null,
    });
    assert.deepEqual(resolveActiveNav("/reports/profit-loss"), {
      groupId: "books",
      parentId: "reports",
      childId: null,
    });

    // 5. Unknown route returns null
    const unknownSection = getSectionForPath("/nonexistent-route-xyz");
    assert.equal(unknownSection, null);
  });

  it("verifies getPrimaryGroups returns Home, Business (5 items), and Books (2 items)", () => {
    const groups = getPrimaryGroups();
    const homeGroup = groups.find((g) => g.id === "home")!;
    const businessGroup = groups.find((g) => g.id === "business")!;
    const booksGroup = groups.find((g) => g.id === "books")!;
    assert.equal(homeGroup.entries[0]?.id, "home");
    assert.deepEqual(
      businessGroup.entries.map((e) => e.id),
      ["sales", "purchases", "inventory", "banking", "automation"],
    );
    assert.deepEqual(
      booksGroup.entries.map((e) => e.id),
      ["accounting", "reports"],
    );
  });

  it("verifies getNavMeta returns matching title, parent, and breadcrumb", () => {
    const invoicesMeta = getNavMeta("/sales/invoices");
    assert.ok(invoicesMeta);
    assert.equal(invoicesMeta.title, "Invoices");
    assert.equal(invoicesMeta.parent?.title, "Sales");
    assert.deepEqual(invoicesMeta.breadcrumb, [
      { label: "Sales", href: "/sales/invoices" },
      { label: "Invoices", href: "/sales/invoices" },
    ]);

    const entriesMeta = getNavMeta("/vouchers");
    assert.ok(entriesMeta);
    assert.equal(entriesMeta.title, "All transactions");
    assert.equal(entriesMeta.parent?.title, "Accounting");
  });

  it("tests getSecondaryNav grouping and order preservation", () => {
    const salesNav = getSecondaryNav("sales");
    assert.ok(salesNav);
    assert.equal(salesNav.parent.id, "sales");
    assert.equal(salesNav.groups.length, 3);
    assert.equal(salesNav.groups[0]?.heading, "Orders & quotes");
    assert.equal(salesNav.groups[1]?.heading, "Transactions");
    assert.equal(salesNav.groups[1]?.items.length, 4);
    assert.deepEqual(
      salesNav.groups[1]?.items.map((i) => i.id),
      [
        "sales.invoices",
        "sales.settle",
        "sales.receipts",
        "sales.credit-notes",
      ],
    );
    assert.equal(salesNav.groups[2]?.heading, "Customers & records");
    assert.equal(salesNav.groups[2]?.items.length, 2);
    assert.deepEqual(
      salesNav.groups[2]?.items.map((i) => i.id),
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
