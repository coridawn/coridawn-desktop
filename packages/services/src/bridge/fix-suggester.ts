import Decimal from "decimal.js";
import { and, eq, sql as drizzleSql } from "drizzle-orm";
import { findHsnEntry, suggestHsnMatches } from "@indisoftpro/contracts";
import {
  createSql,
  recordAuditLogInTx,
  schema,
  withTenantTx,
} from "@indisoftpro/db";
import { GST_POS_STATE_MAP } from "@indisoftpro/tax";
import { assertAuthorized } from "../security/rbac";
import { getHsnCandidates, reRankCandidates } from "../stock/hsn-suggestions";
import { isAiAuditorConfigured } from "./ai-auditor";
import {
  buildBatchValidationContextInTx,
  evaluateAltUnitMath,
  recomputeAndUpdateBatchInTx,
  type QuickFixPatch,
} from "./batch-validation-ctx";
import { applyQuickFixPatchInTx } from "./commit";
import { getBridgeItemWarning, isBridgeItemSkipped } from "./integrity-guard";

type DbSql = ReturnType<typeof createSql>;

export interface RawDiagnosticField {
  label: string;
  value: string;
}

export interface RawDiagnostic {
  summary: string;
  fields: RawDiagnosticField[];
}

export interface SuggestedFixOption {
  id: string;
  label: string;
  rationale: string;
  confidence: number;
  source: "deterministic" | "ai";
  safeToAutoApply: boolean;
  patch: QuickFixPatch;
}

function str(v: unknown): string {
  return typeof v === "string"
    ? v.trim()
    : v === undefined || v === null
      ? ""
      : String(v).trim();
}

function dec(v: unknown): Decimal | null {
  try {
    const s = str(v).replace(/,/g, "");
    if (!s) return null;
    return new Decimal(s);
  } catch {
    return null;
  }
}

const VALID_GST_SLABS = [0, 0.25, 3, 5, 12, 18, 28, 40];

/** Extracts pack size in base unit if item title has e.g. "(1.35kg)" or "(500 ml)". */
function inferPackSizeFromName(
  sourceName: string,
  baseUnit: string,
): { numerator: string; denominator: string; explanation: string } | null {
  const m =
    /\((\d+(?:\.\d+)?)\s*(kg|kgs|g|gm|gms|ltr|l|ltrs|ml|mtr|mtrs|m|pcs|nos|box|pkt|bag)\)/i.exec(
      sourceName,
    );
  if (!m) return null;
  const rawQty = new Decimal(m[1]!);
  const rawUnit = m[2]!.toLowerCase();
  const bu = baseUnit.trim().toLowerCase();

  const isKg = (u: string) => u === "kg" || u === "kgs";
  const isGram = (u: string) => u === "g" || u === "gm" || u === "gms";
  const isLtr = (u: string) => u === "l" || u === "ltr" || u === "ltrs";
  const isMl = (u: string) => u === "ml";

  let normalizedQty = rawQty;
  if (isGram(rawUnit) && isKg(bu)) {
    normalizedQty = rawQty.div(1000);
  } else if (isMl(rawUnit) && isLtr(bu)) {
    normalizedQty = rawQty.div(1000);
  } else if (isKg(rawUnit) && isGram(bu)) {
    normalizedQty = rawQty.times(1000);
  } else if (isLtr(rawUnit) && isMl(bu)) {
    normalizedQty = rawQty.times(1000);
  }

  return {
    numerator: normalizedQty.toFixed(6),
    denominator: "1.000000",
    explanation: `Pack size (${m[1]}${m[2]}) detected in name`,
  };
}

