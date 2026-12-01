import test from "node:test";
import assert from "node:assert/strict";
import type { HomeQuickFixSummaryDto } from "@indisoftpro/services/quick-fix";
import { applyRecommendedPatchSafe } from "@indisoftpro/validation";
import {
  resolveQuickFixItemInSummary,
  restoreQuickFixItemInSummary,
} from "../home-quick-fix-state";

const sampleSummary: HomeQuickFixSummaryDto = {
  totalRecordsNeedingAttention: 2,
  totalMissingFields: 3,
  groups: [
    {
      group: "party",
      label: "Customers & Suppliers",
      description: "Optional contact and tax details",
      count: 1,
      items: [
        {
          id: "party:p-1",
          group: "party",
          entityType: "party",
          recordId: "p-1",
          recordTitle: "Kiran Infotech",
          recordSubtitle: "Supplier",
          href: "/parties/p-1",
          canApplyInline: true,
          missingFields: [
            {
              field: "stateCode",
              label: "State / Place of Supply",
              hint: "Auto-selects CGST vs IGST",
              inputType: "text",
              impact: "high",
            },
            {
              field: "phone",
              label: "Phone number",
              hint: "Reminders",
              inputType: "text",
              impact: "medium",
            },
          ],
          suggestion: {
            label: "Use state 27 from GSTIN",
            fields: { stateCode: "27" },
            displaySummary: "State: 27",
            provenance: "rule",
            confidence: 0.99,
            reason: "Extracted from verified GSTIN",
            fieldLabels: { stateCode: "State" },
          },
          impact: "high",
        },
      ],
    },
    {
      group: "item",
      label: "Items & Services",
      description: "HSN and tax slabs",
      count: 1,
      items: [
        {
          id: "item:i-1",
          group: "item",
          entityType: "item",
          recordId: "i-1",
          recordTitle: "Fresh milk 1L",
          recordSubtitle: "Inventory item",
          href: "/items/i-1",
          canApplyInline: true,
          missingFields: [
            {
              field: "hsnSac",
              label: "HSN / SAC code",
              hint: "GST summary",
              inputType: "text",
              impact: "high",
            },
          ],
          suggestion: {
            label: "Use HSN 0401 (0% GST)",
            fields: { hsnSac: "0401" },
            displaySummary: "0401 · 0% GST",
            provenance: "ai",
            confidence: 0.92,
            reason: "CBIC chapter 04",
            fieldLabels: { hsnSac: "HSN / SAC" },
          },
          impact: "high",
        },
      ],
    },
  ],
};

test("Home Quick-Fix card removes resolved items immediately and restores cleanly on Undo", () => {
  // Partial fix removes only the resolved field cleanly
  const afterState = resolveQuickFixItemInSummary(
    sampleSummary,
    "party",
    "p-1",
    ["stateCode"],
  );
  assert.equal(afterState.totalRecordsNeedingAttention, 2);
  const partyItem = afterState.groups
    .find((g) => g.group === "party")
    ?.items.find((i) => i.recordId === "p-1");
  assert.equal(partyItem?.missingFields.length, 1);
  assert.equal(partyItem?.missingFields[0]?.field, "phone");
  assert.equal(partyItem?.suggestion, null);

  // Full fix on Item removes item & its empty group immediately
  const afterItemResolved = resolveQuickFixItemInSummary(
    afterState,
    "item",
    "i-1",
    ["hsnSac"],
  );
  assert.equal(afterItemResolved.totalRecordsNeedingAttention, 1);
  assert.equal(
    afterItemResolved.groups.find((g) => g.group === "item"),
    undefined,
  );

  // Undo restores item and bucket immediately
  const originalItem = sampleSummary.groups[1]!.items[0]!;
  const afterUndo = restoreQuickFixItemInSummary(
    afterItemResolved,
    originalItem,
  );
  assert.equal(afterUndo.totalRecordsNeedingAttention, 2);
  assert.equal(
    afterUndo.groups.find((g) => g.group === "item")?.items[0]?.recordId,
    "i-1",
  );
});

test("Client Quick-Fix / Nudge helper never overwrites user-entered fields", () => {
  const existing = {
    hsnSac: "8471",
    gstRate: "",
    phone: "9811111111",
  };
  const { nextRecord, appliedFields, skippedUserFields } =
    applyRecommendedPatchSafe(existing, {
      hsnSac: "9999",
      gstRate: "18",
      phone: "9000000000",
    });
  assert.deepEqual(appliedFields, ["gstRate"]);
  assert.deepEqual(skippedUserFields, ["hsnSac", "phone"]);
  assert.equal(nextRecord.hsnSac, "8471");
  assert.equal(nextRecord.phone, "9811111111");
  assert.equal(nextRecord.gstRate, "18");
});
