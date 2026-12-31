import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  getSecondaryNav,
  NAV_BY_ID,
  NAV_MANIFEST,
  resolvePresentation,
  SECONDARY_NAV_MIN_CHILDREN,
  type NavEntry,
} from "../nav-manifest";

describe("Workstream 4 — Dual-rail auto-collapse sidebar threshold & grouping", () => {
  it("uses threshold 6 (> 5 visible sub-tabs triggers secondary sidebar)", () => {
    assert.equal(SECONDARY_NAV_MIN_CHILDREN, 6);

    const parent: NavEntry = {
      id: "test-parent",
      kind: "page",
      title: "Test",
      description: "Test parent",
      icon: "home",
      section: "main",
      keywords: [],
    };

    const makeChildren = (n: number): NavEntry[] =>
      Array.from({ length: n }, (_, i) => ({
        id: `test-parent.c${i}`,
        kind: "page" as const,
        title: `Child ${i}`,
        description: `Child ${i}`,
        href: `/c${i}`,
        icon: "home" as const,
        parentId: "test-parent",
        section: "main" as const,
        keywords: [],
      }));

    assert.equal(
      resolvePresentation(parent, [parent, ...makeChildren(5)]),
      "inline",
    );
    assert.equal(
      resolvePresentation(parent, [parent, ...makeChildren(6)]),
      "secondary",
    );
  });

  it("opens secondary sidebar for Accounting and Reports with grouped concise sections", () => {
    const accounting = NAV_BY_ID.get("accounting");
    const reports = NAV_BY_ID.get("reports");
    assert.ok(accounting);
    assert.ok(reports);
    assert.equal(resolvePresentation(accounting), "secondary");
    assert.equal(resolvePresentation(reports), "secondary");

    const accNav = getSecondaryNav("accounting", {
      hideAdvanced: false,
      cpcEnabled: true,
    });
    assert.ok(accNav);
    const accHeadings = accNav.groups.map((g) => g.heading).filter(Boolean);
    assert.ok(accHeadings.includes("Books"));
    assert.ok(accHeadings.includes("Tax & Audit"));
    assert.ok(accHeadings.includes("Controlling"));
    assert.ok(accHeadings.includes("Assets & Ops"));
    assert.ok(accHeadings.includes("Data"));

    const repNav = getSecondaryNav("reports", {
      hideAdvanced: false,
      cpcEnabled: true,
    });
    assert.ok(repNav);
    const repHeadings = repNav.groups.map((g) => g.heading).filter(Boolean);
    assert.ok(repHeadings.includes("Final Accounts"));
    assert.ok(repHeadings.includes("Registers & Books"));
    assert.ok(repHeadings.includes("Outstandings"));
    assert.ok(repHeadings.includes("Inventory"));
    assert.ok(repHeadings.includes("GST & Statutory"));
    assert.ok(repHeadings.includes("Custom & Audit"));

    // Verify no duplicate IDs among visible sidebar entries
    const visibleIds = NAV_MANIFEST.filter((e) => !e.sidebarHidden).map(
      (e) => e.id,
    );
    assert.equal(new Set(visibleIds).size, visibleIds.length);
  });
});
