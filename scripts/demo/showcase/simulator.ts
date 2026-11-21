import Decimal from "decimal.js";
import { sql } from "drizzle-orm";
import type {
  IsoDate,
  ReportScope,
} from "../../../packages/contracts/src/index";
import { type createSql, withTenantTx } from "../../../packages/db/src/index";
import {
  createAndPostVoucher,
  postVoucher,
} from "../../../packages/kernel/src/index";
import { closeFiscalYearAndCarryForward } from "../../../packages/services/src/accounts/index";
import { createBankService } from "../../../packages/services/src/bank/index";
import {
  clearDemoCommunications,
  listDemoCommunications,
  sendInvoiceEmail,
  sendWhatsAppMessage,
} from "../../../packages/services/src/communication/index";
import {
  createEInvoiceService,
  createEwayService,
  mockEInvoiceProvider,
  mockEwayProvider,
  reconcileGstr2bJson,
} from "../../../packages/services/src/gst/index";
import {
  createGrn,
  createPurchaseOrder,
} from "../../../packages/services/src/procurement/index";
import {
  actOnPoApproval,
  submitPoForApproval,
} from "../../../packages/services/src/procurement/release-strategy";
import {
  cogsContraInTx,
  postStockCount,
  recordStockMovementInTx,
  transferStock,
} from "../../../packages/services/src/stock/postings";
import {
  flowById,
  type FlowSubmission,
} from "../../../packages/services/src/transactions/flows";
import { createTransactionService } from "../../../packages/services/src/transactions/index";
import { withBusinessDate } from "../framework/clock";
import { createPrng } from "../framework/prng";
import { SHOWCASE_ITEMS, type GodownKey } from "./catalog-data";
import type { ShowcaseFoundationState } from "./foundation";

type Sql = ReturnType<typeof createSql>;

export interface ShowcaseSimulationResult {
  totalVouchersPosted: number;
  priorFyVoucherCount: number;
  currentFyVoucherCount: number;
  voucherTypesPresent: string[];
  fyCloseVoucherNumber: string;
  amendedOriginalVoucherId: string;
  amendedReplacementVoucherId: string;
  rentJournalVoucherIds: string[];
  eInvoiceGeneratedCount: number;
  eInvoiceCancelledCount: number;
  eWayGeneratedCount: number;
  bankMatchedCount: number;
  bankUnmatchedCount: number;
  gstr2bRunId: string;
  communicationCount: number;
}

interface MonthSlice {
  year: number;
  month: number; // 1..12
  ym: string;
  startDate: IsoDate;
  endDate: IsoDate;
  isPriorFy: boolean;
  monthIndex: number; // 0-based
}

function buildMonthSlices(
  priorStart: IsoDate,
  priorEnd: IsoDate,
  currentStart: IsoDate,
  asOf: IsoDate,
): MonthSlice[] {
  const out: MonthSlice[] = [];
  const parseYm = (d: IsoDate) => ({
    y: Number(d.slice(0, 4)),
    m: Number(d.slice(5, 7)),
  });
  const pushSpan = (start: IsoDate, end: IsoDate, isPriorFy: boolean) => {
    const s = parseYm(start);
    const e = parseYm(end);
    let y = s.y;
    let m = s.m;
    while (y < e.y || (y === e.y && m <= e.m)) {
      const mm = String(m).padStart(2, "0");
      const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
      const rawEnd = `${y}-${mm}-${String(lastDay).padStart(2, "0")}`;
      const clampedEnd = rawEnd > end ? end : rawEnd;
      const mStart = `${y}-${mm}-01` as IsoDate;
      if (mStart <= clampedEnd) {
        out.push({
          year: y,
          month: m,
          ym: `${y}-${mm}`,
          startDate: mStart,
          endDate: clampedEnd as IsoDate,
          isPriorFy,
          monthIndex: out.length,
        });
      }
      m += 1;
      if (m > 12) {
        m = 1;
        y += 1;
      }
    }
  };
  pushSpan(priorStart, priorEnd, true);
  pushSpan(currentStart, asOf, false);
  return out;
}

function clampDate(ym: string, day: number, maxDate: IsoDate): IsoDate {
  const y = Number(ym.slice(0, 4));
  const m = Number(ym.slice(5, 7));
  const maxDayInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const dd = Math.min(Math.max(1, day), maxDayInMonth);
  const candidate = `${ym}-${String(dd).padStart(2, "0")}` as IsoDate;
  return candidate > maxDate ? maxDate : candidate;
}

function addDays(iso: IsoDate, days: number): IsoDate {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10) as IsoDate;
}

