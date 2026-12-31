import Decimal from "decimal.js";

export type CreditDebitNoteReasonCode =
  | "sales_return"
  | "purchase_return"
  | "post_sale_discount"
  | "consolidated_post_sale_discount"
  | "rate_difference"
  | "invoice_correction"
  | "deficiency_in_service"
  | "unlinked_legacy";

export interface NoteOriginalInvoiceRef {
  voucherId?: string | null;
  invoiceNumber: string;
  invoiceDate: string; // YYYY-MM-DD
  invoiceValue: string;
}

export interface Sec34DeadlineEvaluationResult {
  treatment: "gst_adjusted" | "commercial_only";
  statutoryDeadline: string | null;
  gstr9OverrideDate: string | null;
  effectiveDeadline: string | null;
  expired: boolean;
  warning: string | null;
  recipientMustReverseItc: boolean;
}

export const CONSOLIDATED_POST_SALE_DISCOUNT_FROM = "2026-11-01";

/**
 * Validates credit/debit note original-invoice linking per DEC-06:
 * Requires >= 1 linked original invoice (number, date, positive value), OR an explicit
 * unlinked reason code (`consolidated_post_sale_discount` >= 2026-11-01, or `unlinked_legacy`).
 */
export function validateCreditDebitNoteLinks(input: {
  voucherType: "credit_note" | "debit_note";
  noteDate: string;
  originalInvoices?: readonly NoteOriginalInvoiceRef[] | null;
  reasonCode?: CreditDebitNoteReasonCode | string | null;
}): {
  ok: boolean;
  error?: string;
  reasonCode: CreditDebitNoteReasonCode | null;
  recipientMustReverseItc: boolean;
} {
  const links = (input.originalInvoices ?? []).filter(
    (l) => l.invoiceNumber.trim() !== "" || l.invoiceDate.trim() !== "",
  );
  const code = (input.reasonCode?.trim() ||
    null) as CreditDebitNoteReasonCode | null;
  const unlinkedAllowed =
    code === "consolidated_post_sale_discount" || code === "unlinked_legacy";
  const recipientMustReverseItc =
    code === "consolidated_post_sale_discount" || code === "post_sale_discount";

  if (
    code === "consolidated_post_sale_discount" &&
    input.noteDate < CONSOLIDATED_POST_SALE_DISCOUNT_FROM
  ) {
    return {
      ok: false,
      error: `Reason code "consolidated_post_sale_discount" is permitted only on or after ${CONSOLIDATED_POST_SALE_DISCOUNT_FROM}.`,
      reasonCode: code,
      recipientMustReverseItc: true,
    };
  }

  for (const link of links) {
    if (!link.invoiceNumber.trim()) {
      return {
        ok: false,
        error: "Each linked original invoice must specify its invoice number.",
        reasonCode: code,
        recipientMustReverseItc: false,
      };
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(link.invoiceDate)) {
      return {
        ok: false,
        error: `Original invoice "${link.invoiceNumber}" must have a valid YYYY-MM-DD date.`,
        reasonCode: code,
        recipientMustReverseItc: false,
      };
    }
    const val = new Decimal(link.invoiceValue || "0");
    if (!val.isFinite() || val.lte(0)) {
      return {
        ok: false,
        error: `Original invoice "${link.invoiceNumber}" must have a positive value.`,
        reasonCode: code,
        recipientMustReverseItc: false,
      };
    }
  }

  if (links.length === 0 && !unlinkedAllowed) {
    return {
      ok: false,
      error:
        "Credit/debit note must link >= 1 original invoice or use reason code 'consolidated_post_sale_discount' (>= 2026-11-01) / 'unlinked_legacy'.",
      reasonCode: code,
      recipientMustReverseItc: false,
    };
  }

  return {
    ok: true,
    reasonCode: code,
    recipientMustReverseItc,
  };
}

/**
 * Pure CGST Sec. 34(2) credit-note time-limit evaluator per DEC-06:
 * Effective deadline = earlier of 30 November following the FY of original supply
 * and the tenant's GSTR-9 annual return filing date (if recorded).
 * Late credit notes fall back to `treatment = 'commercial_only'` instead of blocking.
 * Debit notes have no Sec. 34(2) deadline and always stay `'gst_adjusted'`.
 */
export function evaluateSec34CreditNoteDeadline(input: {
  voucherType: "credit_note" | "debit_note";
  noteDate: string; // YYYY-MM-DD
  originalInvoiceDates: readonly string[];
  gstr9FilingDate?: string | null;
  reasonCode?: CreditDebitNoteReasonCode | string | null;
}): Sec34DeadlineEvaluationResult {
  const recipientMustReverseItc =
    input.reasonCode === "consolidated_post_sale_discount" ||
    input.reasonCode === "post_sale_discount";

  if (input.voucherType === "debit_note") {
    return {
      treatment: "gst_adjusted",
      statutoryDeadline: null,
      gstr9OverrideDate: input.gstr9FilingDate ?? null,
      effectiveDeadline: null,
      expired: false,
      warning: null,
      recipientMustReverseItc,
    };
  }

  const sortedSupplyDates = input.originalInvoiceDates
    .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d))
    .sort();
  if (sortedSupplyDates.length === 0) {
    return {
      treatment: "gst_adjusted",
      statutoryDeadline: null,
      gstr9OverrideDate: input.gstr9FilingDate ?? null,
      effectiveDeadline: null,
      expired: false,
      warning: recipientMustReverseItc
        ? "Post-sale discount note: recipient must reverse proportionate ITC."
        : null,
      recipientMustReverseItc,
    };
  }

  const earliest = sortedSupplyDates[0]!;
  const [yStr = "2026", mStr = "04"] = earliest.split("-");
  const y = Number.parseInt(yStr, 10);
  const m = Number.parseInt(mStr, 10);
  const fyEndYear = m >= 4 ? y + 1 : y;
  const statutoryDeadline = `${fyEndYear}-11-30`;

  const gstr9 =
    input.gstr9FilingDate && /^\d{4}-\d{2}-\d{2}$/.test(input.gstr9FilingDate)
      ? input.gstr9FilingDate
      : null;
  const effectiveDeadline =
    gstr9 && gstr9 < statutoryDeadline ? gstr9 : statutoryDeadline;

  const expired = input.noteDate > effectiveDeadline;
  return {
    treatment: expired ? "commercial_only" : "gst_adjusted",
    statutoryDeadline,
    gstr9OverrideDate: gstr9,
    effectiveDeadline,
    expired,
    warning: expired
      ? `Credit note dated ${input.noteDate} exceeds Sec. 34(2) cut-off (${effectiveDeadline}). Saved as 'commercial_only' (no GST output tax reduction; excluded from GSTR-1 CDNR/CDNUR).`
      : recipientMustReverseItc
        ? "Post-sale discount credit note: recipient must reverse proportionate ITC."
        : null,
    recipientMustReverseItc,
  };
}
