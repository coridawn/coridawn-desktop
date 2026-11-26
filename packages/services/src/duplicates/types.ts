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
});

export type DuplicateCandidate = z.infer<typeof duplicateCandidateSchema>;

export const duplicateCheckRequestSchema = z.object({
  entity: duplicateEntitySchema,
  candidate: duplicateCandidateSchema,
  excludeId: z.string().uuid().optional().nullable(),
});

export type DuplicateSeverity = "hard" | "soft";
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
  score: number;
  reasons: string[];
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

export interface EnforceDuplicateOptions {
  excludeId?: string | null;
  createdRecordId?: string | null;
  acknowledgeSimilar?: boolean;
  acknowledgedMatchIds?: string[];
  /**
   * When true (interactive UI / API creates & edits), unacknowledged soft matches throw
   * `DUPLICATE_SOFT_ACK_REQUIRED`. Hard matches are ALWAYS blocked regardless of flags.
   */
  enforceSoftAck?: boolean;
  companyHandle?: string | null;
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
