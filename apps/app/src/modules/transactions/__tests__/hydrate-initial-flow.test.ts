import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { resolveEntryFlow } from "@coridawn/services/transactions/flows";
import type { FlowAccount } from "@coridawn/services/transactions";
import type {
  InventoryMasters,
  VoucherDetail,
} from "@/app/(shell)/vouchers/actions";
import type { TaxRateOption } from "../components/entry-flow/types";
import {
  hydrateFlowStateFromVoucher,
  rescaleFlowLineAllocations,
} from "../hydrate-initial-flow";
import {
  buildCentrePickerSuggestions,
  buildInlineBundleSummary,
  computeDiscountFromPercent,
  computeDiscountPercentFromAmount,
  decimalToPaise,
  formatAllocationBreakdownLines,
  formatLineDimensionPill,
  isLineCostCentreNotApplicable,
} from "../components/entry-flow/v3/paper/LineTable/line-dimensions";

const accounts: FlowAccount[] = [
  {
    id: "acc-walkin",
    name: "Walk-in / Cash Customer",
    isParty: true,
    partyType: "debtor",
    reservedKey: null,
    nature: "assets",
    balance: "0.00",
    balanceType: "Dr",
    creditPeriodDays: 0,
    stateCode: "29",
    gstin: null,
  },
  {
    id: "acc-sales",
    name: "Sales Account",
    isParty: false,
    partyType: null,
    reservedKey: "sales_accounts",
    nature: "income",
    balance: "0.00",
    balanceType: "Cr",
    creditPeriodDays: null,
    stateCode: null,
    gstin: null,
  },
  {
    id: "acc-cgst",
    name: "Output CGST",
    isParty: false,
    partyType: null,
    reservedKey: "duties_and_taxes",
    nature: "liabilities",
    balance: "0.00",
    balanceType: "Cr",
    creditPeriodDays: null,
    stateCode: null,
    gstin: null,
  },
  {
    id: "acc-sgst",
    name: "Output SGST",
    isParty: false,
    partyType: null,
    reservedKey: "duties_and_taxes",
    nature: "liabilities",
    balance: "0.00",
    balanceType: "Cr",
    creditPeriodDays: null,
    stateCode: null,
    gstin: null,
  },
  {
    id: "acc-roundoff",
    name: "Round Off",
    isParty: false,
    partyType: null,
    reservedKey: null,
    nature: "income",
    balance: "0.00",
    balanceType: "Cr",
    creditPeriodDays: null,
    stateCode: null,
    gstin: null,
  },
  {
    id: "acc-cash",
    name: "Cash",
    isParty: false,
    partyType: null,
    reservedKey: "cash_in_hand",
    nature: "assets",
    balance: "0.00",
    balanceType: "Dr",
    creditPeriodDays: null,
    stateCode: null,
    gstin: null,
  },
  {
    id: "acc-bank",
    name: "HDFC Bank",
    isParty: false,
    partyType: null,
    reservedKey: "bank_accounts",
    nature: "assets",
    balance: "0.00",
    balanceType: "Dr",
    creditPeriodDays: null,
    stateCode: null,
    gstin: null,
  },
];

const stockItems: InventoryMasters["stockItems"] = [
  {
    id: "item-bearing",
    name: "Chrome Steel Ball Bearing 6204ZZ",
    itemType: "stock",
    baseUnit: "Pcs",
    hsnSac: "8482",
    gstRate: "18.00",
    standardSellingPrice: "49.00",
    standardCost: "20.00",
    incomeAccountId: "acc-sales",
    expenseAccountId: null,
    allowNegativeStock: true,
    currentStock: "10.0000",
    isActive: true,
    reorderLevel: null,
  },
];

const taxRates: TaxRateOption[] = [
  {
    id: "tax-0",
    label: "GST 0%",
    rate: "0.00",
    cess: "0.00",
    verified: true,
    devPlaceholder: false,
  },
  {
    id: "tax-5",
    label: "GST 5%",
    rate: "5.00",
    cess: "0.00",
    verified: true,
    devPlaceholder: false,
  },
  {
    id: "tax-18",
    label: "GST 18%",
    rate: "18.00",
    cess: "0.00",
    verified: true,
    devPlaceholder: false,
  },
];

