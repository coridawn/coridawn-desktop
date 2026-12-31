import type { IsoDate } from "../../../packages/contracts/src/index";
import { createPrng, deterministicUuid } from "../framework/prng";
import { makeValidGstin } from "../framework/safety";
import {
  addDaysClamped,
  assertBalancedLines,
  buildTrailingMonthWindows,
  buildVoucherSummary,
  computeGstBreakdown,
  computeTdsDetail,
  deterministicIrn,
  fmtMoney,
  fmtQty,
  mulMoney,
  pickDayInMonth,
} from "./ledger-math";
import {
  MoneyDecimal,
  type DemoCompanyDataset,
  type DemoGeneratedVoucher,
  type DemoGstr2bMismatch,
  type DemoLedgerLine,
} from "./types";

const SUPPLIER_STATE_CODE = "27"; // Maharashtra

const GODOWNS = [
  { code: "MUM-HUB", name: "Mumbai Central Hub (Bhiwandi)" },
  { code: "PUN-DEPOT", name: "Pune Cold-Chain Depot" },
  { code: "DEL-SAT", name: "Delhi NCR Satellite Godown" },
] as const;

const FMCG_SKUS = [
  {
    sku: "FMCG-001",
    name: "Cold-Pressed Groundnut Oil 1L",
    hsn: "1508",
    gstRate: "5",
    buyRate: "145.00",
    sellRate: "198.00",
    unit: "Btl",
    shelfDays: 270,
  },
  {
    sku: "FMCG-002",
    name: "Organic Basmati Rice 5kg",
    hsn: "1006",
    gstRate: "5",
    buyRate: "420.00",
    sellRate: "560.00",
    unit: "Bag",
    shelfDays: 365,
  },
  {
    sku: "FMCG-003",
    name: "Artisan Filter Coffee 250g",
    hsn: "0901",
    gstRate: "5",
    buyRate: "165.00",
    sellRate: "245.00",
    unit: "Pck",
    shelfDays: 180,
  },
  {
    sku: "FMCG-004",
    name: "Almond Protein Bar Box (12s)",
    hsn: "1904",
    gstRate: "18",
    buyRate: "280.00",
    sellRate: "420.00",
    unit: "Box",
    shelfDays: 150,
  },
  {
    sku: "FMCG-005",
    name: "Natural Liquid Handwash 500ml",
    hsn: "3401",
    gstRate: "18",
    buyRate: "92.00",
    sellRate: "149.00",
    unit: "Btl",
    shelfDays: 540,
  },
  {
    sku: "FMCG-006",
    name: "Herbal Dishwash Gel 1L",
    hsn: "3402",
    gstRate: "18",
    buyRate: "110.00",
    sellRate: "175.00",
    unit: "Btl",
    shelfDays: 540,
  },
] as const;

const B2B_CUSTOMERS = [
  { name: "Sahyadri Supermart Chain", stateCode: "27", creditDays: 30 },
  { name: "Deccan Wholesale Foods", stateCode: "29", creditDays: 45 },
  { name: "Indraprastha Retail Mart", stateCode: "07", creditDays: 30 },
  { name: "Gujarat Fresh Mart LLP", stateCode: "24", creditDays: 21 },
] as const;

const SUPPLIERS = [
  {
    name: "Saurashtra Agro Mills",
    stateCode: "24",
    gstin: makeValidGstin("24AABCS4411K1Z"),
  },
  {
    name: "Kaveri Foods & Spices",
    stateCode: "27",
    gstin: makeValidGstin("27AABCK8822L1Z"),
  },
  {
    name: "Narmada Hygiene Labs",
    stateCode: "27",
    gstin: makeValidGstin("27AABCN3399M1Z"),
  },
] as const;

