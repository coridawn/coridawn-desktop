import Decimal from "decimal.js";
import type { IsoDate } from "../../../packages/contracts/src/index";

/**
 * Configure a dedicated Decimal constructor matching Coridawn Money Law:
 * precision 40, ROUND_HALF_UP, zero JS float arithmetic.
 */
export const MoneyDecimal = Decimal.clone({
  precision: 40,
  rounding: Decimal.ROUND_HALF_UP,
});

export type DemoCompanyKey =
  | "fmcg_distributor"
  | "manufacturing_sme"
  | "services_agency";

export type DemoVoucherType =
  | "sales"
  | "purchase"
  | "receipt"
  | "payment"
  | "journal"
  | "contra"
  | "credit_note"
  | "debit_note"
  | "delivery_note"
  | "receipt_note"
  | "stock_journal";

export interface DemoLedgerLine {
  accountCode: string;
  accountName: string;
  debit: string;
  credit: string;
  narration: string;
  costCentreCode?: string;
  profitCentreCode?: string;
}

export interface DemoGstBreakdown {
  supplyType: "b2b" | "b2c" | "rcm" | "exempt";
  placeOfSupplyStateCode: string;
  supplierStateCode: string;
  isInterState: boolean;
  hsnSac: string;
  gstRatePercent: string;
  taxableValue: string;
  cgst: string;
  sgst: string;
  igst: string;
  totalTax: string;
  totalInvoiceValue: string;
}

export interface DemoTdsDetail {
  section: "194C" | "194J";
  deducteePan: string;
  baseAmount: string;
  ratePercent: string;
  tdsAmount: string;
  netPayable: string;
}

export interface DemoStockBatchLine {
  sku: string;
  itemName: string;
  godownCode: string;
  toGodownCode?: string;
  batchNo: string;
  expiryDate?: IsoDate;
  quantity: string;
  unit: string;
  rate: string;
  amount: string;
  direction: "in" | "out" | "transfer";
}

export interface DemoGstr2bMismatch {
  mismatchId: string;
  voucherNumber: string;
  supplierGstin: string;
  reason: "amount_mismatch" | "missing_in_2b" | "period_mismatch";
  booksTaxAmount: string;
  portalTaxAmount: string;
  variance: string;
}

export interface DemoProcurementFlowRef {
  poNumber: string;
  grnNumber: string;
  billNumber: string;
  vendorName: string;
  msmeUdyamNumber?: string;
  msmeCategory?: "micro" | "small" | "medium";
  paymentTermsDays: number;
  threeWayMatchStatus: "matched" | "price_variance" | "qty_variance";
}

export interface DemoCpcBudgetRef {
  projectCode: string;
  projectName: string;
  costCentreCode: string;
  profitCentreCode: string;
  budgetAmount: string;
  actualAmount: string;
}

export interface DemoGeneratedVoucher {
  id: string;
  voucherNumber: string;
  voucherType: DemoVoucherType;
  date: IsoDate;
  monthKey: string;
  partyName: string | null;
  narration: string;
  isInvoice: boolean;
  eInvoiceIrn?: string;
  eWayBillNo?: string;
  isDraft?: boolean;
  aiSuggested?: boolean;
  aiConfidence?: string;
  gst?: DemoGstBreakdown;
  tds?: DemoTdsDetail;
  stockLines?: DemoStockBatchLine[];
  procurementRef?: DemoProcurementFlowRef;
  cpcRef?: DemoCpcBudgetRef;
  lines: DemoLedgerLine[];
  totalDebit: string;
  totalCredit: string;
}

export interface DemoCompanyDataset {
  key: DemoCompanyKey;
  slug: string;
  companyId: string;
  legalName: string;
  tradeName: string;
  gstin: string;
  stateCode: string;
  archetype: string;
  monthsCovered: number;
  fromDate: IsoDate;
  toDate: IsoDate;
  godowns: ReadonlyArray<{ code: string; name: string }>;
  bomRecipes?: ReadonlyArray<{
    code: string;
    finishedSku: string;
    outputQty: string;
    components: ReadonlyArray<{ sku: string; qtyPerUnit: string }>;
  }>;
  msmeVendors?: ReadonlyArray<{
    name: string;
    udyamNumber: string;
    category: "micro" | "small" | "medium";
    creditLimitDays: number;
  }>;
  projectBudgets?: ReadonlyArray<DemoCpcBudgetRef>;
  gstr2bMismatches?: ReadonlyArray<DemoGstr2bMismatch>;
  vouchers: DemoGeneratedVoucher[];
  summary: {
    voucherCount: number;
    draftCount: number;
    totalDebit: string;
    totalCredit: string;
    salesRevenue: string;
    purchaseTotal: string;
    gstCollected: string;
    gstInput: string;
    tdsDeducted: string;
    isZeroSumBalanced: boolean;
  };
}

export interface ThreeCompanyDemoDataset {
  seed: number;
  asOf: IsoDate;
  months: number;
  fromDate: IsoDate;
  toDate: IsoDate;
  companies: DemoCompanyDataset[];
}

export interface ThreeCompanyVerificationCheck {
  name: string;
  companyKey?: DemoCompanyKey;
  passed: boolean;
  detail: string;
}

export interface ThreeCompanyVerificationReport {
  passed: boolean;
  checks: ThreeCompanyVerificationCheck[];
}
