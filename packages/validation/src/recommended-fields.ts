import { suggestHsnMatches } from "@indisoftpro/contracts";
import { validateGstin } from "@indisoftpro/tax";
import { inferStateCodeFromPin } from "./indian-formats";

export type RecommendedEntityType =
  | "party"
  | "item"
  | "company"
  | "voucher"
  | "grn";

export type RecommendedImpact = "high" | "medium" | "low";

export type RecommendedSuggestionSource =
  | "deterministic"
  | "historical"
  | "ai";

export interface RecommendedFieldSpec {
  entityType: RecommendedEntityType;
  field: string;
  label: string;
  hint: string;
  impact: RecommendedImpact;
  inputType: "text" | "number" | "select";
  appliesWhen?: (
    record: Record<string, unknown>,
    context?: RecommendedFieldContext,
  ) => boolean;
}

export interface RecommendedFieldSuggestion {
  field: string;
  label: string;
  displayValue: string;
  patch: Record<string, unknown>;
  confidence: number;
  source: RecommendedSuggestionSource;
  reason: string;
}

export interface RecommendedFieldFinding {
  id: string;
  entityType: RecommendedEntityType;
  field: string;
  label: string;
  hint: string;
  severity: "info" | "warning";
  impact: RecommendedImpact;
  /** Hard invariant: missing optional recommended fields NEVER block saving or posting. */
  blocking: false;
  inputType: "text" | "number" | "select";
  suggestion?: RecommendedFieldSuggestion;
}

export interface RecommendedFieldContext {
  companyStateCode?: string | null;
  partyStateCode?: string | null;
  partyGstin?: string | null;
  historicalDefaults?: {
    creditPeriodDays?: number | null;
    stateCode?: string | null;
    defaultTdsSection?: string | null;
    sourceLabel?: string;
  };
  learnedOverrides?: Array<{
    field: string;
    value: string | number;
    displayValue?: string;
    confidence: number;
    reason: string;
  }>;
}

export interface RecommendedFieldEvaluation {
  entityType: RecommendedEntityType;
  /** Always false: recommended fields never block saving or posting. */
  blocking: false;
  canSave: true;
  completedCount: number;
  totalRecommended: number;
  missingCount: number;
  findings: RecommendedFieldFinding[];
  suggestedPatch: Record<string, unknown>;
}

function isBlankValue(v: unknown): boolean {
  if (v === null || v === undefined) return true;
  if (typeof v === "string") return v.trim() === "";
  if (Array.isArray(v)) return v.length === 0;
  return false;
}

function asTrimmed(v: unknown): string {
  return typeof v === "string" ? v.trim() : "";
}

/**
 * Declarative registry of optional-but-recommended fields across core entities.
 * None of these fields are required to create, save, or post any record.
 */
export const RECOMMENDED_FIELD_REGISTRY: Record<
  RecommendedEntityType,
  readonly RecommendedFieldSpec[]
