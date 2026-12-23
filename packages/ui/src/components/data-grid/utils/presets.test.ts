import assert from "node:assert/strict";
import test from "node:test";
import {
  getSavedViewsStorageKey,
  mergeSavedGridViews,
} from "../hooks/useSavedGridPresets";
import type { SavedGridView } from "../types";

test("getSavedViewsStorageKey scopes views by tenant and grid id", () => {
  assert.equal(
    getSavedViewsStorageKey("acme-retail", "sales-register"),
    "coridawn_grid_views_v1:acme-retail:sales-register",
  );
});

test("mergeSavedGridViews merges team presets with personal overrides", () => {
  const teamPresets: SavedGridView[] = [
    {
      id: "ca-compact",
      name: "CA Compact Register",
      isBuiltin: true,
      grouping: ["voucherType"],
    },
    { id: "founder", name: "Founder Summary", isBuiltin: true },
  ];
  const personalViews: SavedGridView[] = [
    { id: "founder", name: "My Founder View", globalFilter: "GST" },
    { id: "gst-audit", name: "GST Audit Prep", grouping: ["partyName"] },
  ];

  const merged = mergeSavedGridViews(teamPresets, personalViews);
  assert.equal(merged.length, 3);
  assert.equal(
    merged.find((v) => v.id === "founder")?.name,
    "My Founder View",
  );
  assert.deepEqual(
    merged.find((v) => v.id === "gst-audit")?.grouping,
    ["partyName"],
  );
});
