import { and, eq, isNull, sql } from "drizzle-orm";
import type { Sql } from "postgres";
import { schema } from "../index";

export interface GstStateSeed {
  readonly code: string;
  readonly name: string;
  readonly active: boolean;
  readonly legacy: boolean;
}

export const GST_STATES_SEED: readonly GstStateSeed[] = [
  { code: "01", name: "Jammu and Kashmir", active: true, legacy: false },
  { code: "02", name: "Himachal Pradesh", active: true, legacy: false },
  { code: "03", name: "Punjab", active: true, legacy: false },
  { code: "04", name: "Chandigarh", active: true, legacy: false },
  { code: "05", name: "Uttarakhand", active: true, legacy: false },
  { code: "06", name: "Haryana", active: true, legacy: false },
  { code: "07", name: "Delhi", active: true, legacy: false },
  { code: "08", name: "Rajasthan", active: true, legacy: false },
  { code: "09", name: "Uttar Pradesh", active: true, legacy: false },
  { code: "10", name: "Bihar", active: true, legacy: false },
  { code: "11", name: "Sikkim", active: true, legacy: false },
  { code: "12", name: "Arunachal Pradesh", active: true, legacy: false },
  { code: "13", name: "Nagaland", active: true, legacy: false },
  { code: "14", name: "Manipur", active: true, legacy: false },
  { code: "15", name: "Mizoram", active: true, legacy: false },
  { code: "16", name: "Tripura", active: true, legacy: false },
  { code: "17", name: "Meghalaya", active: true, legacy: false },
  { code: "18", name: "Assam", active: true, legacy: false },
  { code: "19", name: "West Bengal", active: true, legacy: false },
  { code: "20", name: "Jharkhand", active: true, legacy: false },
  { code: "21", name: "Odisha", active: true, legacy: false },
  { code: "22", name: "Chhattisgarh", active: true, legacy: false },
  { code: "23", name: "Madhya Pradesh", active: true, legacy: false },
  { code: "24", name: "Gujarat", active: true, legacy: false },
  { code: "25", name: "Daman and Diu (legacy)", active: false, legacy: true },
  {
    code: "26",
    name: "Dadra and Nagar Haveli and Daman and Diu",
    active: true,
    legacy: false,
  },
  { code: "27", name: "Maharashtra", active: true, legacy: false },
  {
    code: "28",
    name: "Andhra Pradesh (legacy, before bifurcation)",
    active: false,
    legacy: true,
  },
  { code: "29", name: "Karnataka", active: true, legacy: false },
  { code: "30", name: "Goa", active: true, legacy: false },
  { code: "31", name: "Lakshadweep", active: true, legacy: false },
  { code: "32", name: "Kerala", active: true, legacy: false },
  { code: "33", name: "Tamil Nadu", active: true, legacy: false },
  { code: "34", name: "Puducherry", active: true, legacy: false },
  {
    code: "35",
    name: "Andaman and Nicobar Islands",
    active: true,
    legacy: false,
  },
  { code: "36", name: "Telangana", active: true, legacy: false },
  { code: "37", name: "Andhra Pradesh", active: true, legacy: false },
  { code: "38", name: "Ladakh", active: true, legacy: false },
  { code: "97", name: "Other Territory", active: true, legacy: false },
  { code: "99", name: "Other Country", active: true, legacy: false },
] as const;

export async function seedGstStates(sql: Sql): Promise<void> {
  for (const s of GST_STATES_SEED) {
    await sql`
      INSERT INTO gst_state (code, name, active, legacy, seed_source)
      VALUES (${s.code}, ${s.name}, ${s.active}, ${s.legacy}, 'cbic')
      ON CONFLICT (code) DO NOTHING
    `;
  }
}

export interface AccountGroupSeed {
  readonly reservedKey: string;
  readonly name: string;
  readonly nature:
    "asset" | "liability" | "equity" | "income" | "expense" | "other";
  readonly normalBalance: "Dr" | "Cr" | null;
  readonly isPrimary: boolean;
  readonly isPartyGroup?: boolean;
  readonly affectsGrossProfit?: boolean;
  readonly scheduleIiiHead?: string;
  readonly parentReservedKey: string | null;
  readonly sortOrder: number;
}

