import { beforeAll, describe, expect, it } from "vitest";
import type { Period, ReportScope } from "@indisoftpro/contracts";
import { calculateGstinChecksum } from "@indisoftpro/tax";
import { createSql, seedCompanyMasters, withTenantTx } from "@indisoftpro/db";
import { ENTRY_FLOWS } from "../transactions/flows";
import { createTransactionService } from "../transactions/index";
import { createGstService } from "../gst/index";

const client = createSql();
const service = createTransactionService();
const gst = createGstService();
const userId = "gst_json_tester";
const stamp = Date.now();
const period: Period = { key: "custom", from: "2026-04-01", to: "2026-04-30" };

function gstin(state: string, pan: string, entity = "1"): string {
  const base = `${state}${pan}${entity}Z`;
  return base + calculateGstinChecksum(base);
}

let companyId = "";
let scope: ReportScope;

beforeAll(async () => {
  const created = (await client`
    INSERT INTO company (legal_name, gstin, state_code, books_begin_date, owner_user_id)
    VALUES (${`GSTR Export Corp ${stamp}`}, ${gstin("27", "AABCA9999B")}, '27', '2026-04-01', ${userId})
    RETURNING id`) as { id: string }[];
  companyId = created[0]!.id;
  scope = { companyId, userId, period };

  await withTenantTx(client, companyId, userId, (tx) =>
    seedCompanyMasters({ tx, companyId }),
  );
  await client`
    INSERT INTO membership (company_id, user_id, role, is_active)
    VALUES (${companyId}::uuid, ${userId}, 'owner', true)`;

  await service.createParty(scope, {
    name: "B2B Buyer Maharashtra",
    partyType: "debtor",
    gstin: gstin("27", "AABCU1111C"),
    stateCode: "27",
  });
  await service.createParty(scope, {
    name: "Zonal Vendor Karnataka",
    partyType: "creditor",
    gstin: gstin("29", "AAGCB2222D"),
    stateCode: "29",
  });

  const accs = await service.listAccounts(scope);
  const byName = Object.fromEntries(accs.map((a) => [a.name, a.id]));
  const rates = await client<{ id: string }[]>`
    SELECT id FROM tax_rate WHERE company_id = ${companyId}::uuid AND rate = 18.00 LIMIT 1
  `;
  const rate18 = rates[0]!.id;

  // B2B intra-state sale 1000 + 180 GST = 1180
  await service.postFlow(scope, {
    flow: ENTRY_FLOWS.find((f) => f.id === "sale")!,
    partyAccountId: byName["B2B Buyer Maharashtra"]!,
    cashAccountId: "",
    toAccountId: "",
    date: "2026-04-12",
    narration: null,
    reference: "INV-B2B-1",
    dueDate: null,
    creditPeriodDays: null,
    items: [
      {
        key: "l1",
        accountId: byName["Sales Account"]!,
        description: "Widget",
        quantity: "1",
        rate: "1000.00",
        discount: "0.00",
        stockItemId: null,
        taxRateId: rate18,
      },
    ],
    journal: [],
    amount: "0.00",
    allocations: [],
    stock: [],
  });

  // Inter-state purchase 500 + 90 IGST
  await service.postFlow(scope, {
    flow: ENTRY_FLOWS.find((f) => f.id === "purchase")!,
    partyAccountId: byName["Zonal Vendor Karnataka"]!,
    cashAccountId: "",
    toAccountId: "",
    date: "2026-04-14",
    narration: null,
    reference: "BILL-1",
    dueDate: null,
    creditPeriodDays: null,
    items: [
      {
        key: "l1",
        accountId: byName["Purchase Account"]!,
        description: "Raw Mat",
        quantity: "1",
        rate: "500.00",
        discount: "0.00",
        stockItemId: null,
        taxRateId: rate18,
      },
    ],
    journal: [],
    amount: "0.00",
    allocations: [],
    stock: [],
  });
});

describe("WS-E1: GSTR-1 & GSTR-3B Official Portal JSON Export", () => {
  it("exports GSTR-1 JSON with exact decimal B2B invoice breakdown and interim CA metadata", async () => {
    const gstr1 = await gst.exportGstr1Json(scope, "2026-04-01", "2026-04-30");
    expect(gstr1.fp).toBe("042026");
    expect(gstr1.gt).toBe("1000.00");
    expect(gstr1.b2b).toHaveLength(1);
    expect(gstr1.b2b[0]!.inv[0]!.val).toBe("1180.00");
    expect(gstr1.b2b[0]!.inv[0]!.itms[0]!.itm_det.camt).toBe("90.00");
    expect(gstr1.b2b[0]!.inv[0]!.itms[0]!.itm_det.samt).toBe("90.00");
    expect(gstr1.meta.status).toBe("AI-CA-INTERIM-APPROVED");
    expect(gstr1.meta.prodEnabled).toBe(false);
  });

  it("exports GSTR-3B JSON with exact outward tax and inward ITC totals", async () => {
    const gstr3b = await gst.exportGstr3bJson(
      scope,
      "2026-04-01",
      "2026-04-30",
    );
    expect(gstr3b.ret_period).toBe("042026");
    expect(gstr3b.sup_details.osup_det.txval).toBe("1000.00");
    expect(gstr3b.sup_details.osup_det.camt).toBe("90.00");
    expect(gstr3b.sup_details.osup_det.samt).toBe("90.00");
    const othItc = gstr3b.itc_elg.itc_avl.find((r) => r.ty === "OTH");
    expect(othItc?.iamt).toBe("90.00");
    expect(gstr3b.meta.prodEnabled).toBe(false);
  });
});
