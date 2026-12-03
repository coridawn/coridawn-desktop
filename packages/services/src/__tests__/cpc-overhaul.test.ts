import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Period, ReportScope } from "@indisoftpro/contracts";
import { createSql, seedCompanyMasters, withTenantTx } from "@indisoftpro/db";
import { createLedger, listAccountMasters } from "../accounts";
import {
  auditCpcIntegrity,
  createCostCentre,
  createProfitCentre,
  inferLineCpcIntelligence,
  isNonOperatingControlLedger,
  listCostCategories,
  resolveEffectiveAnalysisMode,
  runCpcReport,
  updateAccountGroupAnalysisModes,
  updateCpcSettings,
  validateDraftCpcBeforePostInTx,
  type AccountGroupAnalysisNode,
} from "../cpc";
import { createPartyService } from "../parties";
import { createTransactionService } from "../transactions";
import {
  renderVoucherPdfBuffer,
  type VoucherDocumentViewModel,
} from "../transactions/document-viewmodel";
import { ENTRY_FLOWS } from "../transactions/flows";

const client = createSql();
const stamp = Date.now();
const userId = `cpc-overhaul-user-${stamp}`;
const period: Period = { key: "custom", from: "2026-04-01", to: "2026-06-30" };

const txService = createTransactionService();
const partyService = createPartyService();

const flowPurchase = ENTRY_FLOWS.find((f) => f.id === "purchase")!;
const flowSale = ENTRY_FLOWS.find((f) => f.id === "sale")!;

let companyId = "";
let scope: ReportScope;

let primaryCatId = "";
let ccWarehouseId = "";
let ccRetailId = "";
let ccFutureId = "";
let pcNorthId = "";
let pcSouthId = "";

let indirectExpensesGroupId = "";
let rentLedgerId = "";
let purchaseLedgerId = "";
let salesLedgerId = "";
let supplierId = "";
let customerId = "";

