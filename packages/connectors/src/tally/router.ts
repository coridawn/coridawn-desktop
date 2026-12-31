import Decimal from "decimal.js";
import { z } from "zod";
import { decimalStringSchema, type ConnectorDirection } from "../types";

const MoneyDecimal = Decimal.clone({
  precision: 40,
  rounding: Decimal.ROUND_HALF_UP,
});

export type TallyRuntime = "tauri_desktop" | "web_browser";
export type TallyTransport = "native_local_xml" | "bridge_v2_relay";
export type ConflictResolutionStrategy =
  "prefer_coridawn" | "prefer_tally" | "manual_review" | "skip_conflict";

export interface TallyTransportSelection {
  transport: TallyTransport;
  endpointUrl: string;
  requiresBridgeExe: boolean;
  reason: string;
}

export interface SelectTallyTransportInput {
  runtime: TallyRuntime;
  localPort?: number;
  localHost?: string;
  desktopSidecarAvailable?: boolean;
  bridgeOnline?: boolean;
}

/**
 * Automatically selects direct local Tally XML when running inside the Tauri
 * local-cloud desktop app (no Coridawn-Bridge.exe required), and falls back
 * seamlessly to the bridge_v2 relay for browser-only users.
 */
export function selectTallyTransport(
  input: SelectTallyTransportInput,
): TallyTransportSelection {
  const host = (input.localHost ?? "localhost").trim() || "localhost";
  const port = input.localPort ?? 9000;

  if (
    input.runtime === "tauri_desktop" &&
    input.desktopSidecarAvailable !== false
  ) {
    return {
      transport: "native_local_xml",
      endpointUrl: `http://${host}:${String(port)}`,
      requiresBridgeExe: false,
      reason:
        "Using embedded local TallyPrime XML connector inside desktop app.",
    };
  }

  return {
    transport: "bridge_v2_relay",
    endpointUrl: "/api/bridge/v2",
    requiresBridgeExe: true,
    reason:
      input.bridgeOnline === false
        ? "Web runtime requires Coridawn-Bridge.exe (currently offline)."
        : "Using Coridawn-Bridge.exe relay for browser session.",
  };
}

const SAFE_WRITEBACK_PREFIXES = ["ISP_", "CRD_"] as const;

/**
 * Safety guard matching `apps/tally-bridge/internal/tally/writeback.go`.
 * Blocks outbound XML mutations unless the target company uses a non-live
 * `ISP_` (legacy bridge) or `CRD_` (local-cloud desktop) sandbox prefix, or
 * the caller explicitly opted into live writes (`allowCustom = true`).
 */
export function assertWritebackTargetSafe(
  targetCompanyName: string,
  allowCustom = false,
): { ok: true } | { ok: false; error: string } {
  const trimmed = targetCompanyName.trim();
  if (!trimmed) {
    return { ok: false, error: "writeback blocked: empty target company name" };
  }
  const hasSafePrefix = SAFE_WRITEBACK_PREFIXES.some((prefix) =>
    trimmed.startsWith(prefix),
  );
  if (!allowCustom && !hasSafePrefix) {
    return {
      ok: false,
      error: `writeback safety guard blocked outbound import for company "${trimmed}": missing ISP_ or CRD_ prefix`,
    };
  }
  return { ok: true };
}

export const tallySyncRecordSchema = z.object({
  coridawnId: z.string().min(1).optional(),
  tallyGuid: z.string().min(1).optional(),
  entityType: z.enum(["account", "stock_item", "voucher"]),
  coridawnUpdatedAt: z.string().datetime().optional(),
  tallyAlterId: z.number().int().nonnegative().optional(),
  lastSyncedAlterId: z.number().int().nonnegative().optional(),
  coridawnTotal: decimalStringSchema.optional(),
  tallyTotal: decimalStringSchema.optional(),
  dropped: z.boolean().optional(),
});

export type TallySyncRecord = z.infer<typeof tallySyncRecordSchema>;

export type TallySyncDecision =
  | "skip_dropped"
  | "pull_from_tally"
  | "push_to_tally"
  | "noop_in_sync"
  | "conflict_manual_review";

