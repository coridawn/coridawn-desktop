import { beforeAll, describe, expect, it } from "vitest";
import type { Period, ReportScope } from "@indisoftpro/contracts";
import { createSql, seedCompanyMasters, withTenantTx } from "@indisoftpro/db";
import { createAiExecutor } from "../ai/executor";
import { ENTRY_FLOWS, type EntryFlow } from "../transactions/flows";
import {
  createTransactionService,
  type FlowSubmission,
} from "../transactions/index";

const client = createSql();
const service = createTransactionService();
const executor = createAiExecutor();
const stamp = Date.now();
const owner = `ai-sales-reconcile-${stamp}`;
const period: Period = { key: "custom", from: "2026-04-01", to: "2027-03-31" };

let scope: ReportScope;
let accountsByName: Record<string, string>;
let taxRate18Id: string | null = null;

function flowOf(id: string): EntryFlow {
  const f = ENTRY_FLOWS.find((entry) => entry.id === id);
  if (!f) throw new Error(`Missing flow ${id}`);
  return f;
}

describe("AI get_sales Canonical Reconciliation & 3-Column Drawer Table (D-13)", () => {
  beforeAll(async () => {
    const created = (await client`
      INSERT INTO company (legal_name, owner_user_id, gstin, books_begin_date, created_at, updated_at)
      VALUES (${`Reconcile Corp ${stamp}`}, ${owner}, '27AAAAA0000A1Z2', '2026-04-01', NOW(), NOW())
      RETURNING id`) as { id: string }[];
    const companyId = created[0]!.id;
    scope = { companyId, userId: owner, period };

    await withTenantTx(client, companyId, owner, async (tx) => {
      await seedCompanyMasters({ tx, companyId });
    });
    await client`
      INSERT INTO membership (company_id, user_id, role, is_active)
      VALUES (${companyId}::uuid, ${owner}, 'owner', true)`;

    await service.createParty(scope, {
      name: "Sharma Retail Pvt Ltd",
      partyType: "debtor",
      gstin: "27BBBBB0000B1ZT",
      stateCode: "27",
    });

    const accounts = await service.listAccounts(scope);
    accountsByName = Object.fromEntries(accounts.map((a) => [a.name, a.id]));
    const rateRows = (await client`
      SELECT id, rate::text FROM tax_rate WHERE company_id = ${companyId}::uuid ORDER BY rate DESC`) as {
      id: string;
      rate: string;
    }[];
    taxRate18Id =
      rateRows.find((r) => Number(r.rate) === 18)?.id ??
      rateRows[0]?.id ??
      null;

    const baseSubmission: FlowSubmission = {
      flow: flowOf("sale"),
      partyAccountId: accountsByName["Sharma Retail Pvt Ltd"]!,
      cashAccountId: accountsByName["Cash"] ?? "",
      toAccountId: accountsByName["Cash"] ?? "",
      date: "2026-11-15",
      narration: null,
      reference: "SR-001",
      dueDate: null,
      creditPeriodDays: null,
      items: [
        {
          key: "l1",
          accountId: accountsByName["Sales Account"]!,
          description: "Accounting Software License",
          quantity: "1",
          rate: "1000.00",
          discount: "0.00",
          stockItemId: null,
          taxRateId: taxRate18Id,
        },
      ],
      journal: [],
      amount: "0.00",
      allocations: [],
      stock: [],
    };
    await service.postFlow(scope, baseSubmission);

    // Also save one draft invoice that must be excluded from posted totals
    await service.saveFlowDraft(scope, {
      ...baseSubmission,
      reference: "DRAFT-001",
      items: [
        {
          ...baseSubmission.items[0]!,
          rate: "500.00",
          taxRateId: null,
        },
      ],
    });
  });

  it("reports Gross Sales (incl. GST) consistently across KPIs, monthly chart, and compact 3-col drawer table", async () => {
    const res = await executor.run(scope, { tool: "get_sales", input: {} });

    const grossFact = res.facts.find((f) => f.key === "f_sales");
    const taxableFact = res.facts.find((f) => f.key === "f_taxable_sales");
    const gstFact = res.facts.find((f) => f.key === "f_gst_total");
    const draftsExcludedFact = res.facts.find(
      (f) => f.key === "f_drafts_excluded",
    );

    expect(taxableFact?.value).toBe("1000.00");
    if (taxRate18Id) {
      expect(gstFact?.value).toBe("180.00");
      expect(grossFact?.value).toBe("1180.00");
    }
    expect(draftsExcludedFact?.value).toBe("1");

    const invoicesTable = res.blocks.find(
      (b) => b.kind === "table" && b.caption === "Sales Invoices",
    );
    expect(invoicesTable).toBeDefined();
    if (invoicesTable && invoicesTable.kind === "table") {
      expect(invoicesTable.columns).toEqual(["Invoice #", "Date", "Amount"]);
      expect(invoicesTable.rows).toHaveLength(1);
      expect(invoicesTable.rows[0]?.cells[0]?.subLabel).toBe(
        "Sharma Retail Pvt Ltd",
      );
      expect(invoicesTable.rows[0]?.cells[2]?.value).toBe(grossFact?.value);
    }

    const monthlyChart = res.blocks.find(
      (b) => b.kind === "chart" && b.caption.includes("Monthly Sales Trend"),
    );
    expect(monthlyChart).toBeDefined();
    if (monthlyChart && monthlyChart.kind === "chart") {
      const nov = monthlyChart.points.find((p) => p.label === "Nov");
      expect(nov?.value).toBe(grossFact?.value);
    }
  });
});
