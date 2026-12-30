import { z } from "zod";
import {
  formatMoney,
  MoneyDecimal,
  roundMoney,
  toDecimal,
} from "../decimal-money";
import {
  parseVoucherPrompt,
  type ParserMasterContext,
} from "../voucher-parser";
import { validateGstinBasic } from "./barcode-qr-resolver";

/**
 * P7-02 — Paper-to-Books Pipeline (plus P4-01 balanced draft engine upgrade)
 *
 * Structured extraction contract for rough handwritten slips & printed bills:
 *   (a) Missing Party / Item / Unit master draft proposals
 *   (b) Decimal.js-validated balanced voucher drafts (precision 40, ROUND_HALF_UP, zero float math)
 *   (c) Dual-mode explanations (`founderPlainEnglishSummary` + `caAccountingBreakdown`)
 *
 * Strictly staged for human approval (`requiresApproval: true`, `autoPostAllowed: false`).
 * Never fabricates GST rates — preserves extracted/configured rates or marks `UNRESOLVED`.
 */

const decimalStringSchema = z
  .string()
  .trim()
  .refine((v) => /^-?(?:\d+\.?\d*|\.\d+)$/.test(v.replaceAll(",", "")), {
    message: "Expected a valid decimal string",
  });

export const paperLineExtractionSchema = z.object({
  description: z.string().min(1),
  quantity: decimalStringSchema.default("1"),
  unit: z.string().min(1).default("Nos"),
  unitPrice: decimalStringSchema,
  discountAmount: decimalStringSchema.default("0.00"),
  hsnSac: z.string().trim().optional().nullable(),
  gstRatePercent: decimalStringSchema.optional().nullable(),
  taxInclusive: z.boolean().default(false),
  cessRatePercent: decimalStringSchema.default("0"),
  itcCategoryHint: z
    .enum(["eligible", "blocked_17_5_review", "unknown_requires_ca_review"])
    .default("unknown_requires_ca_review"),
});

export type PaperLineExtraction = z.input<typeof paperLineExtractionSchema>;

export const paperDocumentInputSchema = z.object({
  sourceType: z.enum([
    "handwritten_slip",
    "printed_bill",
    "pdf_invoice",
    "prompt_draft",
  ]),
  flowId: z
    .enum(["purchase", "sale", "money-out", "money-in"])
    .default("purchase"),
  documentNumber: z.string().trim().optional().nullable(),
  documentDate: z.string().trim().optional().nullable(),
  partyName: z.string().trim().optional().nullable(),
  partyGstin: z.string().trim().optional().nullable(),
  companyStateCode: z
    .string()
    .trim()
    .regex(/^\d{2}$/)
    .optional()
    .nullable(),
  placeOfSupplyStateCode: z
    .string()
    .trim()
    .regex(/^\d{2}$/)
    .optional()
    .nullable(),
  roundOffToRupee: z.boolean().default(false),
  currency: z.string().trim().default("INR"),
  ocrConfidence: decimalStringSchema.optional().nullable(),
  tableConfidence: decimalStringSchema.optional().nullable(),
  lines: z.array(paperLineExtractionSchema).min(1),
  narration: z.string().trim().optional().nullable(),
});

export type PaperDocumentInput = z.input<typeof paperDocumentInputSchema>;

export interface PaperMasterContext {
  knownParties?: Array<{ id: string; name: string; gstin?: string | null }>;
  knownItems?: Array<{
    id: string;
    name: string;
    unit?: string | null;
    hsnSac?: string | null;
  }>;
  knownUnits?: Array<{ code: string; name?: string | null }>;
}

export interface MasterDraftProposal {
  kind: "party" | "item" | "unit";
  proposedName: string;
  details: Record<string, string | null>;
  status: "draft";
  requiresApproval: true;
  reason: string;
}

export interface VoucherJournalLine {
  side: "Dr" | "Cr";
  accountLabel: string;
  amount: string;
  hsnSac: string | null;
  taxComponent:
    "base" | "cgst" | "sgst" | "igst" | "cess" | "round_off" | "party" | null;
}