export interface TallySyncDecisionResult {
  decision: TallySyncDecision;
  reason: string;
  monetaryDiff?: string;
}

/**
 * Resolves a single entity/voucher during Pull, Push, or Bidirectional sync.
 * Compares AlterID, sync checkpoint, and exact Decimal.js monetary totals.
 */
export function decideTallySyncAction(
  record: TallySyncRecord,
  direction: ConnectorDirection,
  strategy: ConflictResolutionStrategy = "manual_review",
): TallySyncDecisionResult {
  if (record.dropped) {
    return {
      decision: "skip_dropped",
      reason: "Row selectively dropped by user.",
    };
  }

  const hasCoridawn = Boolean(record.coridawnId);
  const hasTally = Boolean(record.tallyGuid);

  if (hasTally && !hasCoridawn) {
    if (direction === "push") {
      return {
        decision: "noop_in_sync",
        reason: "Push-only mode ignores Tally-only records.",
      };
    }
    return {
      decision: "pull_from_tally",
      reason: "New record exists only in Tally.",
    };
  }

  if (hasCoridawn && !hasTally) {
    if (direction === "pull") {
      return {
        decision: "noop_in_sync",
        reason: "Pull-only mode ignores Coridawn-only records.",
      };
    }
    return {
      decision: "push_to_tally",
      reason: "New record exists only in Coridawn.",
    };
  }

  const tallyChanged =
    record.tallyAlterId !== undefined &&
    record.lastSyncedAlterId !== undefined &&
    record.tallyAlterId > record.lastSyncedAlterId;

  const hasTotals =
    record.coridawnTotal !== undefined && record.tallyTotal !== undefined;
  const diff = hasTotals
    ? new MoneyDecimal(record.coridawnTotal!).minus(
        new MoneyDecimal(record.tallyTotal!),
      )
    : new MoneyDecimal(0);
  const totalsDiffer = hasTotals && !diff.isZero();

  if (!tallyChanged && !totalsDiffer) {
    return {
      decision: "noop_in_sync",
      reason: "AlterID and exact totals match.",
      monetaryDiff: "0.00",
    };
  }

  if (direction === "pull") {
    return {
      decision: "pull_from_tally",
      reason: "Pull mode overwrites Coridawn draft with Tally changes.",
      monetaryDiff: diff.toDecimalPlaces(2).toString(),
    };
  }

  if (direction === "push") {
    return {
      decision: "push_to_tally",
      reason: "Push mode queues Coridawn changes for Tally write-back.",
      monetaryDiff: diff.toDecimalPlaces(2).toString(),
    };
  }

  // Bidirectional conflict handling
  if (strategy === "prefer_tally") {
    return {
      decision: "pull_from_tally",
      reason: "Bidirectional conflict resolved via prefer_tally policy.",
      monetaryDiff: diff.toDecimalPlaces(2).toString(),
    };
  }
  if (strategy === "prefer_coridawn") {
    return {
      decision: "push_to_tally",
      reason: "Bidirectional conflict resolved via prefer_coridawn policy.",
      monetaryDiff: diff.toDecimalPlaces(2).toString(),
    };
  }
  if (strategy === "skip_conflict") {
    return {
      decision: "noop_in_sync",
      reason: "Bidirectional conflict skipped per policy.",
      monetaryDiff: diff.toDecimalPlaces(2).toString(),
    };
  }

  return {
    decision: "conflict_manual_review",
    reason: "Both systems diverged; routed to manual conflict review.",
    monetaryDiff: diff.toDecimalPlaces(2).toString(),
  };
}

export const tallyParityInputSchema = z.object({
  coridawnTotalDebit: decimalStringSchema,
  coridawnTotalCredit: decimalStringSchema,
  tallyTotalDebit: decimalStringSchema,
  tallyTotalCredit: decimalStringSchema,
  coridawnStockValue: decimalStringSchema,
  tallyStockValue: decimalStringSchema,
  tolerance: decimalStringSchema.default("0.00"),
});

export type TallyParityInput = z.input<typeof tallyParityInputSchema>;

function formatDecimal2(value: InstanceType<typeof MoneyDecimal>): string {
  const rounded = value.toDecimalPlaces(2);
  const str = rounded.toString();
  const [intPart, fracPart = ""] = str.split(".");
  return `${intPart}.${fracPart.padEnd(2, "0")}`;
}

