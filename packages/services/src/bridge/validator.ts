import Decimal from "decimal.js";
import { validateGstin, GST_POS_STATE_MAP } from "@indisoftpro/tax";
import {
  evaluateStockItemIntegrity,
  evaluateVoucherIntegrity,
} from "./integrity-guard";

export const BRIDGE_VALIDATION_RULES = [
  "MISSING_NAME",
  "MISSING_PARENT_GROUP",
  "PARTY_GROUP_MISMATCH",
  "INVALID_GSTIN",
  "GSTIN_STATE_MISMATCH",
  "INVALID_HSN_SAC",
  "NEGATIVE_OPENING_STOCK",
  "UNBALANCED_VOUCHER",
  "EMPTY_VOUCHER_LINES",
  "DATE_OUTSIDE_BOOKS_OR_FY",
  "MISSING_VOUCHER_LEDGER",
  "MISSING_VOUCHER_STOCK_ITEM",
  "MISSING_PLACE_OF_SUPPLY",
  "UNRESOLVED_CONFLICT",
  "UNIT_CONCAT_SUSPECT",
  "ALT_UNIT_RATIO_MISMATCH",
  "VALUATION_MISMATCH",
  "SIGN_CONVERSION_ANOMALY",
  "ITEM_TYPE_CONFLICT",
  "MISSING_REQUIRED_TAX_META",
  "VOUCHER_INVENTORY_LEDGER_MISMATCH",
] as const;

export type BridgeValidationRuleCode = (typeof BRIDGE_VALIDATION_RULES)[number];

export interface ValidationContext {
  knownGroupNames: ReadonlySet<string>;
  debtorGroupNames: ReadonlySet<string>;
  creditorGroupNames: ReadonlySet<string>;
  knownLedgerNames: ReadonlySet<string>;
  knownStockItemNames: ReadonlySet<string>;
  booksBeginDate?: string | null;
  fyStart?: string | null;
  fyEnd?: string | null;
}

export interface StageableBridgeRecord {
  entityType: string;
  sourceName: string;
  operation: "create" | "update" | "cancel" | "delete" | "noop";
  conflict?: boolean;
  payload: Record<string, unknown>;
}

export interface ItemValidationOutcome {
  validationStatus: "valid" | "invalid" | "conflict" | "noop";
  reasonCode: BridgeValidationRuleCode | null;
  reasonDetail: string | null;
  amount: string;
}

function norm(s: unknown): string {
  return typeof s === "string"
    ? s.trim().replace(/\s+/g, " ").toLowerCase()
    : "";
}

function isValidHsnOrSac(raw: string): boolean {
  const clean = raw.trim().replace(/\s+/g, "");
  return /^(?:\d{4}|\d{6}|\d{8})$/.test(clean);
}

/**
 * Evaluates all 14 deterministic accounting & GST validation rules against a staged item.
 * Pure, side-effect free, zero floating-point arithmetic.
 */