export const ACCOUNT_GROUPS_SEED: readonly AccountGroupSeed[] = [
  {
    reservedKey: "branch_divisions",
    name: "Branch/Divisions",
    nature: "other",
    normalBalance: null,
    isPrimary: true,
    parentReservedKey: null,
    sortOrder: 1,
  },
  {
    reservedKey: "capital_account",
    name: "Capital Account",
    nature: "equity",
    normalBalance: "Cr",
    isPrimary: true,
    parentReservedKey: null,
    sortOrder: 2,
  },
  {
    reservedKey: "current_assets",
    name: "Current Assets",
    nature: "asset",
    normalBalance: "Dr",
    isPrimary: true,
    parentReservedKey: null,
    sortOrder: 3,
  },
  {
    reservedKey: "current_liabilities",
    name: "Current Liabilities",
    nature: "liability",
    normalBalance: "Cr",
    isPrimary: true,
    parentReservedKey: null,
    sortOrder: 4,
  },
  {
    reservedKey: "direct_expenses",
    name: "Direct Expenses",
    nature: "expense",
    normalBalance: "Dr",
    isPrimary: true,
    parentReservedKey: null,
    sortOrder: 5,
  },
  {
    reservedKey: "direct_incomes",
    name: "Direct Incomes",
    nature: "income",
    normalBalance: "Cr",
    isPrimary: true,
    parentReservedKey: null,
    sortOrder: 6,
  },
  {
    reservedKey: "fixed_assets",
    name: "Fixed Assets",
    nature: "asset",
    normalBalance: "Dr",
    isPrimary: true,
    parentReservedKey: null,
    sortOrder: 7,
  },
  {
    reservedKey: "indirect_expenses",
    name: "Indirect Expenses",
    nature: "expense",
    normalBalance: "Dr",
    isPrimary: true,
    parentReservedKey: null,
    sortOrder: 8,
  },
  {
    reservedKey: "indirect_incomes",
    name: "Indirect Incomes",
    nature: "income",
    normalBalance: "Cr",
    isPrimary: true,
    parentReservedKey: null,
    sortOrder: 9,
  },
  {
    reservedKey: "investments",
    name: "Investments",
    nature: "asset",
    normalBalance: "Dr",
    isPrimary: true,
    parentReservedKey: null,
    sortOrder: 10,
  },
  {
    reservedKey: "loans_liability",
    name: "Loans (Liability)",
    nature: "liability",
    normalBalance: "Cr",
    isPrimary: true,
    parentReservedKey: null,
    sortOrder: 11,
  },
  {
    reservedKey: "misc_expenses_asset",
    name: "Misc. Expenses (ASSET)",
    nature: "asset",
    normalBalance: "Dr",
    isPrimary: true,
    parentReservedKey: null,
    sortOrder: 12,
  },
  {
    reservedKey: "purchase_accounts",
    name: "Purchase Accounts",
    nature: "expense",
    normalBalance: "Dr",
    isPrimary: true,
    parentReservedKey: null,
    sortOrder: 13,
  },
  {
    reservedKey: "sales_accounts",
    name: "Sales Accounts",
    nature: "income",
    normalBalance: "Cr",
    isPrimary: true,
    parentReservedKey: null,
    sortOrder: 14,
  },
  {
    reservedKey: "suspense_account",
    name: "Suspense A/c",
    nature: "other",
    normalBalance: null,
    isPrimary: true,
    parentReservedKey: null,
    sortOrder: 15,
  },
  {
    reservedKey: "bank_accounts",
    name: "Bank Accounts",
    nature: "asset",
    normalBalance: "Dr",
    isPrimary: false,
    parentReservedKey: "current_assets",
    sortOrder: 16,
  },
  {
    reservedKey: "bank_od_accounts",
    name: "Bank OD A/c (Bank OCC Accounts)",
    nature: "liability",
    normalBalance: "Cr",
    isPrimary: false,
    parentReservedKey: "loans_liability",
    sortOrder: 17,
  },
  {
    reservedKey: "cash_in_hand",
    name: "Cash-in-hand",
    nature: "asset",
    normalBalance: "Dr",
    isPrimary: false,
    parentReservedKey: "current_assets",
    sortOrder: 18,
  },
  {
    reservedKey: "deposits_asset",
    name: "Deposits (Asset)",
    nature: "asset",
    normalBalance: "Dr",
    isPrimary: false,
    parentReservedKey: "current_assets",
    sortOrder: 19,
  },
  {
    reservedKey: "duties_taxes",
    name: "Duties & Taxes",
    nature: "liability",
    normalBalance: "Cr",
    isPrimary: false,
    parentReservedKey: "current_liabilities",
    sortOrder: 20,
  },
  {
    reservedKey: "loans_advances_asset",
    name: "Loans & Advances (Asset)",
    nature: "asset",
    normalBalance: "Dr",
    isPrimary: false,
    parentReservedKey: "current_assets",
    sortOrder: 21,
  },
  {
    reservedKey: "provisions",
    name: "Provisions",
    nature: "liability",
    normalBalance: "Cr",
    isPrimary: false,
    parentReservedKey: "current_liabilities",
    sortOrder: 22,
  },
  {
    reservedKey: "reserves_surplus",
    name: "Reserves & Surplus",
    nature: "equity",
    normalBalance: "Cr",
    isPrimary: false,
    parentReservedKey: "capital_account",
    sortOrder: 23,
  },
  {
    reservedKey: "secured_loans",
    name: "Secured Loans",
    nature: "liability",
    normalBalance: "Cr",
    isPrimary: false,
    parentReservedKey: "loans_liability",
    sortOrder: 24,
  },
  {
    reservedKey: "stock_in_hand",
    name: "Stock-in-hand",
    nature: "asset",
    normalBalance: "Dr",
    isPrimary: false,
    parentReservedKey: "current_assets",
    sortOrder: 25,
  },
  {
    reservedKey: "sundry_creditors",
    name: "Sundry Creditors",
    nature: "liability",
    normalBalance: "Cr",
    isPrimary: false,
    parentReservedKey: "current_liabilities",
    sortOrder: 26,
  },
  {
    reservedKey: "sundry_debtors",
    name: "Sundry Debtors",
    nature: "asset",
    normalBalance: "Dr",
    isPrimary: false,
    parentReservedKey: "current_assets",
    sortOrder: 27,
  },
  {
    reservedKey: "unsecured_loans",
    name: "Unsecured Loans",
    nature: "liability",
    normalBalance: "Cr",
    isPrimary: false,
    parentReservedKey: "loans_liability",
    sortOrder: 28,
  },
  {
    reservedKey: "input_tax_credit",
    name: "Input Tax Credit (GST)",
    nature: "asset",
    normalBalance: "Dr",
    isPrimary: false,
    parentReservedKey: "current_assets",
    sortOrder: 29,
  },
  {
    reservedKey: "statutory_dues",
    name: "Statutory & Tax Payables",
    nature: "liability",
    normalBalance: "Cr",
    isPrimary: false,
    parentReservedKey: "duties_taxes",
    sortOrder: 30,
  },
] as const;

export interface PredefinedLedgerSeed {
  readonly groupReservedKey: string;
  readonly name: string;
  readonly code: string;
  readonly openingBalanceType: "Dr" | "Cr";
  readonly isSystem?: boolean;
  readonly isParty?: boolean;
  readonly partyType?: "debtor" | "creditor" | null;
}

