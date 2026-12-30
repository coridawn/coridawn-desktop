import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Period, ReportScope } from "@coridawn/contracts";
import { createSql, seedCompanyMasters, withTenantTx } from "@coridawn/db";
import { createAndPostVoucher } from "@coridawn/kernel";
import { createLedger, listAccountMasters } from "../accounts";
import {
  createAllocationCycle,
  createCostCentre,
  createProfitCentre,
  listCostCategories,
  reverseAllocationCycleRun,
  runAllocationCycle,
  runCpcReport,
  suggestPeriodEndAllocationDraft,
  updateCpcSettings,
  verifyCpcGlReconciliation,
} from "../cpc";
import { createPartyService } from "../parties";

const client = createSql();
const stamp = Date.now();
const userId = `cpc-ca-overhead-${stamp}`;
const period: Period = { key: "custom", from: "2026-12-01", to: "2026-12-31" };
const partyService = createPartyService();

let companyId = "";
let scope: ReportScope;
let primaryCatId = "";
let pcOfficeId = "";
let ccPaharganjSalesId = "";
let ccWarehouseId = "";

let salesLedgerId = "";
let cogsLedgerId = "";
let salaryLedgerId = "";
let rentLedgerId = "";
let cashLedgerId = "";
let customerId = "";

beforeAll(async () => {
  const [c] = (await client`
    INSERT INTO company (legal_name, owner_user_id, books_begin_date, created_at, updated_at)
    VALUES (${`CA Dept Overhead Co ${stamp}`}, ${userId}, '2026-04-01', NOW(), NOW())
    RETURNING id
  `) as { id: string }[];
  companyId = c!.id;
  scope = { companyId, userId, period };

  await client`
    INSERT INTO membership (company_id, user_id, role, is_active, created_at, updated_at)
    VALUES (${companyId}::uuid, ${userId}, 'owner', true, NOW(), NOW())
  `;

  await withTenantTx(client, companyId, userId, async (tx) => {
    await seedCompanyMasters({ tx, companyId });
  });

  await updateCpcSettings(scope, {
    costProfitCentresEnabled: true,
    trackCostCentres: true,
    trackProfitCentres: true,
    trackCostCategories: true,
    allowMultiCentreSplits: true,
    cpcApplyFromDate: "2026-04-01",
  });

  const cats = await listCostCategories(scope);
  primaryCatId = cats.find((x) => x.isPrimary)!.id;

  pcOfficeId = (
    await createProfitCentre(scope, {
      code: "OFF-FAC",
      name: "Office & Facility Supplies",
      status: "active",
    })
  ).id;

  ccPaharganjSalesId = (
    await createCostCentre(scope, {
      code: "PHG-SLS",
      name: "Paharganj Sales Team",
      type: "selling",
      defaultProfitCentreId: pcOfficeId,
      status: "active",
    })
  ).id;

  ccWarehouseId = (
    await createCostCentre(scope, {
      code: "PHG-WH",
      name: "Paharganj Warehouse",
      type: "administration",
      status: "active",
    })
  ).id;

  const masters = await listAccountMasters(scope);
  const salesGrp = masters.find((g) => g.reservedKey === "sales_accounts")!;
  const directExpGrp = masters.find(
    (g) => g.reservedKey === "direct_expenses",
  )!;
  const indirectGrp = masters.find(
    (g) => g.reservedKey === "indirect_expenses",
  )!;
  const cashGrp =
    masters.find((g) => g.reservedKey === "cash_in_hand") ??
    masters.find((g) => g.nature === "asset")!;

  salesLedgerId = salesGrp.ledgers[0]!.id;
  cogsLedgerId =
    directExpGrp.ledgers.find((l) => /cost of goods/i.test(l.name))?.id ??
    (
      await createLedger(scope, {
        name: "Cost of goods sold",
        groupId: directExpGrp.id,
      })
    ).id;
  salaryLedgerId = (
    await createLedger(scope, {
      name: "Sales Team Salary",
      groupId: indirectGrp.id,
    })
  ).id;
  rentLedgerId = (
    await createLedger(scope, {
      name: "Warehouse Rent",
      groupId: indirectGrp.id,
    })
  ).id;
  cashLedgerId = cashGrp.ledgers[0]!.id;

  const cust = await partyService.createParty(scope, "debtor", {
    name: `Aarohan Enterprise ${stamp}`,
  });
  customerId = cust.accountId;

  await withTenantTx(client, companyId, userId, async (tx) => {
    // Sales ₹11,400 + COGS ₹9,000 -> Gross Profit ₹2,400 on Office & Facility Supplies / Paharganj Sales Team
    await createAndPostVoucher(tx, {
      companyId,
      userId,
      voucherType: "sales",
      voucherNumber: "ST/26-27/0001",
      date: "2026-12-05",
      isInvoice: true,
      lines: [
        {
          accountId: customerId,
          debit: "11400.00",
          credit: "0.00",
          isParty: true,
        },
        {
          accountId: salesLedgerId,
          debit: "0.00",
          credit: "11400.00",
          profitCentreId: pcOfficeId,
          costCentreAllocations: [
            {
              costCategoryId: primaryCatId,
              costCentreId: ccPaharganjSalesId,
              costCentreName: "Paharganj Sales Team",
              amount: "11400.00",
              sharePercent: "100.0000",
              shareBasis: "amount",
              source: "user",
            },
          ],
        },
      ],
    });

    await createAndPostVoucher(tx, {
      companyId,
      userId,
      voucherType: "journal",
      voucherNumber: "JRN/26-27/0032",
      date: "2026-12-05",
      isInvoice: false,
      lines: [
        {
          accountId: cogsLedgerId,
          debit: "9000.00",
          credit: "0.00",
          profitCentreId: pcOfficeId,
          costCentreAllocations: [
            {
              costCategoryId: primaryCatId,
              costCentreId: ccPaharganjSalesId,
              costCentreName: "Paharganj Sales Team",
              amount: "9000.00",
              sharePercent: "100.0000",
              shareBasis: "amount",
              source: "user",
            },
          ],
        },
        { accountId: cashLedgerId, debit: "0.00", credit: "9000.00" },
      ],
    });

    // ₹5,000 Sales Team Salary (Direct Dept Expense -> Paharganj Sales Team, no product PC)
    await createAndPostVoucher(tx, {
      companyId,
      userId,
      voucherType: "payment",
      voucherNumber: "PAY/26-27/0001",
      date: "2026-12-10",
      isInvoice: false,
      lines: [
        {
          accountId: salaryLedgerId,
          debit: "5000.00",
          credit: "0.00",
          profitCentreId: null,
          costCentreAllocations: [
            {
              costCategoryId: primaryCatId,
              costCentreId: ccPaharganjSalesId,
              costCentreName: "Paharganj Sales Team",
              amount: "5000.00",
              sharePercent: "100.0000",
              shareBasis: "amount",
              source: "user",
            },
          ],
        },
        { accountId: cashLedgerId, debit: "0.00", credit: "5000.00" },
      ],
    });

    // ₹10,000 Paharganj Warehouse Rent (Shared Overhead -> Paharganj Warehouse, no product PC)
    await createAndPostVoucher(tx, {
      companyId,
      userId,
      voucherType: "payment",
      voucherNumber: "PAY/26-27/0002",
      date: "2026-12-12",
      isInvoice: false,
      lines: [
        {
          accountId: rentLedgerId,
          debit: "10000.00",
          credit: "0.00",
          profitCentreId: null,
          costCentreAllocations: [
            {
              costCategoryId: primaryCatId,
              costCentreId: ccWarehouseId,
              costCentreName: "Paharganj Warehouse",
              amount: "10000.00",
              sharePercent: "100.0000",
              shareBasis: "amount",
              source: "user",
            },
          ],
        },
        { accountId: cashLedgerId, debit: "0.00", credit: "10000.00" },
      ],
    });
  });
});