export interface TallyParityReport {
  isParityMatched: boolean;
  debitDiff: string;
  creditDiff: string;
  stockValueDiff: string;
  coridawnTrialBalanceNet: string;
  tallyTrialBalanceNet: string;
  tolerance: string;
  issues: string[];
}

/**
 * Exact Decimal.js Trial Balance & Stock Value parity check between Coridawn and TallyPrime.
 */
export function computeTallyParityReport(
  rawInput: TallyParityInput,
): TallyParityReport {
  const input = tallyParityInputSchema.parse(rawInput);
  const tolerance = new MoneyDecimal(input.tolerance).abs();
  const cDr = new MoneyDecimal(input.coridawnTotalDebit);
  const cCr = new MoneyDecimal(input.coridawnTotalCredit);
  const tDr = new MoneyDecimal(input.tallyTotalDebit);
  const tCr = new MoneyDecimal(input.tallyTotalCredit);
  const cStock = new MoneyDecimal(input.coridawnStockValue);
  const tStock = new MoneyDecimal(input.tallyStockValue);

  const debitDiff = cDr.minus(tDr);
  const creditDiff = cCr.minus(tCr);
  const stockValueDiff = cStock.minus(tStock);
  const coridawnNet = cDr.minus(cCr);
  const tallyNet = tDr.minus(tCr);

  const issues: string[] = [];
  if (debitDiff.abs().greaterThan(tolerance)) {
    issues.push(`Debit mismatch: ${formatDecimal2(debitDiff)}`);
  }
  if (creditDiff.abs().greaterThan(tolerance)) {
    issues.push(`Credit mismatch: ${formatDecimal2(creditDiff)}`);
  }
  if (stockValueDiff.abs().greaterThan(tolerance)) {
    issues.push(`Stock value mismatch: ${formatDecimal2(stockValueDiff)}`);
  }
  if (!coridawnNet.isZero()) {
    issues.push(
      `Coridawn Trial Balance is out of balance by ${formatDecimal2(coridawnNet)}`,
    );
  }
  if (!tallyNet.isZero()) {
    issues.push(
      `Tally Trial Balance is out of balance by ${formatDecimal2(tallyNet)}`,
    );
  }

  return {
    isParityMatched: issues.length === 0,
    debitDiff: formatDecimal2(debitDiff),
    creditDiff: formatDecimal2(creditDiff),
    stockValueDiff: formatDecimal2(stockValueDiff),
    coridawnTrialBalanceNet: formatDecimal2(coridawnNet),
    tallyTrialBalanceNet: formatDecimal2(tallyNet),
    tolerance: formatDecimal2(tolerance),
    issues,
  };
}

export interface LedgerMappingCandidate {
  id: string;
  name: string;
  parentGroup?: string;
}

export interface LedgerMappingResult {
  matched: LedgerMappingCandidate | null;
  confidence: "exact" | "normalized" | "none";
  requiresReview: boolean;
}

function normalizeLedgerKey(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\b(pvt|private|ltd|limited|co|company|a c|ac|account)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Deterministic Tier-0 ledger/SKU matcher (₹0 compute) prior to AI-assisted suggestions.
 */
export function resolveLedgerMapping(
  tallyName: string,
  candidates: readonly LedgerMappingCandidate[],
): LedgerMappingResult {
  const trimmed = tallyName.trim().toLowerCase();
  if (!trimmed) {
    return { matched: null, confidence: "none", requiresReview: true };
  }

  const exact = candidates.find((c) => c.name.trim().toLowerCase() === trimmed);
  if (exact) {
    return { matched: exact, confidence: "exact", requiresReview: false };
  }

  const key = normalizeLedgerKey(tallyName);
  if (key) {
    const normalizedMatches = candidates.filter(
      (c) => normalizeLedgerKey(c.name) === key,
    );
    if (normalizedMatches.length === 1) {
      return {
        matched: normalizedMatches[0]!,
        confidence: "normalized",
        requiresReview: true,
      };
    }
  }

  return { matched: null, confidence: "none", requiresReview: true };
}
