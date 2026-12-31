import Decimal from "decimal.js";
import type { AiAnomalyItem } from "../components/entry-flow/types";

export interface VoucherAnomalyInput {
  flowId: string;
  supplyCategory: string;
  partyId?: string | null;
  partyGstin: string | null;
  grandTotal: string;
  hasUnverifiedRates: boolean;
  lines: Array<{
    description: string;
    quantity: string;
    rate: string;
    discount: string;
    hsnSac: string;
  }>;
}

/**
 * Pure deterministic pre-post anomaly evaluator shared by server actions and tests.
 * Party-dependent GSTIN checks only fire once a party has actually been selected.
 */
export function evaluateVoucherAnomalies(
  input: VoucherAnomalyInput,
): AiAnomalyItem[] {
  const warnings: AiAnomalyItem[] = [];
  const hasSelectedParty = Boolean(input.partyId && input.partyId.trim());

  if (hasSelectedParty && input.supplyCategory === "B2B" && !input.partyGstin) {
    warnings.push({
      id: "anom-b2b-no-gstin",
      severity: "warning",
      message:
        "Supply category is set to B2B Regular, but the selected party does not have a GSTIN on record.",
      field: "party",
      source: "rule",
    });
  }

  try {
    const totalDec = new Decimal(input.grandTotal || "0");
    if (
      (input.flowId === "sale" || input.flowId === "purchase") &&
      totalDec.gte(new Decimal("50000"))
    ) {
      warnings.push({
        id: "anom-eway-threshold",
        severity: "info",
        message:
          "Invoice value is ₹50,000 or more. An e-Way Bill may be required for movement of goods (check with your accountant).",
        field: "tax-totals",
        source: "rule",
      });
    }
  } catch {
    // ignore invalid decimal
  }

  if (input.hasUnverifiedRates) {
    warnings.push({
      id: "anom-unverified-rate",
      severity: "warning",
      message:
        "One or more line items use an unverified tax rate placeholder. Verify HSN/SAC rate before GSTR-1 filing.",
      field: "items",
      source: "rule",
    });
  }

  input.lines.forEach((line, idx) => {
    try {
      const qty = new Decimal(line.quantity || "0");
      const rate = new Decimal(line.rate || "0");
      const disc = new Decimal(line.discount || "0");
      const gross = qty.times(rate);
      if (gross.gt(0) && disc.dividedBy(gross).gt(new Decimal("0.40"))) {
        warnings.push({
          id: `anom-high-disc-${idx}`,
          severity: "warning",
          message: `Line ${idx + 1} (${line.description || "Item"}) has a discount over 40%. Double-check the amount.`,
          field: "items",
          source: "rule",
        });
      }
    } catch {
      // ignore invalid decimal
    }
  });

  return warnings;
}