function baseVoucherDetail(
  overrides?: Partial<VoucherDetail["voucher"]>,
): VoucherDetail {
  return {
    voucher: {
      id: "v-orig",
      companyId: "comp-1",
      creditDays: null,
      dueDate: null,
      dueDateSource: null,
      voucherType: "sales",
      voucherNumber: "INV/0004",
      draftRef: null,
      customVoucherNumber: false,
      date: "2026-11-15",
      narration: "Walk-in sale",
      status: "posted",
      reversalReason: null,
      cancelReason: null,
      cancelledAt: null,
      cancelledBy: null,
      noteReasonCode: null,
      originalInvoiceLinks: [],
      referenceId: null,
      sourceVoucherId: null,
      createdBy: "u-1",
      sourceGuid: null,
      voucherTypeName: "Sales",
      voucherSubtype: null,
      partyName: "Walk-in / Cash Customer",
      partyGstin: null,
      placeOfSupply: "29",
      effectiveDate: null,
      referenceNo: "INV/26-27/0001",
      referenceDate: null,
      totalAmount: "58.00",
      roundOff: "0.18",
      isInvoice: true,
      isCancelled: false,
      isOptional: false,
      isPostDated: false,
      source: "manual",
      sourceRef: null,
      sourceConfidence: null,
      supplierDupKey: null,
      fyKey: null,
      duplicateOverrideReason: null,
      importJobId: null,
      purchaseOrderId: null,
      grnId: null,
      isServiceVoucher: false,
      isReverseCharge: false,
      challanNo: null,
      challanDate: null,
      rcmSourceVoucherIds: [],
      serviceBillingMode: null,
      serviceMilestoneLabel: null,
      defaultCostCentreId: null,
      defaultProfitCentreId: null,
      customDocumentTypeId: null,
      customFieldsJson: null,
      poNumber: null,
      terms: null,
      supplyCategory: null,
      placeOfSupplyStateCode: null,
      billingAddress: null,
      shippingAddress: null,
      transportDetails: null,
      createdAt: new Date("2026-11-15T00:00:00Z"),
      updatedAt: new Date("2026-11-15T00:00:00Z"),
      ...overrides,
    },
    lines: [
      {
        id: "vl-party",
        companyId: "comp-1",
        voucherId: "v-orig",
        accountId: "acc-walkin",
        debit: "58.00",
        credit: "0.00",
        narration: null,
        ledgerName: "Walk-in / Cash Customer",
        isParty: true,
        isDeemedPositive: true,
        gstRate: null,
        taxAmount: null,
        costCentreName: null,
        profitCentreId: null,
        profitCentreSource: null,
        internalOrderId: null,
        costCategoryValuesJson: null,
        godownId: null,
        itcEligibility: null,
        tdsSection: null,
        tdsRate: null,
        discountAmount: null,
        discountPercent: null,
        createdAt: new Date(),
      },
      {
        id: "vl-sales",
        companyId: "comp-1",
        voucherId: "v-orig",
        accountId: "acc-sales",
        debit: "0.00",
        credit: "49.00",
        narration: "Chrome Steel Ball Bearing 6204ZZ",
        ledgerName: "Sales Account",
        isParty: false,
        isDeemedPositive: false,
        gstRate: null,
        taxAmount: null,
        costCentreName: null,
        profitCentreId: null,
        profitCentreSource: null,
        internalOrderId: null,
        costCategoryValuesJson: null,
        godownId: null,
        itcEligibility: null,
        tdsSection: null,
        tdsRate: null,
        discountAmount: null,
        discountPercent: null,
        createdAt: new Date(),
      },
      {
        id: "vl-cgst",
        companyId: "comp-1",
        voucherId: "v-orig",
        accountId: "acc-cgst",
        debit: "0.00",
        credit: "4.41",
        narration: null,
        ledgerName: "Output CGST",
        isParty: false,
        isDeemedPositive: false,
        gstRate: null,
        taxAmount: null,
        costCentreName: null,
        profitCentreId: null,
        profitCentreSource: null,
        internalOrderId: null,
        costCategoryValuesJson: null,
        godownId: null,
        itcEligibility: null,
        tdsSection: null,
        tdsRate: null,
        discountAmount: null,
        discountPercent: null,
        createdAt: new Date(),
      },
      {
        id: "vl-sgst",
        companyId: "comp-1",
        voucherId: "v-orig",
        accountId: "acc-sgst",
        debit: "0.00",
        credit: "4.41",
        narration: null,
        ledgerName: "Output SGST",
        isParty: false,
        isDeemedPositive: false,
        gstRate: null,
        taxAmount: null,
        costCentreName: null,
        profitCentreId: null,
        profitCentreSource: null,
        internalOrderId: null,
        costCategoryValuesJson: null,
        godownId: null,
        itcEligibility: null,
        tdsSection: null,
        tdsRate: null,
        discountAmount: null,
        discountPercent: null,
        createdAt: new Date(),
      },
      {
        id: "vl-roundoff",
        companyId: "comp-1",
        voucherId: "v-orig",
        accountId: "acc-roundoff",
        debit: "0.00",
        credit: "0.18",
        narration: null,
        ledgerName: "Round Off",
        isParty: false,
        isDeemedPositive: false,
        gstRate: null,
        taxAmount: null,
        costCentreName: null,
        profitCentreId: null,
        profitCentreSource: null,
        internalOrderId: null,
        costCategoryValuesJson: null,
        godownId: null,
        itcEligibility: null,
        tdsSection: null,
        tdsRate: null,
        discountAmount: null,
        discountPercent: null,
        createdAt: new Date(),
      },
    ],
    stockLines: [
      {
        id: "sl-1",
        companyId: "comp-1",
        voucherId: "v-orig",
        stockItemId: "item-bearing",
        stockItemName: "Chrome Steel Ball Bearing 6204ZZ",
        godownId: "godown-main",
        godownName: "Main godown",
        batchName: null,
        serialNumber: null,
        manufacturingDate: null,
        expiryDate: null,
        quantity: "1.0000",
        billedQuantity: "1.0000",
        unitSymbol: "Pcs",
        enteredQty: "1.0000",
        enteredUnitId: null,
        enteredUnitSymbol: "Pcs",
        conversionFactor: "1.000000",
        baseQty: "1.0000",
        ratePerEnteredUnit: "49.00",
        rate: "49.00",
        amount: "49.00",
        discount: "0.00",
        hsnSac: "8482",
        gstRate: null,
        isDeemedPositive: false,
        isFreeOfCost: false,
        narration: null,
        accountId: null,
        profitCentreId: null,
        costCentreId: null,
        internalOrderId: null,
        itcEligibility: null,
        tdsSection: null,
        tdsRate: null,
        discountPercent: null,
        discountType: null,
        discountValue: null,
        freeQty: "0.0000",
        sourceOrderLineId: null,
        sourceGrnLineId: null,
        sourceChallanLineId: null,
        importJobId: null,
        createdAt: new Date(),
      },
    ],
    billAllocations: [],
  };
}