> = {
  company: [
    {
      entityType: "company",
      field: "gstin",
      label: "Business GSTIN",
      hint: "Helps auto-fill state on GST bills and prepares GST return exports.",
      impact: "high",
      inputType: "text",
      appliesWhen: (rec) =>
        asTrimmed(rec.gstRegistrationType).toLowerCase() !== "unregistered",
    },
    {
      entityType: "company",
      field: "stateCode",
      label: "Home state",
      hint: "Used to automatically pick CGST+SGST vs IGST on every bill and invoice.",
      impact: "high",
      inputType: "text",
    },
    {
      entityType: "company",
      field: "phone",
      label: "Business phone",
      hint: "Printed on invoices so customers can reach you easily.",
      impact: "medium",
      inputType: "text",
    },
    {
      entityType: "company",
      field: "email",
      label: "Business email",
      hint: "Shown on invoices, estimates, and payment reminder emails.",
      impact: "medium",
      inputType: "text",
    },
    {
      entityType: "company",
      field: "address",
      label: "Registered address",
      hint: "Prints on tax invoices, purchase orders, and delivery challans.",
      impact: "low",
      inputType: "text",
    },
    {
      entityType: "company",
      field: "pincode",
      label: "PIN code",
      hint: "Helps validate e-Way Bill distances and verify home state.",
      impact: "low",
      inputType: "text",
    },
  ],
  party: [
    {
      entityType: "party",
      field: "gstin",
      label: "GSTIN",
      hint: "Needed for B2B tax invoices and supplier Input Tax Credit matching.",
      impact: "high",
      inputType: "text",
      appliesWhen: (rec) =>
        asTrimmed(rec.gstRegistrationType).toLowerCase() !== "unregistered",
    },
    {
      entityType: "party",
      field: "stateCode",
      label: "State / Place of Supply",
      hint: "Determines CGST+SGST vs IGST automatically when creating bills.",
      impact: "high",
      inputType: "text",
    },
    {
      entityType: "party",
      field: "pan",
      label: "PAN",
      hint: "Useful for TDS deductions and high-value party compliance.",
      impact: "medium",
      inputType: "text",
    },
    {
      entityType: "party",
      field: "phone",
      label: "Phone number",
      hint: "Enables 1-click WhatsApp/SMS payment reminders.",
      impact: "medium",
      inputType: "text",
    },
    {
      entityType: "party",
      field: "email",
      label: "Email address",
      hint: "Lets you send invoice PDFs and ledger statements directly.",
      impact: "low",
      inputType: "text",
    },
    {
      entityType: "party",
      field: "creditPeriodDays",
      label: "Payment terms (days)",
      hint: "Powers due-date alerts and overdue ageing on Home.",
      impact: "medium",
      inputType: "number",
    },
  ],
  item: [
    {
      entityType: "item",
      field: "hsnSac",
      label: "HSN / SAC code",
      hint: "Recommended for B2B GST invoices and GSTR-1 HSN summary tables.",
      impact: "high",
      inputType: "text",
    },
    {
      entityType: "item",
      field: "gstRate",
      label: "GST tax rate (%)",
      hint: "Auto-fills invoice line taxes without manual lookup every time.",
      impact: "high",
      inputType: "select",
    },
    {
      entityType: "item",
      field: "reorderLevel",
      label: "Reorder level",
      hint: "Triggers low-stock alerts before fast-moving items run out.",
      impact: "medium",
      inputType: "number",
      appliesWhen: (rec) => asTrimmed(rec.itemType) !== "service",
    },
    {
      entityType: "item",
      field: "sellingPrice",
      label: "Default selling rate",
      hint: "Pre-fills item rates on new sales invoices cleanly.",
      impact: "low",
      inputType: "number",
    },
  ],
  voucher: [
    {
      entityType: "voucher",
      field: "reference",
      label: "Reference / Bill #",
      hint: "Helps match supplier bills, customer PO numbers, and bank entries.",
      impact: "medium",
      inputType: "text",
    },
    {
      entityType: "voucher",
      field: "placeOfSupplyStateCode",
      label: "Place of supply state",
      hint: "Keeps CGST/SGST vs IGST classification clean on GST reports.",
      impact: "high",
      inputType: "text",
    },
  ],
  grn: [
    {
      entityType: "grn",
      field: "supplierChallanNo",
      label: "Supplier challan / invoice #",
      hint: "Speeds up 3-way matching when the supplier bill arrives later.",
      impact: "medium",
      inputType: "text",
    },
    {
      entityType: "grn",
      field: "notes",
      label: "Receipt / vehicle note",
      hint: "Handy for gate pass verification or partial delivery remarks.",
      impact: "low",
      inputType: "text",
    },
  ],
};

