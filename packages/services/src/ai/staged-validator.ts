import Decimal from "decimal.js";
import type { StagedWorkspaceEntityType } from "@coridawn/ai";
import { validateGstin } from "@coridawn/tax";

const MoneyDecimal = Decimal.clone({
  precision: 40,
  rounding: Decimal.ROUND_HALF_UP,
});

const VALID_GST_SLABS = new Set(["0", "5", "12", "18", "28", "40"]);

export interface StagedValidationContext {
  companyId: string;
  companyStateCode?: string | null;
  partial?: boolean;
  closedFiscalYears?: Array<{
    name?: string;
    startDate: string;
    endDate: string;
    isClosed: boolean;
  }>;
}

export interface StagedValidationResult {
  valid: boolean;
  hardErrors: string[];
  warnings: string[];
}

function parseMoneyDecimal(raw: unknown): Decimal | null {
  if (raw === null || raw === undefined || raw === "") return null;
  try {
    const str = String(raw).trim();
    if (!str) return null;
    const d = new MoneyDecimal(str);
    return d.isFinite() ? d : null;
  } catch {
    return null;
  }
}

function normalizeGstSlab(raw: unknown): string {
  const d = parseMoneyDecimal(raw);
  if (!d) return "";
  return d.toDecimalPlaces(0).toString();
}

/**
 * Deterministic server-side accounting & Indian GST invariant validator.
 * Runs before any staged proposal is presented for review and again before commit.
 */
