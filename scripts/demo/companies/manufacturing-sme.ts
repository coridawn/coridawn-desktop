import type { IsoDate } from "../../../packages/contracts/src/index";
import { createPrng, deterministicUuid } from "../framework/prng";
import { makeValidGstin } from "../framework/safety";
import {
  addDaysClamped,
  assertBalancedLines,
  buildTrailingMonthWindows,
  buildVoucherSummary,
  computeGstBreakdown,
  fmtQty,
  mulMoney,
  pickDayInMonth,
} from "./ledger-math";
import {
  MoneyDecimal,
  type DemoCompanyDataset,
  type DemoGeneratedVoucher,
} from "./types";

const HOME_STATE_CODE = "24"; // Gujarat

const GODOWNS = [
  { code: "RM-STORE", name: "Raw Material Store (Rajkot)" },
  { code: "WIP-FLOOR", name: "CNC Assembly Floor (WIP)" },
  { code: "FG-BAY", name: "Finished Goods Dispatch Bay" },
] as const;

const BOM_RECIPES = [
  {
    code: "BOM-VALVE-50",
    finishedSku: "FG-VALVE-50",
    outputQty: "10.0000",
    components: [
      { sku: "RM-BRASS-ROD", qtyPerUnit: "1.5000" },
      { sku: "RM-ORING-KIT", qtyPerUnit: "2.0000" },
    ],
  },
  {
    code: "BOM-FLANGE-100",
    finishedSku: "FG-FLANGE-100",
    outputQty: "5.0000",
    components: [
      { sku: "RM-SS-BILLET", qtyPerUnit: "2.2000" },
      { sku: "RM-BOLT-M12", qtyPerUnit: "8.0000" },
    ],
  },
] as const;

const MSME_VENDORS = [
  {
    name: "Patel Brass Extrusions (MSME)",
    udyamNumber: "UDYAM-GJ-20-0014829",
    category: "small" as const,
    creditLimitDays: 45,
    stateCode: "24",
  },
  {
    name: "Shreeji Fasteners & Springs",
    udyamNumber: "UDYAM-GJ-20-0029310",
    category: "micro" as const,
    creditLimitDays: 45,
    stateCode: "24",
  },
  {
    name: "Bharat Precision Castings",
    udyamNumber: "UDYAM-MH-19-0041205",
    category: "medium" as const,
    creditLimitDays: 45,
    stateCode: "27",
  },
] as const;

