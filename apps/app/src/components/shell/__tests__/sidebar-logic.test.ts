import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  getSecondaryNav,
  getSettingsEntries,
  getSectionForPath,
  resolvePresentation,
  isSecondaryParent,
  NAV_BY_ID,
} from "../../../config/nav-manifest";

describe("Sidebar Navigation & SectionSidebar Logic", () => {
  it("resolves secondary presentation for parents with >= 5 children", () => {
    const sales = NAV_BY_ID.get("sales")!;
    const purchases = NAV_BY_ID.get("purchases")!;
    const accounting = NAV_BY_ID.get("accounting")!;
    const inventory = NAV_BY_ID.get("inventory")!;
    const banking = NAV_BY_ID.get("banking")!;

    assert.equal(resolvePresentation(sales), "secondary");
    assert.equal(resolvePresentation(purchases), "secondary");
    assert.equal(resolvePresentation(accounting), "secondary");
    assert.equal(resolvePresentation(inventory), "secondary");

    assert.equal(isSecondaryParent(sales), true);
    assert.equal(isSecondaryParent(purchases), true);
    assert.equal(isSecondaryParent(accounting), true);
    assert.equal(isSecondaryParent(inventory), true);
    assert.equal(isSecondaryParent(banking), false);
  });

  it("returns grouped secondary nav for Sales with correct order", () => {
    const nav = getSecondaryNav("sales");
    assert.ok(nav);
    assert.equal(nav.parent.title, "Sales");
    assert.equal(nav.groups.length, 3);

    const groupNames = nav.groups.map((g) => g.heading);
    assert.deepEqual(groupNames, [
      "Orders & quotes",
      "Transactions",
      "Customers & records",
    ]);

    const txGroup = nav.groups.find((g) => g.heading === "Transactions")!;
    const txTitles = txGroup.items.map((i) => i.title);
    assert.deepEqual(txTitles, [
      "Invoices",
      "Settle bills",
      "Payments received",
      "Credit notes",
    ]);

    const custGroup = nav.groups.find(
      (g) => g.heading === "Customers & records",
    )!;
    const custTitles = custGroup.items.map((i) => i.title);
    assert.deepEqual(custTitles, ["Customers", "Sales register"]);
  });

  it("returns grouped secondary nav for Purchases in procure-to-pay order", () => {
    const nav = getSecondaryNav("purchases");
    assert.ok(nav);
    assert.equal(nav.parent.title, "Purchases");

    const groupNames = nav.groups.map((g) => g.heading);
    assert.deepEqual(groupNames, ["Transactions", "Suppliers & records"]);

    const txGroup = nav.groups.find((g) => g.heading === "Transactions")!;
    const txTitles = txGroup.items.map((i) => i.title);
    assert.deepEqual(txTitles, [
      "Purchase orders",
      "Goods receipts (GRN)",
      "Bills",
      "Payments made",
      "Debit notes",
    ]);

    const suppGroup = nav.groups.find(
      (g) => g.heading === "Suppliers & records",
    )!;
    const suppTitles = suppGroup.items.map((i) => i.title);
    assert.deepEqual(suppTitles, ["Suppliers", "Purchase register"]);
  });

  it("filters advanced items in Beginner mode for Accounting without changing presentation", () => {
    const full = getSecondaryNav("accounting", { hideAdvanced: false });
    assert.ok(full);
    const fullItems = full.groups.flatMap((g) => g.items.map((i) => i.id));
    assert.ok(fullItems.includes("accounting.accounts"));
    assert.ok(fullItems.includes("accounting.activity"));

    const beginner = getSecondaryNav("accounting", { hideAdvanced: true });
    assert.ok(beginner);
    const beginnerItems = beginner.groups.flatMap((g) =>
      g.items.map((i) => i.id),
    );
    assert.equal(beginnerItems.includes("accounting.accounts"), false);
    assert.equal(beginnerItems.includes("accounting.activity"), false);
    assert.ok(beginnerItems.includes("accounting.entries"));
    assert.ok(beginnerItems.includes("accounting.gst"));
    assert.ok(beginnerItems.includes("accounting.imports"));

    // Ensure parent presentation remains secondary even when advanced items are hidden
    const parent = NAV_BY_ID.get("accounting")!;
    assert.equal(resolvePresentation(parent), "secondary");
  });

  it("maps canonical paths to active parent sections", () => {
    // Sales paths
    const salesInvoices = getSectionForPath("/sales/invoices");
    assert.equal(salesInvoices?.parent.id, "sales");
    assert.equal(salesInvoices?.child?.id, "sales.invoices");

    const salesCustomers = getSectionForPath("/sales/customers");
    assert.equal(salesCustomers?.parent.id, "sales");
    assert.equal(salesCustomers?.child?.id, "sales.customers");

    // Purchases paths
    const purchasesBills = getSectionForPath("/purchases/bills");
    assert.equal(purchasesBills?.parent.id, "purchases");
    assert.equal(purchasesBills?.child?.id, "purchases.bills");

    const purchasesSuppliers = getSectionForPath("/purchases/suppliers");
    assert.equal(purchasesSuppliers?.parent.id, "purchases");
    assert.equal(purchasesSuppliers?.child?.id, "purchases.suppliers");

    // Accounting paths
    const allTransactions = getSectionForPath("/vouchers");
    assert.equal(allTransactions?.parent.id, "accounting");
    assert.equal(allTransactions?.child?.id, "accounting.entries");

    // Leaf paths
    const banking = getSectionForPath("/banking");
    assert.equal(banking?.parent.id, "banking");

    const reports = getSectionForPath("/reports");
    assert.equal(reports?.parent.id, "reports");
  });
});

describe("SettingsSidebar Search Filter Logic (Defect 7.1 verification)", () => {
  const allSettings = getSettingsEntries(true);

  it("finds 'gst' settings with case-insensitive search", () => {
    const query = "gst".toLowerCase().trim();
    const filtered = allSettings.filter(
      (entry) =>
        entry.title.toLowerCase().includes(query) ||
        entry.description.toLowerCase().includes(query) ||
        entry.keywords.some((k) => k.toLowerCase().includes(query)),
    );

    assert.ok(
      filtered.length > 0,
      "Expected at least 1 setting matching 'gst'",
    );
    const ids = filtered.map((e) => e.id);
    assert.ok(
      ids.includes("settings.profile"),
      "Expected settings.profile to match query 'gst' via GSTIN keyword/description",
    );
  });

  it("returns empty results for non-matching search query", () => {
    const query = "xyznonexistentquery999".toLowerCase().trim();
    const filtered = allSettings.filter(
      (entry) =>
        entry.title.toLowerCase().includes(query) ||
        entry.description.toLowerCase().includes(query) ||
        entry.keywords.some((k) => k.toLowerCase().includes(query)),
    );

    assert.equal(filtered.length, 0);
  });

  it("handles whitespace and partial tokens cleanly", () => {
    const query = "  profile  ".toLowerCase().trim();
    const filtered = allSettings.filter(
      (entry) =>
        entry.title.toLowerCase().includes(query) ||
        entry.description.toLowerCase().includes(query),
    );

    assert.ok(filtered.some((e) => e.id === "settings.profile"));
  });
});
