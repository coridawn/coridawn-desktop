import Decimal from "decimal.js";
import { getDocTypeCapabilities } from "./registry";
import type {
  AccountNature,
  DocVoucherType,
  EffectExplanationInputLine,
  GeneratedVoucherEffectCard,
  GeneratedVoucherEffectEntry,
  GeneratedVoucherEffectSummary,
} from "./types";

/**
 * Normal-balance accounting rule:
 * - Assets & Expenses increase on Debit and decrease on Credit.
 * - Liabilities, Equity & Income increase on Credit and decrease on Debit.
 */
export function accountingDirectionEffect(
  nature: AccountNature,
  direction: "Dr" | "Cr",
): "increases" | "decreases" {
  if (nature === "asset" || nature === "expense") {
    return direction === "Dr" ? "increases" : "decreases";
  }
  return direction === "Cr" ? "increases" : "decreases";
}

function natureLabel(nature: AccountNature): string {
  switch (nature) {
    case "asset":
      return "Asset";
    case "liability":
      return "Liability";
    case "equity":
      return "Equity";
    case "income":
      return "Income";
    case "expense":
      return "Expense / Purchase Cost";
  }
}

/**
 * Generates plain, accurate accounting effect explanations directly from the
 * voucher type's capability record and actual Dr/Cr posting legs.
 * Guarantees purchase never mentions "income" and sales return never says "Income increases".
 */