export const PREDEFINED_LEDGERS_SEED: readonly PredefinedLedgerSeed[] = [
  {
    groupReservedKey: "cash_in_hand",
    name: "Cash",
    code: "CASH01",
    openingBalanceType: "Dr",
    isSystem: true,
  },
  {
    groupReservedKey: "capital_account",
    name: "Profit & Loss A/c",
    code: "PL01",
    openingBalanceType: "Cr",
    isSystem: true,
  },
  {
    groupReservedKey: "sales_accounts",
    name: "Sales Account",
    code: "SALE01",
    openingBalanceType: "Cr",
    isSystem: true,
  },
  {
    groupReservedKey: "sales_accounts",
    name: "Sales Return",
    code: "SALE_RET",
    openingBalanceType: "Dr",
    isSystem: true,
  },
  {
    groupReservedKey: "purchase_accounts",
    name: "Purchase Account",
    code: "PUR01",
    openingBalanceType: "Dr",
    isSystem: true,
  },
  {
    groupReservedKey: "indirect_expenses",
    name: "Round Off",
    code: "ROUND_OFF",
    openingBalanceType: "Dr",
    isSystem: true,
  },
  {
    groupReservedKey: "duties_taxes",
    name: "Input CGST",
    code: "CGST_IN",
    openingBalanceType: "Dr",
    isSystem: true,
  },
  {
    groupReservedKey: "duties_taxes",
    name: "Output CGST",
    code: "CGST_OUT",
    openingBalanceType: "Cr",
    isSystem: true,
  },
  {
    groupReservedKey: "duties_taxes",
    name: "Input SGST",
    code: "SGST_IN",
    openingBalanceType: "Dr",
    isSystem: true,
  },
  {
    groupReservedKey: "duties_taxes",
    name: "Output SGST",
    code: "SGST_OUT",
    openingBalanceType: "Cr",
    isSystem: true,
  },
  {
    groupReservedKey: "duties_taxes",
    name: "Input IGST",
    code: "IGST_IN",
    openingBalanceType: "Dr",
    isSystem: true,
  },
  {
    groupReservedKey: "duties_taxes",
    name: "Output IGST",
    code: "IGST_OUT",
    openingBalanceType: "Cr",
    isSystem: true,
  },
  {
    groupReservedKey: "duties_taxes",
    name: "Input Cess",
    code: "CESS_IN",
    openingBalanceType: "Dr",
    isSystem: true,
  },
  {
    groupReservedKey: "duties_taxes",
    name: "Output Cess",
    code: "CESS_OUT",
    openingBalanceType: "Cr",
    isSystem: true,
  },
  {
    groupReservedKey: "current_assets",
    name: "TDS Receivable",
    code: "TDS_REC",
    openingBalanceType: "Dr",
    isSystem: true,
  },
  {
    groupReservedKey: "current_liabilities",
    name: "TCS Payable",
    code: "TCS_PAY",
    openingBalanceType: "Cr",
    isSystem: true,
  },
  {
    groupReservedKey: "current_assets",
    name: "TCS Receivable",
    code: "TCS_REC",
    openingBalanceType: "Dr",
    isSystem: true,
  },
  {
    groupReservedKey: "direct_expenses",
    name: "Freight Charges",
    code: "FREIGHT",
    openingBalanceType: "Dr",
    isSystem: false,
  },
  {
    groupReservedKey: "direct_expenses",
    name: "Packing & Handling",
    code: "PACKING",
    openingBalanceType: "Dr",
    isSystem: false,
  },
  {
    groupReservedKey: "indirect_incomes",
    name: "Other Service Charges",
    code: "SVC_CHG",
    openingBalanceType: "Cr",
    isSystem: false,
  },
  {
    groupReservedKey: "indirect_expenses",
    name: "Discount Allowed",
    code: "DISC_ALLOW",
    openingBalanceType: "Dr",
    isSystem: false,
  },
  {
    groupReservedKey: "sundry_debtors",
    name: "Walk-in / Cash Customer",
    code: "CASH_CUST",
    openingBalanceType: "Dr",
    isSystem: false,
    isParty: true,
    partyType: "debtor",
  },
  {
    groupReservedKey: "duties_taxes",
    name: "TDS Payable",
    code: "TDS_PAY",
    openingBalanceType: "Cr",
    isSystem: true,
  },
  {
    groupReservedKey: "duties_taxes",
    name: "RCM Payable",
    code: "RCM_PAY",
    openingBalanceType: "Cr",
    isSystem: true,
  },
  {
    groupReservedKey: "input_tax_credit",
    name: "RCM ITC Deferred",
    code: "RCM_ITC_DEF",
    openingBalanceType: "Dr",
    isSystem: true,
  },
  {
    groupReservedKey: "suspense_account",
    name: "Opening Balance Difference",
    code: "OB_DIFF",
    openingBalanceType: "Dr",
    isSystem: true,
  },
  {
    groupReservedKey: "sales_accounts",
    name: "Exempt Sales",
    code: "SALE_EXEMPT",
    openingBalanceType: "Cr",
    isSystem: false,
  },
  {
    groupReservedKey: "sales_accounts",
    name: "Export Sales",
    code: "SALE_EXPORT",
    openingBalanceType: "Cr",
    isSystem: false,
  },
  {
    groupReservedKey: "purchase_accounts",
    name: "Purchase Return",
    code: "PUR_RET",
    openingBalanceType: "Cr",
    isSystem: true,
  },
  {
    groupReservedKey: "purchase_accounts",
    name: "Import Purchases",
    code: "PUR_IMPORT",
    openingBalanceType: "Dr",
    isSystem: false,
  },
  {
    groupReservedKey: "direct_expenses",
    name: "Wages",
    code: "WAGES",
    openingBalanceType: "Dr",
    isSystem: false,
  },
  {
    groupReservedKey: "direct_expenses",
    name: "Power & Fuel",
    code: "POWER_FUEL",
    openingBalanceType: "Dr",
    isSystem: false,
  },
  {
    groupReservedKey: "indirect_expenses",
    name: "Rent Expense",
    code: "RENT_EXP",
    openingBalanceType: "Dr",
    isSystem: false,
  },
  {
    groupReservedKey: "indirect_expenses",
    name: "Salaries",
    code: "SALARIES",
    openingBalanceType: "Dr",
    isSystem: false,
  },
  {
    groupReservedKey: "indirect_expenses",
    name: "Bank Charges",
    code: "BANK_CHRG",
    openingBalanceType: "Dr",
    isSystem: false,
  },
  {
    groupReservedKey: "indirect_expenses",
    name: "Office Expenses",
    code: "OFFICE_EXP",
    openingBalanceType: "Dr",
    isSystem: false,
  },
  {
    groupReservedKey: "indirect_incomes",
    name: "Discount Received",
    code: "DISC_REC",
    openingBalanceType: "Cr",
    isSystem: false,
  },
  {
    groupReservedKey: "indirect_incomes",
    name: "Interest Income",
    code: "INT_INC",
    openingBalanceType: "Cr",
    isSystem: false,
  },
  {
    groupReservedKey: "current_liabilities",
    name: "GRN Accrual",
    code: "GRNI01",
    openingBalanceType: "Cr",
    isSystem: true,
  },
  {
    groupReservedKey: "stock_in_hand",
    name: "Stock-in-hand",
    code: "STOCK_HAND",
    openingBalanceType: "Dr",
    isSystem: true,
  },
  {
    groupReservedKey: "direct_expenses",
    name: "Cost of goods sold",
    code: "COGS_ACC",
    openingBalanceType: "Dr",
    isSystem: true,
  },
  {
    groupReservedKey: "capital_account",
    name: "Stock opening",
    code: "STOCK_OPEN",
    openingBalanceType: "Cr",
    isSystem: true,
  },
  {
    groupReservedKey: "indirect_expenses",
    name: "Stock differences",
    code: "STOCK_DIFF",
    openingBalanceType: "Dr",
    isSystem: true,
  },
  {
    groupReservedKey: "direct_expenses",
    name: "Purchase Price Variance",
    code: "PPV_ACC",
    openingBalanceType: "Dr",
    isSystem: true,
  },
  {
    groupReservedKey: "reserves_surplus",
    name: "Opening Stock Revaluation Difference",
    code: "STOCK_REVAL_DIFF",
    openingBalanceType: "Cr",
    isSystem: true,
  },
  {
    groupReservedKey: "duties_taxes",
    name: "PF Payable",
    code: "PF_PAY",
    openingBalanceType: "Cr",
    isSystem: true,
  },
  {
    groupReservedKey: "duties_taxes",
    name: "ESIC Payable",
    code: "ESIC_PAY",
    openingBalanceType: "Cr",
    isSystem: true,
  },
  {
    groupReservedKey: "duties_taxes",
    name: "Professional Tax Payable",
    code: "PT_PAY",
    openingBalanceType: "Cr",
    isSystem: true,
  },
  {
    groupReservedKey: "loans_advances_asset",
    name: "Advance Tax",
    code: "ADV_TAX",
    openingBalanceType: "Dr",
    isSystem: true,
  },
  {
    groupReservedKey: "duties_taxes",
    name: "GST Electronic Cash Ledger",
    code: "GST_ECL",
    openingBalanceType: "Dr",
    isSystem: true,
  },
  {
    groupReservedKey: "indirect_expenses",
    name: "Depreciation",
    code: "DEPR_EXP",
    openingBalanceType: "Dr",
    isSystem: false,
  },
  {
    groupReservedKey: "fixed_assets",
    name: "Accumulated Depreciation",
    code: "ACC_DEPR",
    openingBalanceType: "Cr",
    isSystem: false,
  },
  {
    groupReservedKey: "reserves_surplus",
    name: "Retained Earnings",
    code: "RETAINED",
    openingBalanceType: "Cr",
    isSystem: true,
  },
  {
    groupReservedKey: "cash_in_hand",
    name: "Petty Cash",
    code: "PETTY_CASH",
    openingBalanceType: "Dr",
    isSystem: false,
  },
] as const;