export function validateBridgeStageItem(
  item: StageableBridgeRecord,
  ctx: ValidationContext,
): ItemValidationOutcome {
  if (item.operation === "noop") {
    return {
      validationStatus: "noop",
      reasonCode: null,
      reasonDetail: null,
      amount: "0.00",
    };
  }

  if (item.conflict) {
    return {
      validationStatus: "conflict",
      reasonCode: "UNRESOLVED_CONFLICT",
      reasonDetail: "Modified in both Tally and Coridawn since last sync.",
      amount: "0.00",
    };
  }

  const p = item.payload;
  const trimmedName = item.sourceName.trim();

  // Rule 1: MISSING_NAME
  if (!trimmedName || trimmedName.length > 200) {
    return {
      validationStatus: "invalid",
      reasonCode: "MISSING_NAME",
      reasonDetail: "Record name is empty or exceeds 200 characters.",
      amount: "0.00",
    };
  }

  // Ledger rules (2, 3, 4, 5)
  if (item.entityType === "account") {
    const parent = norm(p.parent);
    const cleanPrimary = parent
      .replace(/^&#4;\s*/i, "")
      .replace(String.fromCharCode(4), "")
      .trim();
    const isPnlPrimary =
      norm(trimmedName) === "profit & loss a/c" &&
      (cleanPrimary === "" || cleanPrimary === "primary");

    if (
      !p.groupId &&
      !isPnlPrimary &&
      (!parent || !ctx.knownGroupNames.has(parent))
    ) {
      return {
        validationStatus: "invalid",
        reasonCode: "MISSING_PARENT_GROUP",
        reasonDetail: parent
          ? `Parent group "${String(p.parent)}" does not match any active account group.`
          : "Ledger has no parent account group.",
        amount: "0.00",
      };
    }

    // Rule 3: PARTY_GROUP_MISMATCH
    const partyType = norm(p.partyType);
    if (partyType === "debtor" && parent && !ctx.debtorGroupNames.has(parent)) {
      return {
        validationStatus: "invalid",
        reasonCode: "PARTY_GROUP_MISMATCH",
        reasonDetail: `Debtor ledger "${trimmedName}" is not under Sundry Debtors.`,
        amount: "0.00",
      };
    }
    if (
      partyType === "creditor" &&
      parent &&
      !ctx.creditorGroupNames.has(parent)
    ) {
      return {
        validationStatus: "invalid",
        reasonCode: "PARTY_GROUP_MISMATCH",
        reasonDetail: `Creditor ledger "${trimmedName}" is not under Sundry Creditors.`,
        amount: "0.00",
      };
    }

    // Rule 4 & 5: GSTIN checksum & state consistency
    const gstin =
      typeof p.gstin === "string" ? p.gstin.trim().toUpperCase() : "";
    if (gstin) {
      const check = validateGstin(gstin);
      if (!check.valid) {
        return {
          validationStatus: "invalid",
          reasonCode: "INVALID_GSTIN",
          reasonDetail: check.reason ?? "Invalid GSTIN format or checksum.",
          amount: "0.00",
        };
      }
      const stateCode =
        typeof p.stateCode === "string" ? p.stateCode.trim() : "";
      if (stateCode && stateCode !== "99" && check.stateCode !== stateCode) {
        return {
          validationStatus: "invalid",
          reasonCode: "GSTIN_STATE_MISMATCH",
          reasonDetail: `GSTIN state prefix ${check.stateCode} contradicts state code ${stateCode}.`,
          amount: "0.00",
        };
      }
    }

    let openingAmt = "0.00";
    if (
      p.openingBalance !== undefined &&
      p.openingBalance !== null &&
      p.openingBalance !== ""
    ) {
      try {
        const obDec = new Decimal(String(p.openingBalance).trim());
        if (!obDec.isFinite()) {
          return {
            validationStatus: "invalid",
            reasonCode: "SIGN_CONVERSION_ANOMALY",
            reasonDetail: `Invalid opening balance value "${String(p.openingBalance)}" on "${trimmedName}".`,
            amount: "0.00",
          };
        }
        openingAmt = obDec.abs().toFixed(2);
      } catch {
        return {
          validationStatus: "invalid",
          reasonCode: "SIGN_CONVERSION_ANOMALY",
          reasonDetail: `Unparseable opening balance "${String(p.openingBalance)}" on "${trimmedName}".`,
          amount: "0.00",
        };
      }
    }
    return {
      validationStatus: "valid",
      reasonCode: null,
      reasonDetail: null,
      amount: openingAmt,
    };
  }

  // Stock item rules (6, 7, plus Tier 1 unit/valuation/tax integrity checks)
  if (item.entityType === "stock_item") {
    const rawHsn = p.hsnSac ?? p.hsnCode;
    const hsn = typeof rawHsn === "string" ? rawHsn.trim() : "";
    if (hsn && !isValidHsnOrSac(hsn)) {
      return {
        validationStatus: "invalid",
        reasonCode: "INVALID_HSN_SAC",
        reasonDetail: `HSN/SAC "${hsn}" must be 4, 6, or 8 digits.`,
        amount: "0.00",
      };
    }
    const integrityVerdict = evaluateStockItemIntegrity(trimmedName, p);
    if (integrityVerdict && integrityVerdict.severity === "critical") {
      return {
        validationStatus: "invalid",
        reasonCode: integrityVerdict.code,
        reasonDetail: integrityVerdict.detail,
        amount: "0.00",
      };
    }
    try {
      const qty = new Decimal(String(p.openingQuantity ?? p.openingQty ?? "0"));
      const rate = new Decimal(String(p.openingRate ?? "0"));
      const val = new Decimal(String(p.openingValue ?? "0"));
      // ICAI AS 2: opening inventory qty and rate cannot be negative.
      // TallyPrime exports Asset (Stock-in-Hand) Debit opening balances with
      // qty > 0 and negative OPENINGVALUE (< 0), so normalize Debit-negative
      // values cleanly to positive while still rejecting qty < 0 or Credit-side
      // non-zero opening values when qty <= 0.
      const isNegativeStock =
        qty.isNegative() || rate.isNegative() || (qty.lte(0) && !val.isZero());
      if (isNegativeStock) {
        return {
          validationStatus: "invalid",
          reasonCode: "NEGATIVE_OPENING_STOCK",
          reasonDetail: `Negative opening stock value on item "${trimmedName}" is prohibited (ICAI AS 2).`,
          amount: "0.00",
        };
      }
      const normalizedVal = val.abs();
      return {
        validationStatus: "valid",
        reasonCode: null,
        reasonDetail: null,
        amount: normalizedVal.toFixed(2),
      };
    } catch {
      return {
        validationStatus: "invalid",
        reasonCode: "NEGATIVE_OPENING_STOCK",
        reasonDetail: "Invalid numeric opening stock fields.",
        amount: "0.00",
      };
    }
  }

  // Voucher rules (8, 9, 10, 11, 12, 13)
  if (item.entityType === "voucher") {
    if (item.operation === "cancel" || p.isCancelled === true) {
      return {
        validationStatus: "valid",
        reasonCode: null,
        reasonDetail: null,
        amount: "0.00",
      };
    }

    const vDate = typeof p.date === "string" ? p.date.trim() : "";
    if (!/^\d{4}-\d{2}-\d{2}$/.test(vDate)) {
      return {
        validationStatus: "invalid",
        reasonCode: "DATE_OUTSIDE_BOOKS_OR_FY",
        reasonDetail: "Voucher date is missing or invalid.",
        amount: "0.00",
      };
    }
    if (ctx.booksBeginDate && vDate < ctx.booksBeginDate) {
      return {
        validationStatus: "invalid",
        reasonCode: "DATE_OUTSIDE_BOOKS_OR_FY",
        reasonDetail: `Voucher date ${vDate} precedes Books Beginning ${ctx.booksBeginDate}.`,
        amount: "0.00",
      };
    }
    if (
      (ctx.fyStart && vDate < ctx.fyStart) ||
      (ctx.fyEnd && vDate > ctx.fyEnd)
    ) {
      return {
        validationStatus: "invalid",
        reasonCode: "DATE_OUTSIDE_BOOKS_OR_FY",
        reasonDetail: `Voucher date ${vDate} is outside active FY window.`,
        amount: "0.00",
      };
    }

    const entries = Array.isArray(p.ledgerEntries)
      ? (p.ledgerEntries as Array<Record<string, unknown>>)
      : [];
    const isMemo =
      Boolean(p.isOptional) ||
      norm(p.voucherType) === "memorandum" ||
      norm(p.voucherTypeName) === "memorandum" ||
      norm(p.typeName) === "memorandum";

    // Rule 9: EMPTY_VOUCHER_LINES
    if (entries.length === 0 && !isMemo) {
      return {
        validationStatus: "invalid",
        reasonCode: "EMPTY_VOUCHER_LINES",
        reasonDetail: "Voucher has zero ledger lines.",
        amount: "0.00",
      };
    }

    let drSum = new Decimal("0");
    let crSum = new Decimal("0");
    for (const line of entries) {
      const rawLedger = line.ledger ?? line.ledgerName;
      const ledgerName = norm(rawLedger);
      if (!ledgerName || !ctx.knownLedgerNames.has(ledgerName)) {
        return {
          validationStatus: "invalid",
          reasonCode: "MISSING_VOUCHER_LEDGER",
          reasonDetail: `Referenced ledger "${String(rawLedger ?? "")}" not found.`,
          amount: "0.00",
        };
      }
      if (line.debit !== undefined || line.credit !== undefined) {
        drSum = drSum.plus(new Decimal(String(line.debit ?? "0")).abs());
        crSum = crSum.plus(new Decimal(String(line.credit ?? "0")).abs());
      } else {
        const amt = new Decimal(String(line.amount ?? "0"));
        if (
          amt.isNegative() ||
          (amt.isPositive() && line.isDeemedPositive === true)
        ) {
          drSum = drSum.plus(amt.abs());
        } else {
          crSum = crSum.plus(amt.abs());
        }
      }
    }

    // Rule 8: UNBALANCED_VOUCHER (exact Decimal parity < 0.01)
    if (!isMemo && drSum.minus(crSum).abs().gte("0.01")) {
      return {
        validationStatus: "invalid",
        reasonCode: "UNBALANCED_VOUCHER",
        reasonDetail: `Debit ${drSum.toFixed(2)} != Credit ${crSum.toFixed(2)}.`,
        amount: Decimal.max(drSum, crSum).toFixed(2),
      };
    }

    // Rule 12: MISSING_VOUCHER_STOCK_ITEM
    const rawInv = p.stockEntries ?? p.inventoryEntries;
    const invEntries = Array.isArray(rawInv)
      ? (rawInv as Array<Record<string, unknown>>)
      : [];
    for (const inv of invEntries) {
      const rawItem = inv.item ?? inv.stockItemName;
      const itemName = norm(rawItem);
      if (!itemName || !ctx.knownStockItemNames.has(itemName)) {
        return {
          validationStatus: "invalid",
          reasonCode: "MISSING_VOUCHER_STOCK_ITEM",
          reasonDetail: `Referenced stock item "${String(rawItem ?? "")}" not found.`,
          amount: Decimal.max(drSum, crSum).toFixed(2),
        };
      }
    }

    const vchIntegrity = evaluateVoucherIntegrity(trimmedName, p);
    if (vchIntegrity && vchIntegrity.severity === "critical") {
      return {
        validationStatus: "invalid",
        reasonCode: vchIntegrity.code,
        reasonDetail: vchIntegrity.detail,
        amount: Decimal.max(drSum, crSum).toFixed(2),
      };
    }

    // Rule 13: MISSING_PLACE_OF_SUPPLY for GST-taxed sales/purchase vouchers
    const taxDetails = Array.isArray(p.taxDetails) ? p.taxDetails : [];
    const hasGstTaxes = Boolean(p.hasGstTaxLines) || taxDetails.length > 0;
    const posRaw = p.placeOfSupplyCode ?? p.placeOfSupply;
    const posCode = typeof posRaw === "string" ? posRaw.trim() : "";
    const posValid =
      GST_POS_STATE_MAP.has(posCode) ||
      Array.from(GST_POS_STATE_MAP.values()).some(
        (n) => n.toLowerCase() === posCode.toLowerCase(),
      );
    if (hasGstTaxes && (!posCode || !posValid)) {
      return {
        validationStatus: "invalid",
        reasonCode: "MISSING_PLACE_OF_SUPPLY",
        reasonDetail:
          "GST-bearing voucher requires a valid 2-digit Place of Supply state code.",
        amount: Decimal.max(drSum, crSum).toFixed(2),
      };
    }

    return {
      validationStatus: "valid",
      reasonCode: null,
      reasonDetail: null,
      amount: Decimal.max(drSum, crSum).toFixed(2),
    };
  }

  return {
    validationStatus: "valid",
    reasonCode: null,
    reasonDetail: null,
    amount: "0.00",
  };
}

/**
 * Computes net opening balance difference across ledgers using Decimal arithmetic.
 * Returns signed difference (`SUM(Dr) - SUM(Cr)`): `0.00` means Trial Balance opening is balanced.
 */
export function computeOpeningBalanceDifference(
  ledgers: Array<{
    openingBalance?: string | null;
    openingBalanceType?: "Dr" | "Cr" | null;
  }>,
): string {
  let dr = new Decimal("0");
  let cr = new Decimal("0");
  for (const l of ledgers) {
    const raw = l.openingBalance?.trim();
    if (!raw) continue;
    const d = new Decimal(raw);
    if (l.openingBalanceType === "Dr") {
      dr = dr.plus(d.abs());
    } else if (l.openingBalanceType === "Cr") {
      cr = cr.plus(d.abs());
    } else if (d.isNegative()) {
      dr = dr.plus(d.abs());
    } else {
      cr = cr.plus(d.abs());
    }
  }
  return dr.minus(cr).toFixed(2);
}