/** Builds a compact, PII-safe diagnostic strip comparing Tally raw fields vs parsed fields. */
export function buildRawDiagnostic(item: {
  entityType: string;
  sourceName: string;
  reasonCode: string | null;
  stagedPayload: unknown;
}): RawDiagnostic {
  const p =
    item.stagedPayload && typeof item.stagedPayload === "object"
      ? (item.stagedPayload as Record<string, unknown>)
      : {};
  const raw =
    p.raw && typeof p.raw === "object"
      ? (p.raw as Record<string, unknown>)
      : {};
  const fields: RawDiagnosticField[] = [];

  if (item.entityType === "stock_item") {
    const qty = str((p.openingQuantity ?? p.openingQty) || "0");
    const bu = str(p.baseUnit);
    const altQty = str(p.openingAlternateQty);
    const altU = str(p.altUnit);
    const num = str(p.altUnitNumerator);
    const den = str(p.altUnitDenominator);
    const rate = str(p.openingRate);
    const val = str(p.openingValue);
    const hsn = str(p.hsnSac ?? p.hsnCode);
    const group = str(p.stockGroupName ?? p.parent ?? p.group);

    if (raw.OPENINGBALANCE !== undefined) {
      fields.push({
        label: "Tally OPENINGBALANCE",
        value: str(raw.OPENINGBALANCE),
      });
    }
    if (qty || bu) {
      fields.push({
        label: "Parsed Opening Qty",
        value: `${qty || "0"} ${bu}`.trim(),
      });
    }
    if (altU || altQty) {
      fields.push({
        label: "Parsed Alt Qty",
        value: `${altQty || "0"} ${altU}`.trim(),
      });
    }
    if (num || den) {
      fields.push({
        label: "Conversion Ratio",
        value: `${num || "?"} ${bu || "base"} = ${den || "1"} ${altU || "alt"}`,
      });
    }
    if (rate || val) {
      fields.push({
        label: "Rate × Value",
        value: `₹${rate || "0.00"} -> ₹${val || "0.00"}`,
      });
    }
    if (hsn) {
      fields.push({ label: "HSN/SAC", value: hsn });
    }
    if (group) {
      fields.push({ label: "Stock Group", value: group });
    }
    if (raw.GSTTYPEOFSUPPLY !== undefined || p.itemType !== undefined) {
      fields.push({
        label: "Supply Type",
        value: `${str(p.itemType || "stock")} (Tally: ${str(raw.GSTTYPEOFSUPPLY) || "omitted"})`,
      });
    }
  } else if (item.entityType === "account") {
    if (str(p.parent))
      fields.push({ label: "Parent Group", value: str(p.parent) });
    if (str(p.partyType))
      fields.push({ label: "Party Role", value: str(p.partyType) });
    if (str(p.gstin)) fields.push({ label: "GSTIN", value: str(p.gstin) });
    if (str(p.stateCode ?? p.state)) {
      fields.push({ label: "State", value: str(p.stateCode ?? p.state) });
    }
    if (str(p.openingBalance)) {
      fields.push({
        label: "Opening Balance",
        value: `${str(p.openingBalance)} ${str(p.openingBalanceType)}`.trim(),
      });
    }
  } else if (item.entityType === "voucher") {
    if (str(p.typeName ?? p.voucherType)) {
      fields.push({
        label: "Voucher Type",
        value: str(p.typeName ?? p.voucherType),
      });
    }
    if (str(p.date)) fields.push({ label: "Date", value: str(p.date) });
    if (str(p.placeOfSupplyCode ?? p.placeOfSupply)) {
      fields.push({
        label: "Place of Supply",
        value: str(p.placeOfSupplyCode ?? p.placeOfSupply),
      });
    }
    const entries = Array.isArray(p.ledgerEntries)
      ? (p.ledgerEntries as Array<Record<string, unknown>>)
      : [];
    let dr = new Decimal(0);
    let cr = new Decimal(0);
    for (const line of entries) {
      if (line.debit !== undefined || line.credit !== undefined) {
        dr = dr.plus((dec(line.debit) ?? new Decimal(0)).abs());
        cr = cr.plus((dec(line.credit) ?? new Decimal(0)).abs());
      } else {
        const amt = dec(line.amount) ?? new Decimal(0);
        if (
          amt.isNegative() ||
          (amt.isPositive() && line.isDeemedPositive === true)
        ) {
          dr = dr.plus(amt.abs());
        } else {
          cr = cr.plus(amt.abs());
        }
      }
    }
    fields.push({
      label: "Dr / Cr Totals",
      value: `Dr ₹${dr.toFixed(2)} | Cr ₹${cr.toFixed(2)} (Diff ₹${dr.minus(cr).abs().toFixed(2)})`,
    });
  }

  return {
    summary:
      fields
        .slice(0, 3)
        .map((f) => `${f.label}: ${f.value}`)
        .join(" · ") || `${item.entityType}: ${item.sourceName}`,
    fields,
  };
}

