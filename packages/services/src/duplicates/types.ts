import { z } from "zod";

export const duplicateEntitySchema = z.enum([
  "stock_item",
  "stock_group",
  "stock_category",
  "unit",
  "godown",
  "party",
  "ledger",
  "cost_centre",
  "profit_centre",
  "voucher",
]);

export type DuplicateEntityType = z.infer<typeof duplicateEntitySchema>;

export const duplicateCandidateSchema = z.object({
  name: z.string().optional().nullable(),
  sku: z.string().optional().nullable(),
  alias: z.string().optional().nullable(),
  barcode: z.string().optional().nullable(),
  symbol: z.string().optional().nullable(),
  code: z.string().optional().nullable(),
  gstin: z.string().optional().nullable(),
  pan: z.string().optional().nullable(),
  parentId: z.string().optional().nullable(),
  phone: z.string().optional().nullable(),
  email: z.string().optional().nullable(),
  city: z.string().optional().nullable(),
  stateCode: z.string().optional().nullable(),
  hsnSac: z.string().optional().nullable(),
  category: z.string().optional().nullable(),
  partyId: z.string().optional().nullable(),
  voucherType: z.string().optional().nullable(),
  voucherNumber: z.string().optional().nullable(),
  voucherSeries: z.string().optional().nullable(),
  supplierBillNo: z.string().optional().nullable(),
  financialYear: z.string().optional().nullable(),
  voucherDate: z.string().optional().nullable(),
  totalAmount: z.union([z.string(), z.number()]).optional().nullable(),
});

export type DuplicateCandidate = z.infer<typeof duplicateCandidateSchema>;

export const duplicateCheckRequestSchema = z.object({
  entity: duplicateEntitySchema,
  candidate: duplicateCandidateSchema,
  excludeId: z.string().uuid().optional().nullable(),
});

export type DuplicateSeverity = "hard" | "soft";
export type DuplicateTierClass =
  | "HARD_BLOCK"
  | "LIKELY_DUPLICATE"
  | "ADVISORY_WARNING";
export type DuplicateOverrideType =
  | "LIKELY_DUPLICATE"
  | "ANOMALY"
  | "SOFT_WARNING";
export type DuplicateMatchTier =
  | "exact"
  | "compact"
  | "high_similarity"
  | "variant_similar";

export interface DuplicateMatch {
  id: string;
  entity: DuplicateEntityType;
  label: string;
  secondaryLabel?: string | null;
  field: string;
  severity: DuplicateSeverity;
  tier: DuplicateMatchTier;
  tierClass?: DuplicateTierClass;
  overridable?: boolean;
  score: number;
  reasons: string[];
  matchedFields?: string[];
  differingFields?: string[];
  isMultiBranch?: boolean;
  href: string;
  isArchivedOrInactive?: boolean;
}

export interface DuplicateCheckResult {
  entity: DuplicateEntityType;
  hard: DuplicateMatch[];
  soft: DuplicateMatch[];
  engine: "pg_trgm" | "in_process";
  latencyMs: number;
}

export interface DuplicateOverridePolicyInput {
  allowDuplicate: boolean;
  acknowledgedMatchIds?: string[];
  reason?: string | null;
  overrideType?: DuplicateOverrideType;
  importBatchId?: string | null;
}

export interface EnforceDuplicateOptions {
  excludeId?: string | null;
  createdRecordId?: string | null;
  acknowledgeSimilar?: boolean;
  acknowledgedMatchIds?: string[];
  /**
   * When true (interactive UI / API creates & edits), unacknowledged soft/likely matches throw
   * `DUPLICATE_SOFT_ACK_REQUIRED`. Hard blocks are ALWAYS blocked regardless of flags.
   */
  enforceSoftAck?: boolean;
  companyHandle?: string | null;
  /** Explicit server-validated override policy for LIKELY_DUPLICATE / ADVISORY_WARNING records. */
  overridePolicy?: DuplicateOverridePolicyInput;
  /** Optional caller role used for server-side RBAC enforcement on duplicate overrides. */
  userRole?: string | null;
  /** Set true only when RBAC has already been verified upstream (e.g. batch import committer). */
  bypassRbacCheck?: boolean;
  overrideReason?: string | null;
  importBatchId?: string | null;
}

export class DuplicateOverrideForbiddenError extends Error {
  readonly code = "ROLE_FORBIDDEN" as const;
  readonly status = 403 as const;

  constructor(
    message = "You don't have permission to override duplicate alerts. Ask a workspace admin or choose Skip / Update existing.",
  ) {
    super(message);
    this.name = "DuplicateOverrideForbiddenError";
  }
}

export class DuplicateGuardError extends Error {
  readonly code: "DUPLICATE_HARD_BLOCK" | "DUPLICATE_SOFT_ACK_REQUIRED";
  readonly entity: DuplicateEntityType;
  readonly matches: DuplicateMatch[];
  readonly status = 409;

  constructor(
    code: "DUPLICATE_HARD_BLOCK" | "DUPLICATE_SOFT_ACK_REQUIRED",
    entity: DuplicateEntityType,
    matches: DuplicateMatch[],
    message?: string,
  ) {
    const top = matches[0];
    const defaultMsg =
      code === "DUPLICATE_HARD_BLOCK"
        ? `A ${entity.replace("_", " ")} with this ${top?.field ?? "value"} already exists (${top?.label ?? "existing record"}).`
        : `Similar ${entity.replace("_", " ")} found (${top?.label ?? "existing record"}). Confirm Keep both to continue.`;
    super(message ?? defaultMsg);
    this.name = "DuplicateGuardError";
    this.code = code;
    this.entity = entity;
    this.matches = matches;
  }
}

export interface DuplicateGroupEntry {
  groupKey: string;
  entity: DuplicateEntityType;
  keyField: string;
  normalizedValue: string;
  records: Array<{
    id: string;
    label: string;
    subLabel?: string | null;
    href: string;
    usageCount?: number;
  }>;
}

export interface ResolveDuplicateInput {
  entity: DuplicateEntityType;
  action: "rename" | "deactivate" | "merge";
  targetId: string;
  sourceId?: string;
  newName?: string;
}
