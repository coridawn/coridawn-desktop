import {
  normalizeCompactKey,
  normalizeIdentifierKey,
  normalizeMasterNameKey,
  normalizePartyLegalNameKey,
} from "./normalize";
import type { DuplicateCandidate, DuplicateEntityType } from "./types";

export interface DuplicateKeyRule {
  field: keyof Omit<DuplicateCandidate, "parentId">;
  label: string;
  normalizer: "master_name" | "party_name" | "compact_name" | "identifier";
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
  val: string | null | undefined,
  mode: DuplicateKeyRule["normalizer"],
): string {
  if (!val) return "";
  if (mode === "identifier") return normalizeIdentifierKey(val);
  if (mode === "compact_name") return normalizeCompactKey(val);
  if (mode === "party_name") return normalizePartyLegalNameKey(val);
  return normalizeMasterNameKey(val);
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
    softNameThreshold: 0.72,
    variantMinThreshold: 0.58,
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
    softNameThreshold: 0.74,
    variantMinThreshold: 0.6,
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
    softNameThreshold: 0.74,
    variantMinThreshold: 0.6,
    buildHref: (_id, h) => prefixPath("/inventory/categories", h),
  },
  unit: {
    entity: "unit",
    scope: "company",
    hardKeys: [
      { field: "name", label: "Unit name", normalizer: "master_name" },
      { field: "symbol", label: "Unit symbol", normalizer: "identifier" },
    ],
    softKeys: [],
    softNameThreshold: 0.8,
    variantMinThreshold: 0.65,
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
    variantMinThreshold: 0.6,
    buildHref: (_id, h) => prefixPath("/inventory/godowns", h),
  },
  party: {
    entity: "party",
    scope: "company",
    hardKeys: [
      { field: "name", label: "Party name", normalizer: "party_name" },
    ],
    // Multi-branch Indian businesses legitimately share GSTIN (branch/vertical ledgers) & PAN
    softKeys: [
      { field: "gstin", label: "GSTIN", normalizer: "identifier" },
      { field: "pan", label: "PAN", normalizer: "identifier" },
      { field: "code", label: "Party code", normalizer: "identifier" },
      { field: "alias", label: "Alias", normalizer: "master_name" },
    ],
    softNameThreshold: 0.74,
    variantMinThreshold: 0.62,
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
    softNameThreshold: 0.75,
    variantMinThreshold: 0.62,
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
    softNameThreshold: 0.75,
    variantMinThreshold: 0.62,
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
    softNameThreshold: 0.75,
    variantMinThreshold: 0.62,
    buildHref: (_id, h) => prefixPath("/accounting/profit-centres", h),
  },
};

export function getDuplicatePolicy(
  entity: DuplicateEntityType,
): DuplicatePolicyConfig {
  return DUPLICATE_POLICY_REGISTRY[entity];
}