/** Generates deterministic, instant 1-click fix suggestions for any flagged or warning item. */
export function buildDeterministicItemSuggestions(item: {
  id: string;
  entityType: string;
  sourceName: string;
  validationStatus: string;
  reasonCode: string | null;
  stagedPayload: unknown;
}): SuggestedFixOption[] {
  const p =
    item.stagedPayload && typeof item.stagedPayload === "object"
      ? (item.stagedPayload as Record<string, unknown>)
      : {};
  const warning = getBridgeItemWarning(item);
  const effectiveCode = item.reasonCode ?? warning?.code ?? null;
  if (!effectiveCode) return [];

  const options: SuggestedFixOption[] = [];

  if (effectiveCode === "ALT_UNIT_RATIO_MISMATCH") {
    const qty = dec(p.openingQuantity ?? p.openingQty);
    const altQty = dec(p.openingAlternateQty);
    const bu = str(p.baseUnit) || "unit";
    const au = str(p.altUnit) || "alt";

    const pack = inferPackSizeFromName(item.sourceName, bu);
    if (pack && qty && altQty && altQty.gt(0)) {
      const packNum = new Decimal(pack.numerator);
      const packDen = new Decimal(pack.denominator);
      if (
        evaluateAltUnitMath({
          primaryQty: qty,
          altQty,
          numerator: packNum,
          denominator: packDen,
          altConversion: packNum.div(packDen),
        })
      ) {
        options.push({
          id: "alt_pack_size",
          label: `Set 1 ${au} = ${packNum.toDecimalPlaces(4).toString()} ${bu}`,
          rationale: `${pack.explanation}; ${altQty.toString()} ${au} × ${packNum.toDecimalPlaces(4).toString()} matches ${qty.toFixed(4)} ${bu}.`,
          confidence: 0.96,
          source: "deterministic",
          safeToAutoApply: true,
          patch: {
            altUnitNumerator: pack.numerator,
            altUnitDenominator: pack.denominator,
          },
        });
      }
    }

    if (qty && qty.gt(0) && altQty && altQty.gt(0)) {
      const perAlt = qty.div(altQty);
      const cleanOne = perAlt.toDecimalPlaces(6);
      const isCleanSingleDenom = cleanOne
        .times(altQty)
        .minus(qty)
        .abs()
        .lt("0.01");
      const numStr = isCleanSingleDenom ? cleanOne.toFixed(6) : qty.toFixed(6);
      const denStr = isCleanSingleDenom ? "1.000000" : altQty.toFixed(6);
      const alreadySameAsPack = options.some(
        (o) =>
          o.patch.altUnitNumerator === numStr &&
          o.patch.altUnitDenominator === denStr,
      );
      if (!alreadySameAsPack) {
        const displayNum = isCleanSingleDenom
          ? cleanOne.toDecimalPlaces(4).toString()
          : qty.toDecimalPlaces(4).toString();
        const displayDen = isCleanSingleDenom
          ? "1"
          : altQty.toDecimalPlaces(4).toString();
        options.push({
          id: "alt_implied_ratio",
          label: `Use implied ratio (${displayDen} ${au} = ${displayNum} ${bu})`,
          rationale: `Derived directly from Tally opening quantities (${qty.toFixed(2)} ${bu} / ${altQty.toFixed(2)} ${au}).`,
          confidence: isCleanSingleDenom ? 0.91 : 0.86,
          source: "deterministic",
          safeToAutoApply: true,
          patch: {
            altUnitNumerator: numStr,
            altUnitDenominator: denStr,
          },
        });
      }
    }

    options.push({
      id: "alt_drop",
      label: `Drop alternate unit (${au})`,
      rationale: `Imports item with primary unit (${bu}) only and clears broken secondary ratio.`,
      confidence: 0.55,
      source: "deterministic",
      safeToAutoApply: false,
      patch: { dropAltUnit: true },
    });
  }

  if (
    effectiveCode === "INVALID_HSN_SAC" ||
    effectiveCode === "MISSING_HSN_SAC"
  ) {
    const rawHsnDigits = str(p.hsnSac ?? p.hsnCode).replace(/\D/g, "");
    const dirExact = rawHsnDigits ? findHsnEntry(rawHsnDigits) : undefined;
    if (dirExact) {
      options.push({
        id: `hsn_exact_${dirExact.code}`,
        label: `Apply HSN ${dirExact.code}`,
        rationale: `${dirExact.description} (GST ${dirExact.gstRate}%)`,
        confidence: 0.96,
        source: "deterministic",
        safeToAutoApply: true,
        patch: { hsnCode: dirExact.code },
      });
    } else if (rawHsnDigits.length === 7 || rawHsnDigits.length === 5) {
      const padded8 = `${rawHsnDigits}0`;
      const paddedEntry = findHsnEntry(padded8);
      if (paddedEntry) {
        options.push({
          id: `hsn_padded_${paddedEntry.code}`,
          label: `Complete to HSN ${paddedEntry.code}`,
          rationale: `${paddedEntry.description} (normalized ${rawHsnDigits} -> ${paddedEntry.code})`,
          confidence: 0.93,
          source: "deterministic",
          safeToAutoApply: true,
          patch: { hsnCode: paddedEntry.code },
        });
      }
    }

    const matches = suggestHsnMatches({
      title: item.sourceName,
      groupHint: str(p.stockGroupName ?? p.parent),
      unitHint: str(p.baseUnit),
      supplyTypeHint: p.itemType === "service" ? "services" : "goods",
      limit: 3,
    });
    for (const m of matches) {
      if (options.some((o) => o.patch.hsnCode === m.code)) continue;
      const prefixBoost =
        rawHsnDigits.length >= 4 && m.code.startsWith(rawHsnDigits.slice(0, 4))
          ? Math.max(m.confidence, 0.92)
          : m.confidence;
      options.push({
        id: `hsn_${m.code}`,
        label: `HSN ${m.code} (${m.gstRate}% GST)`,
        rationale: `${m.description} — ${m.reason}`,
        confidence: Number(prefixBoost.toFixed(2)),
        source: "deterministic",
        safeToAutoApply: prefixBoost >= 0.85,
        patch: { hsnCode: m.code },
      });
    }

    if (effectiveCode === "INVALID_HSN_SAC" && rawHsnDigits.length >= 4) {
      const trim4 = rawHsnDigits.slice(0, 4);
      const fourEntry = findHsnEntry(trim4);
      options.push({
        id: `hsn_chapter4_${trim4}`,
        label: `Use 4-digit heading ${trim4}`,
        rationale: fourEntry
          ? `${fourEntry.description} (valid 4-digit HSN heading)`
          : `Uses valid 4-digit HSN prefix from existing code "${rawHsnDigits}".`,
        confidence: fourEntry ? 0.88 : 0.72,
        source: "deterministic",
        safeToAutoApply: Boolean(fourEntry),
        patch: { hsnCode: trim4 },
      });
      options.push({
        id: "hsn_clear",
        label: "Clear invalid HSN (fix later)",
        rationale:
          "Moves invalid HSN to non-blocking Warnings tab so batch can post.",
        confidence: 0.4,
        source: "deterministic",
        safeToAutoApply: false,
        patch: { clearHsn: true },
      });
    }
  }

  if (effectiveCode === "UNIT_CONCAT_SUSPECT") {
    const val = dec(p.openingValue)?.abs();
    const rate = dec(p.openingRate)?.abs();
    if (val && rate && rate.gt(0) && val.gt(0)) {
      const impliedQty = val.div(rate).toDecimalPlaces(4);
      options.push({
        id: "concat_val_div_rate",
        label: `Use Value ÷ Rate = ${impliedQty.toFixed(4)}`,
        rationale: `₹${val.toFixed(2)} ÷ ₹${rate.toFixed(2)} avoids unit-digit concatenation.`,
        confidence: 0.92,
        source: "deterministic",
        safeToAutoApply: true,
        patch: { openingQty: impliedQty.toFixed(4) },
      });
    }
    options.push({
      id: "concat_zero",
      label: "Reset opening qty to 0",
      rationale: "Sets opening stock to zero so valuation stays consistent.",
      confidence: 0.45,
      source: "deterministic",
      safeToAutoApply: false,
      patch: { openingQty: "0", openingRate: "0", openingValue: "0" },
    });
  }

  if (effectiveCode === "VALUATION_MISMATCH") {
    const qty = dec(p.openingQuantity ?? p.openingQty);
    const rate = dec(p.openingRate);
    const val = dec(p.openingValue);
    if (Array.isArray(p.openings) && p.openings.length > 0) {
      options.push({
        id: "val_batch_sum",
        label: "Use Tally batch allocations sum",
        rationale: "Sums godown/batch opening quantities and values directly.",
        confidence: 0.92,
        source: "deterministic",
        safeToAutoApply: true,
        patch: { useBatchSum: true },
      });
    }
    if (qty && !qty.isZero() && val && !val.isZero()) {
      const impliedRate = val.abs().div(qty.abs()).toFixed(2);
      options.push({
        id: "val_recalc_rate",
        label: `Recalculate Rate = ₹${impliedRate}`,
        rationale: `Preserves Balance Sheet opening value (₹${val.toFixed(2)}) and sets Rate = Value ÷ Qty.`,
        confidence: 0.9,
        source: "deterministic",
        safeToAutoApply: true,
        patch: { recalcRateFromValue: true },
      });
    }
    if (qty && rate && !qty.isZero() && !rate.isZero()) {
      const impliedVal = qty.abs().times(rate.abs()).toFixed(2);
      options.push({
        id: "val_recalc_value",
        label: `Recalculate Value = ₹${impliedVal}`,
        rationale: `Sets Opening Value = ${qty.toFixed(4)} × ₹${rate.toFixed(2)}.`,
        confidence: 0.76,
        source: "deterministic",
        safeToAutoApply: false,
        patch: { recalcValueFromQtyRate: true },
      });
    }
  }

  if (effectiveCode === "ITEM_TYPE_CONFLICT") {
    options.push({
      id: "type_goods",
      label: "Switch type to Goods (Stock)",
      rationale: "Item carries physical units or opening inventory footprint.",
      confidence: 0.96,
      source: "deterministic",
      safeToAutoApply: true,
      patch: { itemType: "stock" },
    });
    options.push({
      id: "type_service",
      label: "Keep as Service (requires zero physical footprint)",
      rationale: "Marks Supply Type as Services.",
      confidence: 0.35,
      source: "deterministic",
      safeToAutoApply: false,
      patch: { itemType: "service" },
    });
  }

  if (effectiveCode === "MISSING_REQUIRED_TAX_META") {
    const rateNum = Number(str(p.gstRate).replace(/[^0-9.]/g, ""));
    if (Number.isFinite(rateNum)) {
      let nearest = VALID_GST_SLABS[0]!;
      let minDist = Math.abs(rateNum - nearest);
      for (const s of VALID_GST_SLABS) {
        const d = Math.abs(rateNum - s);
        if (d < minDist) {
          minDist = d;
          nearest = s;
        }
      }
      options.push({
        id: `gst_slab_${nearest}`,
        label: `Set GST rate to ${nearest}%`,
        rationale: `Snaps rate to nearest official Indian GST slab (${nearest}%).`,
        confidence: minDist <= 1 ? 0.9 : 0.72,
        source: "deterministic",
        safeToAutoApply: minDist <= 1,
        patch: { gstRate: String(nearest) },
      });
    }
  }

  if (effectiveCode === "MISSING_PARENT_GROUP") {
    const rawParent = str(p.parent);
    if (rawParent) {
      options.push({
        id: "group_create_missing",
        label: `Auto-create group "${rawParent}"`,
        rationale:
          "Stages the missing Tally Account Group cleanly inside this batch.",
        confidence: 0.88,
        source: "deterministic",
        safeToAutoApply: false,
        patch: { parent: rawParent, autoCreateMaster: true },
      });
    }
    const partyHint = str(p.partyType).toLowerCase();
    const defaultGroup =
      partyHint === "debtor"
        ? "Sundry Debtors"
        : partyHint === "creditor"
          ? "Sundry Creditors"
          : "Indirect Expenses";
    options.push({
      id: "group_standard",
      label: `Assign "${defaultGroup}"`,
      rationale: "Maps ledger to a standard Tally primary account group.",
      confidence: partyHint ? 0.85 : 0.65,
      source: "deterministic",
      safeToAutoApply: Boolean(partyHint),
      patch: { parent: defaultGroup },
    });
  }

  if (effectiveCode === "PARTY_GROUP_MISMATCH") {
    const partyHint = str(p.partyType).toLowerCase();
    if (partyHint === "debtor" || partyHint === "creditor") {
      const targetGroup =
        partyHint === "debtor" ? "Sundry Debtors" : "Sundry Creditors";
      options.push({
        id: "party_group_fix",
        label: `Move to ${targetGroup}`,
        rationale: `Matches party classification (${partyHint}).`,
        confidence: 0.92,
        source: "deterministic",
        safeToAutoApply: true,
        patch: { parent: targetGroup },
      });
    }
  }

  if (
    effectiveCode === "MISSING_PLACE_OF_SUPPLY" ||
    effectiveCode === "GSTIN_STATE_MISMATCH"
  ) {
    const gstin = str(p.gstin).toUpperCase();
    const posCode = gstin.slice(0, 2);
    if (/^\d{2}$/.test(posCode) && GST_POS_STATE_MAP.has(posCode)) {
      const stateName = GST_POS_STATE_MAP.get(posCode)!;
      options.push({
        id: `state_${posCode}`,
        label: `Set ${effectiveCode === "MISSING_PLACE_OF_SUPPLY" ? "PoS" : "State"} to ${posCode} (${stateName})`,
        rationale: `Derived from GSTIN state prefix ${posCode}.`,
        confidence: 0.95,
        source: "deterministic",
        safeToAutoApply: true,
        patch:
          effectiveCode === "MISSING_PLACE_OF_SUPPLY"
            ? { placeOfSupplyCode: posCode }
            : { stateCode: posCode },
      });
    }
  }

  if (effectiveCode === "UNBALANCED_VOUCHER") {
    const entries = Array.isArray(p.ledgerEntries)
      ? (p.ledgerEntries as Array<Record<string, unknown>>)
      : [];
    let dr = new Decimal(0);
    let cr = new Decimal(0);
    for (const line of entries) {
      if (line.debit !== undefined || line.credit !== undefined) {
        dr = dr.plus((dec(line.debit) ?? new Decimal(0)).abs());
        cr = cr.plus((dec(line.credit) ?? new Decimal(0)).abs());
      } else {
        const amt = dec(line.amount) ?? new Decimal(0);
        if (
          amt.isNegative() ||
          (amt.isPositive() && line.isDeemedPositive === true)
        ) {
          dr = dr.plus(amt.abs());
        } else {
          cr = cr.plus(amt.abs());
        }
      }
    }
    const diff = dr.minus(cr).abs();
    if (diff.gt(0) && diff.lte("5.00")) {
      options.push({
        id: "voucher_round_off",
        label: `Add Round-Off (₹${diff.toFixed(2)})`,
        rationale: `Balances small rounding variance (₹${diff.toFixed(2)} <= ₹5.00) with Round Off ledger.`,
        confidence: 0.94,
        source: "deterministic",
        safeToAutoApply: true,
        patch: { addRoundOff: true },
      });
    }
  }

  if (effectiveCode === "NEGATIVE_OPENING_STOCK") {
    options.push({
      id: "zero_opening",
      label: "Set opening stock to 0",
      rationale:
        "Clears negative opening quantity so inventory starts clean at zero.",
      confidence: 0.65,
      source: "deterministic",
      safeToAutoApply: false,
      patch: { openingQty: "0", openingRate: "0", openingValue: "0" },
    });
  }

  return options;
}