export interface PaperLineTaxBreakdown {
  description: string;
  hsnSac: string | null;
  quantity: string;
  unit: string;
  unitPrice: string;
  discountAmount: string;
  taxableValue: string;
  gstRatePercent: string | null;
  cgstAmount: string;
  sgstAmount: string;
  igstAmount: string;
  cessAmount: string;
  lineTotal: string;
  itcEligibility:
    "eligible" | "blocked_17_5_review" | "unknown_requires_ca_review";
  unresolvedRateWarning: boolean;
}

export type SupplyType = "INTRA_STATE" | "INTER_STATE" | "UNKNOWN";

export interface CaAccountingBreakdown {
  voucherType: string;
  supplyType: SupplyType;
  placeOfSupplyStateCode: string | null;
  partyGstin: string | null;
  partyGstinValid: boolean | null;
  taxableSubtotal: string;
  totalCgst: string;
  totalSgst: string;
  totalIgst: string;
  totalCess: string;
  roundOffAmount: string;
  grandTotal: string;
  balanced: boolean;
  totalDebit: string;
  totalCredit: string;
  journalLines: VoucherJournalLine[];
  lineBreakdowns: PaperLineTaxBreakdown[];
  itcSummary:
    | "eligible"
    | "blocked_17_5_review"
    | "mixed_review"
    | "unknown_requires_ca_review";
  complianceNotes: string[];
}

export interface PaperToBooksDraft {
  status: "draft";
  requiresApproval: true;
  autoPostAllowed: false;
  sourceType: PaperDocumentInput["sourceType"];
  flowId: PaperDocumentInput["flowId"];
  documentNumber: string | null;
  documentDate: string | null;
  partyName: string | null;
  partyGstin: string | null;
  missingMasterProposals: MasterDraftProposal[];
  voucherTotals: {
    taxableSubtotal: string;
    totalCgst: string;
    totalSgst: string;
    totalIgst: string;
    totalCess: string;
    roundOffAmount: string;
    grandTotal: string;
    totalDebit: string;
    totalCredit: string;
    balanced: boolean;
  };
  journalLines: VoucherJournalLine[];
  founderPlainEnglishSummary: string;
  caAccountingBreakdown: CaAccountingBreakdown;
  warnings: string[];
}

const FLOW_LABEL: Record<string, string> = {
  purchase: "Purchase Bill",
  sale: "Tax Invoice",
  "money-out": "Payment Voucher",
  "money-in": "Receipt Voucher",
};

function detectMissingMasters(
  doc: z.output<typeof paperDocumentInputSchema>,
  ctx?: PaperMasterContext,
): MasterDraftProposal[] {
  const proposals: MasterDraftProposal[] = [];
  const seenUnits = new Set<string>();
  const seenItems = new Set<string>();

  if (doc.partyName) {
    const partyNorm = doc.partyName.toLowerCase();
    const gstinNorm = doc.partyGstin?.toUpperCase() ?? null;
    const foundParty = ctx?.knownParties?.some(
      (p) =>
        p.name.toLowerCase() === partyNorm ||
        (gstinNorm !== null && (p.gstin ?? "").toUpperCase() === gstinNorm),
    );
    if (!foundParty) {
      proposals.push({
        kind: "party",
        proposedName: doc.partyName,
        details: {
          gstin: gstinNorm,
          suggestedRole:
            doc.flowId === "sale" || doc.flowId === "money-in"
              ? "customer"
              : "vendor",
        },
        status: "draft",
        requiresApproval: true,
        reason: `Party "${doc.partyName}" was not found in your existing masters.`,
      });
    }
  }

  for (const line of doc.lines) {
    const itemNorm = line.description.trim().toLowerCase();
    if (!seenItems.has(itemNorm)) {
      seenItems.add(itemNorm);
      const foundItem = ctx?.knownItems?.some(
        (i) => i.name.toLowerCase() === itemNorm,
      );
      if (!foundItem) {
        proposals.push({
          kind: "item",
          proposedName: line.description.trim(),
          details: {
            unit: line.unit,
            hsnSac: line.hsnSac ?? null,
            extractedGstRate: line.gstRatePercent ?? "UNRESOLVED",
          },
          status: "draft",
          requiresApproval: true,
          reason: `Item "${line.description.trim()}" was not found in your stock/service masters.`,
        });
      }
    }

    const unitNorm = line.unit.trim().toLowerCase();
    if (!seenUnits.has(unitNorm)) {
      seenUnits.add(unitNorm);
      const foundUnit = ctx?.knownUnits?.some(
        (u) =>
          u.code.toLowerCase() === unitNorm ||
          (u.name ?? "").toLowerCase() === unitNorm,
      );
      if (!foundUnit) {
        proposals.push({
          kind: "unit",
          proposedName: line.unit.trim(),
          details: { code: line.unit.trim().toUpperCase() },
          status: "draft",
          requiresApproval: true,
          reason: `Unit "${line.unit.trim()}" is not configured in your unit masters.`,
        });
      }
    }
  }

  return proposals;
}

