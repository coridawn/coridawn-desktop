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

  it("executes render_chart, ask_clarifying_question, and create_plan tools cleanly", async () => {
    const tools = createIndiSdkTools(scope, { role: "owner" });
    const ctx = { toolCallId: "tc-2", messages: [], context: {} };

    const chartOut = (await tools.render_chart.execute!(
      {
        title: "Monthly Revenue by Category (USD)",
        chartType: "bar",
        unit: "money",
        currency: "USD",
        primarySeriesLabel: "Monthly Revenue",
        secondarySeriesLabel: "Units Sold",
        points: [
          { label: "Electronics", value: 48500, secondaryValue: 320 },
          { label: "Home & Kitchen", value: 31200, secondaryValue: 640 },
          { label: "Apparel", value: 27800, secondaryValue: 890 },
        ],
      },
      ctx,
    )) as { kind: string; points: unknown[]; summaryMetrics: unknown[] };

    expect(chartOut.kind).toBe("interactive_chart");
    expect(chartOut.points).toHaveLength(3);
    expect(chartOut.summaryMetrics.length).toBeGreaterThan(0);

    const qOut = (await tools.ask_clarifying_question.execute!(
      {
        question: "Which metric should be plotted first?",
        options: [
          { label: "Revenue (USD)", promptValue: "Plot Monthly Revenue" },
          { label: "Units Sold", promptValue: "Plot Units Sold" },
        ],
      },
      ctx,
    )) as { kind: string; options: unknown[] };
    expect(qOut.kind).toBe("clarifying_question");
    expect(qOut.options).toHaveLength(2);

    const planOut = (await tools.create_plan.execute!(
      {
        title: "Analyze category performance",
        steps: [
          { label: "Parse CSV metrics", status: "done" },
          { label: "Render interactive chart", status: "done" },
        ],
      },
      ctx,
    )) as { kind: string; steps: unknown[] };
    expect(planOut.kind).toBe("execution_plan");
    expect(planOut.steps).toHaveLength(2);

    const todoOut = (await tools.manage_todo_plan.execute!(
      {
        title: "To-dos",
        items: [
          {
            id: "t1",
            label: "Inspect GST & Stock Groups",
            status: "in_progress",
            subtasks: [
              { id: "st1", label: "Verify HSN codes", status: "done" },
            ],
          },
        ],
      },
      ctx,
    )) as { kind: string; items: unknown[] };
    expect(todoOut.kind).toBe("todo_plan");
    expect(todoOut.items).toHaveLength(1);

    const stagedOut = (await tools.stage_draft_item.execute!(
      {
        name: "Copper Winding Wire",
        itemType: "stock",
        hsnSac: "8544",
        gstRate: "18",
        sellingPrice: "650.00",
      },
      ctx,
    )) as { kind: string; entityType: string; status: string };
    expect(stagedOut.kind).toBe("staged_workspace_change");
    expect(stagedOut.entityType).toBe("stock_item");
    expect(stagedOut.status).toBe("ready");

    const sanitizedQ = (await tools.ask_clarifying_question.execute!(
      {
        question: "Should I use `draft_invoice` or a quote?",
        options: [
          { label: "Sales invoice", promptValue: "Prepare `draft_invoice` for Paras Traders" },
          { label: "Quotation", promptValue: "Prepare a quotation for Paras Traders" },
        ],
      },
      ctx,
    )) as { question: string; options: Array<{ promptValue: string }> };
    expect(sanitizedQ.question).not.toContain("draft_invoice");
    expect(sanitizedQ.options[0]?.promptValue).not.toContain("draft_invoice");
  });

  it("refuses viewer staging mutations", async () => {
    const tools = createIndiSdkTools(scope, { role: "viewer" });
    await expect(
      tools.stage_draft_item.execute!(
        { name: "Blocked Item", itemType: "stock", gstRate: "18" },
        { toolCallId: "tc-3", messages: [], context: {} },
      ),
    ).rejects.toThrow(/read-only/i);
  });
});