export interface DefaultUnitSeed {
  readonly name: string;
  readonly symbol: string;
  readonly baseUnit: string | null;
  readonly conversion: string | null;
  readonly decimalPlaces: number;
}

export const DEFAULT_UNITS_SEED: readonly DefaultUnitSeed[] = [
  {
    name: "Numbers",
    symbol: "Nos",
    baseUnit: null,
    conversion: null,
    decimalPlaces: 0,
  },
  {
    name: "Pieces",
    symbol: "Pcs",
    baseUnit: null,
    conversion: null,
    decimalPlaces: 0,
  },
  {
    name: "Kilogram",
    symbol: "Kg",
    baseUnit: null,
    conversion: null,
    decimalPlaces: 3,
  },
  {
    name: "Gram",
    symbol: "Gm",
    baseUnit: null,
    conversion: null,
    decimalPlaces: 0,
  },
  {
    name: "Litre",
    symbol: "Ltr",
    baseUnit: null,
    conversion: null,
    decimalPlaces: 3,
  },
  {
    name: "Meter",
    symbol: "Mtr",
    baseUnit: null,
    conversion: null,
    decimalPlaces: 3,
  },
  {
    name: "Box",
    symbol: "Box",
    baseUnit: null,
    conversion: null,
    decimalPlaces: 0,
  },
  {
    name: "Dozen",
    symbol: "Dozen",
    baseUnit: "Nos",
    conversion: "12",
    decimalPlaces: 0,
  },
  {
    name: "Hours",
    symbol: "Hrs",
    baseUnit: null,
    conversion: null,
    decimalPlaces: 2,
  },
  {
    name: "Days",
    symbol: "Day",
    baseUnit: null,
    conversion: null,
    decimalPlaces: 0,
  },
  {
    name: "Months",
    symbol: "Month",
    baseUnit: null,
    conversion: null,
    decimalPlaces: 0,
  },
] as const;

export interface TaxSlabSeed {
  readonly label: string;
  readonly rate: string;
  readonly cess: string;
  readonly effectiveFrom?: string;
  readonly effectiveTo?: string | null;
}

export const DEFAULT_TAX_SLABS_SEED: readonly TaxSlabSeed[] = [
  {
    label: "GST 0% (Nil / Exempt)",
    rate: "0.00",
    cess: "0.00",
    effectiveFrom: "2017-07-01",
    effectiveTo: null,
  },
  {
    label: "GST 0.25% (Precious Stones)",
    rate: "0.25",
    cess: "0.00",
    effectiveFrom: "2017-07-01",
    effectiveTo: null,
  },
  {
    label: "GST 3% (Gold & Silver)",
    rate: "3.00",
    cess: "0.00",
    effectiveFrom: "2017-07-01",
    effectiveTo: null,
  },
  {
    label: "GST 5%",
    rate: "5.00",
    cess: "0.00",
    effectiveFrom: "2017-07-01",
    effectiveTo: null,
  },
  {
    label: "GST 12% (Legacy pre-Sep 2025)",
    rate: "12.00",
    cess: "0.00",
    effectiveFrom: "2017-07-01",
    effectiveTo: "2025-09-21",
  },
  {
    label: "GST 18%",
    rate: "18.00",
    cess: "0.00",
    effectiveFrom: "2017-07-01",
    effectiveTo: null,
  },
  {
    label: "GST 28% (Legacy pre-Sep 2025)",
    rate: "28.00",
    cess: "0.00",
    effectiveFrom: "2017-07-01",
    effectiveTo: "2025-09-21",
  },
  {
    label: "GST 40% (GST 2.0 demerit)",
    rate: "40.00",
    cess: "0.00",
    effectiveFrom: "2025-09-22",
    effectiveTo: null,
  },
  {
    label: "GST 28% + 12% Cess (Legacy pre-Sep 2025)",
    rate: "28.00",
    cess: "12.00",
    effectiveFrom: "2017-07-01",
    effectiveTo: "2025-09-21",
  },
] as const;