afterAll(async () => {
  if (companyId) {
    await client`DELETE FROM company WHERE id = ${companyId}::uuid`;
  }
  await client.end();
});

describe("CA/CMA Milestone 2: Departmental Expenses + Zero-Double-Count Overhead Allocation Cycle", () => {
  it("keeps product Gross Profit clean before allocation and suggests DRAFT overhead absorption", async () => {
    const pcPnl = await runCpcReport(scope, "pc-pnl", {}, client);
    const officeRow = pcPnl.rows.find((r) => r.id === pcOfficeId)!;
    expect(officeRow.cells.revenue?.value).toBe("11400.00");
    expect(officeRow.cells.directCost?.value).toBe("9000.00");
    expect(officeRow.cells.grossProfit?.value).toBe("2400.00");

    const ccSummary = await runCpcReport(scope, "cc-summary", {}, client);
    const salesRow = ccSummary.rows.find((r) => r.id === ccPaharganjSalesId)!;
    const whRow = ccSummary.rows.find((r) => r.id === ccWarehouseId)!;

    // Paharganj Sales Team Departmental Contribution = 2,400 - 5,000 = -2,600
    expect(salesRow.cells.rolledNetPnl?.value).toBe("-2600.00");
    // Paharganj Warehouse Shared Overhead = 10,000 expense (-10,000 net)
    expect(whRow.cells.rolledNetCost?.value).toBe("10000.00");
    expect(whRow.cells.rolledNetPnl?.value).toBe("-10000.00");

    // Consolidated Company P&L: Rev 11,400, COGS 9,000, OpEx 15,000, Net -12,600, GL Diff 0.00
    expect(ccSummary.footer?.revenue?.value).toBe("11400.00");
    expect(ccSummary.footer?.cogs?.value).toBe("9000.00");
    expect(ccSummary.footer?.directOpex?.value).toBe("15000.00");
    expect(ccSummary.footer?.rolledNetPnl?.value).toBe("-12600.00");

    const recon = await verifyCpcGlReconciliation(scope, {}, client);
    expect(recon.reconciled).toBe(true);
    expect(recon.glNetProfit).toBe("-12600.00");
    expect(recon.variance).toBe("0.00");

    // Draft suggestion detects Paharganj Warehouse unallocated ₹10,000
    const draft = await suggestPeriodEndAllocationDraft(scope, {}, client);
    expect(draft.isDraftOnly).toBe(true);
    expect(draft.hasUnallocatedOverhead).toBe(true);
    expect(draft.senderCentres.some((s) => s.id === ccWarehouseId)).toBe(true);
  });

  it("allocates 100% of Warehouse Rent with ZERO company-level double counting and reverses cleanly", async () => {
    const cycle = await createAllocationCycle(
      scope,
      {
        name: `Warehouse Rent Absorption ${stamp}`,
        senderCostCentreIds: [ccWarehouseId],
        receivers: [
          {
            costCentreId: ccPaharganjSalesId,
            driverType: "fixed_percent",
            weight: "100",
          },
        ],
      },
      client,
    );

    const run = await runAllocationCycle(
      scope,
      {
        cycleId: cycle.id,
        periodMonth: "2026-12",
        idempotencyKey: `wh-alloc-${stamp}`,
      },
      client,
    );
    expect(run.totalAllocatedPaise).toBe(1000000);

    // Post-allocation checks
    const ccAfter = await runCpcReport(scope, "cc-summary", {}, client);
    const whAfter = ccAfter.rows.find((r) => r.id === ccWarehouseId)!;
    const salesAfter = ccAfter.rows.find((r) => r.id === ccPaharganjSalesId)!;

    expect(whAfter.cells.rolledNetCost?.value).toBe("0.00");
    expect(whAfter.cells.rolledNetPnl?.value).toBe("0.00");
    expect(salesAfter.cells.allocatedOffset?.value).toBe("10000.00");
    expect(salesAfter.cells.rolledNetPnl?.value).toBe("-12600.00");

    // CRITICAL ZERO-DOUBLE-COUNT ASSERTION: Company OpEx stays ₹15,000 (NOT ₹25,000!), Net Allocated OH === ₹0.00!
    expect(ccAfter.footer?.directOpex?.value).toBe("15000.00");
    expect(ccAfter.footer?.allocatedOffset?.value).toBe("0.00");
    expect(ccAfter.footer?.rolledNetPnl?.value).toBe("-12600.00");

    // Profit Centre P&L: Gross Profit still ₹2,400, Allocated OH ₹10,000, Segment EBIT -₹7,600
    const pcAfter = await runCpcReport(scope, "pc-pnl", {}, client);
    const officeAfter = pcAfter.rows.find((r) => r.id === pcOfficeId)!;
    expect(officeAfter.cells.grossProfit?.value).toBe("2400.00");
    expect(officeAfter.cells.allocatedOverhead?.value).toBe("10000.00");
    expect(officeAfter.cells.netProfit?.value).toBe("-7600.00");
    expect(pcAfter.footer?.allocatedOverhead?.value).toBe("0.00");
    expect(pcAfter.footer?.netProfit?.value).toBe("-12600.00");

    const reconAfter = await verifyCpcGlReconciliation(scope, {}, client);
    expect(reconAfter.reconciled).toBe(true);
    expect(reconAfter.variance).toBe("0.00");

    // Reverse cycle and verify exact restoration
    await reverseAllocationCycleRun(
      scope,
      run.id,
      "Reversal audit test",
      client,
    );
    const ccRev = await runCpcReport(scope, "cc-summary", {}, client);
    expect(
      ccRev.rows.find((r) => r.id === ccWarehouseId)?.cells.rolledNetCost
        ?.value,
    ).toBe("10000.00");
    expect(
      ccRev.rows.find((r) => r.id === ccPaharganjSalesId)?.cells.rolledNetPnl
        ?.value,
    ).toBe("-2600.00");
    expect(ccRev.footer?.rolledNetPnl?.value).toBe("-12600.00");
  });
});