/** Merges persisted AI/stored suggestions on a row with fresh deterministic suggestions. */
export function getMergedItemFixSuggestions(item: {
  id: string;
  entityType: string;
  sourceName: string;
  validationStatus: string;
  reasonCode: string | null;
  stagedPayload: unknown;
  suggestedFix?: unknown;
}): SuggestedFixOption[] {
  const det = buildDeterministicItemSuggestions(item);
  const storedRaw = item.suggestedFix;
  const storedList: SuggestedFixOption[] = [];
  if (
    storedRaw &&
    typeof storedRaw === "object" &&
    Array.isArray((storedRaw as Record<string, unknown>).options)
  ) {
    for (const entry of (storedRaw as Record<string, unknown>)
      .options as Array<unknown>) {
      if (
        entry &&
        typeof entry === "object" &&
        typeof (entry as SuggestedFixOption).id === "string" &&
        typeof (entry as SuggestedFixOption).label === "string" &&
        (entry as SuggestedFixOption).patch &&
        typeof (entry as SuggestedFixOption).patch === "object"
      ) {
        storedList.push(entry as SuggestedFixOption);
      }
    }
  }

  if (storedList.length === 0) return det;

  const byKey = new Map<string, SuggestedFixOption>();
  for (const s of [...storedList, ...det]) {
    const key = JSON.stringify(s.patch);
    const existing = byKey.get(key);
    if (!existing || s.confidence > existing.confidence) {
      byKey.set(key, s);
    }
  }
  return Array.from(byKey.values()).sort((a, b) => b.confidence - a.confidence);
}