export function buildFmcgDistributorDataset(params: {
  asOf: IsoDate;
  seed: number;
  months: number;
}): DemoCompanyDataset {
  const prng = createPrng(params.seed + 101, "fmcg-distributor");
  const windows = buildTrailingMonthWindows(params.asOf, params.months);
  const vouchers: DemoGeneratedVoucher[] = [];
  const gstr2bMismatches: DemoGstr2bMismatch[] = [];
  let seq = 1;

  const pushVoucher = (
    input: Omit<DemoGeneratedVoucher, "id" | "totalDebit" | "totalCredit">,
  ) => {
    const totals = assertBalancedLines(input.voucherNumber, input.lines);
    vouchers.push({
      id: deterministicUuid("fmcg-voucher", input.voucherNumber),
      ...input,
      ...totals,
    });
  };

  for (const win of windows) {
    const mIdx = win.index + 1;
    const batchSuffix = win.monthKey.replace("-", "");

    // 1. Purchase with batch & expiry + 3 intentional GSTR-2B mismatches in recent months
    const supplier = SUPPLIERS[win.index % SUPPLIERS.length]!;
    const pSku = FMCG_SKUS[win.index % FMCG_SKUS.length]!;
    const pQty = 120 + prng.nextInt(20, 80);
    const pTaxable = mulMoney(pQty, pSku.buyRate);
    const pGst = computeGstBreakdown({
      supplyType: "b2b",
      supplierStateCode: supplier.stateCode,
      placeOfSupplyStateCode: SUPPLIER_STATE_CODE,
      hsnSac: pSku.hsn,
      gstRatePercent: pSku.gstRate,
      taxableValue: pTaxable,
    });
    const pDate = pickDayInMonth(win, 4);
    const pNo = `APX/PUR/${String(seq++).padStart(4, "0")}`;
    const pExpiry = addDaysClamped(pDate, pSku.shelfDays, "2028-12-31");

    const pLines: DemoLedgerLine[] = [
      {
        accountCode: "5010",
        accountName: "FMCG Merchandise Purchases",
        debit: pGst.taxableValue,
        credit: "0.00",
        narration: `${pSku.name} (${pQty} ${pSku.unit})`,
      },
    ];
    if (pGst.isInterState) {
      pLines.push({
        accountCode: "1330",
        accountName: "Input IGST",
        debit: pGst.igst,
        credit: "0.00",
        narration: `IGST @ ${pSku.gstRate}%`,
      });
    } else {
      pLines.push(
        {
          accountCode: "1310",
          accountName: "Input CGST",
          debit: pGst.cgst,
          credit: "0.00",
          narration: `CGST @ ${new MoneyDecimal(pSku.gstRate).div(2).toString()}%`,
        },
        {
          accountCode: "1320",
          accountName: "Input SGST",
          debit: pGst.sgst,
          credit: "0.00",
          narration: `SGST @ ${new MoneyDecimal(pSku.gstRate).div(2).toString()}%`,
        },
      );
    }
    pLines.push({
      accountCode: "2010",
      accountName: supplier.name,
      debit: "0.00",
      credit: pGst.totalInvoiceValue,
      narration: `Purchase bill ${pNo}`,
    });

    pushVoucher({
      voucherNumber: pNo,
      voucherType: "purchase",
      date: pDate,
      monthKey: win.monthKey,
      partyName: supplier.name,
      narration: `Stock purchase ${pSku.name} batch B-${batchSuffix}-${mIdx}`,
      isInvoice: true,
      gst: pGst,
      stockLines: [
        {
          sku: pSku.sku,
          itemName: pSku.name,
          godownCode: "MUM-HUB",
          batchNo: `B-${batchSuffix}-${String(mIdx).padStart(2, "0")}`,
          expiryDate: pExpiry,
          quantity: fmtQty(pQty),
          unit: pSku.unit,
          rate: pSku.buyRate,
          amount: pTaxable,
          direction: "in",
        },
      ],
      lines: pLines,
    });

    // Inject exactly 3 intentional GSTR-2B mismatches in the last 3 completed months
    if (win.index >= params.months - 3) {
      const mismatchKind =
        win.index === params.months - 3
          ? "amount_mismatch"
          : win.index === params.months - 2
            ? "missing_in_2b"
            : "period_mismatch";
      const booksTax = new MoneyDecimal(pGst.totalTax);
      const portalTax =
        mismatchKind === "amount_mismatch"
          ? booksTax
              .minus("180.00")
              .toDecimalPlaces(2, MoneyDecimal.ROUND_HALF_UP)
          : new MoneyDecimal("0.00");
      gstr2bMismatches.push({
        mismatchId: `G2B-MM-${gstr2bMismatches.length + 1}`,
        voucherNumber: pNo,
        supplierGstin: supplier.gstin,
        reason: mismatchKind,
        booksTaxAmount: fmtMoney(booksTax),
        portalTaxAmount: fmtMoney(portalTax),
        variance: fmtMoney(booksTax.minus(portalTax)),
      });
    }

    // 2. Inter-godown stock transfer (MUM-HUB -> PUN-DEPOT / DEL-SAT)
    const destGodown = win.index % 2 === 0 ? "PUN-DEPOT" : "DEL-SAT";
    const tQty = 40;
    const tAmt = mulMoney(tQty, pSku.buyRate);
    const tNo = `APX/TRN/${String(seq++).padStart(4, "0")}`;
    pushVoucher({
      voucherNumber: tNo,
      voucherType: "stock_journal",
      date: pickDayInMonth(win, 7),
      monthKey: win.monthKey,
      partyName: null,
      narration: `Inter-godown transfer MUM-HUB -> ${destGodown} for batch B-${batchSuffix}-${mIdx}`,
      isInvoice: false,
      stockLines: [
        {
          sku: pSku.sku,
          itemName: pSku.name,
          godownCode: "MUM-HUB",
          toGodownCode: destGodown,
          batchNo: `B-${batchSuffix}-${String(mIdx).padStart(2, "0")}`,
          expiryDate: pExpiry,
          quantity: fmtQty(tQty),
          unit: pSku.unit,
          rate: pSku.buyRate,
          amount: tAmt,
          direction: "transfer",
        },
      ],
      lines: [
        {
          accountCode: `1400-${destGodown}`,
          accountName: `Stock-in-Hand (${destGodown})`,
          debit: tAmt,
          credit: "0.00",
          narration: `Transfer in from MUM-HUB`,
        },
        {
          accountCode: "1400-MUM-HUB",
          accountName: "Stock-in-Hand (MUM-HUB)",
          debit: "0.00",
          credit: tAmt,
          narration: `Transfer out to ${destGodown}`,
        },
      ],
    });

    // 3. B2B GST Sale with mock e-Invoice IRN + receipt
    const customer = B2B_CUSTOMERS[win.index % B2B_CUSTOMERS.length]!;
    const sSku = FMCG_SKUS[(win.index + 1) % FMCG_SKUS.length]!;
    const sQty = 90 + prng.nextInt(15, 65);
    const sTaxable = mulMoney(sQty, sSku.sellRate);
    const sGst = computeGstBreakdown({
      supplyType: "b2b",
      supplierStateCode: SUPPLIER_STATE_CODE,
      placeOfSupplyStateCode: customer.stateCode,
      hsnSac: sSku.hsn,
      gstRatePercent: sSku.gstRate,
      taxableValue: sTaxable,
    });
    const sDate = pickDayInMonth(win, 11);
    const sNo = `APX/B2B/${String(seq++).padStart(4, "0")}`;
    const sLines: DemoLedgerLine[] = [
      {
        accountCode: "1200",
        accountName: customer.name,
        debit: sGst.totalInvoiceValue,
        credit: "0.00",
        narration: `B2B sales invoice ${sNo}`,
      },
      {
        accountCode: "4010",
        accountName: "B2B Wholesale Sales",
        debit: "0.00",
        credit: sGst.taxableValue,
        narration: `${sSku.name} (${sQty} ${sSku.unit})`,
      },
    ];
    if (sGst.isInterState) {
      sLines.push({
        accountCode: "2330",
        accountName: "Output IGST",
        debit: "0.00",
        credit: sGst.igst,
        narration: `IGST @ ${sSku.gstRate}%`,
      });
    } else {
      sLines.push(
        {
          accountCode: "2310",
          accountName: "Output CGST",
          debit: "0.00",
          credit: sGst.cgst,
          narration: `CGST @ ${new MoneyDecimal(sSku.gstRate).div(2).toString()}%`,
        },
        {
          accountCode: "2320",
          accountName: "Output SGST",
          debit: "0.00",
          credit: sGst.sgst,
          narration: `SGST @ ${new MoneyDecimal(sSku.gstRate).div(2).toString()}%`,
        },
      );
    }

    pushVoucher({
      voucherNumber: sNo,
      voucherType: "sales",
      date: sDate,
      monthKey: win.monthKey,
      partyName: customer.name,
      narration: `B2B supply to ${customer.name}`,
      isInvoice: true,
      eInvoiceIrn: deterministicIrn("APX", sNo),
      gst: sGst,
      stockLines: [
        {
          sku: sSku.sku,
          itemName: sSku.name,
          godownCode: "MUM-HUB",
          batchNo: `B-${batchSuffix}-${String(mIdx).padStart(2, "0")}`,
          expiryDate: addDaysClamped(sDate, sSku.shelfDays, "2028-12-31"),
          quantity: fmtQty(sQty),
          unit: sSku.unit,
          rate: sSku.sellRate,
          amount: sTaxable,
          direction: "out",
        },
      ],
      lines: sLines,
    });

    // Receipt (leave every 5th month partially open for debtor aging)
    const rDate = addDaysClamped(sDate, 14, params.asOf);
    const rNo = `APX/RCT/${String(seq++).padStart(4, "0")}`;
    const paidAmount =
      win.index % 5 === 0
        ? fmtMoney(new MoneyDecimal(sGst.totalInvoiceValue).times("0.60"))
        : sGst.totalInvoiceValue;
    pushVoucher({
      voucherNumber: rNo,
      voucherType: "receipt",
      date: rDate,
      monthKey: rDate.slice(0, 7),
      partyName: customer.name,
      narration: `NEFT receipt against ${sNo}`,
      isInvoice: false,
      lines: [
        {
          accountCode: "1110",
          accountName: "Demo HDFC Current A/c",
          debit: paidAmount,
          credit: "0.00",
          narration: `Received from ${customer.name}`,
        },
        {
          accountCode: "1200",
          accountName: customer.name,
          debit: "0.00",
          credit: paidAmount,
          narration: `Against ${sNo}`,
        },
      ],
    });

    // 4. B2C Counter / Retail GST Sale (intra-state)
    const b2cSku = FMCG_SKUS[(win.index + 2) % FMCG_SKUS.length]!;
    const b2cQty = 28 + prng.nextInt(5, 22);
    const b2cTaxable = mulMoney(b2cQty, b2cSku.sellRate);
    const b2cGst = computeGstBreakdown({
      supplyType: "b2c",
      supplierStateCode: SUPPLIER_STATE_CODE,
      placeOfSupplyStateCode: SUPPLIER_STATE_CODE,
      hsnSac: b2cSku.hsn,
      gstRatePercent: b2cSku.gstRate,
      taxableValue: b2cTaxable,
    });
    const b2cNo = `APX/B2C/${String(seq++).padStart(4, "0")}`;
    pushVoucher({
      voucherNumber: b2cNo,
      voucherType: "sales",
      date: pickDayInMonth(win, 18),
      monthKey: win.monthKey,
      partyName: "Walk-in Retail Customers",
      narration: `B2C retail batch sale (${b2cSku.name})`,
      isInvoice: true,
      gst: b2cGst,
      lines: [
        {
          accountCode: "1120",
          accountName: "UPI Settlement Account",
          debit: b2cGst.totalInvoiceValue,
          credit: "0.00",
          narration: `UPI POS collection ${b2cNo}`,
        },
        {
          accountCode: "4020",
          accountName: "B2C Retail Sales",
          debit: "0.00",
          credit: b2cGst.taxableValue,
          narration: `B2C taxable value`,
        },
        {
          accountCode: "2310",
          accountName: "Output CGST",
          debit: "0.00",
          credit: b2cGst.cgst,
          narration: `CGST`,
        },
        {
          accountCode: "2320",
          accountName: "Output SGST",
          debit: "0.00",
          credit: b2cGst.sgst,
          narration: `SGST`,
        },
      ],
    });

    // 5. Freight Expense with TDS 194C (quarterly / alternate months 194J too)
    const isProfessional = win.index % 2 === 1;
    const tdsSection = isProfessional ? "194J" : "194C";
    const tdsRate = isProfessional ? "10" : "2";
    const expBase = isProfessional ? "35000.00" : "18500.00";
    const tds = computeTdsDetail({
      section: tdsSection,
      deducteePan: isProfessional ? "AAACV1234F" : "AABCT5678G",
      baseAmount: expBase,
      ratePercent: tdsRate,
    });
    const expNo = `APX/EXP/${String(seq++).padStart(4, "0")}`;
    pushVoucher({
      voucherNumber: expNo,
      voucherType: "journal",
      date: pickDayInMonth(win, 24),
      monthKey: win.monthKey,
      partyName: isProfessional ? "Mehta Tax Advisory" : "VRL Cold Logistics",
      narration: isProfessional
        ? `Monthly GST compliance retainer (TDS 194J)`
        : `Inter-city cold-chain freight (TDS 194C)`,
      isInvoice: false,
      tds,
      lines: [
        {
          accountCode: isProfessional ? "5410" : "5310",
          accountName: isProfessional
            ? "Professional Fees"
            : "Freight & Forwarding",
          debit: tds.baseAmount,
          credit: "0.00",
          narration: `Expense accrual ${expNo}`,
        },
        {
          accountCode: "2410",
          accountName: `TDS Payable - ${tdsSection}`,
          debit: "0.00",
          credit: tds.tdsAmount,
          narration: `TDS @ ${tdsRate}%`,
        },
        {
          accountCode: "2090",
          accountName: isProfessional
            ? "Mehta Tax Advisory"
            : "VRL Cold Logistics",
          debit: "0.00",
          credit: tds.netPayable,
          narration: `Net payable after TDS`,
        },
      ],
    });
  }

  return {
    key: "fmcg_distributor",
    slug: "apex-distributors",
    companyId: deterministicUuid("company", "apex-distributors"),
    legalName: "Apex Precision Distributors Pvt. Ltd.",
    tradeName: "Apex Distributors",
    gstin: makeValidGstin("27AABCA9021D1Z"),
    stateCode: SUPPLIER_STATE_CODE,
    archetype: "FMCG / B2B & B2C Wholesale Distributor",
    monthsCovered: windows.length,
    fromDate: windows[0]!.firstDay,
    toDate: windows[windows.length - 1]!.lastDay,
    godowns: GODOWNS,
    gstr2bMismatches,
    vouchers,
    summary: buildVoucherSummary(vouchers),
  };
}