/**
 * Builds a complete, Decimal.js-validated, strictly staged Paper-to-Books draft
 * with missing master proposals and dual-mode Founder + CA explanations.
 */
export function buildPaperToBooksDraft(
  rawInput: PaperDocumentInput,
  masterContext?: PaperMasterContext,
): PaperToBooksDraft {
  const doc = paperDocumentInputSchema.parse(rawInput);
  const warnings: string[] = [];
  const complianceNotes: string[] = [];

  const gstinCheck = doc.partyGstin ? validateGstinBasic(doc.partyGstin) : null;
  if (gstinCheck && (!gstinCheck.formatValid || !gstinCheck.checksumValid)) {
    warnings.push(
      `Party GSTIN ${gstinCheck.gstin} failed format/Mod-36 checksum validation.`,
    );
  }

  const resolvedPosState =
    doc.placeOfSupplyStateCode ?? gstinCheck?.stateCode ?? null;

  let supplyType: SupplyType = "UNKNOWN";
  if (doc.companyStateCode && resolvedPosState) {
    supplyType =
      doc.companyStateCode === resolvedPosState ? "INTRA_STATE" : "INTER_STATE";
  } else {
    complianceNotes.push(
      "Company state code or Place of Supply is missing; CGST/SGST vs IGST split defaults to intra-state display until confirmed.",
    );
  }

  const missingMasterProposals = detectMissingMasters(doc, masterContext);

  const lineBreakdowns: PaperLineTaxBreakdown[] = [];
  let taxableSubtotal = new MoneyDecimal("0");
  let totalCgst = new MoneyDecimal("0");
  let totalSgst = new MoneyDecimal("0");
  let totalIgst = new MoneyDecimal("0");
  let totalCess = new MoneyDecimal("0");

  const itcSet = new Set<PaperLineTaxBreakdown["itcEligibility"]>();

  for (const line of doc.lines) {
    const qty = toDecimal(line.quantity);
    const unitPrice = toDecimal(line.unitPrice);
    const discount = toDecimal(line.discountAmount);
    const grossLine = roundMoney(qty.times(unitPrice), 2);
    const netAfterDiscount = grossLine.minus(discount);
    const clampedNet = netAfterDiscount.lt("0")
      ? new MoneyDecimal("0")
      : netAfterDiscount;

    const hasRate = line.gstRatePercent != null && line.gstRatePercent !== "";
    const gstRate = hasRate ? toDecimal(line.gstRatePercent!) : null;
    const cessRate = toDecimal(line.cessRatePercent);

    if (!hasRate) {
      warnings.push(
        `GST rate for "${line.description}" is UNRESOLVED — no tax rate was fabricated. Confirm HSN/SAC rate before approval.`,
      );
    }

    let taxableValue = clampedNet;
    let totalGstLine = new MoneyDecimal("0");
    let cessAmount = new MoneyDecimal("0");

    if (gstRate && gstRate.gt("0")) {
      const combinedRateFactor = gstRate.plus(cessRate).div("100");
      if (line.taxInclusive) {
        const divisor = new MoneyDecimal("1").plus(combinedRateFactor);
        taxableValue = roundMoney(clampedNet.div(divisor), 2);
        const gstRaw = roundMoney(taxableValue.times(gstRate).div("100"), 2);
        cessAmount = roundMoney(taxableValue.times(cessRate).div("100"), 2);
        totalGstLine = gstRaw;
      } else {
        taxableValue = roundMoney(clampedNet, 2);
        totalGstLine = roundMoney(taxableValue.times(gstRate).div("100"), 2);
        cessAmount = roundMoney(taxableValue.times(cessRate).div("100"), 2);
      }
    }

    let cgstAmount = new MoneyDecimal("0");
    let sgstAmount = new MoneyDecimal("0");
    let igstAmount = new MoneyDecimal("0");

    if (supplyType === "INTER_STATE") {
      igstAmount = totalGstLine;
    } else {
      // Exact half-split ensuring cgst + sgst === totalGstLine with zero paisa loss
      cgstAmount = roundMoney(totalGstLine.div("2"), 2);
      sgstAmount = totalGstLine.minus(cgstAmount);
    }

    const lineTotal = taxableValue
      .plus(cgstAmount)
      .plus(sgstAmount)
      .plus(igstAmount)
      .plus(cessAmount);

    taxableSubtotal = taxableSubtotal.plus(taxableValue);
    totalCgst = totalCgst.plus(cgstAmount);
    totalSgst = totalSgst.plus(sgstAmount);
    totalIgst = totalIgst.plus(igstAmount);
    totalCess = totalCess.plus(cessAmount);

    const itcStatus =
      doc.flowId === "purchase"
        ? line.itcCategoryHint
        : "unknown_requires_ca_review";
    itcSet.add(itcStatus);

    lineBreakdowns.push({
      description: line.description.trim(),
      hsnSac: line.hsnSac ?? null,
      quantity: formatMoney(qty, 2),
      unit: line.unit.trim(),
      unitPrice: formatMoney(unitPrice, 2),
      discountAmount: formatMoney(discount, 2),
      taxableValue: formatMoney(taxableValue, 2),
      gstRatePercent: gstRate ? formatMoney(gstRate, 2) : null,
      cgstAmount: formatMoney(cgstAmount, 2),
      sgstAmount: formatMoney(sgstAmount, 2),
      igstAmount: formatMoney(igstAmount, 2),
      cessAmount: formatMoney(cessAmount, 2),
      lineTotal: formatMoney(lineTotal, 2),
      itcEligibility: itcStatus,
      unresolvedRateWarning: !hasRate,
    });
  }

  const rawGrandTotal = taxableSubtotal
    .plus(totalCgst)
    .plus(totalSgst)
    .plus(totalIgst)
    .plus(totalCess);

  const grandTotal = doc.roundOffToRupee
    ? roundMoney(rawGrandTotal, 0)
    : roundMoney(rawGrandTotal, 2);
  const roundOffAmount = grandTotal.minus(rawGrandTotal);

  // Build strictly balanced double-entry journal lines
  const journalLines: VoucherJournalLine[] = [];
  const partyLabel =
    doc.partyName ??
    (doc.flowId === "sale" ? "Cash / Customer" : "Cash / Supplier");

  if (doc.flowId === "sale") {
    journalLines.push({
      side: "Dr",
      accountLabel: partyLabel,
      amount: formatMoney(grandTotal, 2),
      hsnSac: null,
      taxComponent: "party",
    });
    journalLines.push({
      side: "Cr",
      accountLabel: "Sales Account",
      amount: formatMoney(taxableSubtotal, 2),
      hsnSac: doc.lines[0]?.hsnSac ?? null,
      taxComponent: "base",
    });
    if (totalCgst.gt("0")) {
      journalLines.push({
        side: "Cr",
        accountLabel: "Output CGST",
        amount: formatMoney(totalCgst, 2),
        hsnSac: null,
        taxComponent: "cgst",
      });
    }
    if (totalSgst.gt("0")) {
      journalLines.push({
        side: "Cr",
        accountLabel: "Output SGST",
        amount: formatMoney(totalSgst, 2),
        hsnSac: null,
        taxComponent: "sgst",
      });
    }
    if (totalIgst.gt("0")) {
      journalLines.push({
        side: "Cr",
        accountLabel: "Output IGST",
        amount: formatMoney(totalIgst, 2),
        hsnSac: null,
        taxComponent: "igst",
      });
    }
    if (totalCess.gt("0")) {
      journalLines.push({
        side: "Cr",
        accountLabel: "Output GST Cess",
        amount: formatMoney(totalCess, 2),
        hsnSac: null,
        taxComponent: "cess",
      });
    }
    if (!roundOffAmount.isZero()) {
      journalLines.push({
        side: roundOffAmount.gt("0") ? "Cr" : "Dr",
        accountLabel: "Round Off",
        amount: formatMoney(roundOffAmount.abs(), 2),
        hsnSac: null,
        taxComponent: "round_off",
      });
    }
  } else {
    // Purchase / Expense / Money-out draft representation
    journalLines.push({
      side: "Dr",
      accountLabel:
        doc.flowId === "purchase"
          ? "Purchase / Expense Account"
          : "Expense / Party Account",
      amount: formatMoney(taxableSubtotal, 2),
      hsnSac: doc.lines[0]?.hsnSac ?? null,
      taxComponent: "base",
    });
    if (totalCgst.gt("0")) {
      journalLines.push({
        side: "Dr",
        accountLabel: "Input CGST",
        amount: formatMoney(totalCgst, 2),
        hsnSac: null,
        taxComponent: "cgst",
      });
    }
    if (totalSgst.gt("0")) {
      journalLines.push({
        side: "Dr",
        accountLabel: "Input SGST",
        amount: formatMoney(totalSgst, 2),
        hsnSac: null,
        taxComponent: "sgst",
      });
    }
    if (totalIgst.gt("0")) {
      journalLines.push({
        side: "Dr",
        accountLabel: "Input IGST",
        amount: formatMoney(totalIgst, 2),
        hsnSac: null,
        taxComponent: "igst",
      });
    }
    if (totalCess.gt("0")) {
      journalLines.push({
        side: "Dr",
        accountLabel: "Input GST Cess",
        amount: formatMoney(totalCess, 2),
        hsnSac: null,
        taxComponent: "cess",
      });
    }
    if (!roundOffAmount.isZero()) {
      journalLines.push({
        side: roundOffAmount.gt("0") ? "Dr" : "Cr",
        accountLabel: "Round Off",
        amount: formatMoney(roundOffAmount.abs(), 2),
        hsnSac: null,
        taxComponent: "round_off",
      });
    }
    journalLines.push({
      side: "Cr",
      accountLabel: partyLabel,
      amount: formatMoney(grandTotal, 2),
      hsnSac: null,
      taxComponent: "party",
    });
  }

  const totalDebit = journalLines
    .filter((l) => l.side === "Dr")
    .reduce(
      (acc, l) => acc.plus(new MoneyDecimal(l.amount)),
      new MoneyDecimal("0"),
    );
  const totalCredit = journalLines
    .filter((l) => l.side === "Cr")
    .reduce(
      (acc, l) => acc.plus(new MoneyDecimal(l.amount)),
      new MoneyDecimal("0"),
    );
  const balanced = totalDebit.equals(totalCredit);

  const itcSummary: CaAccountingBreakdown["itcSummary"] =
    itcSet.size === 1
      ? (itcSet.values().next().value ?? "unknown_requires_ca_review")
      : "mixed_review";

  if (doc.flowId === "purchase") {
    complianceNotes.push(
      "Input Tax Credit eligibility should be confirmed against GSTR-2B and Section 17(5) blocked-credit rules before filing.",
    );
  }
  if (doc.sourceType === "handwritten_slip") {
    warnings.push(
      "Extracted from a handwritten slip — verify party, item quantities, and rates before approving.",
    );
  }
  if (missingMasterProposals.length > 0) {
    complianceNotes.push(
      `${missingMasterProposals.length} new master draft proposal(s) staged for approval before posting.`,
    );
  }

  const voucherType = FLOW_LABEL[doc.flowId] ?? "Draft Voucher";
  const totalTax = totalCgst.plus(totalSgst).plus(totalIgst).plus(totalCess);
  const partyText = doc.partyName ? ` with ${doc.partyName}` : "";
  const docNoText = doc.documentNumber ? ` (Ref #${doc.documentNumber})` : "";
  const missingText =
    missingMasterProposals.length > 0
      ? ` ${missingMasterProposals.length} new master record(s) need approval first.`
      : "";
  const founderPlainEnglishSummary = `Draft ${voucherType}${partyText}${docNoText} for ₹${formatMoney(grandTotal, 2)} (taxable ₹${formatMoney(taxableSubtotal, 2)} + GST/cess ₹${formatMoney(totalTax, 2)}). Nothing has been posted yet — review and approve to record it in your books.${missingText}`;

  const caAccountingBreakdown: CaAccountingBreakdown = {
    voucherType,
    supplyType,
    placeOfSupplyStateCode: resolvedPosState,
    partyGstin: gstinCheck?.gstin ?? null,
    partyGstinValid: gstinCheck
      ? gstinCheck.formatValid && gstinCheck.checksumValid
      : null,
    taxableSubtotal: formatMoney(taxableSubtotal, 2),
    totalCgst: formatMoney(totalCgst, 2),
    totalSgst: formatMoney(totalSgst, 2),
    totalIgst: formatMoney(totalIgst, 2),
    totalCess: formatMoney(totalCess, 2),
    roundOffAmount: formatMoney(roundOffAmount, 2),
    grandTotal: formatMoney(grandTotal, 2),
    balanced,
    totalDebit: formatMoney(totalDebit, 2),
    totalCredit: formatMoney(totalCredit, 2),
    journalLines,
    lineBreakdowns,
    itcSummary,
    complianceNotes,
  };

  return {
    status: "draft",
    requiresApproval: true,
    autoPostAllowed: false,
    sourceType: doc.sourceType,
    flowId: doc.flowId,
    documentNumber: doc.documentNumber ?? null,
    documentDate: doc.documentDate ?? null,
    partyName: doc.partyName ?? null,
    partyGstin: gstinCheck?.gstin ?? null,
    missingMasterProposals,
    voucherTotals: {
      taxableSubtotal: formatMoney(taxableSubtotal, 2),
      totalCgst: formatMoney(totalCgst, 2),
      totalSgst: formatMoney(totalSgst, 2),
      totalIgst: formatMoney(totalIgst, 2),
      totalCess: formatMoney(totalCess, 2),
      roundOffAmount: formatMoney(roundOffAmount, 2),
      grandTotal: formatMoney(grandTotal, 2),
      totalDebit: formatMoney(totalDebit, 2),
      totalCredit: formatMoney(totalCredit, 2),
      balanced,
    },
    journalLines,
    founderPlainEnglishSummary,
    caAccountingBreakdown,
    warnings,
  };
}