export function generateVoucherEffectExplanation(input: {
  voucherType: DocVoucherType;
  lines: readonly EffectExplanationInputLine[];
  hasStockItems?: boolean;
  isRcm?: boolean;
  isCommercialOnlyNote?: boolean;
  partyName?: string | null;
}): GeneratedVoucherEffectSummary {
  const caps = getDocTypeCapabilities(input.voucherType);
  const accountingStandardRef =
    caps.effectExplanationTemplateIds.accountingStandardRef;

  const lineEntries: GeneratedVoucherEffectEntry[] = [];
  for (const raw of input.lines) {
    const dr = new Decimal(raw.debit || "0");
    const cr = new Decimal(raw.credit || "0");
    if (dr.isZero() && cr.isZero()) continue;
    const direction: "Dr" | "Cr" = dr.gt(0) ? "Dr" : "Cr";
    const amt = (direction === "Dr" ? dr : cr).toDecimalPlaces(
      2,
      Decimal.ROUND_HALF_UP,
    );
    const effect = accountingDirectionEffect(raw.nature, direction);
    const sentence = `${raw.accountName} (${natureLabel(raw.nature)}) ${effect} by Rs ${amt.toFixed(2)} (${direction}).`;
    lineEntries.push({
      accountName: raw.accountName,
      nature: raw.nature,
      direction,
      effect,
      amount: amt.toFixed(2),
      sentence,
    });
  }

  const cards: GeneratedVoucherEffectCard[] = [];
  const partyLine = lineEntries.find((_, idx) => input.lines[idx]?.isParty);
  if (partyLine) {
    cards.push({
      role: "party",
      templateId: caps.effectExplanationTemplateIds.partyCard,
      title: partyLine.accountName,
      subtitle: `${natureLabel(partyLine.nature)} · ${partyLine.direction}`,
      direction: partyLine.direction,
      effect: partyLine.effect,
      amount: partyLine.amount,
      explanation: partyLine.sentence,
    });
  }

  let taxTotal = new Decimal(0);
  let taxDirection: "Dr" | "Cr" | null = null;
  let taxNature: AccountNature = "liability";
  const counterEntries: GeneratedVoucherEffectEntry[] = [];

  lineEntries.forEach((entry, idx) => {
    const src = input.lines[idx];
    if (src?.isParty) return;
    if (src?.isTax) {
      taxTotal = taxTotal.plus(entry.amount);
      taxDirection = taxDirection ?? entry.direction;
      taxNature = entry.nature;
      return;
    }
    counterEntries.push(entry);
  });

  if (counterEntries.length > 0) {
    const primaryCounter = counterEntries[0]!;
    const sumCounter = counterEntries.reduce(
      (acc, c) => acc.plus(c.amount),
      new Decimal(0),
    );
    cards.push({
      role: "counter",
      templateId: caps.effectExplanationTemplateIds.counterCard,
      title:
        counterEntries.length === 1
          ? primaryCounter.accountName
          : `${primaryCounter.accountName} (+${counterEntries.length - 1} more)`,
      subtitle: `${natureLabel(primaryCounter.nature)} · ${primaryCounter.direction}`,
      direction: primaryCounter.direction,
      effect: primaryCounter.effect,
      amount: sumCounter.toFixed(2),
      explanation: counterEntries.map((c) => c.sentence).join(" "),
    });
  }

  if (taxTotal.gt(0) && taxDirection && !input.isCommercialOnlyNote) {
    const taxEffect = accountingDirectionEffect(taxNature, taxDirection);
    const rcmNote = input.isRcm
      ? " (RCM tax payable booked; Input ITC deferred until cash tax payment per CGST Sec. 16(2))."
      : "";
    cards.push({
      role: "tax",
      templateId: caps.effectExplanationTemplateIds.taxCard,
      title: input.isRcm ? "RCM Tax / Deferred ITC" : "GST Duties & Taxes",
      subtitle: `${natureLabel(taxNature)} · ${taxDirection}`,
      direction: taxDirection,
      effect: taxEffect,
      amount: taxTotal.toFixed(2),
      explanation: `Statutory GST ledgers ${taxEffect === "increases" ? "increase" : "decrease"} by Rs ${taxTotal.toFixed(2)} (${taxDirection})${rcmNote}.`,
    });
  } else if (input.isCommercialOnlyNote) {
    cards.push({
      role: "tax",
      templateId: null,
      title: "GST Tax Unchanged (Commercial Note)",
      subtitle: "Sec. 34(2) Deadline Passed",
      direction: "none",
      effect: "neutral",
      amount: "0.00",
      explanation:
        "Posted as a commercial note only because the statutory Sec. 34(2) credit note deadline has passed; GST output liability is not adjusted.",
    });
  }

  if (input.hasStockItems && caps.stockDirection !== "none") {
    const stockVerb =
      caps.stockDirection === "in"
        ? "increases on inward receipt/return"
        : caps.stockDirection === "out"
          ? "decreases on outward issue/dispatch"
          : "moves between godowns";
    cards.push({
      role: "stock",
      templateId: "inventory.stock_movement",
      title: "Stock-in-Hand Valuation",
      subtitle: `Stock direction: ${caps.stockDirection}`,
      direction:
        caps.stockDirection === "in"
          ? "Dr"
          : caps.stockDirection === "out"
            ? "Cr"
            : "none",
      effect:
        caps.stockDirection === "in"
          ? "increases"
          : caps.stockDirection === "out"
            ? "decreases"
            : "neutral",
      amount: "0.00",
      explanation: `Physical stock quantity ${stockVerb}.`,
    });
  }

  if (input.voucherType === "memorandum") {
    return {
      voucherType: input.voucherType,
      displayTitle: caps.displayTitle,
      accountingStandardRef,
      headline:
        "Memorandum record only — does not alter ledger or Trial Balance totals.",
      cards: [
        {
          role: "other",
          templateId: "memorandum.non_posting",
          title: "Non-Posting Memorandum",
          subtitle: "Zero GL & Stock Impact",
          direction: "none",
          effect: "neutral",
          amount: "0.00",
          explanation:
            "Memorandum entries stay out of account balances and financial statements.",
        },
      ],
      lines: [],
    };
  }

  const headlineParts = cards.map((c) => c.explanation);
  return {
    voucherType: input.voucherType,
    displayTitle: caps.displayTitle,
    accountingStandardRef,
    headline:
      headlineParts.length > 0
        ? headlineParts.join(" ")
        : `${caps.displayTitle}: balanced double-entry posting.`,
    cards,
    lines: lineEntries,
  };
}
