export type VoucherSectionType =
  | "sales"
  | "purchase"
  | "credit_note"
  | "debit_note"
  | "receipt"
  | "payment"
  | "journal"
  | "contra";

export interface VoucherSectionVisibility {
  godown: boolean;
  ewayBill: boolean;
  placeOfSupply: boolean;
  supplyCategory: boolean;
  rcm: boolean;
  taxInclusive: boolean;
  documentCopy: boolean;
  roundOff: boolean;
  billAllocations: boolean;
}

const TAX_AND_INVENTORY_VOUCHER: VoucherSectionVisibility = {
  godown: true,
  ewayBill: true,
  placeOfSupply: true,
  supplyCategory: true,
  rcm: true,
  taxInclusive: true,
  documentCopy: true,
  roundOff: true,
  billAllocations: true,
};

const SETTLEMENT_VOUCHER: VoucherSectionVisibility = {
  godown: false,
  ewayBill: false,
  placeOfSupply: false,
  supplyCategory: false,
  rcm: false,
  taxInclusive: false,
  documentCopy: false,
  roundOff: false,
  billAllocations: true,
};

const ACCOUNTING_ONLY_VOUCHER: VoucherSectionVisibility = {
  godown: false,
  ewayBill: false,
  placeOfSupply: false,
  supplyCategory: false,
  rcm: false,
  taxInclusive: false,
  documentCopy: false,
  roundOff: false,
  billAllocations: false,
};

/**
 * Single source of truth for section visibility across Voucher Editor Setup panel,
 * Posted Detail view, Print/PDF, and Share view (v11 Phase 5 — S6, S7).
 */
export const VOUCHER_SECTION_VISIBILITY: Record<
  VoucherSectionType,
  VoucherSectionVisibility
> = {
  sales: TAX_AND_INVENTORY_VOUCHER,
  purchase: TAX_AND_INVENTORY_VOUCHER,
  credit_note: TAX_AND_INVENTORY_VOUCHER,
  debit_note: TAX_AND_INVENTORY_VOUCHER,
  receipt: SETTLEMENT_VOUCHER,
  payment: SETTLEMENT_VOUCHER,
  journal: ACCOUNTING_ONLY_VOUCHER,
  contra: ACCOUNTING_ONLY_VOUCHER,
};

export function getVoucherSectionVisibility(
  voucherType: string | null | undefined,
): VoucherSectionVisibility {
  const key = (voucherType ?? "").trim().toLowerCase() as VoucherSectionType;
  return VOUCHER_SECTION_VISIBILITY[key] ?? ACCOUNTING_ONLY_VOUCHER;
}
