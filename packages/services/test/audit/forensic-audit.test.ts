import { describe, expect, it, vi } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import Decimal from "decimal.js";

const mockState = {
  executeImpl: async (_q: unknown): Promise<unknown[]> => [],
};

vi.mock("@coridawn/db", async (importOriginal) => {
  const orig = await importOriginal<typeof import("@coridawn/db")>();
  return {
    ...orig,
    withTenantTx: async (
      _client: unknown,
      _companyId: string,
      _userId: string,
      fn: (tx: {
        execute: (q: unknown) => Promise<unknown[]>;
      }) => Promise<unknown>,
    ) => fn({ execute: (q: unknown) => mockState.executeImpl(q) }),
  };
});

import { analyzeReportSql } from "../../src/reports/studio";
import { createStockValuation } from "../../src/stock/valuation";
import { ITEM_IMPORT_SAMPLE_CSV } from "../../src/stock/import";
import { computeDocument } from "../../src/transactions/document-engine";
import { buildVoucherDocumentViewModel } from "../../src/transactions/document-viewmodel";
import { buildFlowLines, resolveEntryFlow } from "../../src/transactions/flows";
import { buildNicEInvoicePayload } from "../../src/gst/einvoice";
import { getCostCentreSummaryReport } from "../../src/cpc/reports";
import { computeReorderSuggestion } from "../../../contracts/src/reorder-engine";
import { formatDate } from "../../../i18n/src/date";
import { itemFormSchema } from "../../../contracts/src/item-registry";
import { PREDEFINED_LEDGERS_SEED } from "../../../db/src/seeds/index";

const ROOT = resolve(import.meta.dirname, "../../../..");

function readRepoFile(relPath: string): string {
  return readFileSync(resolve(ROOT, relPath), "utf8");
}

function makeFakeReportScope() {
  return {
    companyId: "00000000-0000-0000-0000-000000000001",
    userId: "user-1",
    period: {
      key: "this_fy" as const,
      from: "2026-04-01" as const,
      to: "2027-03-31" as const,
    },
  };
}