function buildDeterministicSuggestion(
  entityType: RecommendedEntityType,
  field: string,
  record: Record<string, unknown>,
  context?: RecommendedFieldContext,
): RecommendedFieldSuggestion | undefined {
  // 1. Learned override candidate when provided and field is empty
  const learnedHit = context?.learnedOverrides?.find((o) => o.field === field);
  if (learnedHit && isBlankValue(record[field])) {
    return {
      field,
      label: `Use ${learnedHit.displayValue ?? String(learnedHit.value)}`,
      displayValue: learnedHit.displayValue ?? String(learnedHit.value),
      patch: { [field]: learnedHit.value },
      confidence: learnedHit.confidence,
      source: "historical",
      reason: learnedHit.reason,
    };
  }

  if (entityType === "party" || entityType === "company") {
    const cleanGstin = asTrimmed(record.gstin).toUpperCase();
    if (cleanGstin.length === 15) {
      const gst = validateGstin(cleanGstin);
      if (gst.valid) {
        if (field === "stateCode" && gst.stateCode) {
          return {
            field,
            label: `Use state ${gst.stateCode} from GSTIN`,
            displayValue: gst.stateCode,
            patch: { stateCode: gst.stateCode },
            confidence: 0.99,
            source: "deterministic",
            reason: `Extracted first 2 digits (${gst.stateCode}) from verified GSTIN.`,
          };
        }
        if (field === "pan" && gst.pan) {
          return {
            field,
            label: `Use PAN ${gst.pan} from GSTIN`,
            displayValue: gst.pan,
            patch: { pan: gst.pan },
            confidence: 0.99,
            source: "deterministic",
            reason: `Extracted characters 3–12 (${gst.pan}) from GSTIN.`,
          };
        }
      }
    }
    if (field === "stateCode") {
      const pinState = inferStateCodeFromPin(
        asTrimmed(record.pincode || record.pinCode),
      );
      if (pinState) {
        return {
          field,
          label: `Use state ${pinState} from PIN`,
          displayValue: pinState,
          patch: { stateCode: pinState },
          confidence: 0.9,
          source: "deterministic",
          reason: "Derived state code from postal PIN prefix.",
        };
      }
    }
    if (
      entityType === "party" &&
      field === "creditPeriodDays" &&
      context?.historicalDefaults?.creditPeriodDays !== undefined &&
      context.historicalDefaults.creditPeriodDays !== null
    ) {
      const days = context.historicalDefaults.creditPeriodDays;
      return {
        field,
        label: `Set ${days} days from past bills`,
        displayValue: `${days} days`,
        patch: { creditPeriodDays: days },
        confidence: 0.85,
        source: "historical",
        reason:
          context.historicalDefaults.sourceLabel ??
          `Matched most recent payment term (${days} days) for this party.`,
      };
    }
  }

  if (entityType === "item") {
    const itemName = asTrimmed(record.name);
    if (
      (field === "hsnSac" || field === "gstRate") &&
      itemName.length >= 3
    ) {
      const hits = suggestHsnMatches({
        title: itemName,
        description: asTrimmed(record.description) || undefined,
        limit: 1,
      });
      const top = hits[0];
      if (top && top.confidence >= 0.55) {
        if (field === "hsnSac") {
          const patch: Record<string, unknown> = { hsnSac: top.code };
          if (isBlankValue(record.gstRate)) {
            patch.gstRate = String(Number(top.gstRate));
          }
          return {
            field,
            label: `Use HSN ${top.code} (${Number(top.gstRate)}% GST)`,
            displayValue: `${top.code} · ${Number(top.gstRate)}% GST`,
            patch,
            confidence: top.confidence,
            source: "deterministic",
            reason: `${top.reason} (${top.notificationRef})`,
          };
        }
        if (field === "gstRate") {
          return {
            field,
            label: `Set ${Number(top.gstRate)}% GST`,
            displayValue: `${Number(top.gstRate)}%`,
            patch: { gstRate: String(Number(top.gstRate)) },
            confidence: top.confidence,
            source: "deterministic",
            reason: `${top.reason} (${top.notificationRef})`,
          };
        }
      }
    }
    if (field === "reorderLevel" && asTrimmed(record.itemType) !== "service") {
      return {
        field,
        label: "Set starter reorder level (5)",
        displayValue: "5",
        patch: { reorderLevel: "5" },
        confidence: 0.7,
        source: "deterministic",
        reason: "Starter low-stock alert threshold; adjust anytime.",
      };
    }
  }

  if (entityType === "voucher" && field === "placeOfSupplyStateCode") {
    const partyGstin = (
      context?.partyGstin ?? asTrimmed(record.partyGstin)
    )
      .trim()
      .toUpperCase();
    const gstState =
      partyGstin.length >= 2 && /^\d{2}/.test(partyGstin)
        ? partyGstin.slice(0, 2)
        : null;
    const candidateState =
      gstState ||
      context?.partyStateCode ||
      context?.companyStateCode ||
      null;
    if (candidateState) {
      return {
        field,
        label: `Use state ${candidateState}`,
        displayValue: candidateState,
        patch: { placeOfSupplyStateCode: candidateState },
        confidence: gstState ? 0.96 : 0.85,
        source: "deterministic",
        reason: gstState
          ? "Derived Place of Supply from party GSTIN."
          : context?.partyStateCode
            ? "Copied from selected party's state."
            : "Defaulted to your company's home state.",
      };
    }
  }

  return undefined;
}