export function validateStagedProposal(
  entityType: StagedWorkspaceEntityType,
  fields: Record<string, unknown>,
  ctx: StagedValidationContext,
): StagedValidationResult {
  const hardErrors: string[] = [];
  const warnings: string[] = [];

  // Cross-tenant isolation guard
  if (
    typeof fields.companyId === "string" &&
    fields.companyId.trim() !== "" &&
    fields.companyId.trim() !== ctx.companyId
  ) {
    hardErrors.push(
      "Cross-tenant payload rejected: companyId does not match the active workspace.",
    );
  }

  // Closed financial year & finalized/paid mutation guard
  const txDate = typeof fields.date === "string" ? fields.date.trim() : "";
  if (txDate && ctx.closedFiscalYears && ctx.closedFiscalYears.length > 0) {
    for (const fy of ctx.closedFiscalYears) {
      if (fy.isClosed && txDate >= fy.startDate && txDate <= fy.endDate) {
        hardErrors.push(
          `Date ${txDate} falls inside closed financial year ${fy.name ?? `${fy.startDate}–${fy.endDate}`}.`,
        );
      }
    }
  }
  if (fields.isFinalized === true || fields.postImmediately === true) {
    hardErrors.push(
      "AI proposals cannot silently finalize/post vouchers; keep them as Drafts.",
    );
  }
  if (fields.markAsPaid === true) {
    hardErrors.push(
      "AI proposals cannot silently mark unpaid invoices as paid.",
    );
  }

  if (entityType === "stock_item") {
    const hasName = "name" in fields;
    const name = String(fields.name ?? "").trim();
    if ((!ctx.partial || hasName) && !name) {
      hardErrors.push("Stock item name is required.");
    }

    const itemType = fields.itemType === "service" ? "service" : "stock";
    const hsnSac = String(fields.hsnSac ?? "").trim();
    if (hsnSac) {
      if (!/^\d{4,8}$/.test(hsnSac)) {
        hardErrors.push(
          "HSN/SAC code must be 4, 6, or 8 digits (numeric only).",
        );
      } else if (itemType === "stock" && hsnSac.startsWith("99")) {
        hardErrors.push(
          "Goods (stock items) cannot use a Services Accounting Code (SAC 99xxxx).",
        );
      } else if (itemType === "service" && !hsnSac.startsWith("99")) {
        hardErrors.push(
          "Services must use an SAC code starting with 99 (e.g., 998314).",
        );
      }
    } else if (!ctx.partial) {
      warnings.push(
        "HSN/SAC code is blank — confirm before issuing GST tax invoices.",
      );
    }

    if (!ctx.partial || "gstRate" in fields) {
      const slab = normalizeGstSlab(fields.gstRate ?? "18");
      if (!VALID_GST_SLABS.has(slab)) {
        hardErrors.push(
          `Invalid GST slab "${String(fields.gstRate ?? "")}". Allowed slabs: 0%, 5%, 12%, 18%, 28%, 40%.`,
        );
      }
    }

    for (const [label, key] of [
      ["Selling price", "sellingPrice"],
      ["Buying rate", "buyingPrice"],
      ["Opening quantity", "openingQuantity"],
      ["Opening rate", "openingRate"],
    ] as const) {
      const raw = fields[key];
      if (raw !== undefined && raw !== null && String(raw).trim() !== "") {
        const d = parseMoneyDecimal(raw);
        if (!d || d.isNegative()) {
          hardErrors.push(`${label} must be a non-negative decimal number.`);
        }
      }
    }

    const openQty = parseMoneyDecimal(fields.openingQuantity);
    const openRate = parseMoneyDecimal(
      fields.openingRate ?? fields.buyingPrice,
    );
    if (openQty && openQty.gt(0) && (!openRate || openRate.lte(0))) {
      warnings.push(
        "Opening stock quantity has no opening valuation rate; stock value will default to ₹0.00 until a rate is entered.",
      );
    }
  }

  if (entityType === "stock_group") {
    const name = String(fields.name ?? "").trim();
    if ((!ctx.partial || "name" in fields) && !name) {
      hardErrors.push("Stock group name is required.");
    }

    if (
      fields.defaultGstRate !== undefined &&
      String(fields.defaultGstRate).trim() !== ""
    ) {
      const slab = normalizeGstSlab(fields.defaultGstRate);
      if (!VALID_GST_SLABS.has(slab)) {
        hardErrors.push("Default GST rate must be 0, 5, 12, 18, 28, or 40.");
      }
    }
    const hsn = String(fields.defaultHsnSac ?? "").trim();
    if (hsn && !/^\d{4,8}$/.test(hsn)) {
      hardErrors.push("Default HSN/SAC must be 4 to 8 digits.");
    }
  }

  if (entityType === "party") {
    const name = String(fields.name ?? "").trim();
    if ((!ctx.partial || "name" in fields) && !name) {
      hardErrors.push("Party name is required.");
    }

    const gstin = String(fields.gstin ?? "")
      .trim()
      .toUpperCase();
    const stateCode = String(fields.stateCode ?? "").trim();
    if (gstin) {
      const res = validateGstin(gstin);
      if (!res.valid) {
        hardErrors.push(res.reason ?? "Invalid 15-character GSTIN checksum.");
      } else if (stateCode && res.stateCode && stateCode !== res.stateCode) {
        hardErrors.push(
          `Party state code (${stateCode}) conflicts with GSTIN state prefix (${res.stateCode}).`,
        );
      }
    }
  }

  if (entityType === "draft_invoice") {
    const partyName = String(fields.partyName ?? "").trim();
    const itemName = String(fields.itemName ?? "").trim();
    if (!ctx.partial && !partyName) {
      warnings.push(
        "Customer/supplier name is blank — Draft saved without party attribution.",
      );
    }
    if ((!ctx.partial || "itemName" in fields) && !itemName) {
      hardErrors.push("At least one item or service is required.");
    }

    if (!ctx.partial || "quantity" in fields) {
      const qty = parseMoneyDecimal(fields.quantity ?? "1");
      if (!qty || qty.lte(0)) {
        hardErrors.push("Draft invoice quantity must be greater than zero.");
      }
    }
    if (!ctx.partial || "rate" in fields) {
      const rate = parseMoneyDecimal(fields.rate ?? "0");
      if (!rate || rate.isNegative()) {
        hardErrors.push("Draft invoice rate must be zero or positive.");
      }
    }

    if (!ctx.partial || "gstRate" in fields) {
      const slab = normalizeGstSlab(fields.gstRate ?? "18");
      if (!VALID_GST_SLABS.has(slab)) {
        hardErrors.push("Invalid GST slab on draft voucher.");
      }
    }

    // Optional double-entry lines balance check
    if (Array.isArray(fields.lines) && fields.lines.length > 0) {
      let totalDebit = new MoneyDecimal(0);
      let totalCredit = new MoneyDecimal(0);
      for (const row of fields.lines as Array<Record<string, unknown>>) {
        const dr = parseMoneyDecimal(row.debit ?? "0") ?? new MoneyDecimal(0);
        const cr = parseMoneyDecimal(row.credit ?? "0") ?? new MoneyDecimal(0);
        if (dr.isNegative() || cr.isNegative()) {
          hardErrors.push("Voucher line debit/credit cannot be negative.");
        }
        totalDebit = totalDebit.plus(dr);
        totalCredit = totalCredit.plus(cr);
      }
      if (
        !totalDebit.toDecimalPlaces(2).equals(totalCredit.toDecimalPlaces(2))
      ) {
        hardErrors.push(
          `Double-entry imbalance: Debit ₹${totalDebit.toFixed(2)} does not equal Credit ₹${totalCredit.toFixed(2)}.`,
        );
      }
    }

    // Optional CGST+SGST vs IGST Place of Supply check
    const posState = String(fields.placeOfSupplyStateCode ?? "").trim();
    const bizState = String(ctx.companyStateCode ?? "").trim();
    if (posState && bizState) {
      const cgst =
        parseMoneyDecimal(fields.cgstAmount ?? "0") ?? new MoneyDecimal(0);
      const sgst =
        parseMoneyDecimal(fields.sgstAmount ?? "0") ?? new MoneyDecimal(0);
      const igst =
        parseMoneyDecimal(fields.igstAmount ?? "0") ?? new MoneyDecimal(0);
      const isIntra = posState === bizState;

      if (isIntra && igst.gt(0)) {
        hardErrors.push(
          `Intra-state supply (state ${bizState}) must use CGST + SGST, not IGST.`,
        );
      }
      if (!isIntra && (cgst.gt(0) || sgst.gt(0))) {
        hardErrors.push(
          `Inter-state supply (${bizState} → ${posState}) must use IGST, not CGST/SGST.`,
        );
      }
    }
  }

  if (entityType === "ledger_allocation") {
    const voucherLineId = String(fields.voucherLineId ?? "").trim();
    const profitCentreId = String(fields.profitCentreId ?? "").trim();
    const allocations = Array.isArray(fields.allocations)
      ? (fields.allocations as Array<Record<string, unknown>>)
      : [];

    if ((!ctx.partial || "voucherLineId" in fields) && !voucherLineId) {
      hardErrors.push("Voucher line ID is required for ledger allocation.");
    }
    if (!ctx.partial && !profitCentreId && allocations.length === 0) {
      hardErrors.push(
        "Specify a Profit Centre or at least one Cost Centre allocation split.",
      );
    }

    if (allocations.length > 0) {
      let pctSum = new MoneyDecimal(0);
      let hasPct = false;
      let amtSum = new MoneyDecimal(0);
      let hasAmt = false;

      for (const row of allocations) {
        if (
          row.percent !== undefined &&
          row.percent !== null &&
          String(row.percent).trim() !== ""
        ) {
          const p = parseMoneyDecimal(row.percent);
          if (!p || p.lte(0)) {
            hardErrors.push("Allocation percentage must be positive.");
          } else {
            hasPct = true;
            pctSum = pctSum.plus(p);
          }
        }
        if (
          row.amount !== undefined &&
          row.amount !== null &&
          String(row.amount).trim() !== ""
        ) {
          const a = parseMoneyDecimal(row.amount);
          if (!a || a.lte(0)) {
            hardErrors.push("Allocation amount must be positive.");
          } else {
            hasAmt = true;
            amtSum = amtSum.plus(a);
          }
        }
      }

      if (hasPct && pctSum.minus(100).abs().gt("0.01")) {
        hardErrors.push(
          `Cost centre allocation percentages must total 100% (currently ${pctSum.toFixed(2)}%).`,
        );
      }

      const lineAmount = parseMoneyDecimal(fields.lineAmount);
      if (
        hasAmt &&
        lineAmount &&
        !amtSum.toDecimalPlaces(2).equals(lineAmount.toDecimalPlaces(2))
      ) {
        hardErrors.push(
          `Allocated amount ₹${amtSum.toFixed(2)} must equal line amount ₹${lineAmount.toFixed(2)}.`,
        );
      }
    }
  }

  return {
    valid: hardErrors.length === 0,
    hardErrors,
    warnings,
  };
}
