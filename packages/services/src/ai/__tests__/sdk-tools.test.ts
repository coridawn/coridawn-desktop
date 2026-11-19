import { describe, expect, it } from "vitest";
import { createIndiSdkTools } from "../sdk-tools";

describe("Indi v2 SDK Tool Schemas & Draft Approval Gate", () => {
  const scope = {
    companyId: "00000000-0000-4000-8000-000000000001",
    userId: "user-1",
    period: {
      key: "this_fy" as const,
      from: "2026-04-01" as const,
      to: "2027-03-31" as const,
    },
  };

  it("exposes typed read tools and marks every write tool with needsApproval: true", () => {
    const tools = createIndiSdkTools(scope, { role: "owner" });

    // Read tools execute cleanly without approval gate
    expect(tools.get_business_snapshot.needsApproval).toBeUndefined();
    expect(tools.get_sales.needsApproval).toBeUndefined();
    expect(tools.generate_financial_report.needsApproval).toBeUndefined();
    expect(tools.navigate_to_page.needsApproval).toBeUndefined();

    // Every write tool is draft-only AND strictly gated by user approval
    expect(tools.create_item_draft.needsApproval).toBe(true);
    expect(tools.create_invoice_draft.needsApproval).toBe(true);
    expect(tools.record_receipt_draft.needsApproval).toBe(true);
  });

  it("refuses viewer write attempts when execute runs", async () => {
    const tools = createIndiSdkTools(scope, { role: "viewer" });
    await expect(
      tools.create_item_draft.execute!(
        { name: "Widget", itemType: "stock", gstRate: "18" },
        { toolCallId: "tc-1", messages: [], context: {} },
      ),
    ).rejects.toThrow(/read-only/i);
  });
});