export interface VoucherTypeSeed {
  readonly name: string;
  readonly abbreviation: string;
  readonly numberingPrefix: string;
  readonly numberingStart: number;
  readonly numberingPadding: number;
}

export const VOUCHER_TYPES_SEED: readonly VoucherTypeSeed[] = [
  {
    name: "Sales",
    abbreviation: "SLS",
    numberingPrefix: "SLS/",
    numberingStart: 1,
    numberingPadding: 4,
  },
  {
    name: "Purchase",
    abbreviation: "PUR",
    numberingPrefix: "PUR/",
    numberingStart: 1,
    numberingPadding: 4,
  },
  {
    name: "Receipt",
    abbreviation: "RCV",
    numberingPrefix: "RCV/",
    numberingStart: 1,
    numberingPadding: 4,
  },
  {
    name: "Payment",
    abbreviation: "PAY",
    numberingPrefix: "PAY/",
    numberingStart: 1,
    numberingPadding: 4,
  },
  {
    name: "Contra",
    abbreviation: "CTR",
    numberingPrefix: "CTR/",
    numberingStart: 1,
    numberingPadding: 4,
  },
  {
    name: "Journal",
    abbreviation: "JNL",
    numberingPrefix: "JNL/",
    numberingStart: 1,
    numberingPadding: 4,
  },
  {
    name: "Credit Note",
    abbreviation: "CN",
    numberingPrefix: "CN/",
    numberingStart: 1,
    numberingPadding: 4,
  },
  {
    name: "Debit Note",
    abbreviation: "DN",
    numberingPrefix: "DN/",
    numberingStart: 1,
    numberingPadding: 4,
  },
  {
    name: "Purchase Order",
    abbreviation: "PO",
    numberingPrefix: "PO/",
    numberingStart: 1,
    numberingPadding: 4,
  },
  {
    name: "Receipt Note",
    abbreviation: "GRN",
    numberingPrefix: "GRN/",
    numberingStart: 1,
    numberingPadding: 4,
  },
] as const;

export interface SeedMastersContext {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  tx: any;
  companyId: string;
}