/**
 * Generates and persists deterministic + optional AI suggestions across flagged and warning items
 * of a `bridge_sync_batch`. Redacts all PII before calling LLM/HSN suggestions.
 */
export async function suggestBatchFixes(input: {
  companyId: string;
  userId: string;
  role: string;
  batchId: string;
  itemIds?: string[];
  includeWarnings?: boolean;
  useAi?: boolean;
  sql?: DbSql;
}): Promise<{
  batchId: string;
  evaluatedCount: number;
  autoFixableCount: number;
  aiUsed: boolean;
  suggestionsByItemId: Record<string, SuggestedFixOption[]>;
}> {
  assertAuthorized(input.role, "voucher:post");
  const sql = input.sql ?? createSql();

  const loaded = await withTenantTx(
    sql,
    input.companyId,
    input.userId,
    async (tx) => {
      const [batch] = await tx
        .select()
        .from(schema.bridgeSyncBatch)
        .where(
          and(
            eq(schema.bridgeSyncBatch.id, input.batchId),
            eq(schema.bridgeSyncBatch.companyId, input.companyId),
          ),
        )
        .limit(1);
      if (!batch) throw new Error("Bridge sync batch not found.");

      const allItems = await tx
        .select()
        .from(schema.bridgeSyncItem)
        .where(eq(schema.bridgeSyncItem.batchId, batch.id));

      return { batch, allItems };
    },
  );

  const targetIdSet = input.itemIds ? new Set(input.itemIds) : null;
  const includeWarnings = input.includeWarnings !== false;
  const candidates = loaded.allItems.filter((item) => {
    if (isBridgeItemSkipped(item)) return false;
    if (targetIdSet && !targetIdSet.has(item.id)) return false;
    if (
      item.validationStatus === "invalid" ||
      item.validationStatus === "conflict"
    ) {
      return true;
    }
    if (includeWarnings && getBridgeItemWarning(item) !== null) {
      return true;
    }
    return false;
  });

  const aiEnabled = input.useAi !== false && isAiAuditorConfigured();
  let aiInvoked = false;
  const suggestionsByItemId: Record<string, SuggestedFixOption[]> = {};
  let aiLookupsRemaining = 15;

  for (const item of candidates) {
    const opts = buildDeterministicItemSuggestions(item);
    const warning = getBridgeItemWarning(item);
    const code = item.reasonCode ?? warning?.code ?? null;
    const p =
      item.stagedPayload && typeof item.stagedPayload === "object"
        ? (item.stagedPayload as Record<string, unknown>)
        : {};

    const topConf = opts[0]?.confidence ?? 0;
    if (
      aiEnabled &&
      aiLookupsRemaining > 0 &&
      (code === "INVALID_HSN_SAC" || code === "MISSING_HSN_SAC") &&
      topConf < 0.85
    ) {
      aiLookupsRemaining--;
      aiInvoked = true;
      try {
        // Strictly redacted: product name, stock group name, unit only (zero PII)
        const hints = {
          groupHint: str(p.stockGroupName ?? p.parent) || undefined,
          unitHint: str(p.baseUnit) || undefined,
          supplyTypeHint: (p.itemType === "service" ? "services" : "goods") as
            "services" | "goods",
        };
        const scope = {
          companyId: input.companyId,
          userId: input.userId,
          period: {
            key: "this_fy" as const,
            from: "2000-01-01",
            to: "2099-12-31",
          },
        };
        const candidates = await getHsnCandidates(
          scope,
          item.sourceName,
          str(p.description),
          hints,
        );
        const hsnRes = await reRankCandidates(
          item.sourceName,
          str(p.description),
          candidates,
          { hints, allowAiFallback: true },
        );
        for (const h of hsnRes) {
          if (opts.some((o) => o.patch.hsnCode === h.code)) continue;
          opts.push({
            id: `ai_hsn_${h.code}`,
            label: `AI: HSN ${h.code} (${h.gstRate}% GST)`,
            rationale: `${h.description} — ${h.reason}`,
            confidence: h.confidence,
            source: h.source === "ai" ? "ai" : "deterministic",
            safeToAutoApply: h.confidence >= 0.85,
            patch: { hsnCode: h.code },
          });
        }
        opts.sort((a, b) => b.confidence - a.confidence);
      } catch {
        // Deterministic suggestions still stand when AI times out or is unavailable
      }
    }

    suggestionsByItemId[item.id] = opts;
  }

  await withTenantTx(sql, input.companyId, input.userId, async (tx) => {
    const now = new Date();
    for (const [itemId, options] of Object.entries(suggestionsByItemId)) {
      await tx
        .update(schema.bridgeSyncItem)
        .set({
          suggestedFix: {
            options,
            generatedAt: now.toISOString(),
          },
          updatedAt: now,
        })
        .where(
          and(
            eq(schema.bridgeSyncItem.id, itemId),
            eq(schema.bridgeSyncItem.companyId, input.companyId),
          ),
        );
    }
  });

  const autoFixableCount = Object.values(suggestionsByItemId).filter((opts) =>
    opts.some((o) => o.safeToAutoApply && o.confidence >= 0.85),
  ).length;

  return {
    batchId: input.batchId,
    evaluatedCount: candidates.length,
    autoFixableCount,
    aiUsed: aiInvoked,
    suggestionsByItemId,
  };
}