export async function seedShowcaseTransactions(
  sqlClient: Sql,
  foundation: ShowcaseFoundationState,
  seed = 20250401,
): Promise<ShowcaseSimulationResult> {
  const prng = createPrng(seed, "showcase-sim");
  const txService = createTransactionService();
  const bankService = createBankService();
  const eInvoiceService = createEInvoiceService(mockEInvoiceProvider);
  const ewayService = createEwayService(mockEwayProvider);

  clearDemoCommunications();

  const companyId = foundation.companyId;
  const ownerId = foundation.personasByKey.owner!.userId;
  const accountantId = foundation.personasByKey.senior_acc!.userId;
  const storeKeeperId = foundation.personasByKey.store_keeper!.userId;
  const purchaseL1Id = foundation.personasByKey.purchase_l1!.userId;
  const salesExecId = foundation.personasByKey.sales_exec!.userId;

  const ownerScope: ReportScope = {
    companyId,
    userId: ownerId,
    period: {
      key: "custom",
      from: foundation.fyWindow.priorFy.startDate,
      to: foundation.fyWindow.asOf,
    },
  };
  const accScope: ReportScope = { ...ownerScope, userId: accountantId };
  const storeScope: ReportScope = { ...ownerScope, userId: storeKeeperId };
  const salesScope: ReportScope = { ...ownerScope, userId: salesExecId };

  // Load active non-RCM tax rate IDs by numeric percentage
  const taxRateByPct = new Map<string, string>();
  await withTenantTx(sqlClient, companyId, ownerId, async (tx) => {
    const tRows = await tx.execute<{ id: string; rate: string }>(sql`
      SELECT id::text, rate::text
      FROM tax_rate
      WHERE company_id = ${companyId}::uuid
        AND is_active = true
        AND is_reverse_charge = false
    `);
    for (const r of tRows) {
      taxRateByPct.set(Number(r.rate).toFixed(2), r.id);
    }
  });

  // In-memory running stock & cash guardrails
  const stockQty = new Map<string, Decimal>();
  const keyOf = (sku: string, gdKey: GodownKey) => `${sku}::${gdKey}`;
  for (const item of SHOWCASE_ITEMS) {
    for (const op of item.godownOpening ?? []) {
      const k = keyOf(item.sku, op.godownKey);
      stockQty.set(k, (stockQty.get(k) ?? new Decimal(0)).plus(op.qty));
    }
  }
  // Account for RM-01 calibrated opening
  await withTenantTx(sqlClient, companyId, ownerId, async (tx) => {
    const rm01 = foundation.itemsBySku["RM-01"]!;
    const rows = await tx.execute<{ qty: string }>(sql`
      SELECT COALESCE(SUM(quantity), 0)::text AS qty
      FROM stock_opening
      WHERE company_id = ${companyId}::uuid
        AND stock_item_id = ${rm01.id}::uuid
    `);
    stockQty.set(
      keyOf("RM-01", "MANESAR_RM"),
      new Decimal(rows[0]?.qty ?? "0"),
    );
  });

  const avail = (sku: string, gdKey: GodownKey) =>
    stockQty.get(keyOf(sku, gdKey)) ?? new Decimal(0);
  const addStock = (sku: string, gdKey: GodownKey, qty: string | number) => {
    const k = keyOf(sku, gdKey);
    stockQty.set(k, avail(sku, gdKey).plus(qty));
  };
  const subStock = (sku: string, gdKey: GodownKey, qty: string | number) => {
    const k = keyOf(sku, gdKey);
    stockQty.set(k, Decimal.max(0, avail(sku, gdKey).minus(qty)));
  };

  let hdfcBalance = new Decimal("1260000.00");
  let pgBalance = new Decimal("85000.00");
  let cashBalance = new Decimal("95000.00");

  const hdfcLedgerId =
    foundation.ledgersByName["Demo Bank - Current A/c 0041"]!;
  const pgLedgerId = foundation.ledgersByName["DemoPay Gateway Clearing"]!;
  const cashLedgerId = foundation.ledgersByName["Cash"]!;
  const pettyCashLedgerId = foundation.ledgersByName["Petty Cash"]!;
  const odLedgerId = foundation.ledgersByName["Demo Bank Cash Credit / OD"]!;

  const domSalesId = foundation.ledgersByName["Domestic Sales - Goods"]!;
  const igstSalesId = foundation.ledgersByName["Inter-State Sales - Goods"]!;
  const retSalesId = foundation.ledgersByName["Retail Counter Sales"]!;
  const svcIncomeId =
    foundation.ledgersByName["Service Income - Engraving & Wrapping"]!;
  const rmPurId = foundation.ledgersByName["Raw Material Purchases"]!;
  const trdPurId = foundation.ledgersByName["Trading Goods Purchases"]!;

  const godownId = (k: GodownKey) => foundation.godownsByKey[k].id;
  const godownName = (k: GodownKey) => foundation.godownsByKey[k].name;

  const slices = buildMonthSlices(
    foundation.fyWindow.priorFy.startDate,
    foundation.fyWindow.priorFy.endDate,
    foundation.fyWindow.currentFy.startDate,
    foundation.fyWindow.asOf,
  );

  // Track posted invoices & bills for settlements, e-Invoice, GSTR-2B, and bank matching
  const openSalesInvoices: Array<{
    voucherId: string;
    voucherNumber: string;
    partyId: string;
    partyName: string;
    date: IsoDate;
    total: Decimal;
    settled: Decimal;
    isCurrentFy: boolean;
    isB2b: boolean;
    submission: FlowSubmission;
  }> = [];

  const openPurchaseBills: Array<{
    voucherId: string;
    voucherNumber: string;
    reference: string;
    partyId: string;
    partyName: string;
    gstin: string | null;
    date: IsoDate;
    taxable: Decimal;
    total: Decimal;
    settled: Decimal;
    isCurrentFy: boolean;
  }> = [];

  const rentJournalVoucherIds: string[] = [];
  let fyCloseVoucherNumber = "";
  let fyClosedDone = false;
  let eInvoiceGeneratedCount = 0;
  let eInvoiceCancelledCount = 0;
  let eWayGeneratedCount = 0;
  let amendedOriginalVoucherId = "";
  let amendedReplacementVoucherId = "";

  // Settle opening bills in Month 1..2
  const openingDebtorKeys = ["C01", "C02", "C03", "C06", "C12"];
  const openingCreditorKeys = ["S01", "S02", "S04", "S05", "S11"];

  const rmSkus = SHOWCASE_ITEMS.filter(
    (i) => i.groupKey === "RAW_MATERIALS" && i.sku !== "RM-01",
  ).map((i) => i.sku);
  const pkgSkus = SHOWCASE_ITEMS.filter((i) => i.groupKey === "PACKAGING").map(
    (i) => i.sku,
  );
  const fgB2bSkus = SHOWCASE_ITEMS.filter((i) =>
    [
      "WOODEN_DECOR",
      "BRASS_PUJA",
      "CORPORATE_GIFTS",
      "FESTIVE_HAMPERS",
    ].includes(i.groupKey),
  ).map((i) => i.sku);
  const fgRetailSkus = SHOWCASE_ITEMS.filter(
    (i) =>
      ["CERAMIC_SERVEWARE", "WEDDING_RETURN", "TRADING_GOODS"].includes(
        i.groupKey,
      ) &&
      !i.lowStockShowcase &&
      !i.outOfStockTarget &&
      !i.isSerialWise &&
      !i.isBatchWise,
  ).map((i) => i.sku);
  const svcSkus = SHOWCASE_ITEMS.filter((i) => i.itemType === "service").map(
    (i) => i.sku,
  );

  const b2bCustomerKeys = [
    "C01",
    "C02",
    "C03",
    "C04",
    "C05",
    "C06",
    "C07",
    "C08",
    "C09",
    "C10",
    "C11",
    "C12",
    "C13",
    "C14",
    "C15",
  ];
  const rmSupplierKeys = [
    "S01",
    "S02",
    "S03",
    "S04",
    "S05",
    "S06",
    "S07",
    "S08",
  ];

  let seqCounter = 1;
  const nextRef = (tag: string) =>
    `${tag}-${String(seqCounter++).padStart(4, "0")}`;

  // Helper: post a FlowSubmission inside business clock
  async function runFlow(
    scope: ReportScope,
    date: IsoDate,
    submission: FlowSubmission,
  ) {
    return withBusinessDate(date, () => txService.postFlow(scope, submission));
  }

  for (const slice of slices) {
    // 1. Monthly RM & Packaging Replenishment Purchases (2-3 per month into MANESAR_RM)
    for (let pIdx = 0; pIdx < 2; pIdx += 1) {
      const pDate = clampDate(slice.ym, 3 + pIdx * 10, slice.endDate);
      const supKey = prng.pick(rmSupplierKeys);
      const sup = foundation.partiesByKey[supKey]!;
      const sku1 = pIdx === 0 ? "RM-01" : prng.pick(rmSkus);
      const sku2 = prng.pick(pkgSkus);
      const item1 = foundation.itemsBySku[sku1]!;
      const item2 = foundation.itemsBySku[sku2]!;
      const qty1 = sku1 === "RM-01" ? 90 : prng.nextInt(25, 55);
      const qty2 = prng.nextInt(40, 100);
      const ref = `SUP-${slice.ym.replace("-", "")}-${pIdx + 1}`;
      const sub: FlowSubmission = {
        flow: flowById("purchase"),
        partyAccountId: sup.id,
        cashAccountId: hdfcLedgerId,
        toAccountId: "",
        date: pDate,
        narration: `Raw material & packaging procurement (${slice.ym})`,
        reference: ref,
        dueDate: addDays(pDate, 30),
        creditPeriodDays: 30,
        items: [
          {
            key: "l1",
            accountId: rmPurId,
            description: item1.name,
            quantity: String(qty1),
            rate: item1.buyingPrice,
            discount: "0.00",
            stockItemId: item1.id,
            taxRateId: taxRateByPct.get(item1.gstRate) ?? null,
            costCentreAllocations: [
              {
                costCentreId: foundation.costCentresByCode["CC-PROD-WOOD"]!,
                shareBasis: "percent",
                percent: "100.00",
              },
            ],
            profitCentreId: foundation.profitCentresByCode["PC-B2B-CORP"]!,
            profitCentreSource: "default",
          },
          {
            key: "l2",
            accountId: rmPurId,
            description: item2.name,
            quantity: String(qty2),
            rate: item2.buyingPrice,
            discount: "0.00",
            stockItemId: item2.id,
            taxRateId: taxRateByPct.get(item2.gstRate) ?? null,
            costCentreAllocations: [
              {
                costCentreId: foundation.costCentresByCode["CC-PROD-PACK"]!,
                shareBasis: "percent",
                percent: "100.00",
              },
            ],
            profitCentreId: foundation.profitCentresByCode["PC-D2C-ONLINE"]!,
            profitCentreSource: "default",
          },
        ],
        charges:
          pIdx === 0
            ? [
                {
                  chargeMasterId:
                    foundation.chargesByName["Inbound Transit Freight"]!,
                  label: "Inbound Transit Freight",
                  accountId:
                    foundation.ledgersByName["Inbound Freight & Cartage"]!,
                  amount: "2400.00",
                  gstHandling: "sac_rate",
                  sacCode: "996511",
                  gstRate: "5.00",
                  affectsLandedCost: true,
                  landedCostBasis: "value",
                  costCentreId: foundation.costCentresByCode["CC-LOG-IN"]!,
                },
              ]
            : undefined,
        journal: [],
        amount: "0.00",
        allocations: [],
        stock: [
          {
            stockItemId: item1.id,
            stockItemName: item1.name,
            godownId: godownId("MANESAR_RM"),
            godownName: godownName("MANESAR_RM"),
            quantity: String(qty1),
            unitSymbol: null,
            rate: item1.buyingPrice,
            amount: new Decimal(qty1).times(item1.buyingPrice).toFixed(2),
            direction: "in",
          },
          {
            stockItemId: item2.id,
            stockItemName: item2.name,
            godownId: godownId("MANESAR_RM"),
            godownName: godownName("MANESAR_RM"),
            quantity: String(qty2),
            unitSymbol: null,
            rate: item2.buyingPrice,
            amount: new Decimal(qty2).times(item2.buyingPrice).toFixed(2),
            direction: "in",
          },
        ],
      };
      const posted = await runFlow(ownerScope, pDate, sub);
      addStock(sku1, "MANESAR_RM", qty1);
      addStock(sku2, "MANESAR_RM", qty2);

      const taxable = new Decimal(qty1)
        .times(item1.buyingPrice)
        .plus(new Decimal(qty2).times(item2.buyingPrice))
        .plus(pIdx === 0 ? "2400.00" : "0.00");
      openPurchaseBills.push({
        voucherId: posted.voucherId,
        voucherNumber: posted.voucherNumber,
        reference: ref,
        partyId: sup.id,
        partyName: sup.name,
        gstin: null,
        date: pDate,
        taxable,
        total: new Decimal(posted.total),
        settled: new Decimal(0),
        isCurrentFy: !slice.isPriorFy,
      });
    }

    // 2. Monthly BOM Manufacturing Run (stock_journal voucher + RM out / FG in)
    const mfgDate = clampDate(slice.ym, 7, slice.endDate);
    if (
      avail("RM-01", "MANESAR_RM").gte(20) &&
      avail("RM-06", "MANESAR_RM").gte(5) &&
      avail("PK-01", "MANESAR_RM").gte(15)
    ) {
      await withBusinessDate(mfgDate, async () => {
        await withTenantTx(sqlClient, companyId, storeKeeperId, async (tx) => {
          const rm1 = foundation.itemsBySku["RM-01"]!;
          const rm6 = foundation.itemsBySku["RM-06"]!;
          const pk1 = foundation.itemsBySku["PK-01"]!;
          const fg = foundation.itemsBySku["WD-01"]!;
          const batchQty = 12;
          const rm1Qty = "14.4000";
          const rm6Qty = "3.0000";
          const pk1Qty = "12.0000";
          const rmCost = new Decimal(rm1Qty)
            .times(rm1.buyingPrice)
            .plus(new Decimal(rm6Qty).times(rm6.buyingPrice))
            .plus(new Decimal(pk1Qty).times(pk1.buyingPrice))
            .toFixed(2);
          const cogsId = await cogsContraInTx(tx, storeScope);
          const stockLedgerId = foundation.ledgersByName["Stock-in-hand"]!;

          const stkVoucher = await createAndPostVoucher(tx, {
            companyId,
            userId: storeKeeperId,
            voucherType: "stock_journal",
            date: mfgDate,
            narration: `BOM Production: ${batchQty}x ${fg.name}`,
            lines: [
              {
                accountId: stockLedgerId,
                debit: rmCost,
                credit: "0.00",
                narration: `Produced ${fg.name}`,
              },
              {
                accountId: stockLedgerId,
                debit: "0.00",
                credit: rmCost,
                narration: `Consumed RM for ${fg.name}`,
              },
            ],
          });

          await recordStockMovementInTx(tx, storeScope, {
            companyId,
            stockItemId: rm1.id,
            godownId: godownId("MANESAR_RM"),
            voucherId: stkVoucher.id,
            voucherLineId: null,
            direction: "out",
            quantity: rm1Qty,
            rate: rm1.buyingPrice,
            amount: new Decimal(rm1Qty).times(rm1.buyingPrice).toFixed(2),
            date: mfgDate,
            idempotencyKey: `bom:${stkVoucher.id}:rm1`,
          });
          await recordStockMovementInTx(tx, storeScope, {
            companyId,
            stockItemId: rm6.id,
            godownId: godownId("MANESAR_RM"),
            voucherId: stkVoucher.id,
            voucherLineId: null,
            direction: "out",
            quantity: rm6Qty,
            rate: rm6.buyingPrice,
            amount: new Decimal(rm6Qty).times(rm6.buyingPrice).toFixed(2),
            date: mfgDate,
            idempotencyKey: `bom:${stkVoucher.id}:rm6`,
          });
          await recordStockMovementInTx(tx, storeScope, {
            companyId,
            stockItemId: pk1.id,
            godownId: godownId("MANESAR_RM"),
            voucherId: stkVoucher.id,
            voucherLineId: null,
            direction: "out",
            quantity: pk1Qty,
            rate: pk1.buyingPrice,
            amount: new Decimal(pk1Qty).times(pk1.buyingPrice).toFixed(2),
            date: mfgDate,
            idempotencyKey: `bom:${stkVoucher.id}:pk1`,
          });
          // FG inward against COGS so net COGS & Stock-in-hand remain exact!
          // Re-compute exact sum from movements recorded above via actual weighted rates
          const outSumRows = await tx.execute<{ total_val: string }>(sql`
            SELECT COALESCE(SUM(value), 0)::text AS total_val
            FROM stock_movement
            WHERE company_id = ${companyId}::uuid
              AND voucher_id = ${stkVoucher.id}::uuid
              AND direction = 'out'
          `);
          const exactMfgVal = new Decimal(
            outSumRows[0]?.total_val ?? rmCost,
          ).toFixed(2);
          const fgRate = new Decimal(exactMfgVal).div(batchQty).toFixed(2);
          await recordStockMovementInTx(
            tx,
            storeScope,
            {
              companyId,
              stockItemId: fg.id,
              godownId: godownId("GURUGRAM_FG"),
              voucherId: stkVoucher.id,
              voucherLineId: null,
              direction: "in",
              quantity: `${batchQty}.0000`,
              rate: fgRate,
              amount: exactMfgVal,
              date: mfgDate,
              idempotencyKey: `bom:${stkVoucher.id}:fg`,
            },
            { inflowContraAccountId: cogsId, itemLabel: fg.name },
          );
        });
      });
      subStock("RM-01", "MANESAR_RM", "14.4000");
      subStock("RM-06", "MANESAR_RM", "3.0000");
      subStock("PK-01", "MANESAR_RM", "12.0000");
      addStock("WD-01", "GURUGRAM_FG", 12);
    }

    // 3. Godown Transfer GURUGRAM_FG -> SHOWROOM (once a month on high-stock retail SKU)
    const trfDate = clampDate(slice.ym, 9, slice.endDate);
    for (const candidateSku of ["WD-01", "BR-01", "HM-01"]) {
      if (avail(candidateSku, "GURUGRAM_FG").gte(6)) {
        const it = foundation.itemsBySku[candidateSku]!;
        await withBusinessDate(trfDate, () =>
          transferStock(storeScope, {
            stockItemId: it.id,
            fromGodownId: godownId("GURUGRAM_FG"),
            toGodownId: godownId("SHOWROOM"),
            quantity: "4.0000",
            date: trfDate,
            itemLabel: it.name,
            referenceNote: `Monthly showroom replenishment (${slice.ym})`,
          }),
        );
        subStock(candidateSku, "GURUGRAM_FG", 4);
        addStock(candidateSku, "SHOWROOM", 4);
        break;
      }
    }

    // 4. Monthly B2B Sales Invoices (3 per month from GURUGRAM_FG) + Service Sale (1 every 2 months)
    for (let sIdx = 0; sIdx < 3; sIdx += 1) {
      const sDate = clampDate(slice.ym, 11 + sIdx * 6, slice.endDate);
      const custKey =
        b2bCustomerKeys[
          (slice.monthIndex * 3 + sIdx) % b2bCustomerKeys.length
        ]!;
      const cust = foundation.partiesByKey[custKey]!;
      const isInterState = cust.stateCode !== "06";
      const revenueLedger = isInterState ? igstSalesId : domSalesId;
      const pcCode =
        sIdx === 0
          ? "PC-B2B-CORP"
          : sIdx === 1
            ? "PC-B2B-DIST-N"
            : "PC-B2B-CORP-BESPOKE";

      // Pick an FG SKU with >= 8 qty in GURUGRAM_FG, rotating across catalog
      const rotatedStart = (slice.monthIndex * 3 + sIdx) % fgB2bSkus.length;
      const orderedSkus = [
        ...fgB2bSkus.slice(rotatedStart),
        ...fgB2bSkus.slice(0, rotatedStart),
      ];
      const sku =
        orderedSkus.find((k) => avail(k, "GURUGRAM_FG").gte(18)) ??
        orderedSkus.find((k) => avail(k, "GURUGRAM_FG").gte(6)) ??
        "WD-01";
      const qtyNum = Decimal.min(
        avail(sku, "GURUGRAM_FG").floor(),
        new Decimal(prng.nextInt(15, 22)),
      ).toNumber();
      if (qtyNum < 1) continue;

      const item = foundation.itemsBySku[sku]!;
      const rateNum = Number(item.sellingPrice);
      const lineTotal = new Decimal(qtyNum).times(rateNum);
      const ref = nextRef("INV");
      const shouldPayNow = sIdx === 2 && cashBalance.gte(0);

      const sub: FlowSubmission = {
        flow: flowById("sale"),
        partyAccountId: cust.id,
        cashAccountId: hdfcLedgerId,
        toAccountId: "",
        date: sDate,
        narration: `B2B Gift Order — ${cust.name} (${slice.ym})`,
        reference: ref,
        dueDate: addDays(sDate, 30),
        creditPeriodDays: 30,
        settlement: shouldPayNow
          ? {
              mode: "paid_full",
              cashAccountId: hdfcLedgerId,
              reference: `UTR-${ref}`,
            }
          : { mode: "on_credit" },
        items: [
          {
            key: "s1",
            accountId: revenueLedger,
            description: item.name,
            quantity: String(qtyNum),
            rate: item.sellingPrice,
            discount: "0.00",
            stockItemId: item.id,
            taxRateId: taxRateByPct.get(item.gstRate) ?? null,
            profitCentreId: foundation.profitCentresByCode[pcCode]!,
            profitCentreSource: "user",
          },
        ],
        charges:
          sIdx === 0
            ? [
                {
                  chargeMasterId:
                    foundation.chargesByName["Packaging & Handling Charge"]!,
                  label: "Packaging & Handling Charge",
                  accountId:
                    foundation.ledgersByName["Shipping & Freight Recovery"]!,
                  amount: "1200.00",
                  gstHandling: "sac_rate",
                  sacCode: "9987",
                  gstRate: "18.00",
                  profitCentreId: foundation.profitCentresByCode[pcCode]!,
                },
              ]
            : undefined,
        journal: [],
        amount: "0.00",
        allocations: [],
        stock: [
          {
            stockItemId: item.id,
            stockItemName: item.name,
            godownId: godownId("GURUGRAM_FG"),
            godownName: godownName("GURUGRAM_FG"),
            quantity: String(qtyNum),
            unitSymbol: null,
            rate: item.sellingPrice,
            amount: lineTotal.toFixed(2),
            direction: "out",
          },
        ],
      };

      const posted = await runFlow(salesScope, sDate, sub);
      subStock(sku, "GURUGRAM_FG", qtyNum);

      if (shouldPayNow) {
        hdfcBalance = hdfcBalance.plus(posted.total);
      }
      openSalesInvoices.push({
        voucherId: posted.voucherId,
        voucherNumber: posted.voucherNumber,
        partyId: cust.id,
        partyName: cust.name,
        date: sDate,
        total: new Decimal(posted.total),
        settled: shouldPayNow ? new Decimal(posted.total) : new Decimal(0),
        isCurrentFy: !slice.isPriorFy,
        isB2b: true,
        submission: sub,
      });
    }

    // 5. Retail / D2C Counter Sale from SHOWROOM (Walk-in customer, paid to DemoPay Clearing)
    const retDate = clampDate(slice.ym, 16, slice.endDate);
    const retSku = fgRetailSkus.find((k) => avail(k, "SHOWROOM").gte(2));
    if (retSku) {
      const it = foundation.itemsBySku[retSku]!;
      const qtyNum = 2;
      const ref = nextRef("POS");
      const sub: FlowSubmission = {
        flow: flowById("sale"),
        partyAccountId: "walk-in",
        cashAccountId: pgLedgerId,
        toAccountId: "",
        date: retDate,
        narration: `Showroom retail counter sale (${slice.ym})`,
        reference: ref,
        dueDate: retDate,
        creditPeriodDays: 0,
        settlement: {
          mode: "paid_full",
          cashAccountId: pgLedgerId,
          reference: `PG-${ref}`,
        },
        items: [
          {
            key: "r1",
            accountId: retSalesId,
            description: it.name,
            quantity: String(qtyNum),
            rate: it.sellingPrice,
            discount: "0.00",
            stockItemId: it.id,
            taxRateId: taxRateByPct.get(it.gstRate) ?? null,
            profitCentreId: foundation.profitCentresByCode["PC-D2C-SHOW"]!,
            profitCentreSource: "user",
          },
        ],
        journal: [],
        amount: "0.00",
        allocations: [],
        stock: [
          {
            stockItemId: it.id,
            stockItemName: it.name,
            godownId: godownId("SHOWROOM"),
            godownName: godownName("SHOWROOM"),
            quantity: String(qtyNum),
            unitSymbol: null,
            rate: it.sellingPrice,
            amount: new Decimal(qtyNum).times(it.sellingPrice).toFixed(2),
            direction: "out",
          },
        ],
      };
      const posted = await runFlow(salesScope, retDate, sub);
      subStock(retSku, "SHOWROOM", qtyNum);
      pgBalance = pgBalance.plus(posted.total);
    }

    // 6. Service Sale (every 2 months)
    if (slice.monthIndex % 2 === 0) {
      const svcDate = clampDate(slice.ym, 18, slice.endDate);
      const svcItem =
        foundation.itemsBySku[svcSkus[slice.monthIndex % svcSkus.length]!]!;
      const cust = foundation.partiesByKey["C01"]!;
      const ref = nextRef("SVC");
      const posted = await runFlow(salesScope, svcDate, {
        flow: flowById("sale"),
        partyAccountId: cust.id,
        cashAccountId: hdfcLedgerId,
        toAccountId: "",
        date: svcDate,
        narration: `Custom engraving & packaging service (${slice.ym})`,
        reference: ref,
        dueDate: addDays(svcDate, 15),
        creditPeriodDays: 15,
        settlement: {
          mode: "paid_full",
          cashAccountId: hdfcLedgerId,
          reference: `NEFT-${ref}`,
        },
        items: [
          {
            key: "sv1",
            accountId: svcIncomeId,
            description: svcItem.name,
            quantity: "6",
            rate: svcItem.sellingPrice,
            discount: "0.00",
            stockItemId: svcItem.id,
            taxRateId: taxRateByPct.get("18.00") ?? null,
            profitCentreId:
              foundation.profitCentresByCode["PC-B2B-CORP-BESPOKE"]!,
            profitCentreSource: "user",
          },
        ],
        journal: [],
        amount: "0.00",
        allocations: [],
        stock: [],
      });
      hdfcBalance = hdfcBalance.plus(posted.total);
    }

    // 7. Monthly Collections (Receipts against oldest unsettled sales / opening bills)
    const rctDate = clampDate(slice.ym, 20, slice.endDate);
    if (slice.monthIndex === 0) {
      // Settle part of opening debtor bills so ageing & against_ref match cleanly
      for (const dKey of openingDebtorKeys.slice(0, 3)) {
        const party = foundation.partiesByKey[dKey]!;
        const openBills = await txService.listOpenBills(ownerScope, party.id);
        const firstBill = openBills[0];
        if (!firstBill) continue;
        const payAmt = new Decimal(firstBill.outstanding).toFixed(2);
        await runFlow(accScope, rctDate, {
          flow: flowById("money-in"),
          partyAccountId: party.id,
          cashAccountId: hdfcLedgerId,
          toAccountId: "",
          date: rctDate,
          narration: `Opening bill receipt — ${party.name}`,
          reference: `RCT-OB-${dKey}`,
          dueDate: null,
          creditPeriodDays: null,
          items: [],
          journal: [],
          amount: payAmt,
          allocations: [
            {
              billType: "against_ref",
              billName: firstBill.billName,
              amount: payAmt,
            },
          ],
          stock: [],
        });
        hdfcBalance = hdfcBalance.plus(payAmt);
      }
    } else {
      for (let colIdx = 0; colIdx < 2; colIdx += 1) {
        const dueInv = openSalesInvoices.find(
          (i) => i.settled.lt(i.total) && i.date <= addDays(rctDate, -45),
        );
        if (!dueInv) break;
        const invBills = await txService.listOpenBills(
          accScope,
          dueInv.partyId,
        );
        const targetBill = invBills.find(
          (b) => b.voucherId === dueInv.voucherId,
        );
        if (targetBill && new Decimal(targetBill.outstanding).gt(0)) {
          const rem = Decimal.min(
            dueInv.total.minus(dueInv.settled),
            new Decimal(targetBill.outstanding),
          ).toFixed(2);
          await runFlow(accScope, rctDate, {
            flow: flowById("money-in"),
            partyAccountId: dueInv.partyId,
            cashAccountId: hdfcLedgerId,
            toAccountId: "",
            date: rctDate,
            narration: `NEFT receipt against ${dueInv.voucherNumber}`,
            reference: `UTR-${dueInv.voucherNumber}`,
            dueDate: null,
            creditPeriodDays: null,
            items: [],
            journal: [],
            amount: rem,
            allocations: [
              {
                billType: "against_ref",
                billName: targetBill.billName,
                amount: rem,
              },
            ],
            stock: [],
          });
          dueInv.settled = dueInv.total;
          hdfcBalance = hdfcBalance.plus(rem);
        } else {
          dueInv.settled = dueInv.total;
        }
      }
    }

    // 8. Monthly Supplier Payments (only if HDFC balance stays >= ₹2,00,000)
    const pmtDate = clampDate(slice.ym, 22, slice.endDate);
    if (slice.monthIndex === 1) {
      for (const sKey of openingCreditorKeys.slice(0, 2)) {
        const sup = foundation.partiesByKey[sKey]!;
        const openBills = await txService.listOpenBills(ownerScope, sup.id);
        const firstBill = openBills[0];
        if (!firstBill) continue;
        const payAmt = new Decimal(firstBill.outstanding);
        if (hdfcBalance.minus(payAmt).gte("150000.00")) {
          await runFlow(accScope, pmtDate, {
            flow: flowById("money-out"),
            partyAccountId: sup.id,
            cashAccountId: hdfcLedgerId,
            toAccountId: "",
            date: pmtDate,
            narration: `Opening bill payment — ${sup.name}`,
            reference: `PMT-OB-${sKey}`,
            dueDate: null,
            creditPeriodDays: null,
            items: [],
            journal: [],
            amount: payAmt.toFixed(2),
            allocations: [
              {
                billType: "against_ref",
                billName: firstBill.billName,
                amount: payAmt.toFixed(2),
              },
            ],
            stock: [],
          });
          hdfcBalance = hdfcBalance.minus(payAmt);
        }
      }
    } else {
      const dueBill = openPurchaseBills.find(
        (b) => b.settled.lt(b.total) && b.date < pmtDate,
      );
      if (dueBill && hdfcBalance.minus(dueBill.total).gte("150000.00")) {
        const purBills = await txService.listOpenBills(
          accScope,
          dueBill.partyId,
        );
        const targetBill = purBills.find(
          (b) => b.voucherId === dueBill.voucherId,
        );
        if (targetBill && new Decimal(targetBill.outstanding).gt(0)) {
          const rem = Decimal.min(
            dueBill.total.minus(dueBill.settled),
            new Decimal(targetBill.outstanding),
          ).toFixed(2);
          await runFlow(accScope, pmtDate, {
            flow: flowById("money-out"),
            partyAccountId: dueBill.partyId,
            cashAccountId: hdfcLedgerId,
            toAccountId: "",
            date: pmtDate,
            narration: `Vendor NEFT payment for ${dueBill.reference}`,
            reference: `NEFT-${dueBill.reference}`,
            dueDate: null,
            creditPeriodDays: null,
            items: [],
            journal: [],
            amount: rem,
            allocations: [
              {
                billType: "against_ref",
                billName: targetBill.billName,
                amount: rem,
              },
            ],
            stock: [],
          });
          dueBill.settled = dueBill.total;
          hdfcBalance = hdfcBalance.minus(rem);
        } else {
          dueBill.settled = dueBill.total;
        }
      }
    }

    // 9. Monthly Gateway Contra Sweep (DemoPay Clearing -> HDFC Current)
    const ctrDate = clampDate(slice.ym, 25, slice.endDate);
    if (pgBalance.gt("25000.00")) {
      const sweepAmt = pgBalance.minus("10000.00").toFixed(2);
      await runFlow(accScope, ctrDate, {
        flow: flowById("transfer"),
        partyAccountId: "",
        cashAccountId: pgLedgerId,
        toAccountId: hdfcLedgerId,
        date: ctrDate,
        narration: `Gateway settlement sweep to Current A/c (${slice.ym})`,
        reference: `PG-SWEEP-${slice.ym}`,
        dueDate: null,
        creditPeriodDays: null,
        items: [],
        journal: [],
        amount: sweepAmt,
        allocations: [],
        stock: [],
      });
      pgBalance = pgBalance.minus(sweepAmt);
      hdfcBalance = hdfcBalance.plus(sweepAmt);
    }

    // 10. Monthly Overhead Journals (Rent ₹60,000 to CC-ADM-HR + IT ₹25,000 to CC-ADM-IT + Salaries)
    const jrnDate = clampDate(slice.ym, 28, slice.endDate);
    const rentPosted = await runFlow(accScope, jrnDate, {
      flow: flowById("adjustment"),
      partyAccountId: "",
      cashAccountId: "",
      toAccountId: "",
      date: jrnDate,
      narration: `Monthly factory & showroom rent (${slice.ym})`,
      reference: `RENT-${slice.ym}`,
      dueDate: null,
      creditPeriodDays: null,
      items: [],
      journal: [
        {
          accountId: foundation.ledgersByName["Rent Expense"]!,
          debit: "60000.00",
          credit: "0.00",
          profitCentreId: foundation.profitCentresByCode["PC-B2B-CORP"]!,
          profitCentreSource: "default",
          costCentreAllocations: [
            {
              costCentreId: foundation.costCentresByCode["CC-ADM-HR"]!,
              shareBasis: "percent",
              percent: "100.00",
            },
          ],
        },
        {
          accountId: hdfcLedgerId,
          debit: "0.00",
          credit: "60000.00",
        },
      ],
      amount: "60000.00",
      allocations: [],
      stock: [],
    });
    hdfcBalance = hdfcBalance.minus("60000.00");
    rentJournalVoucherIds.push(rentPosted.voucherId);

    // IT & SaaS pool (₹25,000 -> CC-ADM-IT for Phase 5 headcount allocation)
    await runFlow(accScope, jrnDate, {
      flow: flowById("adjustment"),
      partyAccountId: "",
      cashAccountId: "",
      toAccountId: "",
      date: jrnDate,
      narration: `Cloud ERP & IT subscriptions (${slice.ym})`,
      reference: `IT-${slice.ym}`,
      dueDate: null,
      creditPeriodDays: null,
      items: [],
      journal: [
        {
          accountId: foundation.ledgersByName["IT & SaaS Subscriptions"]!,
          debit: "25000.00",
          credit: "0.00",
          profitCentreId: foundation.profitCentresByCode["PC-D2C-ONLINE"]!,
          profitCentreSource: "default",
          costCentreAllocations: [
            {
              costCentreId: foundation.costCentresByCode["CC-ADM-IT"]!,
              shareBasis: "percent",
              percent: "100.00",
            },
          ],
        },
        {
          accountId: hdfcLedgerId,
          debit: "0.00",
          credit: "25000.00",
        },
      ],
      amount: "25000.00",
      allocations: [],
      stock: [],
    });
    hdfcBalance = hdfcBalance.minus("25000.00");

    // Monthly Salaries (split across Woodworking / Brass / Showroom / Accounts)
    if (hdfcBalance.gte("500000.00")) {
      await runFlow(accScope, jrnDate, {
        flow: flowById("adjustment"),
        partyAccountId: "",
        cashAccountId: "",
        toAccountId: "",
        date: jrnDate,
        narration: `Monthly payroll disbursement (${slice.ym})`,
        reference: `PAY-${slice.ym}`,
        dueDate: null,
        creditPeriodDays: null,
        items: [],
        journal: [
          {
            accountId: foundation.ledgersByName["Salaries"]!,
            debit: "65000.00",
            credit: "0.00",
            costCentreAllocations: [
              {
                costCentreId: foundation.costCentresByCode["CC-PROD-WOOD"]!,
                shareBasis: "amount",
                amount: "25000.00",
              },
              {
                costCentreId: foundation.costCentresByCode["CC-PROD-BRASS"]!,
                shareBasis: "amount",
                amount: "20000.00",
              },
              {
                costCentreId: foundation.costCentresByCode["CC-SLS-SHOW"]!,
                shareBasis: "amount",
                amount: "12000.00",
              },
              {
                costCentreId: foundation.costCentresByCode["CC-ADM-FIN"]!,
                shareBasis: "amount",
                amount: "8000.00",
              },
            ],
          },
          { accountId: hdfcLedgerId, debit: "0.00", credit: "65000.00" },
        ],
        amount: "65000.00",
        allocations: [],
        stock: [],
      });
      hdfcBalance = hdfcBalance.minus("65000.00");
    }

    // 11. Q2 & Q4 Stock Counts in Prior FY + Prior FY Close
    if (slice.isPriorFy && slice.month === 9) {
      // Q2 stock count (Sep 30) on HM-01 (short by 1 unit in SHOWROOM)
      const hm1 = foundation.itemsBySku["HM-01"]!;
      const curHm = avail("HM-01", "SHOWROOM");
      if (curHm.gte(2)) {
        const target = curHm.minus(1).toFixed(4);
        await withBusinessDate(slice.endDate, () =>
          postStockCount(storeScope, {
            stockItemId: hm1.id,
            godownId: godownId("SHOWROOM"),
            countedQuantity: target,
            date: slice.endDate,
            itemLabel: hm1.name,
            referenceNote: "Q2 Physical Inventory Verification",
          }),
        );
        subStock("HM-01", "SHOWROOM", 1);
      }
    }

    if (slice.isPriorFy && slice.month === 3) {
      // Q4 stock count (Mar 31) on RM-02 (+2 Mtr excess found)
      const rm2 = foundation.itemsBySku["RM-02"]!;
      const curRm2 = avail("RM-02", "MANESAR_RM");
      await withBusinessDate(slice.endDate, () =>
        postStockCount(storeScope, {
          stockItemId: rm2.id,
          godownId: godownId("MANESAR_RM"),
          countedQuantity: curRm2.plus(2).toFixed(4),
          date: slice.endDate,
          itemLabel: rm2.name,
          referenceNote: "Q4 Annual Stock Audit",
        }),
      );
      addStock("RM-02", "MANESAR_RM", 2);

      // Annual Depreciation entry before FY close
      await runFlow(accScope, slice.endDate, {
        flow: flowById("adjustment"),
        partyAccountId: "",
        cashAccountId: "",
        toAccountId: "",
        date: slice.endDate,
        narration: `Annual depreciation FY ${foundation.fyWindow.priorFy.name}`,
        reference: "DEP-PRIOR-FY",
        dueDate: null,
        creditPeriodDays: null,
        items: [],
        journal: [
          {
            accountId: foundation.ledgersByName["Depreciation"]!,
            debit: "185000.00",
            credit: "0.00",
            costCentreAllocations: [
              {
                costCentreId: foundation.costCentresByCode["CC-PROD-WOOD"]!,
                shareBasis: "amount",
                amount: "110000.00",
              },
              {
                costCentreId: foundation.costCentresByCode["CC-SLS-SHOW"]!,
                shareBasis: "amount",
                amount: "45000.00",
              },
              {
                costCentreId: foundation.costCentresByCode["CC-ADM-FIN"]!,
                shareBasis: "amount",
                amount: "30000.00",
              },
            ],
          },
          {
            accountId: foundation.ledgersByName["Accum Dep - Machinery"]!,
            debit: "0.00",
            credit: "110000.00",
          },
          {
            accountId:
              foundation.ledgersByName["Accum Dep - Showroom Furniture"]!,
            debit: "0.00",
            credit: "45000.00",
          },
          {
            accountId:
              foundation.ledgersByName["Accum Dep - Computers & Lasers"]!,
            debit: "0.00",
            credit: "30000.00",
          },
        ],
        amount: "185000.00",
        allocations: [],
        stock: [],
      });

      // Close Prior FY + lock period
      const closeRes = await withBusinessDate(slice.endDate, () =>
        closeFiscalYearAndCarryForward(ownerScope, {
          fromDate: foundation.fyWindow.priorFy.startDate,
          toDate: foundation.fyWindow.priorFy.endDate,
          lockPeriod: true,
        }),
      );
      fyCloseVoucherNumber = closeRes.voucherNumber;
      fyClosedDone = true;
    }
  }

  // Fallback FY close if asOf somehow skipped month 3 (not expected for standard 2026-11-21)
  if (!fyClosedDone) {
    const closeRes = await withBusinessDate(
      foundation.fyWindow.priorFy.endDate,
      () =>
        closeFiscalYearAndCarryForward(ownerScope, {
          fromDate: foundation.fyWindow.priorFy.startDate,
          toDate: foundation.fyWindow.priorFy.endDate,
          lockPeriod: true,
        }),
    );
    fyCloseVoucherNumber = closeRes.voucherNumber;
  }

  // 12. Current FY Special Scenarios:
  // (a) Credit Note (Sale Return) & Debit Note (Purchase Return)
  const curMay = clampDate(
    `${foundation.fyWindow.currentFy.startDate.slice(0, 4)}-05`,
    14,
    foundation.fyWindow.asOf,
  );
  const crCust = foundation.partiesByKey["C02"]!;
  const wd1 = foundation.itemsBySku["WD-01"]!;
  await runFlow(accScope, curMay, {
    flow: flowById("sale-return"),
    partyAccountId: crCust.id,
    cashAccountId: hdfcLedgerId,
    toAccountId: "",
    date: curMay,
    narration: "Transit minor finish return — 1 unit",
    reference: "CN-DEMO-001",
    dueDate: null,
    creditPeriodDays: null,
    items: [
      {
        key: "cn1",
        accountId: domSalesId,
        description: wd1.name,
        quantity: "1",
        rate: wd1.sellingPrice,
        discount: "0.00",
        stockItemId: wd1.id,
        taxRateId: taxRateByPct.get(wd1.gstRate) ?? null,
        profitCentreId: foundation.profitCentresByCode["PC-B2B-CORP"]!,
        profitCentreSource: "user",
      },
    ],
    journal: [],
    amount: "0.00",
    allocations: [],
    stock: [
      {
        stockItemId: wd1.id,
        stockItemName: wd1.name,
        godownId: godownId("QUARANTINE"),
        godownName: godownName("QUARANTINE"),
        quantity: "1",
        unitSymbol: null,
        rate: wd1.sellingPrice,
        amount: wd1.sellingPrice,
        direction: "in",
      },
    ],
  });
  addStock("WD-01", "QUARANTINE", 1);

  const dnSup = foundation.partiesByKey["S01"]!;
  const rm3 = foundation.itemsBySku["RM-03"]!;
  if (avail("RM-03", "MANESAR_RM").gte(5)) {
    await runFlow(accScope, curMay, {
      flow: flowById("purchase-return"),
      partyAccountId: dnSup.id,
      cashAccountId: hdfcLedgerId,
      toAccountId: "",
      date: curMay,
      narration: "Returned off-spec brass ingots (5 Kg)",
      reference: "DN-DEMO-001",
      dueDate: null,
      creditPeriodDays: null,
      items: [
        {
          key: "dn1",
          accountId: rmPurId,
          description: rm3.name,
          quantity: "5",
          rate: rm3.buyingPrice,
          discount: "0.00",
          stockItemId: rm3.id,
          taxRateId: taxRateByPct.get(rm3.gstRate) ?? null,
        },
      ],
      journal: [],
      amount: "0.00",
      allocations: [],
      stock: [
        {
          stockItemId: rm3.id,
          stockItemName: rm3.name,
          godownId: godownId("MANESAR_RM"),
          godownName: godownName("MANESAR_RM"),
          quantity: "5",
          unitSymbol: null,
          rate: rm3.buyingPrice,
          amount: new Decimal(5).times(rm3.buyingPrice).toFixed(2),
          direction: "out",
        },
      ],
    });
    subStock("RM-03", "MANESAR_RM", 5);
  }

  // (b) SEZ Zero-Rated Sale + Reverse-Charge GTA Freight Purchase (TDS 194C)
  const junDate = clampDate(
    `${foundation.fyWindow.currentFy.startDate.slice(0, 4)}-06`,
    12,
    foundation.fyWindow.asOf,
  );
  const sezCust = foundation.partiesByKey["C20"]!;
  const br1 = foundation.itemsBySku["BR-01"]!;
  if (avail("BR-01", "GURUGRAM_FG").gte(3)) {
    const sezPosted = await runFlow(salesScope, junDate, {
      flow: flowById("sale"),
      partyAccountId: sezCust.id,
      cashAccountId: hdfcLedgerId,
      toAccountId: "",
      date: junDate,
      narration: "SEZ export supply without payment of tax (LUT)",
      reference: "INV-SEZ-001",
      dueDate: addDays(junDate, 30),
      creditPeriodDays: 30,
      items: [
        {
          key: "sez1",
          accountId: igstSalesId,
          description: br1.name,
          quantity: "3",
          rate: br1.sellingPrice,
          discount: "0.00",
          stockItemId: br1.id,
          taxRateId: taxRateByPct.get("0.00") ?? null,
          profitCentreId: foundation.profitCentresByCode["PC-B2B-CORP"]!,
          profitCentreSource: "user",
        },
      ],
      journal: [],
      amount: "0.00",
      allocations: [],
      stock: [
        {
          stockItemId: br1.id,
          stockItemName: br1.name,
          godownId: godownId("GURUGRAM_FG"),
          godownName: godownName("GURUGRAM_FG"),
          quantity: "3",
          unitSymbol: null,
          rate: br1.sellingPrice,
          amount: new Decimal(3).times(br1.sellingPrice).toFixed(2),
          direction: "out",
        },
      ],
    });
    subStock("BR-01", "GURUGRAM_FG", 3);
    openSalesInvoices.push({
      voucherId: sezPosted.voucherId,
      voucherNumber: sezPosted.voucherNumber,
      partyId: sezCust.id,
      partyName: sezCust.name,
      date: junDate,
      total: new Decimal(sezPosted.total),
      settled: new Decimal(0),
      isCurrentFy: true,
      isB2b: true,
      submission: {} as FlowSubmission,
    });
  }

  const gtaSup = foundation.partiesByKey["S11"]!;
  await runFlow(accScope, junDate, {
    flow: flowById("purchase"),
    partyAccountId: gtaSup.id,
    cashAccountId: hdfcLedgerId,
    toAccountId: "",
    date: junDate,
    narration: "GTA freight services (RCM 5% + TDS 194C)",
    reference: "GTA-2606-01",
    dueDate: addDays(junDate, 30),
    creditPeriodDays: 30,
    isServiceVoucher: true,
    isReverseCharge: true,
    tds: { sectionCode: "194C" },
    items: [
      {
        key: "gta1",
        accountId: foundation.ledgersByName["Inbound Freight & Cartage"]!,
        description: "Inter-state truckload freight Manesar-Mumbai",
        quantity: "1",
        rate: "32000.00",
        discount: "0.00",
        stockItemId: null,
        taxRateId: taxRateByPct.get("5.00") ?? null,
        costCentreAllocations: [
          {
            costCentreId: foundation.costCentresByCode["CC-LOG-IN"]!,
            shareBasis: "percent",
            percent: "100.00",
          },
        ],
      },
    ],
    journal: [],
    amount: "0.00",
    allocations: [],
    stock: [],
  });

  // (c) Serial & Batch GRN Receipt (PO -> Approved -> GRN with serial numbers & batch/expiry)
  const augDate = clampDate(
    `${foundation.fyWindow.currentFy.startDate.slice(0, 4)}-08`,
    10,
    foundation.fyWindow.asOf,
  );
  const tr01 = foundation.itemsBySku["TR-01"]!;
  const tr03 = foundation.itemsBySku["TR-03"]!;
  const trSup = foundation.partiesByKey["S04"]!;
  await withBusinessDate(augDate, async () => {
    const poScope: ReportScope = { ...ownerScope, userId: purchaseL1Id };
    const po = await createPurchaseOrder(poScope, {
      poDate: augDate,
      expectedDeliveryDate: addDays(augDate, 7),
      supplierAccountId: trSup.id,
      deliveryGodownId: godownId("GURUGRAM_FG"),
      costCentreId: foundation.costCentresByCode["CC-SLS-DIG"]!,
      profitCentreId: foundation.profitCentresByCode["PC-D2C-ONLINE"]!,
      notes: "Festive stock-up for serial speakers & batch chai gift tins",
      lines: [
        {
          stockItemId: tr01.id,
          itemName: tr01.name,
          hsnSac: tr01.hsnSac,
          unitSymbol: "Nos",
          orderedQty: "2",
          rate: tr01.buyingPrice,
          gstRate: "18.00",
          godownId: godownId("GURUGRAM_FG"),
        },
        {
          stockItemId: tr03.id,
          itemName: tr03.name,
          hsnSac: tr03.hsnSac,
          unitSymbol: "Nos",
          orderedQty: "10",
          rate: tr03.buyingPrice,
          gstRate: "18.00",
          godownId: godownId("GURUGRAM_FG"),
        },
      ],
    });
    if (po.status === "draft") {
      await submitPoForApproval(
        poScope,
        po.id,
        "Festive trading stock procurement",
      );
    }
    const step1 = await actOnPoApproval(accScope, po.id, {
      action: "approve",
      comment: "L1 verified",
    });
    if (step1.status === "pending_approval") {
      await actOnPoApproval(ownerScope, po.id, {
        action: "approve",
        comment: "L2 owner approved",
      });
    }

    const grnDate = addDays(augDate, 4);
    await withBusinessDate(grnDate, () =>
      createGrn(storeScope, {
        grnDate,
        purchaseOrderId: po.id,
        supplierAccountId: trSup.id,
        godownId: godownId("GURUGRAM_FG"),
        supplierChallanNo: "DC-TR-882",
        supplierChallanDate: grnDate,
        lines: [
          {
            purchaseOrderId: po.id,
            purchaseOrderLineId: po.lines[0]!.id,
            stockItemId: tr01.id,
            itemName: tr01.name,
            unitSymbol: "Nos",
            godownId: godownId("GURUGRAM_FG"),
            receivedQty: "2",
            acceptedQty: "2",
            rate: tr01.buyingPrice,
            serialNumber: "SN-ARANYA-2608-001, SN-ARANYA-2608-002",
          },
          {
            purchaseOrderId: po.id,
            purchaseOrderLineId: po.lines[1]!.id,
            stockItemId: tr03.id,
            itemName: tr03.name,
            unitSymbol: "Nos",
            godownId: godownId("GURUGRAM_FG"),
            receivedQty: "10",
            acceptedQty: "10",
            rate: tr03.buyingPrice,
            batchName: "BATCH-CHAI-AUG26",
            expiryDate: "2027-08-31",
          },
        ],
      }),
    );
    addStock("TR-01", "GURUGRAM_FG", 2);
    addStock("TR-03", "GURUGRAM_FG", 10);
  });

  // (d) Delivery Note (Challan) & Memorandum Voucher
  const octDate = clampDate(
    `${foundation.fyWindow.currentFy.startDate.slice(0, 4)}-10`,
    15,
    foundation.fyWindow.asOf,
  );
  await withBusinessDate(octDate, async () => {
    await withTenantTx(sqlClient, companyId, storeKeeperId, async (tx) => {
      const stockLedgerId = foundation.ledgersByName["Stock-in-hand"]!;
      await createAndPostVoucher(tx, {
        companyId,
        userId: storeKeeperId,
        voucherType: "delivery_note",
        date: octDate,
        partyName: foundation.partiesByKey["C01"]!.name,
        referenceNo: "DC-2610-01",
        narration: "Corporate gift sample dispatch delivery challan",
        lines: [
          {
            accountId: stockLedgerId,
            debit: "5000.00",
            credit: "0.00",
            narration: "Dispatch allocation",
          },
          {
            accountId: stockLedgerId,
            debit: "0.00",
            credit: "5000.00",
            narration: "Dispatch offset",
          },
        ],
      });
      await createAndPostVoucher(tx, {
        companyId,
        userId: accountantId,
        voucherType: "memorandum",
        date: octDate,
        narration: "Memo: Prospective Diwali exhibition booth budget reserve",
        lines: [
          {
            accountId:
              foundation.ledgersByName["Exhibition & Display Expense"]!,
            debit: "75000.00",
            credit: "0.00",
          },
          { accountId: hdfcLedgerId, debit: "0.00", credit: "75000.00" },
        ],
      });
    });
  });

  // (e) Amend 1 Current FY Sales Invoice cleanly
  const targetToAmend = openSalesInvoices.find(
    (inv) =>
      inv.isCurrentFy &&
      inv.settled.isZero() &&
      inv.submission?.items?.length > 0,
  );
  if (targetToAmend) {
    const amendDate = addDays(targetToAmend.date, 2);
    const updatedSub: FlowSubmission = {
      ...targetToAmend.submission,
      narration: `${targetToAmend.submission.narration ?? ""} (Amended: corporate packaging discount added)`,
      items: targetToAmend.submission.items.map((l, idx) =>
        idx === 0 ? { ...l, discount: "250.00" } : l,
      ),
    };
    const amendedRes = await withBusinessDate(amendDate, () =>
      txService.amendFlow(accScope, targetToAmend.voucherId, updatedSub),
    );
    amendedOriginalVoucherId = targetToAmend.voucherId;
    amendedReplacementVoucherId = amendedRes.voucherId;
    targetToAmend.voucherId = amendedRes.voucherId;
    targetToAmend.voucherNumber = amendedRes.voucherNumber;
    targetToAmend.date = amendDate;
    targetToAmend.total = new Decimal(amendedRes.total);
  }

  // (f) Mock e-Invoices & e-Way Bills on Current FY B2B Invoices (>= ₹1,000 / >= ₹50,000)
  const curB2b = openSalesInvoices.filter((i) => i.isCurrentFy && i.isB2b);
  for (const [idx, inv] of curB2b.slice(0, 8).entries()) {
    try {
      await withBusinessDate(inv.date, () =>
        eInvoiceService.generate(accScope, inv.voucherId),
      );
      eInvoiceGeneratedCount += 1;
      if (idx === 0) {
        await withBusinessDate(inv.date, () =>
          eInvoiceService.cancel(
            accScope,
            inv.voucherId,
            "Duplicate order entry corrected",
          ),
        );
        eInvoiceCancelledCount += 1;
      }
      if (inv.total.gte("50000.00") || idx === 1) {
        await withBusinessDate(inv.date, () =>
          ewayService.generate(accScope, inv.voucherId, {
            transporterName: "Demo Freight Carriers",
            vehicleNumber: "HR55AB4120",
            distanceKm: 185,
          }),
        );
        eWayGeneratedCount += 1;
      }
      if (idx < 3) {
        await sendInvoiceEmail({
          toEmail: "accounts@customer.demo.example",
          customerName: inv.partyName,
          companyName: foundation.companyName,
          companyGstin: foundation.gstin,
          voucherNumber: inv.voucherNumber,
          date: inv.date,
          dueDate: addDays(inv.date, 30),
          totalAmount: inv.total.toFixed(2),
        });
        await sendWhatsAppMessage({
          messaging_product: "whatsapp",
          recipient_type: "individual",
          to: "+919800010001",
          type: "text",
          text: {
            body: `Hi, Invoice ${inv.voucherNumber} (INR ${inv.total.toFixed(2)}) from Aranya Crafts is ready.`,
          },
        });
      }
    } catch {
      // Skip if party lacks valid GSTIN (e.g. cancelled GSTIN edge case)
    }
  }

  // (g) Bank Statement Import & Reconciliation (leave 6 unmatched lines)
  const hdfcBankId = foundation.bankAccountsByKey["HDFC_CURRENT"]!.id;
  const matchCandidates = openSalesInvoices
    .filter((i) => i.isCurrentFy && i.settled.isZero())
    .slice(0, 4);
  const stmtLines: string[] = [
    "Date,Description,Reference,Debit,Credit,Balance",
  ];
  for (const inv of matchCandidates) {
    stmtLines.push(
      `${inv.date},NEFT CR ${inv.partyName} ${inv.voucherNumber},${inv.voucherNumber},0.00,${inv.total.toFixed(2)},`,
    );
  }
  // 6 intentionally unmatched lines
  const unmatchedDates = [
    clampDate(
      `${foundation.fyWindow.asOf.slice(0, 7)}`,
      5,
      foundation.fyWindow.asOf,
    ),
    clampDate(
      `${foundation.fyWindow.asOf.slice(0, 7)}`,
      7,
      foundation.fyWindow.asOf,
    ),
    clampDate(
      `${foundation.fyWindow.asOf.slice(0, 7)}`,
      9,
      foundation.fyWindow.asOf,
    ),
    clampDate(
      `${foundation.fyWindow.asOf.slice(0, 7)}`,
      11,
      foundation.fyWindow.asOf,
    ),
    clampDate(
      `${foundation.fyWindow.asOf.slice(0, 7)}`,
      13,
      foundation.fyWindow.asOf,
    ),
    clampDate(
      `${foundation.fyWindow.asOf.slice(0, 7)}`,
      15,
      foundation.fyWindow.asOf,
    ),
  ];
  stmtLines.push(
    `${unmatchedDates[0]},HDFC POS SETTLEMENT PENDING RECON,PG-BATCH-901,0.00,18450.00,`,
    `${unmatchedDates[1]},IMPS RECEIPT UNIDENTIFIED PARTY,IMPS-77412,0.00,12500.00,`,
    `${unmatchedDates[2]},BANK SMS & NEFT CHARGES OCT,CHG-2610,590.00,0.00,`,
    `${unmatchedDates[3]},COURIER ADVANCE UNMATCHED DEBIT,NEFT-99210,4200.00,0.00,`,
    `${unmatchedDates[4]},RAZORPAY RESERVE HOLD RELEASE,RZP-8821,0.00,9800.00,`,
    `${unmatchedDates[5]},ELECTRICITY AUTOPAY DHBVN,AUTO-4410,14850.00,0.00,`,
  );

  await withBusinessDate(foundation.fyWindow.asOf, () =>
    bankService.importStatement(
      accScope,
      hdfcBankId,
      { name: "hdfc-statement.csv", data: stmtLines.join("\n") },
      {
        date: "Date",
        description: "Description",
        reference: "Reference",
        debit: "Debit",
        credit: "Credit",
        balance: "Balance",
      },
    ),
  );

  let bankMatchedCount = 0;
  const importedRows = await bankService.listRows(accScope, hdfcBankId);
  for (const row of importedRows) {
    if (row.status !== "unmatched") continue;
    const suggestions = await bankService.suggest(accScope, row.id);
    const best = suggestions[0];
    if (best && best.score >= 85) {
      const matched = await withBusinessDate(row.txnDate as IsoDate, () =>
        bankService.confirmMatch(accScope, row.id, best.voucherId),
      );
      // Post the matched receipt draft cleanly through kernel so books reflect settled invoice
      await withBusinessDate(row.txnDate as IsoDate, async () => {
        await withTenantTx(sqlClient, companyId, accountantId, (tx) =>
          postVoucher(tx, companyId, accountantId, matched.voucherId),
        );
      });
      bankMatchedCount += 1;
    }
  }

  // (h) GSTR-2B Reconciliation Run (Matched, Value Mismatch, Missing in Books, Missing in 2B)
  const gstr2bPurchases = openPurchaseBills.filter((b) => b.isCurrentFy);
  const b2bDocs: Array<{
    ctin: string;
    trdnm: string;
    inv: Array<{
      inum: string;
      dt: string;
      val: number;
      txval: number;
      igst: number;
      cgst: number;
      sgst: number;
    }>;
  }> = [];

  await withTenantTx(sqlClient, companyId, accountantId, async (tx) => {
    const purRows = await tx.execute<{
      voucher_id: string;
      reference_no: string | null;
      voucher_number: string;
      date: string;
      supplier_gstin: string | null;
      supplier_name: string | null;
      taxable: string;
      cgst: string;
      sgst: string;
      igst: string;
    }>(sql`
      SELECT
        v.id::text AS voucher_id,
        v.reference_no,
        v.voucher_number,
        v.date::text AS date,
        UPPER(MAX(CASE WHEN a.is_party THEN a.gstin END)) AS supplier_gstin,
        MAX(CASE WHEN a.is_party THEN a.name END) AS supplier_name,
        COALESCE(SUM(CASE WHEN NOT a.is_party AND COALESCE(g.reserved_key, '') <> 'duties_taxes' THEN vl.debit - vl.credit ELSE 0 END), 0)::text AS taxable,
        COALESCE(SUM(CASE WHEN a.name ILIKE '%CGST%' THEN vl.debit - vl.credit ELSE 0 END), 0)::text AS cgst,
        COALESCE(SUM(CASE WHEN a.name ILIKE '%SGST%' THEN vl.debit - vl.credit ELSE 0 END), 0)::text AS sgst,
        COALESCE(SUM(CASE WHEN a.name ILIKE '%IGST%' THEN vl.debit - vl.credit ELSE 0 END), 0)::text AS igst
      FROM voucher v
      JOIN voucher_line vl ON vl.voucher_id = v.id AND vl.company_id = v.company_id
      JOIN account a ON a.id = vl.account_id AND a.company_id = v.company_id
      JOIN account_group g ON g.id = a.account_group_id AND g.company_id = a.company_id
      WHERE v.company_id = ${companyId}::uuid
        AND v.voucher_type = 'purchase'
        AND v.status = 'posted'
        AND v.date >= ${foundation.fyWindow.currentFy.startDate}::date
      GROUP BY v.id, v.reference_no, v.voucher_number, v.date
      HAVING MAX(CASE WHEN a.is_party THEN a.gstin END) IS NOT NULL
      ORDER BY v.date ASC
    `);

    const included = purRows.slice(0, Math.max(2, purRows.length - 1)); // omit last 1 -> missing_in_2b
    for (const [idx, r] of included.entries()) {
      const txVal =
        idx === 0
          ? new Decimal(r.taxable).plus("500.00").toNumber() // intentional value_mismatch
          : Number(r.taxable);
      const cg = Number(r.cgst);
      const sg = Number(r.sgst);
      const ig = Number(r.igst);
      b2bDocs.push({
        ctin: r.supplier_gstin!,
        trdnm: r.supplier_name ?? "Supplier",
        inv: [
          {
            inum: r.reference_no || r.voucher_number,
            dt: r.date,
            txval: txVal,
            cgst: cg,
            sgst: sg,
            igst: ig,
            val: Number((txVal + cg + sg + ig).toFixed(2)),
          },
        ],
      });
    }
    // Add 1 supplier invoice in 2B that is NOT in books -> missing_in_books
    const extraGstin = purRows[0]?.supplier_gstin ?? "06AABCS1429B1Z5";
    b2bDocs.push({
      ctin: extraGstin,
      trdnm: "Unrecorded Supplier Invoice",
      inv: [
        {
          inum: "SUP-EXTRA-2B-99",
          dt: foundation.fyWindow.asOf,
          txval: 18000,
          cgst: 1620,
          sgst: 1620,
          igst: 0,
          val: 21240,
        },
      ],
    });
  });

  const gstr2bRes = await withBusinessDate(foundation.fyWindow.asOf, () =>
    reconcileGstr2bJson(accScope, {
      returnPeriod: `${foundation.fyWindow.asOf.slice(5, 7)}${foundation.fyWindow.asOf.slice(0, 4)}`,
      fileName: "gstr2b-showcase.json",
      rawJson: JSON.stringify({ docdata: { b2b: b2bDocs } }),
    }),
  );

  // Final counts from DB
  const voucherStats = await sqlClient<
    {
      voucher_type: string;
      prior_cnt: string;
      cur_cnt: string;
    }[]
  >`
    SELECT
      voucher_type,
      COUNT(*) FILTER (WHERE date <= ${foundation.fyWindow.priorFy.endDate}::date)::text AS prior_cnt,
      COUNT(*) FILTER (WHERE date >= ${foundation.fyWindow.currentFy.startDate}::date)::text AS cur_cnt
    FROM voucher
    WHERE company_id = ${companyId}::uuid
    GROUP BY voucher_type
  `;

  let priorFyVoucherCount = 0;
  let currentFyVoucherCount = 0;
  const voucherTypesPresent: string[] = [];
  for (const row of voucherStats) {
    voucherTypesPresent.push(row.voucher_type);
    priorFyVoucherCount += Number(row.prior_cnt);
    currentFyVoucherCount += Number(row.cur_cnt);
  }

  const demoComms = listDemoCommunications().filter(
    (c) =>
      c.companyName === foundation.companyName ||
      c.recipient.includes("customer.demo.example") ||
      c.recipient.includes("9800010001"),
  );
  const unmatchedRows = (
    await bankService.listRows(accScope, hdfcBankId)
  ).filter((r) => r.status === "unmatched");

  void gstr2bPurchases;

  return {
    totalVouchersPosted: priorFyVoucherCount + currentFyVoucherCount,
    priorFyVoucherCount,
    currentFyVoucherCount,
    voucherTypesPresent,
    fyCloseVoucherNumber,
    amendedOriginalVoucherId,
    amendedReplacementVoucherId,
    rentJournalVoucherIds,
    eInvoiceGeneratedCount,
    eInvoiceCancelledCount,
    eWayGeneratedCount,
    bankMatchedCount,
    bankUnmatchedCount: unmatchedRows.length,
    gstr2bRunId: gstr2bRes.runId,
    communicationCount: demoComms.length,
  };
}