export async function runEnsureMasters(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  tx: any,
  companyId: string,
  booksBeginDate?: string,
): Promise<void> {
  // 1. Fiscal Year
  let fiscalYears = await tx
    .select({ id: schema.fiscalYear.id })
    .from(schema.fiscalYear)
    .where(eq(schema.fiscalYear.companyId, companyId));

  if (fiscalYears.length === 0) {
    let beginStr = booksBeginDate;
    if (!beginStr) {
      const [co] = await tx
        .select({ booksBeginDate: schema.company.booksBeginDate })
        .from(schema.company)
        .where(eq(schema.company.id, companyId));
      beginStr = co?.booksBeginDate || "2026-04-01";
    }
    const d = new Date(`${beginStr}T00:00:00Z`);
    const startYear =
      d.getUTCMonth() >= 3 ? d.getUTCFullYear() : d.getUTCFullYear() - 1;
    const endYear = startYear + 1;
    const [insertedFy] = await tx
      .insert(schema.fiscalYear)
      .values({
        companyId,
        name: `FY ${startYear}-${String(endYear).slice(-2)}`,
        startDate: `${startYear}-04-01`,
        endDate: `${endYear}-03-31`,
        isClosed: false,
      })
      .returning({ id: schema.fiscalYear.id });
    if (insertedFy) {
      fiscalYears = [insertedFy];
    }
  }

  // 2. Account Groups (idempotent with reserved_key)
  const groupMap = new Map<string, string>();
  const existingGroups = await tx
    .select({
      id: schema.accountGroup.id,
      name: schema.accountGroup.name,
      reservedKey: schema.accountGroup.reservedKey,
    })
    .from(schema.accountGroup)
    .where(eq(schema.accountGroup.companyId, companyId));

  for (const eg of existingGroups) {
    if (eg.reservedKey) {
      groupMap.set(eg.reservedKey, eg.id);
    }
  }

  // Repair legacy groups missing reservedKey
  for (const seedGroup of ACCOUNT_GROUPS_SEED) {
    if (!groupMap.has(seedGroup.reservedKey)) {
      const matched = (
        existingGroups as Array<{
          id: string;
          name: string;
          reservedKey: string | null;
        }>
      ).find(
        (eg) =>
          !eg.reservedKey &&
          eg.name.toLowerCase() === seedGroup.name.toLowerCase(),
      );
      if (matched) {
        await tx
          .update(schema.accountGroup)
          .set({ reservedKey: seedGroup.reservedKey })
          .where(eq(schema.accountGroup.id, matched.id));
        groupMap.set(seedGroup.reservedKey, matched.id);
      }
    }
  }

  // Primary groups first
  const primaryGroups = ACCOUNT_GROUPS_SEED.filter((g) => g.isPrimary);
  for (const g of primaryGroups) {
    if (!groupMap.has(g.reservedKey)) {
      const [row] = await tx
        .insert(schema.accountGroup)
        .values({
          companyId,
          name: g.name,
          nature: g.nature,
          normalBalance: g.normalBalance,
          isPredefined: true,
          isPrimary: true,
          isPartyGroup: g.isPartyGroup ?? false,
          affectsGrossProfit:
            g.affectsGrossProfit ??
            [
              "sales_accounts",
              "purchase_accounts",
              "direct_incomes",
              "direct_expenses",
            ].includes(g.reservedKey),
          scheduleIiiHead: g.scheduleIiiHead ?? null,
          reservedKey: g.reservedKey,
          costCentreMode: g.nature === "expense" ? "optional" : "none",
          profitCentreMode:
            g.nature === "income" || g.nature === "expense"
              ? "optional"
              : "none",
          ccApplicability:
            g.reservedKey === "purchase_accounts"
              ? "not_applicable"
              : g.nature === "asset" ||
                  g.nature === "liability" ||
                  g.nature === "equity"
                ? "excluded"
                : "optional",
          pcApplicability:
            g.reservedKey === "sales_accounts" ||
            g.reservedKey === "purchase_accounts"
              ? "required"
              : g.nature === "asset" ||
                  g.nature === "liability" ||
                  g.nature === "equity"
                ? "excluded"
                : "optional",
          sortOrder: g.sortOrder,
        })
        .onConflictDoNothing()
        .returning({ id: schema.accountGroup.id });
      if (row) {
        groupMap.set(g.reservedKey, row.id);
      } else {
        const [found] = await tx
          .select({ id: schema.accountGroup.id })
          .from(schema.accountGroup)
          .where(
            and(
              eq(schema.accountGroup.companyId, companyId),
              eq(schema.accountGroup.reservedKey, g.reservedKey),
            ),
          )
          .limit(1);
        if (found) groupMap.set(g.reservedKey, found.id);
      }
    }
  }

  // Sub-groups second
  const subGroups = ACCOUNT_GROUPS_SEED.filter((g) => !g.isPrimary);
  for (const g of subGroups) {
    if (!groupMap.has(g.reservedKey)) {
      const parentId = g.parentReservedKey
        ? (groupMap.get(g.parentReservedKey) ?? null)
        : null;
      const [row] = await tx
        .insert(schema.accountGroup)
        .values({
          companyId,
          name: g.name,
          nature: g.nature,
          normalBalance: g.normalBalance,
          parentId,
          isPredefined: true,
          isPrimary: false,
          isPartyGroup:
            g.isPartyGroup ??
            ["sundry_debtors", "sundry_creditors"].includes(g.reservedKey),
          affectsGrossProfit: g.affectsGrossProfit ?? false,
          scheduleIiiHead: g.scheduleIiiHead ?? null,
          reservedKey: g.reservedKey,
          costCentreMode: g.nature === "expense" ? "optional" : "none",
          profitCentreMode:
            g.nature === "income" || g.nature === "expense"
              ? "optional"
              : "none",
          ccApplicability:
            g.nature === "asset" ||
            g.nature === "liability" ||
            g.nature === "equity"
              ? "excluded"
              : "optional",
          pcApplicability:
            g.nature === "asset" ||
            g.nature === "liability" ||
            g.nature === "equity"
              ? "excluded"
              : "optional",
          sortOrder: g.sortOrder,
        })
        .onConflictDoNothing()
        .returning({ id: schema.accountGroup.id });
      if (row) {
        groupMap.set(g.reservedKey, row.id);
      } else {
        const [found] = await tx
          .select({ id: schema.accountGroup.id })
          .from(schema.accountGroup)
          .where(
            and(
              eq(schema.accountGroup.companyId, companyId),
              eq(schema.accountGroup.reservedKey, g.reservedKey),
            ),
          )
          .limit(1);
        if (found) groupMap.set(g.reservedKey, found.id);
      }
    }
  }

  // 3. Predefined Ledgers & Walk-in Cash Customer
  const existingAccounts = await tx
    .select({
      id: schema.account.id,
      name: schema.account.name,
      code: schema.account.code,
    })
    .from(schema.account)
    .where(eq(schema.account.companyId, companyId));

  const existingLedgerNames = new Set(
    existingAccounts.map((a: { name: string }) => a.name.toLowerCase()),
  );
  const existingLedgerCodes = new Set(
    existingAccounts
      .map((a: { code: string | null }) => a.code?.toLowerCase())
      .filter(Boolean),
  );

  for (const l of PREDEFINED_LEDGERS_SEED) {
    const groupId = groupMap.get(l.groupReservedKey);
    if (!groupId) continue;
    if (
      existingLedgerNames.has(l.name.toLowerCase()) ||
      (l.code && existingLedgerCodes.has(l.code.toLowerCase()))
    ) {
      continue;
    }

    const ledgerKind =
      l.groupReservedKey === "sundry_debtors"
        ? "customer"
        : l.groupReservedKey === "sundry_creditors"
          ? "supplier"
          : "general";
    const isParty = ledgerKind !== "general";
    const partyType =
      ledgerKind === "customer"
        ? "debtor"
        : ledgerKind === "supplier"
          ? "creditor"
          : null;

    const [acc] = await tx
      .insert(schema.account)
      .values({
        companyId,
        accountGroupId: groupId,
        name: l.name,
        code: l.code,
        isSystem: l.isSystem ?? true,
        ledgerKind,
        isParty,
        partyType,
        isPredefined: true,
        openingBalance: "0.00",
        openingBalanceType: l.openingBalanceType,
      })
      .returning({ id: schema.account.id });

    if (acc) {
      existingLedgerNames.add(l.name.toLowerCase());
      if (l.code) existingLedgerCodes.add(l.code.toLowerCase());
      await tx
        .insert(schema.accountBalance)
        .values({
          companyId,
          accountId: acc.id,
          debitTotal: "0.00",
          creditTotal: "0.00",
          netBalance: "0.00",
          netBalanceType: l.openingBalanceType,
        })
        .onConflictDoNothing();
    }
  }

  // 3b. Constitution-aware single proprietor capital ledger (DEC-09 / D9)
  const capitalGroupId = groupMap.get("capital_account");
  if (capitalGroupId) {
    const [coMeta] = await tx
      .select({ businessType: schema.company.businessType })
      .from(schema.company)
      .where(eq(schema.company.id, companyId))
      .limit(1);
    const bType = coMeta?.businessType?.trim().toLowerCase() ?? null;
    const isProprietorship = !bType || bType === "proprietorship";
    if (isProprietorship) {
      const capLedgers = await tx
        .select({
          id: schema.account.id,
          name: schema.account.name,
          code: schema.account.code,
          isSystem: schema.account.isSystem,
        })
        .from(schema.account)
        .where(
          and(
            eq(schema.account.companyId, companyId),
            eq(schema.account.accountGroupId, capitalGroupId),
          ),
        );
      const nonSystemCap = capLedgers.filter(
        (c: { isSystem: boolean }) => !c.isSystem,
      );
      const hasOwnerCapCode = nonSystemCap.some(
        (c: { code: string | null }) => c.code === "OWNER_CAP",
      );
      if (nonSystemCap.length === 1 && !hasOwnerCapCode) {
        await tx
          .update(schema.account)
          .set({ code: "OWNER_CAP" })
          .where(eq(schema.account.id, nonSystemCap[0]!.id));
      } else if (nonSystemCap.length === 0 && !hasOwnerCapCode) {
        const [propAcc] = await tx
          .insert(schema.account)
          .values({
            companyId,
            accountGroupId: capitalGroupId,
            name: "Proprietor Capital",
            code: "OWNER_CAP",
            isSystem: false,
            ledgerKind: "general",
            isParty: false,
            partyType: null,
            isPredefined: true,
            openingBalance: "0.00",
            openingBalanceType: "Cr",
          })
          .returning({ id: schema.account.id });
        if (propAcc) {
          await tx
            .insert(schema.accountBalance)
            .values({
              companyId,
              accountId: propAcc.id,
              debitTotal: "0.00",
              creditTotal: "0.00",
              netBalance: "0.00",
              netBalanceType: "Cr",
            })
            .onConflictDoNothing();
        }
      }
    }
  }

  // 4. Default Units
  const existingUnits = await tx
    .select({
      id: schema.unit.id,
      name: schema.unit.name,
      symbol: schema.unit.symbol,
    })
    .from(schema.unit)
    .where(eq(schema.unit.companyId, companyId));

  const existingUnitSymbols = new Set(
    existingUnits
      .filter((u: { symbol: string | null }) => Boolean(u.symbol))
      .map((u: { symbol: string | null }) => (u.symbol ?? "").toLowerCase()),
  );
  const existingUnitNames = new Set(
    existingUnits
      .filter((u: { name: string | null }) => Boolean(u.name))
      .map((u: { name: string | null }) => (u.name ?? "").toLowerCase()),
  );

  for (const u of DEFAULT_UNITS_SEED) {
    if (
      existingUnitSymbols.has(u.symbol.toLowerCase()) ||
      existingUnitNames.has(u.name.toLowerCase())
    ) {
      continue;
    }
    await tx.insert(schema.unit).values({
      companyId,
      name: u.name,
      symbol: u.symbol,
      isSimple: u.baseUnit === null,
      decimalPlaces: u.decimalPlaces,
      baseUnit: u.baseUnit,
      conversion: u.conversion,
      seedSource: "product_default",
    });
    existingUnitSymbols.add(u.symbol.toLowerCase());
    existingUnitNames.add(u.name.toLowerCase());
  }

  // 5. Stock Group, Category, Godown
  const existingStockGroup = await tx
    .select({ id: schema.stockGroup.id })
    .from(schema.stockGroup)
    .where(eq(schema.stockGroup.companyId, companyId))
    .limit(1);
  if (!existingStockGroup.length) {
    await tx.insert(schema.stockGroup).values({
      companyId,
      name: "Primary",
      isPrimary: true,
    });
  }

  const existingCat = await tx
    .select({ id: schema.stockCategory.id })
    .from(schema.stockCategory)
    .where(eq(schema.stockCategory.companyId, companyId))
    .limit(1);
  if (!existingCat.length) {
    await tx.insert(schema.stockCategory).values({
      companyId,
      name: "General",
    });
  }

  const existingGodown = await tx
    .select({ id: schema.godown.id })
    .from(schema.godown)
    .where(eq(schema.godown.companyId, companyId))
    .limit(1);
  if (!existingGodown.length) {
    await tx.insert(schema.godown).values({
      companyId,
      name: "Main Location",
    });
  }

  // 6. Tax Slabs (all 8 standard slabs)
  const existingRates = await tx
    .select({
      rate: schema.taxRate.rate,
      cess: schema.taxRate.cess,
    })
    .from(schema.taxRate)
    .where(eq(schema.taxRate.companyId, companyId));

  const existingRateKeys = new Set(
    existingRates.map(
      (r: { rate: string; cess: string | null }) =>
        `${Number(r.rate).toFixed(2)}_${Number(r.cess || 0).toFixed(2)}`,
    ),
  );

  for (const slab of DEFAULT_TAX_SLABS_SEED) {
    const key = `${Number(slab.rate).toFixed(2)}_${Number(slab.cess || 0).toFixed(2)}`;
    if (existingRateKeys.has(key)) continue;
    await tx.insert(schema.taxRate).values({
      companyId,
      label: slab.label,
      rate: slab.rate,
      cess: slab.cess,
      sourceUrl: "https://cbic-gst.gov.in/",
      verified: true,
      devPlaceholder: false,
      isActive: true,
      effectiveFrom: slab.effectiveFrom ?? "2017-07-01",
      effectiveTo: slab.effectiveTo ?? null,
    });
    existingRateKeys.add(key);
  }

  // 7. Voucher Types and Numbering Sequences
  for (const v of VOUCHER_TYPES_SEED) {
    const existingVt = await tx
      .select()
      .from(schema.voucherType)
      .where(
        and(
          eq(schema.voucherType.companyId, companyId),
          eq(schema.voucherType.name, v.name),
        ),
      );
    if (!existingVt.length) {
      await tx.insert(schema.voucherType).values({
        companyId,
        name: v.name,
        abbreviation: v.abbreviation,
        baseType: null,
        isPredefined: true,
        isActive: true,
        numberingPrefix: v.numberingPrefix,
        numberingStart: v.numberingStart,
        numberingPadding: v.numberingPadding,
      });
    }

    const vTypeKey = v.name.toLowerCase().replace(/\s+/g, "_");
    const targets = fiscalYears.length ? fiscalYears : [{ id: null }];
    for (const fiscalYear of targets) {
      const target = fiscalYear.id
        ? and(
            eq(schema.numberingSequence.companyId, companyId),
            eq(schema.numberingSequence.voucherType, vTypeKey),
            eq(schema.numberingSequence.fiscalYearId, fiscalYear.id),
          )
        : and(
            eq(schema.numberingSequence.companyId, companyId),
            eq(schema.numberingSequence.voucherType, vTypeKey),
            isNull(schema.numberingSequence.fiscalYearId),
          );
      const existing = await tx
        .select({ id: schema.numberingSequence.id })
        .from(schema.numberingSequence)
        .where(target);
      if (existing.length) continue;

      if (fiscalYear.id) {
        const [legacySeries] = await tx
          .select({ id: schema.numberingSequence.id })
          .from(schema.numberingSequence)
          .where(
            and(
              eq(schema.numberingSequence.companyId, companyId),
              eq(schema.numberingSequence.voucherType, vTypeKey),
              isNull(schema.numberingSequence.fiscalYearId),
            ),
          );
        if (legacySeries) continue;
      }

      await tx.insert(schema.numberingSequence).values({
        companyId,
        fiscalYearId: fiscalYear.id,
        voucherType: vTypeKey,
        prefix: v.numberingPrefix,
        currentValue: v.numberingStart - 1,
        padding: v.numberingPadding,
      });
    }
  }

  // 8. Company Defaults (Terms, Notes, Invoice Prefix)
  try {
    await tx
      .update(schema.company)
      .set({
        defaultTerms: sql`COALESCE(${schema.company.defaultTerms}, 'Payment is due within the agreed credit period.')`,
        defaultNotes: sql`COALESCE(${schema.company.defaultNotes}, 'Thank you for your business.')`,
        invoicePrefix: sql`COALESCE(${schema.company.invoicePrefix}, 'INV-')`,
      })
      .where(eq(schema.company.id, companyId));
  } catch {
    // Graceful fallback if company table in isolated test environment does not yet have extended columns
  }

  // 9. Starter Charge Master templates linked to real ledgers
  try {
    const accountsAfterSeed = await tx
      .select({ id: schema.account.id, name: schema.account.name })
      .from(schema.account)
      .where(eq(schema.account.companyId, companyId));
    const accByName = new Map(
      accountsAfterSeed.map((a: { id: string; name: string }) => [
        a.name.toLowerCase(),
        a.id,
      ]),
    );
    const starterCharges: Array<{
      name: string;
      normalizedName: string;
      direction: string;
      ledger: string;
      gstHandling: string;
      sacCode: string;
      gstRate: string;
      affectsLandedCost: boolean;
      landedCostBasis: string;
    }> = [
      {
        name: "Freight & Forwarding",
        normalizedName: "freightforwarding",
        direction: "both",
        ledger: "freight charges",
        gstHandling: "follow_principal",
        sacCode: "996511",
        gstRate: "18.00",
        affectsLandedCost: true,
        landedCostBasis: "value",
      },
      {
        name: "Packing & Handling",
        normalizedName: "packinghandling",
        direction: "both",
        ledger: "packing & handling",
        gstHandling: "follow_principal",
        sacCode: "998549",
        gstRate: "18.00",
        affectsLandedCost: true,
        landedCostBasis: "qty",
      },
      {
        name: "Other Service Charges",
        normalizedName: "otherservicecharges",
        direction: "sale",
        ledger: "other service charges",
        gstHandling: "sac_rate",
        sacCode: "999799",
        gstRate: "18.00",
        affectsLandedCost: false,
        landedCostBasis: "value",
      },
    ];
    for (const ch of starterCharges) {
      const accId = accByName.get(ch.ledger);
      if (!accId) continue;
      await tx
        .insert(schema.chargeMaster)
        .values({
          companyId,
          name: ch.name,
          normalizedName: ch.normalizedName,
          direction: ch.direction,
          accountId: accId,
          gstHandling: ch.gstHandling,
          sacCode: ch.sacCode,
          gstRate: ch.gstRate,
          affectsLandedCost: ch.affectsLandedCost,
          landedCostBasis: ch.landedCostBasis,
        })
        .onConflictDoNothing();
    }
  } catch {
    // Skip if isolated schema test omits charge_master
  }

  // 10. Primary Cost Category & System "Unassigned" Profit Centre
  try {
    const existingPrimaryCat = (await tx
      .select({ id: schema.costCategory.id })
      .from(schema.costCategory)
      .where(
        and(
          eq(schema.costCategory.companyId, companyId),
          eq(schema.costCategory.isPrimary, true),
        ),
      )
      .limit(1)) as Array<{ id: string }>;
    if (!existingPrimaryCat[0]) {
      await tx
        .insert(schema.costCategory)
        .values({
          companyId,
          code: "PRIMARY",
          name: "Primary Cost Category",
          isPrimary: true,
          active: true,
          sortOrder: 1,
        })
        .onConflictDoNothing();
    }
    const existingUnassignedPc = (await tx
      .select({ id: schema.profitCentre.id })
      .from(schema.profitCentre)
      .where(
        and(
          eq(schema.profitCentre.companyId, companyId),
          eq(schema.profitCentre.isSystem, true),
        ),
      )
      .limit(1)) as Array<{ id: string }>;
    let unassignedId = existingUnassignedPc[0]?.id;
    if (!unassignedId) {
      const inserted = (await tx
        .insert(schema.profitCentre)
        .values({
          companyId,
          code: "UNASSIGNED",
          name: "Unassigned",
          isSystem: true,
          status: "active",
          depth: 1,
          sortOrder: 9999,
        })
        .onConflictDoNothing()
        .returning({ id: schema.profitCentre.id })) as Array<{ id: string }>;
      unassignedId = inserted[0]?.id;
      if (unassignedId) {
        await tx
          .update(schema.profitCentre)
          .set({ path: `/${unassignedId}/` })
          .where(
            and(
              eq(schema.profitCentre.id, unassignedId),
              eq(schema.profitCentre.path, ""),
            ),
          );
      }
    }
    if (unassignedId) {
      await tx
        .update(schema.company)
        .set({ defaultProfitCentreId: unassignedId })
        .where(
          and(
            eq(schema.company.id, companyId),
            isNull(schema.company.defaultProfitCentreId),
          ),
        );
    }
  } catch {
    // Graceful fallback if isolated schema test omits CPC tables
  }
}

export async function seedCompanyMasters({
  tx,
  companyId,
}: SeedMastersContext): Promise<void> {
  await runEnsureMasters(tx, companyId);
}

export * from "./hsn-sac";