export function buildManufacturingSmeDataset(params: {
  asOf: IsoDate;
  seed: number;
  months: number;
}): DemoCompanyDataset {
  const prng = createPrng(params.seed + 202, "manufacturing-sme");
  const windows = buildTrailingMonthWindows(params.asOf, params.months);
  const vouchers: DemoGeneratedVoucher[] = [];
  let seq = 1;

  const pushVoucher = (
    input: Omit<DemoGeneratedVoucher, "id" | "totalDebit" | "totalCredit">,
  ) => {
    const totals = assertBalancedLines(input.voucherNumber, input.lines);
    vouchers.push({
      id: deterministicUuid("mfg-voucher", input.voucherNumber),
      ...input,
      ...totals,
    });
  };

  for (const win of windows) {
    const mIdx = String(win.index + 1).padStart(2, "0");
    const vendor = MSME_VENDORS[win.index % MSME_VENDORS.length]!;
    const bom = BOM_RECIPES[win.index % BOM_RECIPES.length]!;
    const poNumber = `KPC/PO/${win.year}/${mIdx}`;
    const grnNumber = `KPC/GRN/${win.year}/${mIdx}`;
    const billNumber = `KPC/BILL/${String(seq++).padStart(4, "0")}`;

    const rawQty = 80 + prng.nextInt(10, 40);
    const rawRate = win.index % 2 === 0 ? "520.00" : "680.00";
    const taxable = mulMoney(rawQty, rawRate);
    const gst = computeGstBreakdown({
      supplyType: "b2b",
      supplierStateCode: vendor.stateCode,
      placeOfSupplyStateCode: HOME_STATE_CODE,
      hsnSac: "7407",
      gstRatePercent: "18",
      taxableValue: taxable,
    });
    const grnDate = pickDayInMonth(win, 5);
    const billDate = pickDayInMonth(win, 8);
    const threeWayMatchStatus =
      win.index % 7 === 0 ? "price_variance" : "matched";

    // 1. GRN (Receipt Note) — Accrual entry Dr Raw Material Inventory / Cr GRN Clearing
    pushVoucher({
      voucherNumber: grnNumber,
      voucherType: "receipt_note",
      date: grnDate,
      monthKey: win.monthKey,
      partyName: vendor.name,
      narration: `GRN against ${poNumber} (${vendor.udyamNumber})`,
      isInvoice: false,
      procurementRef: {
        poNumber,
        grnNumber,
        billNumber,
        vendorName: vendor.name,
        msmeUdyamNumber: vendor.udyamNumber,
        msmeCategory: vendor.category,
        paymentTermsDays: vendor.creditLimitDays,
        threeWayMatchStatus,
      },
      stockLines: [
        {
          sku: bom.components[0]!.sku,
          itemName: `Raw Component ${bom.components[0]!.sku}`,
          godownCode: "RM-STORE",
          batchNo: `RM-${win.monthKey.replace("-", "")}-${mIdx}`,
          quantity: fmtQty(rawQty),
          unit: "Kg",
          rate: rawRate,
          amount: taxable,
          direction: "in",
        },
      ],
      lines: [
        {
          accountCode: "1410",
          accountName: "Raw Material Inventory",
          debit: taxable,
          credit: "0.00",
          narration: `Goods received on ${grnNumber}`,
        },
        {
          accountCode: "2150",
          accountName: "GRN Clearing Account",
          debit: "0.00",
          credit: taxable,
          narration: `Pending supplier bill for ${poNumber}`,
        },
      ],
    });

    // 2. Purchase Bill (3-way matched against PO + GRN, reverses GRN clearing)
    const billLines = [
      {
        accountCode: "2150",
        accountName: "GRN Clearing Account",
        debit: gst.taxableValue,
        credit: "0.00",
        narration: `Clear GRN ${grnNumber}`,
      },
      ...(gst.isInterState
        ? [
            {
              accountCode: "1330",
              accountName: "Input IGST",
              debit: gst.igst,
              credit: "0.00",
              narration: "Input IGST @ 18%",
            },
          ]
        : [
            {
              accountCode: "1310",
              accountName: "Input CGST",
              debit: gst.cgst,
              credit: "0.00",
              narration: "Input CGST @ 9%",
            },
            {
              accountCode: "1320",
              accountName: "Input SGST",
              debit: gst.sgst,
              credit: "0.00",
              narration: "Input SGST @ 9%",
            },
          ]),
      {
        accountCode: "2020",
        accountName: vendor.name,
        debit: "0.00",
        credit: gst.totalInvoiceValue,
        narration: `MSME 43B(h) due in ${vendor.creditLimitDays}d`,
      },
    ];

    pushVoucher({
      voucherNumber: billNumber,
      voucherType: "purchase",
      date: billDate,
      monthKey: win.monthKey,
      partyName: vendor.name,
      narration: `3-way match bill ${poNumber} -> ${grnNumber} -> ${billNumber}`,
      isInvoice: true,
      gst,
      procurementRef: {
        poNumber,
        grnNumber,
        billNumber,
        vendorName: vendor.name,
        msmeUdyamNumber: vendor.udyamNumber,
        msmeCategory: vendor.category,
        paymentTermsDays: vendor.creditLimitDays,
        threeWayMatchStatus,
      },
      lines: billLines,
    });

    // 3. BOM Manufacturing Stock Journal (RM -> FG)
    const prodCost = new MoneyDecimal(taxable)
      .times("0.75")
      .toDecimalPlaces(2, MoneyDecimal.ROUND_HALF_UP)
      .toFixed(2);
    const sjNo = `KPC/MFG/${String(seq++).padStart(4, "0")}`;
    pushVoucher({
      voucherNumber: sjNo,
      voucherType: "stock_journal",
      date: pickDayInMonth(win, 14),
      monthKey: win.monthKey,
      partyName: null,
      narration: `BOM production run ${bom.code} -> ${bom.finishedSku}`,
      isInvoice: false,
      stockLines: [
        {
          sku: bom.components[0]!.sku,
          itemName: `Component ${bom.components[0]!.sku}`,
          godownCode: "RM-STORE",
          batchNo: `RM-${win.monthKey.replace("-", "")}-${mIdx}`,
          quantity: fmtQty(new MoneyDecimal(rawQty).times("0.75")),
          unit: "Kg",
          rate: rawRate,
          amount: prodCost,
          direction: "out",
        },
        {
          sku: bom.finishedSku,
          itemName: `Finished ${bom.finishedSku}`,
          godownCode: "FG-BAY",
          batchNo: `FG-${win.monthKey.replace("-", "")}-${mIdx}`,
          quantity: fmtQty(bom.outputQty),
          unit: "Nos",
          rate: new MoneyDecimal(prodCost).div(bom.outputQty).toFixed(2),
          amount: prodCost,
          direction: "in",
        },
      ],
      lines: [
        {
          accountCode: "1430",
          accountName: "Finished Goods Inventory",
          debit: prodCost,
          credit: "0.00",
          narration: `BOM output ${bom.code}`,
        },
        {
          accountCode: "1410",
          accountName: "Raw Material Inventory",
          debit: "0.00",
          credit: prodCost,
          narration: `Consumed in ${bom.code}`,
        },
      ],
    });

    // 4. Finished Goods Sale Invoice (B2B OEM customer)
    const saleTaxable = new MoneyDecimal(prodCost)
      .times("1.42")
      .toDecimalPlaces(2, MoneyDecimal.ROUND_HALF_UP)
      .toFixed(2);
    const saleGst = computeGstBreakdown({
      supplyType: "b2b",
      supplierStateCode: HOME_STATE_CODE,
      placeOfSupplyStateCode: win.index % 3 === 0 ? "27" : "24",
      hsnSac: "8481",
      gstRatePercent: "18",
      taxableValue: saleTaxable,
    });
    const saleNo = `KPC/INV/${String(seq++).padStart(4, "0")}`;
    pushVoucher({
      voucherNumber: saleNo,
      voucherType: "sales",
      date: pickDayInMonth(win, 20),
      monthKey: win.monthKey,
      partyName: "Vayu Industrial Systems Ltd",
      narration: `OEM dispatch of ${bom.finishedSku}`,
      isInvoice: true,
      gst: saleGst,
      lines: [
        {
          accountCode: "1200",
          accountName: "Vayu Industrial Systems Ltd",
          debit: saleGst.totalInvoiceValue,
          credit: "0.00",
          narration: `Sales invoice ${saleNo}`,
        },
        {
          accountCode: "4110",
          accountName: "Manufactured Goods Sales",
          debit: "0.00",
          credit: saleGst.taxableValue,
          narration: `OEM finished goods`,
        },
        ...(saleGst.isInterState
          ? [
              {
                accountCode: "2330",
                accountName: "Output IGST",
                debit: "0.00",
                credit: saleGst.igst,
                narration: "Output IGST @ 18%",
              },
            ]
          : [
              {
                accountCode: "2310",
                accountName: "Output CGST",
                debit: "0.00",
                credit: saleGst.cgst,
                narration: "Output CGST @ 9%",
              },
              {
                accountCode: "2320",
                accountName: "Output SGST",
                debit: "0.00",
                credit: saleGst.sgst,
                narration: "Output SGST @ 9%",
              },
            ]),
      ],
    });

    // 5. MSME Vendor Payment (strictly within 45 days for Section 43B(h) compliance)
    const payDate = addDaysClamped(billDate, 28, params.asOf);
    const payNo = `KPC/PMT/${String(seq++).padStart(4, "0")}`;
    pushVoucher({
      voucherNumber: payNo,
      voucherType: "payment",
      date: payDate,
      monthKey: payDate.slice(0, 7),
      partyName: vendor.name,
      narration: `MSME 43B(h) timely settlement of ${billNumber}`,
      isInvoice: false,
      lines: [
        {
          accountCode: "2020",
          accountName: vendor.name,
          debit: gst.totalInvoiceValue,
          credit: "0.00",
          narration: `Paid against ${billNumber}`,
        },
        {
          accountCode: "1110",
          accountName: "Demo ICICI Current A/c",
          debit: "0.00",
          credit: gst.totalInvoiceValue,
          narration: `RTGS payout`,
        },
      ],
    });
  }

  return {
    key: "manufacturing_sme",
    slug: "kora-components",
    companyId: deterministicUuid("company", "kora-components"),
    legalName: "Kora Precision Components Pvt. Ltd.",
    tradeName: "Kora Components",
    gstin: makeValidGstin("24AABCK6109P1Z"),
    stateCode: HOME_STATE_CODE,
    archetype: "Manufacturing SME (BOM, PO->GRN->Bill, MSME Udyam)",
    monthsCovered: windows.length,
    fromDate: windows[0]!.firstDay,
    toDate: windows[windows.length - 1]!.lastDay,
    godowns: GODOWNS,
    bomRecipes: BOM_RECIPES,
    msmeVendors: MSME_VENDORS.map(({ stateCode: _s, ...v }) => v),
    vouchers,
    summary: buildVoucherSummary(vouchers),
  };
}