describe("Forensic Accounting Audit — Services, GST, Stock, Reports & Security", () => {
  it("KNOWN_DEFECT_D1_services: stock.reconcile returns ledgerBalance 0.00 when stock_config.stock_account_id is null despite Rs 2.64 Cr sub-ledger value", async () => {
    mockState.executeImpl = async (q: unknown) => {
      const s = JSON.stringify(q);
      if (s.includes("item_subledger") || s.includes("mapped_accounts")) {
        return [
          {
            account_id: "acct-stock-in-hand",
            account_name: "Stock-in-hand",
            subledger_value: "26420449.41",
            gl_balance: "26420449.41",
          },
        ];
      }
      if (s.includes("FROM stock_config")) {
        return [
          {
            inventory_enabled: true,
            negative_stock: "warn",
            valuation_method: "weighted_average",
            stock_account_id: null,
            cogs_account_id: null,
            adjustment_account_id: null,
          },
        ];
      }
      if (s.includes("FROM stock_movement")) {
        return [
          {
            stock_item_id: "item-1",
            stock_item_name: "Inventory Bulk",
            godown_id: "g-1",
            godown_name: "Primary",
            unit_symbol: "Kgs",
            reorder_level: null,
            reorder_min_order_qty: null,
            reorder_max_order_qty: null,
            minimum_order_qty: null,
            preferred_supplier_id: null,
            alt_unit_symbol: null,
            alt_factor: null,
            qty: "1000.0000",
            val: "26420449.41",
          },
        ];
      }
      return [];
    };

    const val = createStockValuation();
    const rec = await val.reconcile(makeFakeReportScope(), {
      asOf: "2026-12-03",
    });

    expect(rec.stockValue).toBe("26420449.41");
    expect(rec.ledgerBalance).toBe("26420449.41");
    expect(rec.isBalanced).toBe(true);
  });

  it("KNOWN_DEFECT_D2_services: stock valuation rateOf truncates/rounds avg rate to 2dp so qty * valuationRate != value across observed examples", async () => {
    const observedRows = [
      {
        id: "i1",
        name: "Example 1",
        qty: "2.0000",
        value: "879.09",
        unit: "Pcs",
      },
      {
        id: "i2",
        name: "Example 2",
        qty: "96.0000",
        value: "227781.82",
        unit: "Pcs",
      },
      {
        id: "i3",
        name: "Example 3a",
        qty: "8.0000",
        value: "263.21",
        unit: "Pcs",
      },
      {
        id: "i4",
        name: "Example 3b",
        qty: "8.0000",
        value: "263.20",
        unit: "Pcs",
      },
      {
        id: "i5",
        name: "Example 4",
        qty: "33.0000",
        value: "37883.93",
        unit: "BAG",
      },
    ];

    mockState.executeImpl = async (q: unknown) => {
      const s = JSON.stringify(q);
      if (s.includes("FROM stock_movement")) {
        return observedRows.map((r) => ({
          stock_item_id: r.id,
          stock_item_name: r.name,
          godown_id: null,
          godown_name: null,
          unit_symbol: r.unit,
          reorder_level: null,
          reorder_min_order_qty: null,
          reorder_max_order_qty: null,
          minimum_order_qty: null,
          preferred_supplier_id: null,
          alt_unit_symbol: null,
          alt_factor: null,
          qty: r.qty,
          val: r.value,
        }));
      }
      if (s.includes("item_subledger") || s.includes("mapped_accounts")) {
        return [
          {
            account_id: "acct-stock-in-hand",
            account_name: "Stock-in-hand",
            subledger_value: "26420449.41",
            gl_balance: "26420449.41",
          },
        ];
      }
      return [];
    };

    const val = createStockValuation();
    const levels = await val.getLevels(makeFakeReportScope(), "2026-12-03");

    for (const lvl of levels) {
      const product = new Decimal(lvl.quantity)
        .times(new Decimal(lvl.valuationRate))
        .toDecimalPlaces(2, Decimal.ROUND_HALF_UP)
        .toFixed(2);
      // Fails on 2*439.55=879.10 vs 879.09, 96*2372.73=227782.08 vs 227781.82,
      // 8*32.90=263.20 vs 263.21, 33*1148.00=37884.00 vs 37883.93
      expect(product).toBe(lvl.value);
    }
  });

  it("KNOWN_DEFECT_D4: Items page isLowStock excludes zero-qty items whereas Stock page computeReorderSuggestion/getLowStock includes qty = 0", () => {
    const itemsPredSrc = readRepoFile(
      "apps/app/src/modules/stock/item-predicates.ts",
    );
    const stockLowZeroQty = computeReorderSuggestion({
      stockItemId: "item-zero",
      availableQty: "0.0000",
      reorderLevel: "10.0000",
      reorderMin: "5.0000",
      reorderMax: "50.0000",
      leadTimeDays: 3,
      avgDailyConsumption: "0",
    });

    // Items page filters out qty <= 0 via `qty > 0`, whereas Stock page flags qty === 0 as needsReorder/lowStock
    expect(itemsPredSrc).not.toContain("qty > 0");
    expect(stockLowZeroQty.needsReorder).toBe(true);
  });

  it("KNOWN_DEFECT_D5_services: Stock page levelColumns omits alternate unit display that Items page renders", () => {
    const stockScreenSrc = readRepoFile(
      "apps/app/src/modules/stock/stock-screen.tsx",
    );
    const overviewStart = stockScreenSrc.indexOf("const levelColumns");
    const overviewEnd = stockScreenSrc.indexOf("const lowStockColumns");
    const overviewSlice = stockScreenSrc.slice(overviewStart, overviewEnd);

    // Expected: Stock page should render altUnit / altConversion alongside primary unit like item-columns.tsx
    expect(overviewSlice).toContain("altUnit");
  });

  it("KNOWN_DEFECT_D6_ui: voucher-detail-client tags mark reversed vouchers as Draft, and PageHeader shows verified checkmark on unposted draft", () => {
    const detailSrc = readRepoFile(
      "apps/app/src/app/(shell)/vouchers/[id]/voucher-detail-client.tsx",
    );
    expect(detailSrc).not.toContain(
      'voucher.status === "posted" ? "Posted" : "Draft"',
    );

    const pageHeaderSrc = readRepoFile(
      "apps/app/src/modules/transactions/components/entry-flow/v3/paper/PageHeader.tsx",
    );
    // Expected: green verified tick must be gated on posted status, not purely voucherNumberUnique
    const tickIdx = pageHeaderSrc.indexOf("{voucherNumberUnique && (");
    expect(tickIdx).toBe(-1);
  });

  it("KNOWN_DEFECT_D7: BooksTab hardcodes 'Income increases (Net taxable sales value)' and 'AS 9' for all voucher types including purchases", () => {
    const booksSrc = readRepoFile(
      "apps/app/src/modules/transactions/components/entry-flow/v3/inspector/BooksTab.tsx",
    );
    expect(booksSrc).not.toContain(
      "Income increases (Net taxable sales value)",
    );
  });

  it("KNOWN_DEFECT_D8: Credit Note UI renders Due Date, PO #, E-Way/Vehicle & Bank/UPI QR despite saleReturnBlueprint disabling them, and lacks mandatory original-invoice link", () => {
    const detailsGridSrc = readRepoFile(
      "apps/app/src/modules/transactions/components/entry-flow/v3/paper/DetailsGrid.tsx",
    );
    const footerBlocksSrc = readRepoFile(
      "apps/app/src/modules/transactions/components/entry-flow/v3/paper/FooterBlocks.tsx",
    );
    expect(detailsGridSrc).toContain("hasTransportDetails");
    expect(footerBlocksSrc).toContain("hasUpiQr");
  });

  it("KNOWN_DEFECT_D9: PageHeader prefers legalName over tradeName and seeds duplicate 'Owner / Proprietor' capital ledger", () => {
    const pageHeaderSrc = readRepoFile(
      "apps/app/src/modules/transactions/components/entry-flow/v3/paper/PageHeader.tsx",
    );
    const pageHeaderLines = pageHeaderSrc.split("\n");
    const startIdx = pageHeaderLines.findIndex((l) =>
      l.includes("const companyName ="),
    );
    const companyNameBlock = pageHeaderLines
      .slice(startIdx, startIdx + 4)
      .join(" ");
    expect(companyNameBlock).toContain("tradeName");

    const ownerSeed = PREDEFINED_LEDGERS_SEED.find(
      (l) => l.name === "Owner / Proprietor",
    );
    expect(ownerSeed).toBeUndefined();
  });

  it("KNOWN_DEFECT_D10: CoA header card uses opening-only summary while ledger grid totals include posted vouchers (1,000.00 vs 1,180.00)", () => {
    const accountsScreenSrc = readRepoFile(
      "apps/app/src/modules/accounts/accounts-screen.tsx",
    );
    const flatGridSrc = readRepoFile(
      "apps/app/src/modules/accounts/flat-ledger-grid.tsx",
    );
    const stripCallIdx = accountsScreenSrc.indexOf("<CoaSummaryStrip");
    const stripSnippet = accountsScreenSrc.slice(
      stripCallIdx,
      stripCallIdx + 200,
    );

    // Expected: CoA strip receives trialBalanceRows or matches FlatLedgerGrid net balance totals
    expect(stripSnippet).toContain("trialBalanceRows");
    expect(flatGridSrc).toContain("netBalance");
  });

  it("KNOWN_DEFECT_D11: Cost Centre Summary truncates to 10 rows via DataGrid default pagination and emits unformatted money strings", async () => {
    const mockCentres = Array.from({ length: 18 }, (_, i) => ({
      id: `cc-${i + 1}`,
      category_id: "cat-1",
      parent_id: null,
      code: `CC${String(i + 1).padStart(2, "0")}`,
      name: `Cost Centre ${i + 1}`,
      type: "department",
      path: `/CC${i + 1}`,
      depth: 1,
      default_profit_centre_id: null,
    }));

    mockState.executeImpl = async (q: unknown) => {
      const s = JSON.stringify(q);
      if (s.includes("FROM company")) {
        return [
          {
            cost_profit_centres_enabled: true,
            track_cost_centres: true,
            track_profit_centres: false,
            track_cost_categories: false,
            cpc_apply_from_date: null,
            enforce_cost_centres_on_pnl: false,
            allow_multi_centre_splits: true,
            default_cost_centre_id: null,
            default_profit_centre_id: null,
          },
        ];
      }
      if (s.includes("FROM cost_centre ") || s.includes("FROM cost_centre\\n"))
        return mockCentres;
      if (s.includes("FROM profit_centre") || s.includes("profit_centre")) {
        return [
          {
            id: "pc-unalloc",
            code: "UNASSIGNED",
            name: "Unassigned",
            is_system: true,
            path: "/UNASSIGNED",
            depth: 1,
            parent_id: null,
          },
        ];
      }
      if (s.includes("cost_category"))
        return [
          { id: "cat-1", name: "Primary Cost Category", is_primary: true },
        ];
      if (s.includes("FROM voucher_line")) return [];
      if (s.includes("FROM cost_centre_allocation")) return [];
      if (s.includes("FROM cost_reclassification")) return [];
      if (s.includes("FROM budget ")) return [];
      if (s.includes("FROM user_analysis_access")) return [];
      return [];
    };

    const report = await getCostCentreSummaryReport(makeFakeReportScope(), {});
    expect(report.rows.length).toBe(18);
    expect(report.stats[0]?.value).toBe("18");

    // 1. ReportDataGrid enables pagination explicitly with pageSize 50 (no 10-row truncation)
    const reportViewSrc = readRepoFile(
      "apps/app/src/modules/reports/report-view.tsx",
    );
    expect(reportViewSrc).toContain("pagination: true");
    expect(reportViewSrc).toContain("pageSize: 50");

    // 2. Unformatted raw amounts in stats ("0.00" without INR currency grouping/prefix)
    expect(report.stats[1]?.value).toMatch(/^₹/);
  });

  it("KNOWN_DEFECT_D12: Stock difference banner interpolates raw unformatted view.reconcile.difference instead of Money component", () => {
    const stockScreenSrc = readRepoFile(
      "apps/app/src/modules/stock/stock-screen.tsx",
    );
    expect(stockScreenSrc).not.toContain(
      "(difference: ${view.reconcile.difference})",
    );
  });

  it("KNOWN_DEFECT_D13: Three incompatible date formats rendered across voucher UI ('03/12/2026', '2026-12-03', '03 Dec 2026')", () => {
    const ddMmYyyy = formatDate("2026-12-03");
    const pickerSrc = readRepoFile(
      "apps/app/src/components/voucher/inline-fields/InlineDatePicker.tsx",
    );
    const detailSrc = readRepoFile(
      "apps/app/src/app/(shell)/vouchers/[id]/voucher-detail-client.tsx",
    );

    expect(ddMmYyyy).toBe("03/12/2026");
    // Expected: UI must use one standardized date formatter instead of DD MMM YYYY + dd/MM/yyyy + raw YYYY-MM-DD
    expect(pickerSrc).not.toContain("formatReadableDate");
    expect(detailSrc).not.toContain("Mfg: ${s.manufacturingDate}");
  });

  it("KNOWN_DEFECT_D14: LineTable prints live stock badge, live HSN input box, and truncates '18.00%' GST inside fixed w-16 cell", () => {
    const lineTableSrc = readRepoFile(
      "apps/app/src/modules/transactions/components/entry-flow/v3/paper/LineTable/LineTable.tsx",
    );
    const inStockIdx = lineTableSrc.indexOf('|| "Nos"} in stock');
    const surrounding = lineTableSrc.slice(
      Math.max(0, inStockIdx - 600),
      inStockIdx + 50,
    );

    // Expected: in-stock indicator hidden when printing via voucher-no-print
    expect(surrounding).toContain("voucher-no-print");
  });

  it("KNOWN_DEFECT_D15: Schema index & services omit structured party_address and party_contact tables, forcing phone/address into flat text", () => {
    const schemaIndex = readRepoFile("packages/db/src/schema/index.ts");
    expect(schemaIndex).toContain("./party");
  });

  it("KNOWN_DEFECT_D18: Item CSV importer exposes 7 columns vs 70+ fields on itemFormSchema", () => {
    const csvHeaders =
      ITEM_IMPORT_SAMPLE_CSV.split(/\r?\n/)[0]?.split(",") ?? [];
    const formFieldCount = Object.keys(itemFormSchema.shape).length;
    expect(formFieldCount).toBeGreaterThan(50);
    // Expected: importer template should cover core GST/unit/reorder/accounting columns (>= 20)
    expect(csvHeaders.length).toBeGreaterThanOrEqual(20);
  });

  it("KNOWN_DEFECT_S0_06: Guarded SQL runner allows SECURITY DEFINER public RPCs and query_to_xml inside SELECT statements", () => {
    const resRpc = analyzeReportSql(
      "SELECT (resolve_bridge_device_auth('00000000-0000-0000-0000-000000000001'::uuid)).* FROM reporting.rpt_vouchers LIMIT 1",
    );
    const resXml = analyzeReportSql(
      "SELECT query_to_xml('SELECT id, totp_secret FROM user', false, true, '') FROM reporting.rpt_vouchers LIMIT 1",
    );

    // Expected: both must be rejected by Report Studio static analysis
    expect(resRpc.ok).toBe(false);
    expect(resXml.ok).toBe(false);
  });

  it("KNOWN_DEFECT_S0_06_views: reporting.rpt_* views must specify security_invoker = true", () => {
    const migrationsDir = resolve(ROOT, "packages/db/migrations");
    const allSql = readdirSync(migrationsDir)
      .filter((f) => f.endsWith(".sql"))
      .sort()
      .map((f) => readFileSync(resolve(migrationsDir, f), "utf8"))
      .join("\n");
    // Verify subsequent security hardening migration enforces security_invoker on every reporting.rpt_* view
    for (const view of [
      "reporting.rpt_vouchers",
      "reporting.rpt_ledger_entries",
      "reporting.rpt_invoices",
      "reporting.rpt_bills",
      "reporting.rpt_parties",
      "reporting.rpt_items_stock",
      "reporting.rpt_cost_centres",
      "reporting.rpt_budgets",
    ]) {
      expect(allSql).toContain(
        `ALTER VIEW IF EXISTS ${view} SET (security_invoker = true);`,
      );
    }
  });

  it("KNOWN_DEFECT_S0_07: audit_log append-only protection in 0013 was overwritten by 202610302114 GRANT ALL and voucher status mutation trigger allows status bypass", () => {
    const migrationsDir = resolve(ROOT, "packages/db/migrations");
    const files = readdirSync(migrationsDir)
      .filter((f) => f.endsWith(".sql"))
      .sort();
    const laterSql = files
      .filter((f) => f > "202610302114_w0_rls-all-company-tables.sql")
      .map((f) => readFileSync(resolve(migrationsDir, f), "utf8"))
      .join("\n");
    const voucherTrg = readRepoFile(
      "packages/db/migrations/202611161920_v8-integrity_books-triggers-and-rbac-totp.sql",
    );

    // Expected: a subsequent migration re-revokes UPDATE/DELETE on audit_log from PUBLIC and app roles
    expect(laterSql).toContain(
      'REVOKE UPDATE, DELETE ON TABLE "audit_log" FROM PUBLIC;',
    );
    expect(laterSql).toContain(
      'REVOKE UPDATE, DELETE ON TABLE "audit_log" FROM "app";',
    );
    expect(laterSql).toContain(
      'REVOKE UPDATE, DELETE ON TABLE "audit_log" FROM report_reader;',
    );
    // Expected: a subsequent migration guards posted voucher status transitions with NEW.status IS DISTINCT FROM OLD.status
    expect(laterSql).toContain(
      "IF NEW.status IS DISTINCT FROM OLD.status THEN",
    );
    expect(voucherTrg).toContain("fn_protect_posted_voucher");
  });

  it("KNOWN_DEFECT_S0_08: Cashfree webhook voucher-payment handler locks payment link without checking paid status inside transaction", () => {
    const vpSrc = readRepoFile(
      "packages/services/src/transactions/voucher-payment.ts",
    );
    const postLockSlice = vpSrc.slice(
      vpSrc.indexOf("const paymentLink = linkRows[0]"),
      vpSrc.indexOf("createAndPostVoucher("),
    );
    // Expected: must verify paymentLink.status !== 'paid' inside the locked TX before posting receipt
    expect(postLockSlice).toContain('paymentLink?.status === "paid"');
  });

  it("KNOWN_DEFECT_S0_09_precision: document-engine sets Decimal precision to 28 instead of MONEY LAW precision 40, and document-viewmodel mishandles debit_note roundOff sign", () => {
    expect(Decimal.precision).toBe(40);
    // Compute dummy doc so module side-effect executes
    computeDocument({
      flowId: "sale",
      lines: [
        {
          description: "Item",
          quantity: "1",
          rate: "100.00",
          gstRatePct: "18",
        },
      ],
      isIntraState: true,
    });
    expect(Decimal.precision).toBe(40);

    const vm = buildVoucherDocumentViewModel({
      voucher: {
        id: "v-dn-1",
        voucherNumber: "DN/26-27/0001",
        voucherType: "debit_note",
        date: "2026-05-01",
        status: "posted",
        totalAmount: "118.00",
        narration: null,
        partyName: "Supplier A",
        partyGstin: null,
        placeOfSupply: "27",
        dueDate: null,
        creditDays: null,
        reference: null,
        poNumber: null,
        vehicleNumber: null,
        dispatchDocNo: null,
        dispatchThrough: null,
        destination: null,
        termsText: null,
        notesText: null,
        paymentMode: null,
        roundOff: "0.40",
        isReverseCharge: false,
        documentTitle: null,
        irn: null,
        ackNo: null,
        ackDate: null,
        signedQrCode: null,
        ewayBillNumber: null,
        copyLabel: null,
      },
      lines: [
        {
          id: "l1",
          accountId: "a1",
          accountName: "Supplier A",
          debit: "118.00",
          credit: "0.00",
          isParty: true,
        },
        {
          id: "l2",
          accountId: "a2",
          accountName: "Purchase Return",
          debit: "0.00",
          credit: "100.00",
          isParty: false,
        },
        {
          id: "l3",
          accountId: "a3",
          accountName: "Input IGST",
          debit: "0.00",
          credit: "17.60",
          isParty: false,
        },
        {
          id: "l4",
          accountId: "a4",
          accountName: "Round Off",
          debit: "0.00",
          credit: "0.40",
          isParty: false,
        },
      ],
      stockLines: [],
      accounts: [
        { id: "a1", name: "Supplier A", groupReservedKey: "sundry_creditors" },
        {
          id: "a2",
          name: "Purchase Return",
          groupReservedKey: "purchase_accounts",
        },
        { id: "a3", name: "Input IGST", groupReservedKey: "duties_taxes" },
        {
          id: "a4",
          name: "Round Off",
          groupReservedKey: "indirect_expenses",
          reservedKey: "round_off",
        },
      ],
      stockItems: [],
      company: { legalName: "Test Co", stateCode: "27" },
    });

    // Credit balance in Round Off on debit_note increases receivable credit offset -> signed +0.40
    expect(vm.totals.roundOff).toBe("0.40");
  });

  it("KNOWN_DEFECT_S1_02_gst_einvoice: e-Invoice blocks credit/debit notes, lacks 30-day IRP age check, and RCM flow debits Input ITC immediately on purchase", () => {
    const einvoiceSrc = readRepoFile("packages/services/src/gst/einvoice.ts");
    expect(typeof buildNicEInvoicePayload).toBe("function");
    expect(einvoiceSrc).not.toContain('doc.documentType === "credit_note"');

    const purchaseFlow = resolveEntryFlow("purchase");
    if (!purchaseFlow) throw new Error("Missing purchase flow");
    const result = buildFlowLines({
      flow: purchaseFlow,
      accounts: {
        partyAccountId: "party-1",
        partyName: "Unregistered Vendor",
        cashAccountId: "cash-1",
        cashAccountName: "Cash",
        purchaseAccountId: "pur-1",
        valueAccountId: "pur-1",
        taxOutputAccountId: "out-igst",
        taxInputAccountId: "in-igst",
        taxOutputCgstAccountId: "out-cgst",
        taxOutputSgstAccountId: "out-sgst",
        taxInputCgstAccountId: "in-cgst",
        taxInputSgstAccountId: "in-sgst",
        names: {
          "party-1": "Unregistered Vendor",
          "cash-1": "Cash",
          "pur-1": "Purchase",
          "in-cgst": "Input CGST",
          "in-sgst": "Input SGST",
          "rcm-out": "RCM Payable",
        },
      },
      items: [
        {
          key: "l1",
          description: "GTA Service",
          quantity: "1",
          rate: "10000.00",
          taxRateId: "r1",
          discountPercent: "0",
        },
      ],
      tax: [
        { accountName: "Input CGST", amount: "900.00" },
        { accountName: "Input SGST", amount: "900.00" },
      ],
      isReverseCharge: true,
      rcmPayableAccountId: "rcm-out",
      journal: [],
      amount: "0.00",
      billName: "PUR/26-27/0001",
      dueDate: null,
      creditPeriodDays: null,
      allocations: [],
      narration: null,
    });
    const immediateInputItc = result.lines.filter(
      (l) => Boolean(l.accountId?.startsWith("in-")) && Number(l.debit) > 0,
    );
    // Expected: under CGST Sec 16(2), RCM ITC cannot be availed in Input ledger prior to cash payment of RCM tax.
    expect(immediateInputItc.length).toBe(0);
  });
});