/**
 * Bulk-applies selected or high-confidence suggested fixes to staged items in a batch.
 * Every patch runs inside Postgres TX and MUST pass Tier 1 deterministic validation
 * (AI can never bypass accounting/GST math invariants).
 */
export async function applyAiFixesToBatch(input: {
  companyId: string;
  userId: string;
  role: string;
  batchId: string;
  itemIds?: string[];
  minConfidence?: number;
  includeWarnings?: boolean;
  explicitSelections?: Array<{ itemId: string; patch: QuickFixPatch }>;
  sql?: DbSql;
}): Promise<{
  ok: true;
  batchId: string;
  appliedCount: number;
  skippedLowConfidence: number;
  rejectedByValidatorCount: number;
  remainingNeedsFix: number;
  batchStatus: "needs_fixes" | "ready_for_approval";
  validItems: number;
  quarantinedItems: number;
  conflictItems: number;
  warningItems: number;
}> {
  assertAuthorized(input.role, "voucher:post");
  const sql = input.sql ?? createSql();
  const minConf = input.minConfidence ?? 0.85;

  return withTenantTx(sql, input.companyId, input.userId, async (tx) => {
    await tx.execute(
      drizzleSql`SELECT pg_advisory_xact_lock(hashtext(${input.batchId}))`,
    );

    const [batch] = await tx
      .select()
      .from(schema.bridgeSyncBatch)
      .where(
        and(
          eq(schema.bridgeSyncBatch.id, input.batchId),
          eq(schema.bridgeSyncBatch.companyId, input.companyId),
        ),
      )
      .for("update");
    if (!batch) throw new Error("Bridge sync batch not found.");
    if (batch.status === "committed" || batch.status === "undone") {
      throw new Error("Batch is no longer editable.");
    }

    const allItems = await tx
      .select()
      .from(schema.bridgeSyncItem)
      .where(eq(schema.bridgeSyncItem.batchId, batch.id));

    const itemById = new Map(allItems.map((i) => [i.id, i]));
    const ctx = await buildBatchValidationContextInTx(
      tx,
      input.companyId,
      allItems,
    );

    const plan: Array<{
      item: typeof schema.bridgeSyncItem.$inferSelect;
      patch: QuickFixPatch;
    }> = [];
    let skippedLowConfidence = 0;

    if (input.explicitSelections && input.explicitSelections.length > 0) {
      for (const sel of input.explicitSelections) {
        const item = itemById.get(sel.itemId);
        if (!item || isBridgeItemSkipped(item)) continue;
        plan.push({ item, patch: sel.patch });
      }
    } else {
      const targetIdSet = input.itemIds ? new Set(input.itemIds) : null;
      const includeWarnings = input.includeWarnings !== false;
      for (const item of allItems) {
        if (isBridgeItemSkipped(item)) continue;
        if (targetIdSet && !targetIdSet.has(item.id)) continue;
        const isFlagged =
          item.validationStatus === "invalid" ||
          item.validationStatus === "conflict";
        const isWarn = includeWarnings && getBridgeItemWarning(item) !== null;
        if (!isFlagged && !isWarn) continue;

        const suggestions = getMergedItemFixSuggestions(item);
        const best = suggestions.find(
          (s) => s.safeToAutoApply && s.confidence >= minConf,
        );
        if (!best) {
          skippedLowConfidence++;
          continue;
        }
        plan.push({ item, patch: best.patch });
      }
    }

    let appliedCount = 0;
    let rejectedByValidatorCount = 0;

    for (const entry of plan) {
      const spName = `sp_fix_${appliedCount + rejectedByValidatorCount}`;
      await tx.execute(drizzleSql.raw(`SAVEPOINT ${spName}`));
      try {
        const res = await applyQuickFixPatchInTx(tx, {
          companyId: input.companyId,
          userId: input.userId,
          item: entry.item,
          batch,
          patch: entry.patch,
          ctx,
          allBatchItems: allItems,
        });
        if (res.validationStatus !== "valid") {
          await tx.execute(drizzleSql.raw(`ROLLBACK TO SAVEPOINT ${spName}`));
          rejectedByValidatorCount++;
        } else {
          await tx.execute(drizzleSql.raw(`RELEASE SAVEPOINT ${spName}`));
          appliedCount++;
        }
      } catch {
        await tx.execute(drizzleSql.raw(`ROLLBACK TO SAVEPOINT ${spName}`));
        rejectedByValidatorCount++;
      }
    }

    const now = new Date();
    const readiness = await recomputeAndUpdateBatchInTx(tx, batch, now);

    await recordAuditLogInTx(tx, {
      companyId: input.companyId,
      userId: input.userId,
      action: "bridge_ai_fixes_applied",
      entityType: "bridge_sync_batch",
      entityId: batch.id,
      changes: {
        appliedCount,
        skippedLowConfidence,
        rejectedByValidatorCount,
        batchStatus: readiness.nextBatchStatus,
      },
      createdAt: now,
    });

    return {
      ok: true,
      batchId: batch.id,
      appliedCount,
      skippedLowConfidence,
      rejectedByValidatorCount,
      remainingNeedsFix: readiness.quarantinedItems + readiness.conflictItems,
      batchStatus: readiness.nextBatchStatus,
      validItems: readiness.validItems,
      quarantinedItems: readiness.quarantinedItems,
      conflictItems: readiness.conflictItems,
      warningItems: readiness.warningItems,
    };
  });
}
