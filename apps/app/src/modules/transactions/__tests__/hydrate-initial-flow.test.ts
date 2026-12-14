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
        rate: "49.00",
        amount: "49.00",
        discount: "0.00",
        hsnSac: "8482",
        gstRate: null,
        isDeemedPositive: false,
        isFreeOfCost: false,
        narration: null,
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
});
