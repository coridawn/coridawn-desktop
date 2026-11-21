import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { searchLocalManifest } from "../local-search";
import { validateAiSearchResponse } from "../ai-validator";

describe("Tier 1 local fuzzy search (minisearch)", () => {
  it("returns Sales AND its sub-pages when searching 'Sales' under 50ms", () => {
    const t0 = performance.now();
    const hits = searchLocalManifest("Sales");
    const elapsed = performance.now() - t0;
    assert.ok(elapsed < 50, `Expected < 50ms, got ${elapsed}ms`);

    const ids = hits.map((h) => h.entry.id);
    assert.ok(ids.includes("sales"));
    assert.ok(ids.includes("sales.invoices"));
    assert.ok(ids.includes("sales.credit-notes"));
    assert.ok(ids.includes("sales.receipts"));
    assert.ok(ids.includes("sales.customers"));
    assert.ok(ids.includes("sales.register"));
  });

  it("maps 'Money' synonym to canonical 'Banking' label", () => {
    const hits = searchLocalManifest("Money");
    const banking = hits.find((h) => h.entry.id === "banking");
    assert.ok(banking, "Expected Banking entry to match 'Money'");
    assert.equal(banking.entry.title, "Banking");
  });

  it("respects hideAdvanced filter", () => {
    const withAdv = searchLocalManifest("Chart of accounts", {
      hideAdvanced: false,
    });
    const withoutAdv = searchLocalManifest("Chart of accounts", {
      hideAdvanced: true,
    });
    assert.ok(withAdv.some((h) => h.entry.id === "accounting.accounts"));
    assert.equal(
      withoutAdv.some((h) => h.entry.id === "accounting.accounts"),
      false,
    );
  });

  it("finds entries via aliases: 'payment receipts', 'day book', 'vendors'", () => {
    const receiptsHits = searchLocalManifest("payment receipts");
    assert.ok(
      receiptsHits.some((h) => h.entry.id === "sales.receipts"),
      "Expected 'payment receipts' alias to find 'sales.receipts'",
    );

    const dayBookHits = searchLocalManifest("day book");
    assert.ok(
      dayBookHits.some((h) => h.entry.id === "accounting.entries"),
      "Expected 'day book' alias to find 'accounting.entries'",
    );

    const vendorHits = searchLocalManifest("vendors");
    assert.ok(
      vendorHits.some((h) => h.entry.id === "purchases.suppliers"),
      "Expected 'vendors' alias to find 'purchases.suppliers'",
    );
  });
});

describe("Tier 3 AI response validator (adversarial safety)", () => {
  it("strips hallucinated/invented route ids and keeps only manifest ids", () => {
    const res = validateAiSearchResponse(
      JSON.stringify({
        intent: "navigate",
        targetIds: [
          "sales.invoices",
          "javascript:alert(1)",
          "fake.route",
          "accounting.gst",
        ],
      }),
    );
    assert.equal(res.intent, "navigate");
    assert.deepEqual(res.targetIds, ["sales.invoices", "accounting.gst"]);
  });

  it("downgrades to intent='none' when all returned ids are invalid or JSON is malformed", () => {
    const fakeOnly = validateAiSearchResponse(
      JSON.stringify({ intent: "navigate", targetIds: ["/admin/delete-all"] }),
    );
    assert.equal(fakeOnly.intent, "none");
    assert.deepEqual(fakeOnly.targetIds, []);

    const garbage = validateAiSearchResponse("not valid json at all");
    assert.equal(garbage.intent, "none");
    assert.deepEqual(garbage.targetIds, []);
  });
});