/**
 * P4-01 Draft Engine Upgrade:
 * Wraps the existing deterministic `parseVoucherPrompt` output into a strictly
 * staged, Decimal.js-balanced draft with dual-mode Founder + CA explanations.
 */
export function buildBalancedDraftFromVoucherPrompt(
  rawPrompt: string,
  context?: ParserMasterContext & PaperMasterContext,
): PaperToBooksDraft {
  const parsed = parseVoucherPrompt(rawPrompt, context);
  const flowId: PaperDocumentInput["flowId"] =
    parsed.flowId === "sale" ||
    parsed.flowId === "purchase" ||
    parsed.flowId === "money-in" ||
    parsed.flowId === "money-out"
      ? parsed.flowId
      : "purchase";

  const lines: PaperLineExtraction[] =
    parsed.items.length > 0
      ? parsed.items.map((item) => ({
          description: item.description,
          quantity: item.quantity,
          unit: item.unit,
          unitPrice: item.rate,
          discountAmount: item.discount,
          hsnSac: item.hsnSac ?? null,
          gstRatePercent: String(item.gstPercent),
          taxInclusive: item.taxInclusive,
        }))
      : [
          {
            description: parsed.flowNoun,
            quantity: "1",
            unit: "Nos",
            unitPrice: parsed.amount ?? "0.00",
            discountAmount: "0.00",
            gstRatePercent: "0",
            taxInclusive: false,
          },
        ];

  return buildPaperToBooksDraft(
    {
      sourceType: "prompt_draft",
      flowId,
      documentNumber: parsed.reference,
      documentDate: parsed.date,
      partyName: parsed.partyName,
      lines,
      narration: parsed.narration,
    },
    context,
  );
}