/**
 * Evaluates optional-but-recommended fields for any entity without EVER
 * returning a blocking error.
 */
export function evaluateRecommendedFields(
  entityType: RecommendedEntityType,
  record: Record<string, unknown>,
  context?: RecommendedFieldContext,
): RecommendedFieldEvaluation {
  const specs = RECOMMENDED_FIELD_REGISTRY[entityType] ?? [];
  const applicable = specs.filter((s) =>
    s.appliesWhen ? s.appliesWhen(record, context) : true,
  );

  const findings: RecommendedFieldFinding[] = [];
  const suggestedPatch: Record<string, unknown> = {};
  let completedCount = 0;

  for (const spec of applicable) {
    const rawValue = record[spec.field];
    const missing = isBlankValue(rawValue);
    if (!missing) {
      completedCount += 1;
      continue;
    }

    const suggestion = buildDeterministicSuggestion(
      entityType,
      spec.field,
      record,
      context,
    );
    if (suggestion) {
      for (const [k, v] of Object.entries(suggestion.patch)) {
        if (isBlankValue(record[k]) && !(k in suggestedPatch)) {
          suggestedPatch[k] = v;
        }
      }
    }

    findings.push({
      id: `rec-${entityType}-${spec.field}`,
      entityType,
      field: spec.field,
      label: spec.label,
      hint: spec.hint,
      severity: spec.impact === "high" ? "warning" : "info",
      impact: spec.impact,
      blocking: false,
      inputType: spec.inputType,
      suggestion,
    });
  }

  return {
    entityType,
    blocking: false,
    canSave: true,
    completedCount,
    totalRecommended: applicable.length,
    missingCount: findings.length,
    findings,
    suggestedPatch,
  };
}

/**
 * Safely applies a recommended/AI patch to a record without overwriting
 * existing non-empty user values unless `isUndo` or `allowOverwriteFields` is set.
 * Returns `undoPatch` containing the prior field values for 1-click Undo.
 */
export function applyRecommendedPatchSafe<T extends Record<string, unknown>>(
  currentRecord: T,
  patch: Record<string, unknown>,
  opts?: {
    allowOverwriteFields?: string[];
    isUndo?: boolean;
  },
): {
  nextRecord: T;
  appliedFields: string[];
  skippedUserFields: string[];
  undoPatch: Record<string, unknown>;
} {
  const allowOverwrite = new Set(opts?.allowOverwriteFields ?? []);
  const isUndo = Boolean(opts?.isUndo);
  const nextRecord: Record<string, unknown> = { ...currentRecord };
  const appliedFields: string[] = [];
  const skippedUserFields: string[] = [];
  const undoPatch: Record<string, unknown> = {};

  for (const [field, value] of Object.entries(patch)) {
    if (!isUndo && value === undefined) continue;
    const existing = currentRecord[field];
    const hasExisting = !isBlankValue(existing);
    if (!isUndo && hasExisting && !allowOverwrite.has(field)) {
      skippedUserFields.push(field);
      continue;
    }
    undoPatch[field] = existing ?? null;
    nextRecord[field] = value;
    appliedFields.push(field);
  }

  return {
    nextRecord: nextRecord as T,
    appliedFields,
    skippedUserFields,
    undoPatch,
  };
}