beforeAll(async () => {
  const [c] = (await client`
    INSERT INTO company (legal_name, owner_user_id, books_begin_date, created_at, updated_at)
    VALUES (${`CPC Overhaul Test Co ${stamp}`}, ${userId}, '2026-04-01', NOW(), NOW())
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

  const pcN = await createProfitCentre(scope, {
    code: "PC-N",
    name: "North Branch",
  });
  const pcS = await createProfitCentre(scope, {
    code: "PC-S",
    name: "South Branch",
  });
  pcNorthId = pcN.id;
  pcSouthId = pcS.id;

  const ccW = await createCostCentre(scope, {
    code: "CC-WH",
    name: "Central Warehouse",
    categoryId: primaryCatId,
    defaultProfitCentreId: pcNorthId,
  });
  const ccR = await createCostCentre(scope, {
    code: "CC-RET",
    name: "Retail Ops",
    categoryId: primaryCatId,
    defaultProfitCentreId: pcSouthId,
  });
  const ccFut = await createCostCentre(scope, {
    code: "CC-FUT",
    name: "Q2 Expansion Centre",
    categoryId: primaryCatId,
    validFrom: "2026-05-01",
    validTo: "2026-06-30",
  });
  ccWarehouseId = ccW.id;
  ccRetailId = ccR.id;
  ccFutureId = ccFut.id;

  const masters = await listAccountMasters(scope);
  indirectExpensesGroupId = masters.find(
    (g) => g.reservedKey === "indirect_expenses",
  )!.id;
  const purchaseGroup = masters.find(
    (g) => g.reservedKey === "purchase_accounts",
  )!;
  const salesGroup = masters.find((g) => g.reservedKey === "sales_accounts")!;
  purchaseLedgerId = purchaseGroup.ledgers[0]!.id;
  salesLedgerId = salesGroup.ledgers[0]!.id;

  const rent = await createLedger(scope, {
    name: "Warehouse Freight & Handling",
    groupId: indirectExpensesGroupId,
  });
  rentLedgerId = rent.id;

  const sup = await partyService.createParty(scope, "creditor", {
    name: "Apex Logistics Ltd",
  });
  supplierId = sup.accountId;

  const cust = await partyService.createParty(scope, "debtor", {
    name: "Beacon Enterprises",
  });
  customerId = cust.accountId;

  await updateAccountGroupAnalysisModes(scope, [
    {
      groupId: indirectExpensesGroupId,
      costCentreMode: "optional",
      profitCentreMode: "optional",
    },
    {
      groupId: purchaseGroup.id,
      costCentreMode: "optional",
      profitCentreMode: "optional",
    },
    {
      groupId: salesGroup.id,
      costCentreMode: "optional",
      profitCentreMode: "optional",
    },
  ]);
});

afterAll(async () => {
  await client`DELETE FROM company WHERE id = ${companyId}::uuid`;
  await client.end();
});

describe("CPC Overhaul: Persistence, Intelligence, Validation, Audit & PDF", () => {
  it("keeps Sales/Purchase system ledgers CPC-eligible while blocking tax/round-off control ledgers", () => {
    const salesEligible = isNonOperatingControlLedger(
      {
        accountName: "Sales Account",
        nature: "income",
        isParty: false,
        isSystem: true,
      },
      [{ name: "Sales Accounts", reservedKey: "sales_accounts" }],
    );
    expect(salesEligible).toBe(false);

    const purchaseEligible = isNonOperatingControlLedger(
      {
        accountName: "Purchase Account",
        nature: "expense",
        isParty: false,
        isSystem: true,
      },
      [{ name: "Purchase Accounts", reservedKey: "purchase_accounts" }],
    );
    expect(purchaseEligible).toBe(false);

    expect(
      isNonOperatingControlLedger(
        {
          accountName: "Output CGST",
          nature: "liability",
          isParty: false,
          isSystem: true,
        },
        [{ name: "Duties & Taxes", reservedKey: "duties_taxes" }],
      ),
    ).toBe(true);

    expect(
      isNonOperatingControlLedger(
        {
          accountName: "Round Off",
          nature: "expense",
          isParty: false,
          isSystem: true,
        },
        [{ name: "Indirect Expenses", reservedKey: "indirect_expenses" }],
      ),
    ).toBe(true);

    const groupMap = new Map<string, AccountGroupAnalysisNode>([
      [
        "grp-sales",
        {
          id: "grp-sales",
          name: "Sales Accounts",
          parentId: null,
          nature: "income",
          reservedKey: "sales_accounts",
          costCentreMode: "mandatory",
          profitCentreMode: "mandatory",
          defaultCostCentreId: null,
          defaultProfitCentreId: null,
        },
      ],
    ]);
    const mode = resolveEffectiveAnalysisMode(
      {
        accountId: salesLedgerId,
        accountName: "Sales Account",
        accountGroupId: "grp-sales",
        nature: "income",
        isParty: false,
        isSystem: true,
        costCentreModeOverride: null,
        profitCentreModeOverride: null,
        defaultCostCentreId: null,
        defaultProfitCentreId: null,
      },
      groupMap,
    );
    expect(mode.costCentreMode).toBe("mandatory");
    expect(mode.profitCentreMode).toBe("mandatory");
  });

  it("persists and reads back header + per-line CPC on Purchase Bill drafts and posted bills", async () => {
    const draft = await txService.saveFlowDraft(scope, {
      flow: flowPurchase,
      partyAccountId: supplierId,
      cashAccountId: "",
      toAccountId: "",
      date: "2026-04-15",
      narration: "Overhaul header + per-line CPC draft",
      reference: "BILL-OVH-001",
      dueDate: null,
      creditPeriodDays: null,
      defaultCostCentreId: ccWarehouseId,
      defaultProfitCentreId: pcNorthId,
      items: [
        {
          key: "l1",
          accountId: purchaseLedgerId,
          description: "Pallet Racks (inherits header)",
          quantity: "1",
          rate: "1000.00",
          discount: "0.00",
          stockItemId: null,
          taxRateId: null,
        },
        {
          key: "l2",
          accountId: rentLedgerId,
          description: "Store Display Kit (line override)",
          quantity: "1",
          rate: "500.00",
          discount: "0.00",
          stockItemId: null,
          taxRateId: null,
          profitCentreId: pcSouthId,
          profitCentreSource: "user",
          costCentreAllocations: [
            {
              costCategoryId: primaryCatId,
              costCentreId: ccRetailId,
              shareBasis: "amount",
              amount: "500.00",
            },
          ],
        },
      ],
      journal: [],
      amount: "0.00",
      allocations: [],
      stock: [],
    });

    const draftRows = (await client`
      SELECT
        vl.account_id::text,
        vl.profit_centre_id::text,
        cca.cost_centre_id::text
      FROM voucher_line vl
      LEFT JOIN cost_centre_allocation cca
        ON cca.voucher_line_id = vl.id
        AND cca.superseded_by IS NULL
      WHERE vl.voucher_id = ${draft.voucherId}::uuid
        AND vl.is_party = false
      ORDER BY vl.created_at ASC, vl.id ASC
    `) as Array<{
      account_id: string;
      profit_centre_id: string | null;
      cost_centre_id: string | null;
    }>;

    expect(draftRows).toHaveLength(2);
    expect(
      draftRows.find((r) => r.account_id === purchaseLedgerId),
    ).toMatchObject({
      account_id: purchaseLedgerId,
      profit_centre_id: pcNorthId,
      cost_centre_id: ccWarehouseId,
    });
    expect(draftRows.find((r) => r.account_id === rentLedgerId)).toMatchObject({
      account_id: rentLedgerId,
      profit_centre_id: pcSouthId,
      cost_centre_id: ccRetailId,
    });

    const posted = await txService.postFlow(
      scope,
      {
        flow: flowPurchase,
        partyAccountId: supplierId,
        cashAccountId: "",
        toAccountId: "",
        date: "2026-04-15",
        narration: "Overhaul header + per-line CPC posted",
        reference: "BILL-OVH-001",
        dueDate: null,
        creditPeriodDays: null,
        defaultCostCentreId: ccWarehouseId,
        defaultProfitCentreId: pcNorthId,
        items: [
          {
            key: "l1",
            accountId: purchaseLedgerId,
            description: "Pallet Racks (inherits header)",
            quantity: "1",
            rate: "1000.00",
            discount: "0.00",
            stockItemId: null,
            taxRateId: null,
          },
          {
            key: "l2",
            accountId: rentLedgerId,
            description: "Store Display Kit (line override)",
            quantity: "1",
            rate: "500.00",
            discount: "0.00",
            stockItemId: null,
            taxRateId: null,
            profitCentreId: pcSouthId,
            profitCentreSource: "user",
            costCentreAllocations: [
              {
                costCategoryId: primaryCatId,
                costCentreId: ccRetailId,
                shareBasis: "amount",
                amount: "500.00",
              },
            ],
          },
        ],
        journal: [],
        amount: "0.00",
        allocations: [],
        stock: [],
      },
      { draftVoucherId: draft.voucherId },
    );

    const postedRows = (await client`
      SELECT
        vl.account_id::text,
        vl.profit_centre_id::text,
        cca.cost_centre_id::text
      FROM voucher_line vl
      LEFT JOIN cost_centre_allocation cca
        ON cca.voucher_line_id = vl.id
        AND cca.superseded_by IS NULL
      WHERE vl.voucher_id = ${posted.voucherId}::uuid
        AND vl.is_party = false
      ORDER BY vl.created_at ASC, vl.id ASC
    `) as Array<{
      account_id: string;
      profit_centre_id: string | null;
      cost_centre_id: string | null;
    }>;

    expect(postedRows).toHaveLength(2);
    const postedPurchaseLine = postedRows.find(
      (r) => r.account_id === purchaseLedgerId,
    );
    const postedRentLine = postedRows.find(
      (r) => r.account_id === rentLedgerId,
    );
    expect(postedPurchaseLine?.profit_centre_id).toBe(pcNorthId);
    expect(postedPurchaseLine?.cost_centre_id).toBe(ccWarehouseId);
    expect(postedRentLine?.profit_centre_id).toBe(pcSouthId);
    expect(postedRentLine?.cost_centre_id).toBe(ccRetailId);
  });

  it("blocks posting outside centre validity windows via validateDraftCpcBeforePostInTx", async () => {
    const outOfWindowDraft = await txService.saveFlowDraft(scope, {
      flow: flowPurchase,
      partyAccountId: supplierId,
      cashAccountId: "",
      toAccountId: "",
      date: "2026-04-20",
      narration: "Out-of-window draft",
      reference: "BILL-FUT-1",
      dueDate: null,
      creditPeriodDays: null,
      items: [
        {
          key: "l1",
          accountId: rentLedgerId,
          description: "Premature Q2 allocation",
          quantity: "1",
          rate: "250.00",
          discount: "0.00",
          stockItemId: null,
          taxRateId: null,
          profitCentreId: pcNorthId,
          costCentreAllocations: [
            {
              costCategoryId: primaryCatId,
              costCentreId: ccFutureId,
              shareBasis: "amount",
              amount: "250.00",
            },
          ],
        },
      ],
      journal: [],
      amount: "0.00",
      allocations: [],
      stock: [],
    });

    await expect(
      withTenantTx(client, companyId, userId, (tx) =>
        validateDraftCpcBeforePostInTx(tx, scope, outOfWindowDraft.voucherId),
      ),
    ).rejects.toThrow(/Q2 Expansion Centre|valid|2026-05-01/i);
  });

  it("infers historical CPC autofill and detects anomalous selections via inferLineCpcIntelligence", async () => {
    // Seed 3 consistent posted bills for (supplierId, rentLedgerId) -> Warehouse + North Branch
    for (let i = 1; i <= 3; i++) {
      await txService.postFlow(scope, {
        flow: flowPurchase,
        partyAccountId: supplierId,
        cashAccountId: "",
        toAccountId: "",
        date: `2026-04-0${i + 1}` as `${number}-${number}-${number}`,
        narration: `Historical Warehouse Bill ${i}`,
        reference: `HIST-WH-${i}`,
        dueDate: null,
        creditPeriodDays: null,
        defaultCostCentreId: ccWarehouseId,
        defaultProfitCentreId: pcNorthId,
        items: [
          {
            key: "h1",
            accountId: rentLedgerId,
            description: "Inbound Freight",
            quantity: "1",
            rate: "400.00",
            discount: "0.00",
            stockItemId: null,
            taxRateId: null,
            profitCentreId: pcNorthId,
            costCentreAllocations: [
              {
                costCategoryId: primaryCatId,
                costCentreId: ccWarehouseId,
                shareBasis: "amount",
                amount: "400.00",
              },
            ],
          },
        ],
        journal: [],
        amount: "0.00",
        allocations: [],
        stock: [],
      });
    }

    // Also post a Sales Invoice so PC P&L has revenue + cost
    await txService.postFlow(scope, {
      flow: flowSale,
      partyAccountId: customerId,
      cashAccountId: "",
      toAccountId: "",
      date: "2026-04-16",
      narration: "North Sales Invoice",
      reference: "INV-OVH-001",
      dueDate: null,
      creditPeriodDays: null,
      defaultCostCentreId: ccWarehouseId,
      defaultProfitCentreId: pcNorthId,
      items: [
        {
          key: "s1",
          accountId: salesLedgerId,
          description: "Fulfilled Order",
          quantity: "2",
          rate: "1500.00",
          discount: "0.00",
          stockItemId: null,
          taxRateId: null,
        },
      ],
      journal: [],
      amount: "0.00",
      allocations: [],
      stock: [],
    });

    const suggested = await inferLineCpcIntelligence(scope, {
      postingDate: "2026-04-22",
      flowId: "purchase",
      partyAccountId: supplierId,
      accountId: rentLedgerId,
      allowAiFallback: false,
    });
    expect(suggested.enabled).toBe(true);
    expect(suggested.suggestion.costCentre?.id).toBe(ccWarehouseId);
    expect(suggested.suggestion.profitCentre?.id).toBe(pcNorthId);

    // Selecting an unusual CC/PC triggers non-empty mistake warning
    const mismatch = await inferLineCpcIntelligence(scope, {
      postingDate: "2026-04-22",
      flowId: "purchase",
      partyAccountId: supplierId,
      accountId: rentLedgerId,
      selectedCostCentreId: ccRetailId,
      selectedProfitCentreId: pcSouthId,
      allowAiFallback: false,
    });
    expect(mismatch.warnings.length).toBeGreaterThan(0);
    expect(mismatch.warnings.some((w) => w.suggestedId === ccWarehouseId)).toBe(
      true,
    );
  });

  it("audits data purity cleanly and reconciles Profit Centre P&L 100% to Company GL", async () => {
    const audit = await auditCpcIntegrity(scope, {
      fromDate: "2026-04-01",
      toDate: "2026-04-30",
    });
    expect(audit.enabled).toBe(true);
    expect(audit.checks.orphanAllocationsCount).toBe(0);
    expect(audit.checks.sumMismatchCount).toBe(0);
    expect(audit.checks.invalidProfitCentreCount).toBe(0);
    expect(audit.checks.glReconciled).toBe(true);
    expect(audit.checks.glReconciliationDiffPaise).toBe(0);

    const pcPnl = await runCpcReport(scope, "pc-pnl", {
      fromDate: "2026-04-01",
      toDate: "2026-04-30",
    });
    expect(pcPnl.rows.length).toBeGreaterThan(0);
  });

  it("renders valid multi-page A4 PDF and 80mm/58mm thermal PDFs", () => {
    const items = Array.from({ length: 35 }, (_, idx) => ({
      id: `item-${idx + 1}`,
      description: `Hydraulic Fittings Model #${idx + 1}`,
      hsnSac: "8481",
      quantity: "2",
      unit: "NOS",
      rate: "250.00",
      discount: "0.00",
      taxableAmount: "500.00",
      gstRatePct: "18",
      taxAmount: "90.00",
      lineTotal: "590.00",
      godownName: null,
    }));

    const vm: VoucherDocumentViewModel = {
      voucherId: "00000000-0000-4000-8000-000000000001",
      voucherType: "sales",
      voucherNumber: "INV-2026-0099",
      date: "2026-04-16",
      status: "posted",
      isCancelled: false,
      documentTitle: "Tax Invoice",
      narration: "Multi-page A4 & thermal verification",
      isInterState: false,
      placeOfSupplyLabel: "Maharashtra (27)",
      company: {
        legalName: "Coridawn Precision Traders Pvt Ltd",
        tradeName: "Coridawn Precision",
        addressLine: "Plot 14, MIDC Industrial Estate, Pune 411026",
        contactLine: "billing@example.com | +91-20-5555-0100",
        gstin: "27SYNTH0000A1Z5",
        stateCode: "27",
        stateLabel: "Maharashtra (27)",
        logoUrl: null,
        upiId: "coridawn@upi",
        bankName: "HDFC Bank",
        bankAccountNumber: "50200012345678",
        bankIfsc: "HDFC0000123",
        signatoryName: "Authorised Signatory",
        signatoryImageUrl: null,
        defaultTerms: "Subject to Pune jurisdiction.",
        defaultNotes: "Thank you for your business.",
      },
      party: {
        accountId: "00000000-0000-4000-8000-000000000002",
        name: "Beacon Enterprises",
        gstin: "27DUMMY0000A1Z5",
        address: "Andheri East, Mumbai 400069",
        email: "ap@example.com",
        phone: "9820012345",
        stateCode: "27",
        stateLabel: "Maharashtra (27)",
      },
      items,
      taxSummaryByHsn: [
        {
          hsnSac: "8481",
          taxableAmount: "17500.00",
          cgstAmount: "1575.00",
          sgstAmount: "1575.00",
          igstAmount: "0.00",
          cessAmount: "0.00",
          totalTax: "3150.00",
        },
      ],
      totals: {
        subtotal: "17500.00",
        discountTotal: "0.00",
        taxableAmount: "17500.00",
        cgstTotal: "1575.00",
        sgstTotal: "1575.00",
        igstTotal: "0.00",
        cessTotal: "0.00",
        totalTax: "3150.00",
        roundOff: "0.00",
        grandTotal: "20650.00",
        settledAmount: "0.00",
        outstandingAmount: "20650.00",
        amountInWords: "Twenty Thousand Six Hundred Fifty Only",
      },
      upiUri: "upi://pay?pa=coridawn@upi&am=20650.00",
      showUpiQr: true,
      showSignatoryImage: false,
      eInvoice: {
        hasIrn: false,
        irn: null,
        ackNo: null,
        ackDate: null,
        qrPayload: null,
      },
      showComputerGeneratedNote: true,
    };

    const a4 = renderVoucherPdfBuffer(vm, { format: "a4" }).toString("utf8");
    expect(a4.startsWith("%PDF-1.4")).toBe(true);
    expect(a4).toContain("MediaBox [0 0 595 842]");
    const countMatch = a4.match(
      /\/Type \/Pages \/Kids \[[^\]]+\] \/Count (\d+)/,
    );
    expect(Number(countMatch?.[1] ?? 0)).toBeGreaterThanOrEqual(2);
    expect(a4).toContain("\\(cont.\\)");
    expect(a4).toContain("Page 2 of");

    const t80 = renderVoucherPdfBuffer(vm, { format: "thermal-80" }).toString(
      "utf8",
    );
    expect(t80.startsWith("%PDF-1.4")).toBe(true);
    expect(t80).toContain("MediaBox [0 0 226 ");

    const t58 = renderVoucherPdfBuffer(vm, { format: "thermal-58" }).toString(
      "utf8",
    );
    expect(t58.startsWith("%PDF-1.4")).toBe(true);
    expect(t58).toContain("MediaBox [0 0 164 ");
  });
});
