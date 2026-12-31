import {
  normalizeCompactKey,
  normalizeEmailKey,
  normalizeIdentifierKey,
  normalizeMasterNameKey,
  normalizePartyLegalNameKey,
  normalizePhoneKey,
  normalizeUnitSymbolKey,
  normalizeVoucherBillKey,
} from "./normalize";
import type { DuplicateCandidate, DuplicateEntityType } from "./types";

export interface DuplicateKeyRule {
  field: keyof DuplicateCandidate;
  label: string;
  normalizer:
    | "master_name"
    | "party_name"
    | "compact_name"
    | "identifier"
    | "phone"
    | "email"
    | "voucher_bill"
    | "unit_symbol";
}

export interface DuplicatePolicyConfig {
  entity: DuplicateEntityType;
  scope: "company" | "parent";
  hardKeys: DuplicateKeyRule[];
  softKeys: DuplicateKeyRule[];
  softNameThreshold: number;
  variantMinThreshold: number;
  buildHref: (id: string, companyHandle?: string | null) => string;
}

export function normalizeByMode(
  val: string | number | null | undefined,
  mode: DuplicateKeyRule["normalizer"],
): string {
  if (val === null || val === undefined) return "";
  const str = String(val);
  if (!str) return "";
  if (mode === "identifier") return normalizeIdentifierKey(str);
  if (mode === "compact_name") return normalizeCompactKey(str);
  if (mode === "party_name") return normalizePartyLegalNameKey(str);
  if (mode === "phone") return normalizePhoneKey(str) ?? "";
  if (mode === "email") return normalizeEmailKey(str) ?? "";
  if (mode === "voucher_bill") return normalizeVoucherBillKey(str);
  if (mode === "unit_symbol") return normalizeUnitSymbolKey(str);
  return normalizeMasterNameKey(str);
}

function prefixPath(path: string, companyHandle?: string | null): string {
  if (!companyHandle) return path;
  return `/c/${companyHandle}${path}`;
}

export const DUPLICATE_POLICY_REGISTRY: Record<
  DuplicateEntityType,
  DuplicatePolicyConfig
> = {
  stock_item: {
    entity: "stock_item",
    scope: "company",
    hardKeys: [
      { field: "name", label: "Item name", normalizer: "master_name" },
      { field: "sku", label: "SKU / item code", normalizer: "identifier" },
      { field: "barcode", label: "Barcode", normalizer: "identifier" },
    ],
    softKeys: [{ field: "alias", label: "Alias", normalizer: "master_name" }],
    softNameThreshold: 0.78,
    variantMinThreshold: 0.99, // Suppressed by attribute-conflict guardrail
    buildHref: (id, h) => prefixPath(`/items/${id}`, h),
  },
  stock_group: {
    entity: "stock_group",
    scope: "parent",
    hardKeys: [
      {
        field: "name",
        label: "Stock group name",
        normalizer: "master_name",
      },
    ],
    softKeys: [{ field: "alias", label: "Alias", normalizer: "master_name" }],
    softNameThreshold: 0.76,
    variantMinThreshold: 0.99,
    buildHref: (_id, h) => prefixPath("/inventory/groups", h),
  },
  stock_category: {
    entity: "stock_category",
    scope: "parent",
    hardKeys: [
      {
        field: "name",
        label: "Category name",
        normalizer: "master_name",
      },
    ],
    softKeys: [{ field: "alias", label: "Alias", normalizer: "master_name" }],
    softNameThreshold: 0.76,
    variantMinThreshold: 0.99,
    buildHref: (_id, h) => prefixPath("/inventory/categories", h),
  },
  unit: {
    entity: "unit",
    scope: "company",
    hardKeys: [
      { field: "name", label: "Unit name", normalizer: "master_name" },
      { field: "symbol", label: "Unit symbol", normalizer: "unit_symbol" },
    ],
    softKeys: [],
    softNameThreshold: 0.8,
    variantMinThreshold: 0.99,
    buildHref: (_id, h) => prefixPath("/inventory/units", h),
  },
  godown: {
    entity: "godown",
    scope: "company",
    hardKeys: [
      { field: "name", label: "Godown name", normalizer: "master_name" },
      { field: "code", label: "Godown code", normalizer: "identifier" },
    ],
    softKeys: [],
    softNameThreshold: 0.75,
    variantMinThreshold: 0.99,
    buildHref: (_id, h) => prefixPath("/inventory/godowns", h),
  },
  party: {
    entity: "party",
    scope: "company",
    hardKeys: [
      { field: "name", label: "Party name", normalizer: "party_name" },
    ],
    // Multi-branch Indian businesses legitimately share GSTIN/PAN or have distinct GSTINs under the same legal name
    softKeys: [
      { field: "gstin", label: "GSTIN", normalizer: "identifier" },
      { field: "pan", label: "PAN", normalizer: "identifier" },
      { field: "phone", label: "Phone number", normalizer: "phone" },
      { field: "email", label: "Email address", normalizer: "email" },
      { field: "code", label: "Party code", normalizer: "identifier" },
      { field: "alias", label: "Alias", normalizer: "master_name" },
    ],
    softNameThreshold: 0.76,
    variantMinThreshold: 0.99,
    buildHref: (id, h) => prefixPath(`/parties/${id}`, h),
  },
  ledger: {
    entity: "ledger",
    scope: "company",
    hardKeys: [
      { field: "name", label: "Ledger name", normalizer: "master_name" },
    ],
    softKeys: [
      { field: "gstin", label: "GSTIN", normalizer: "identifier" },
      { field: "pan", label: "PAN", normalizer: "identifier" },
      { field: "code", label: "Ledger code", normalizer: "identifier" },
      { field: "alias", label: "Alias", normalizer: "master_name" },
    ],
    softNameThreshold: 0.76,
    variantMinThreshold: 0.99,
    buildHref: (_id, h) => prefixPath("/books/accounts", h),
  },
  cost_centre: {
    entity: "cost_centre",
    scope: "parent",
    hardKeys: [
      {
        field: "name",
        label: "Cost centre name",
        normalizer: "master_name",
      },
      { field: "code", label: "Cost centre code", normalizer: "identifier" },
    ],
    softKeys: [{ field: "alias", label: "Alias", normalizer: "master_name" }],
    softNameThreshold: 0.76,
    variantMinThreshold: 0.99,
    buildHref: (_id, h) => prefixPath("/accounting/cost-centres", h),
  },
  profit_centre: {
    entity: "profit_centre",
    scope: "company",
    hardKeys: [
      {
        field: "name",
        label: "Profit centre name",
        normalizer: "master_name",
      },
      { field: "code", label: "Profit centre code", normalizer: "identifier" },
    ],
    softKeys: [],
    softNameThreshold: 0.76,
    variantMinThreshold: 0.99,
    buildHref: (_id, h) => prefixPath("/accounting/profit-centres", h),
  },
  voucher: {
    entity: "voucher",
    scope: "company",
    hardKeys: [
      {
        field: "voucherNumber",
        label: "Voucher number",
        normalizer: "voucher_bill",
      },
    ],
    softKeys: [
      {
        field: "supplierBillNo",
        label: "Supplier bill number",
        normalizer: "voucher_bill",
      },
    ],
    softNameThreshold: 0.85,
    variantMinThreshold: 0.99,
    buildHref: (id, h) => prefixPath(`/vouchers/${id}`, h),
  },
};

export function getDuplicatePolicy(
  entity: DuplicateEntityType,
): DuplicatePolicyConfig {
  return DUPLICATE_POLICY_REGISTRY[entity];
}