describe("hydrateFlowStateFromVoucher", () => {
  it("hydrates posted sales invoice for Studio amend mode with item, party, tax slab, and godown", () => {
    const flow = resolveEntryFlow("sales")!;
    const detail = baseVoucherDetail();

    const state = hydrateFlowStateFromVoucher({
      detail,
      flow,
      mode: "amend",
      accounts,
      stockItems,
      taxRates,
      defaultLedger: "acc-sales",
      companyStateCode: "29",
    });

    assert.equal(state.partyAccountId, "acc-walkin");
    assert.equal(state.date, "2026-11-15");
    assert.equal(state.placeOfSupplyStateCode, "29");
    assert.equal(state.selectedGodownId, "godown-main");
    assert.equal(state.isCustomVoucherNumber, false);
    assert.equal(state.settlementMode, "paid_full");
    assert.equal(state.items.length, 1);
    assert.equal(state.items[0]?.stockItemId, "item-bearing");
    assert.equal(state.items[0]?.quantity, "1");
    assert.equal(state.items[0]?.rate, "49.00");
    assert.equal(state.items[0]?.taxRateId, "tax-18");
    assert.equal(state.lineMeta[state.items[0]!.key]?.hsnSac, "8482");
  });

  it("infers item line and 18% GST slab when legacy voucher has no stockLines", () => {
    const flow = resolveEntryFlow("sales")!;
    const detail = baseVoucherDetail();
    detail.stockLines = [];

    const state = hydrateFlowStateFromVoucher({
      detail,
      flow,
      mode: "amend",
      accounts,
      stockItems,
      taxRates,
      defaultLedger: "acc-sales",
      companyStateCode: "29",
    });

    assert.equal(state.items.length, 1);
    assert.equal(state.items[0]?.stockItemId, "item-bearing");
    assert.equal(state.items[0]?.rate, "49.00");
    assert.equal(state.items[0]?.taxRateId, "tax-18");
  });

  it("hydrates contra transfers with from/to accounts and journal adjustment lines", () => {
    const contraFlow = resolveEntryFlow("contra")!;
    const contraDetail = baseVoucherDetail({
      voucherType: "contra",
      voucherNumber: "CNT/0001",
      totalAmount: "5000.00",
    });
    contraDetail.stockLines = [];
    contraDetail.lines = [
      {
        ...contraDetail.lines[0]!,
        accountId: "acc-bank",
        ledgerName: "HDFC Bank",
        debit: "5000.00",
        credit: "0.00",
        isParty: false,
      },
      {
        ...contraDetail.lines[1]!,
        accountId: "acc-cash",
        ledgerName: "Cash",
        debit: "0.00",
        credit: "5000.00",
        isParty: false,
      },
    ];

    const contraState = hydrateFlowStateFromVoucher({
      detail: contraDetail,
      flow: contraFlow,
      mode: "amend",
      accounts,
      stockItems,
      taxRates,
      defaultLedger: "acc-sales",
      companyStateCode: "29",
    });

    assert.equal(contraState.cashAccountId, "acc-cash");
    assert.equal(contraState.toAccountId, "acc-bank");
    assert.equal(contraState.amount, "5000.00");
  });

  it("clones posted sales and resale purchase vouchers while enforcing resale Cost Centre guard", () => {
    const purchaseFlow = resolveEntryFlow("purchase")!;
    const resaleAccounts: FlowAccount[] = [
      ...accounts,
      {
        id: "acc-purchase",
        name: "Purchase Account",
        isParty: false,
        partyType: null,
        reservedKey: "purchase_accounts",
        nature: "expense",
        balance: "0.00",
        balanceType: "Dr",
        creditPeriodDays: null,
        stateCode: null,
        gstin: null,
        ccApplicability: "not_applicable",
      },
      {
        id: "acc-vendor",
        name: "Paper Mill Vendor",
        isParty: true,
        partyType: "creditor",
        reservedKey: "sundry_creditors",
        nature: "liabilities",
        balance: "0.00",
        balanceType: "Cr",
        creditPeriodDays: 30,
        stateCode: "07",
        gstin: null,
      },
    ];
    const detail = baseVoucherDetail({
      voucherType: "purchase",
      voucherNumber: "PUR/26-27/0010",
      referenceNo: "SUP-INV-77",
      totalAmount: "22500.00",
      defaultCostCentreId: "cc-marketing",
      defaultProfitCentreId: "pc-office",
    });
    detail.lines = [
      {
        id: "vl-party",
        voucherId: detail.voucher.id,
        companyId: detail.voucher.companyId,
        accountId: "acc-vendor",
        ledgerName: "Paper Mill Vendor",
        debit: "0.00",
        credit: "22500.00",
        isParty: true,
        isDeemedPositive: false,
        narration: null,
        costCentreName: null,
        profitCentreId: null,
        profitCentreSource: null,
        gstRate: null,
        taxAmount: null,
        internalOrderId: null,
        costCategoryValuesJson: null,
        godownId: null,
        itcEligibility: null,
        tdsSection: null,
        tdsRate: null,
        discountAmount: null,
        discountPercent: null,
        createdAt: new Date(),
      },
      {
        id: "vl-purch",
        voucherId: detail.voucher.id,
        companyId: detail.voucher.companyId,
        accountId: "acc-purchase",
        ledgerName: "Purchase Account",
        debit: "22500.00",
        credit: "0.00",
        isParty: false,
        isDeemedPositive: true,
        narration: null,
        costCentreName: null,
        profitCentreId: "pc-office",
        profitCentreSource: "stock_item",
        gstRate: "18.00",
        taxAmount: null,
        internalOrderId: null,
        costCategoryValuesJson: null,
        godownId: null,
        itcEligibility: null,
        tdsSection: null,
        tdsRate: null,
        discountAmount: null,
        discountPercent: null,
        createdAt: new Date(),
      },
    ];
    detail.stockLines = [
      {
        ...detail.stockLines[0]!,
        amount: "22500.00",
        quantity: "100",
        rate: "225.00",
      },
    ];
    detail.costCentreAllocations = [
      {
        id: "cca-1",
        voucherLineId: "vl-purch",
        costCategoryId: "cat-1",
        costCategoryName: "Primary",
        costCentreId: "cc-marketing",
        costCentreName: "Marketing",
        amountPaise: 2250000,
        amount: "22500.00",
        sharePercent: "100.0000",
        shareBasis: "derived",
        source: "default",
      },
    ];

    const cloned = hydrateFlowStateFromVoucher({
      detail,
      flow: purchaseFlow,
      mode: "clone",
      accounts: resaleAccounts,
      stockItems: [
        {
          ...stockItems[0]!,
          expenseAccountId: "acc-purchase",
          itemType: "stock",
        },
      ],
      taxRates,
      defaultLedger: "acc-purchase",
      companyStateCode: "07",
      targetDate: "2026-12-14",
    });

    assert.equal(cloned.date, "2026-12-14");
    assert.equal(cloned.voucherNumber, null);
    assert.equal(cloned.reference, "");
    assert.equal(cloned.defaultCostCentreId, null);
    assert.equal(cloned.defaultProfitCentreId, "pc-office");
    assert.equal(cloned.items[0]?.profitCentreId, "pc-office");
    assert.equal(cloned.items[0]?.costCentreAllocations, undefined);
  });

  it("hydrates credit-note-ref from Sales Invoice and rescales partial splits cleanly", () => {
    const returnFlow = resolveEntryFlow("sale-return")!;
    const detail = baseVoucherDetail({
      voucherType: "sales",
      voucherNumber: "INV/26-27/0051",
      totalAmount: "100000.00",
      defaultProfitCentreId: "pc-office",
    });
    detail.lines[1] = {
      ...detail.lines[1]!,
      debit: "0.00",
      credit: "100000.00",
      profitCentreId: "pc-office",
    };
    detail.stockLines[0] = {
      ...detail.stockLines[0]!,
      amount: "100000.00",
      quantity: "100",
      rate: "1000.00",
    };
    detail.costCentreAllocations = [
      {
        id: "cca-s1",
        voucherLineId: detail.lines[1]!.id,
        costCategoryId: "cat-1",
        costCategoryName: "Primary",
        costCentreId: "cc-sales-a",
        costCentreName: "Sales Team A",
        amountPaise: 6000000,
        amount: "60000.00",
        sharePercent: "60.0000",
        shareBasis: "percent",
        source: "user",
      },
      {
        id: "cca-s2",
        voucherLineId: detail.lines[1]!.id,
        costCategoryId: "cat-1",
        costCategoryName: "Primary",
        costCentreId: "cc-sales-b",
        costCentreName: "Sales Team B",
        amountPaise: 4000000,
        amount: "40000.00",
        sharePercent: "40.0000",
        shareBasis: "percent",
        source: "user",
      },
    ];

    const hydrated = hydrateFlowStateFromVoucher({
      detail,
      flow: returnFlow,
      mode: "credit-note-ref",
      accounts,
      stockItems,
      taxRates,
      defaultLedger: "acc-sales",
      companyStateCode: "29",
      targetDate: "2026-12-14",
    });

    assert.equal(hydrated.originalVoucherId, detail.voucher.id);
    assert.equal(hydrated.allocated["INV/26-27/0051"], "100000.00");
    assert.equal(hydrated.items[0]?.profitCentreId, "pc-office");
    assert.equal(hydrated.items[0]?.costCentreAllocations?.length, 2);

    // Partial return of Rs.25,000.00 scales 60%/40% cleanly to Rs.15,000 & Rs.10,000
    const partial = rescaleFlowLineAllocations(
      hydrated.items[0]!.costCentreAllocations,
      2500000,
    );
    assert.equal(partial[0]?.amount, "15000.00");
    assert.equal(partial[1]?.amount, "10000.00");

    // Odd-paise split sums cleanly without losing 1 paisa
    const odd = rescaleFlowLineAllocations(
      hydrated.items[0]!.costCentreAllocations,
      10001,
    );
    const totalPaise = odd.reduce((s, a) => s + (a.amountPaise ?? 0), 0);
    assert.equal(totalPaise, 10001);
  });

  it("hydrates distinct per-line PC/CC/Godown/ITC/TDS/InternalOrder/SourceRefs without collapsing to header", () => {
    const purchaseFlow = resolveEntryFlow("purchase")!;
    const detail = baseVoucherDetail({
      voucherType: "purchase",
      voucherNumber: "PUR/26-27/0099",
      defaultCostCentreId: "cc-header",
      defaultProfitCentreId: "pc-header",
    });
    detail.lines = [
      {
        ...detail.lines[1]!,
        id: "vl-line-1",
        accountId: "acc-sales",
        debit: "1000.00",
        credit: "0.00",
        profitCentreId: "pc-line-1",
        profitCentreSource: "user",
        internalOrderId: "io-line-1",
        costCategoryValuesJson: { "cat-dept": "Ops" },
        godownId: "godown-1",
        itcEligibility: "ineligible_17_5",
        tdsSection: "194C_IND",
        tdsRate: "1.00",
        discountAmount: "50.00",
        discountPercent: "5.0000",
      },
      {
        ...detail.lines[1]!,
        id: "vl-line-2",
        accountId: "acc-sales",
        debit: "2000.00",
        credit: "0.00",
        profitCentreId: "pc-line-2",
        profitCentreSource: "rule",
        internalOrderId: "io-line-2",
        godownId: "godown-2",
        itcEligibility: "capital_goods",
        tdsSection: "194J",
        tdsRate: "10.00",
        discountAmount: "0.00",
        discountPercent: "0.0000",
      },
    ];
    detail.stockLines = [
      {
        ...detail.stockLines[0]!,
        id: "sl-line-1",
        accountId: "acc-sales",
        godownId: "godown-1",
        godownName: "Main Hub",
        amount: "1000.00",
        profitCentreId: "pc-line-1",
        costCentreId: null,
        internalOrderId: "io-line-1",
        itcEligibility: "ineligible_17_5",
        tdsSection: "194C_IND",
        tdsRate: "1.00",
        discountPercent: "5.0000",
        serialNumber: "SN-1001",
        sourceOrderLineId: "po-line-1",
        sourceGrnLineId: "grn-line-1",
        sourceChallanLineId: null,
      },
      {
        ...detail.stockLines[0]!,
        id: "sl-line-2",
        accountId: "acc-sales",
        godownId: "godown-2",
        godownName: "Delhi Depot",
        amount: "2000.00",
        profitCentreId: "pc-line-2",
        costCentreId: null,
        internalOrderId: "io-line-2",
        itcEligibility: "capital_goods",
        tdsSection: "194J",
        tdsRate: "10.00",
        discountPercent: "0.0000",
        serialNumber: "SN-2002",
        sourceOrderLineId: "po-line-2",
        sourceGrnLineId: null,
        sourceChallanLineId: "dc-line-2",
      },
    ];

    const state = hydrateFlowStateFromVoucher({
      detail,
      flow: purchaseFlow,
      mode: "edit-draft",
      accounts,
      stockItems,
      taxRates,
      defaultLedger: "acc-sales",
      companyStateCode: "29",
    });

    assert.equal(state.items.length, 2);
    assert.equal(state.items[0]?.profitCentreId, "pc-line-1");
    assert.equal(state.items[1]?.profitCentreId, "pc-line-2");
    assert.equal(state.items[0]?.godownId, "godown-1");
    assert.equal(state.items[1]?.godownId, "godown-2");
    assert.equal(state.items[0]?.itcEligibility, "ineligible_17_5");
    assert.equal(state.items[1]?.itcEligibility, "capital_goods");
    assert.equal(state.items[0]?.tdsSection, "194C_IND");
    assert.equal(state.items[1]?.tdsSection, "194J");
    assert.equal(state.items[0]?.serialNumber, "SN-1001");
    assert.equal(state.items[0]?.sourceOrderLineId, "po-line-1");
    assert.equal(state.items[0]?.sourceGrnLineId, "grn-line-1");
    assert.equal(state.items[1]?.sourceChallanLineId, "dc-line-2");
    assert.deepEqual(state.items[0]?.costCategoryValues, { "cat-dept": "Ops" });
    assert.equal(state.lineMeta[state.items[0]!.key]?.discountMode, "percent");
  });

  it("computes Decimal.js paise, discount % <-> ₹, resale guard, and zero-UUID dimension pills", () => {
    assert.equal(decimalToPaise("123.455"), 12346);
    assert.deepEqual(computeDiscountFromPercent("2", "500.00", "12.5"), {
      discount: "125.00",
      discountPercent: "12.5",
    });
    assert.deepEqual(
      computeDiscountPercentFromAmount("2", "500.00", "125.00"),
      {
        discount: "125.00",
        discountPercent: "12.5",
      },
    );
    assert.equal(
      isLineCostCentreNotApplicable({
        flowId: "purchase",
        account: { ccApplicability: "not_applicable", reservedKey: null },
        stockItem: null,
      }),
      true,
    );

    const pcUuid = "11111111-1111-4111-8111-111111111111";
    const ccUuid = "22222222-2222-4222-8222-222222222222";
    const whUuid = "33333333-3333-4333-8333-333333333333";
    const pill = formatLineDimensionPill({
      flowId: "sale",
      line: {
        key: "l-1",
        accountId: "acc-sales",
        description: "Bearings",
        quantity: "1",
        rate: "100.00",
        discount: "0.00",
        stockItemId: "item-bearing",
        taxRateId: null,
        profitCentreId: pcUuid,
        costCentreAllocations: [{ costCentreId: ccUuid, percent: "100" }],
        godownId: whUuid,
      },
      godowns: [{ id: whUuid, name: "Main Hub" }],
      cpcContext: {
        enabled: true,
        costCategories: [],
        costCentres: [
          {
            id: ccUuid,
            categoryId: "cat-1",
            categoryName: "Primary",
            parentId: null,
            code: "CC1",
            name: "Paharganj Sales",
            type: "selling",
            ownerUserId: null,
            defaultProfitCentreId: null,
            defaultProfitCentreName: null,
            validFrom: null,
            validTo: null,
            status: "active",
            path: "CC1",
            fullPathLabel: "Paharganj Sales",
            depth: 1,
            sortOrder: 1,
            budgetControlMode: null,
            notes: null,
            mtdActual: "0.00",
            budgetAmount: "0.00",
            budgetUsedPct: null,
            isUsed: false,
          },
        ],
        profitCentres: [
          {
            id: pcUuid,
            parentId: null,
            code: "PC1",
            name: "Office Supplies",
            segmentId: null,
            segmentName: null,
            ownerUserId: null,
            gstin: null,
            godownId: null,
            godownName: null,
            validFrom: null,
            validTo: null,
            status: "active",
            isSystem: false,
            path: "PC1",
            fullPathLabel: "Office Supplies",
            depth: 1,
            sortOrder: 1,
            budgetControlMode: null,
            notes: null,
            mtdActual: "0.00",
            budgetAmount: "0.00",
            budgetUsedPct: null,
            isUsed: false,
          },
        ],
        settings: {
          costProfitCentresEnabled: true,
          envKillSwitchActive: false,
          effectiveEnabled: true,
          trackCostCentres: true,
          trackProfitCentres: true,
          trackCostCategories: false,
          cpcApplyFromDate: null,
          defaultProfitCentreId: null,
          allowMultiCentreSplits: true,
          budgetControlMode: "off",
          cpcDerivationOrder: ["user"],
          cpcSplitRoundingRule: "largest_remainder",
        },
      },
    });
    assert.ok(pill.summary.includes("Office Supplies"));
    assert.ok(pill.summary.includes("Paharganj Sales"));
    assert.ok(pill.summary.includes("Main Hub"));
    assert.equal(pill.summary.includes(pcUuid), false);
    assert.equal(pill.summary.includes(ccUuid), false);
    assert.equal(pill.summary.includes(whUuid), false);
  });

  it("preserves postingType and profitCentreId across allocation hydration and resolves human inline suggestion/tooltip labels without raw UUIDs", () => {
    const pcUuid = "44444444-4444-4444-8444-444444444444";
    const ccStatUuid = "55555555-5555-4555-8555-555555555555";
    const ccRealUuid = "66666666-6666-4666-8666-666666666666";
    const whUuid = "77777777-7777-4777-8777-777777777777";
    const purFlow = resolveEntryFlow("purchase");
    assert.ok(purFlow);

    const voucher = baseVoucherDetail({
      id: "v-pur-roundtrip",
      voucherType: "purchase",
      voucherNumber: "PUR/26-27/0099",
      totalAmount: "15000.00",
    });
    voucher.lines = [
      {
        ...voucher.lines[1]!,
        id: "vl-pur-resale",
        companyId: "comp-1",
        voucherId: "v-pur-roundtrip",
        accountId: "acc-purchase",
        debit: "10000.00",
        credit: "0.00",
        narration: null,
        ledgerName: "Purchase Account",
        isParty: false,
        isDeemedPositive: true,
        gstRate: null,
        taxAmount: null,
        costCentreName: null,
        profitCentreId: pcUuid,
        profitCentreSource: "rule",
        internalOrderId: null,
        itcEligibility: "eligible",
        tdsSection: null,
        tdsRate: null,
        godownId: whUuid,
      },
      {
        ...voucher.lines[1]!,
        id: "vl-pur-freight",
        companyId: "comp-1",
        voucherId: "v-pur-roundtrip",
        accountId: "acc-freight",
        debit: "5000.00",
        credit: "0.00",
        narration: "Inbound freight",
        ledgerName: "Freight Inward",
        isParty: false,
        isDeemedPositive: true,
        gstRate: null,
        taxAmount: null,
        costCentreName: "Admin Team",
        profitCentreId: pcUuid,
        profitCentreSource: "user",
        internalOrderId: null,
        itcEligibility: "input_services",
        tdsSection: "194C",
        tdsRate: "1.00",
        godownId: whUuid,
      },
    ];
    voucher.costCentreAllocations = [
      {
        id: "cca-resale-stat",
        voucherLineId: "vl-pur-resale",
        costCategoryId: "cat-1",
        costCategoryName: "Primary Cost Category",
        costCentreId: ccStatUuid,
        costCentreName: "Procurement Desk",
        amountPaise: 1000000,
        amount: "10000.00",
        sharePercent: "100",
        shareBasis: "percent",
        source: "rule",
        postingType: "STATISTICAL",
        profitCentreId: pcUuid,
      },
      {
        id: "cca-freight-real",
        voucherLineId: "vl-pur-freight",
        costCategoryId: "cat-1",
        costCategoryName: "Primary Cost Category",
        costCentreId: ccRealUuid,
        costCentreName: "Admin Team",
        amountPaise: 500000,
        amount: "5000.00",
        sharePercent: "100",
        shareBasis: "percent",
        source: "user",
        postingType: "REAL",
        profitCentreId: pcUuid,
      },
    ];
    voucher.stockLines = [
      {
        ...voucher.stockLines[0]!,
        stockItemId: "item-bearing",
        stockItemName: "Industrial Bearing",
        godownId: whUuid,
        godownName: "Main Hub",
        quantity: "10.0000",
        unitSymbol: "Nos",
        rate: "1000.00",
        amount: "10000.00",
        accountId: "acc-purchase",
        profitCentreId: pcUuid,
      },
    ];

    const extendedAccounts: FlowAccount[] = [
      ...accounts,
      {
        id: "acc-purchase",
        name: "Purchase Account",
        isParty: false,
        partyType: null,
        reservedKey: "purchase_accounts",
        nature: "expenses",
        balance: "0.00",
        balanceType: "Dr",
        creditPeriodDays: null,
        stateCode: null,
        gstin: null,
      },
      {
        id: "acc-freight",
        name: "Freight Inward",
        isParty: false,
        partyType: null,
        reservedKey: "direct_expenses",
        nature: "expenses",
        balance: "0.00",
        balanceType: "Dr",
        creditPeriodDays: null,
        stateCode: null,
        gstin: null,
      },
    ];

    const hydrated = hydrateFlowStateFromVoucher({
      detail: voucher,
      flow: purFlow,
      mode: "edit-draft",
      accounts: extendedAccounts,
      stockItems,
      taxRates,
      defaultLedger: "acc-purchase",
      companyStateCode: "07",
    });
    assert.equal(hydrated.items.length, 2);
    const itemAlloc = hydrated.items[0]?.costCentreAllocations?.[0] as
      { postingType?: string; profitCentreId?: string } | undefined;
    const freightAlloc = hydrated.items[1]?.costCentreAllocations?.[0] as
      { postingType?: string; profitCentreId?: string } | undefined;
    assert.equal(itemAlloc?.postingType, "STATISTICAL");
    assert.equal(itemAlloc?.profitCentreId, pcUuid);
    assert.equal(freightAlloc?.postingType, "REAL");
    assert.equal(freightAlloc?.profitCentreId, pcUuid);
    assert.equal(hydrated.items[1]?.tdsSection, "194C");

    const breakdown = formatAllocationBreakdownLines(
      [
        {
          costCentreId: ccRealUuid,
          costCentreName: "Admin Team",
          percent: "60",
          amount: "3000.00",
        },
        {
          costCentreId: ccStatUuid,
          costCentreName: "Procurement Desk",
          percent: "40",
          amount: "2000.00",
        },
      ],
      new Map([[ccRealUuid, { name: "Admin Team" }]]),
    );
    assert.deepEqual(breakdown, [
      "Admin Team: 60% · ₹3000.00",
      "Procurement Desk: 40% · ₹2000.00",
    ]);
    assert.equal(breakdown.join("\n").includes(ccRealUuid), false);
    assert.equal(breakdown.join("\n").includes(ccStatUuid), false);

    const makeBundle = (
      overrides: Partial<
        import("../components/entry-flow/v3/paper/LineTable/line-dimensions").ExtendedSmartLineBundleResult
      >,
    ): import("../components/entry-flow/v3/paper/LineTable/line-dimensions").ExtendedSmartLineBundleResult => ({
      lineKey: "l-1",
      enabled: true,
      tier: 0,
      costCentre: null,
      profitCentre: null,
      recommendedCostCentreNa: false,
      naReason: null,
      sharedOverheadNote: null,
      suggestedSplitTemplate: null,
      suggestedLedger: null,
      suggestedGodown: null,
      suggestedPaymentTerms: null,
      warnings: [],
      canSaveAsRule: true,
      aiUsed: false,
      ...overrides,
    });

    const pickerSuggestions = buildCentrePickerSuggestions(
      makeBundle({
        costCentre: {
          id: ccRealUuid,
          name: "Admin Team",
          code: "ADM",
          confidence: 0.96,
          confidenceLabel: "Exact · Rule",
          tier: 0,
          source: "rule",
          reason: "Matched Freight Inward ledger default",
        },
        costCentreCandidates: [
          {
            id: ccRealUuid,
            name: "Admin Team",
            code: "ADM",
            confidence: 0.96,
            confidenceLabel: "Exact · Rule",
            tier: 0,
            source: "rule",
            reason: "Matched Freight Inward ledger default",
          },
        ],
      }),
      "cost_centre",
    );
    assert.equal(pickerSuggestions.length, 1);
    assert.equal(pickerSuggestions[0]?.id, ccRealUuid);
    assert.equal(pickerSuggestions[0]?.confidenceLabel, "Exact · Rule");

    const summary = buildInlineBundleSummary({
      bundle: makeBundle({
        costCentre: {
          id: ccRealUuid,
          name: "Admin Team",
          code: "ADM",
          confidence: 0.96,
          confidenceLabel: "Exact · Rule",
          tier: 0,
          source: "rule",
          reason: "Matched ledger",
        },
        profitCentre: {
          id: pcUuid,
          name: "Office Supplies",
          code: "OFF",
          confidence: 0.95,
          confidenceLabel: "Exact · Item Group",
          tier: 0,
          source: "rule",
          reason: "Derived from item",
        },
      }),
      needsPc: true,
      needsCc: true,
      needsLedger: false,
      needsGodown: false,
      profitCentresById: new Map([[pcUuid, { name: "Office Supplies" }]]),
      costCentresById: new Map([[ccRealUuid, { name: "Admin Team" }]]),
      accountsById: new Map(),
      godownsById: new Map(),
    });
    assert.deepEqual(summary.parts, ["PC: Office Supplies", "CC: Admin Team"]);
    assert.equal(summary.canRemember, true);
    assert.equal(summary.parts.join(" ").includes(pcUuid), false);
    assert.equal(summary.parts.join(" ").includes(ccRealUuid), false);
  });
});
