import { HUNDRED, ZERO, formatMoney, toDecimal } from "./decimal";
import type { ParsedStatementLine } from "./statement-parsers";

export interface OpenInvoiceCandidate {
  id: string;
  docNumber: string;
  docType: "receivable" | "payable";
  partyAccountId: string;
  partyName: string;
  docDate: string; // YYYY-MM-DD
  openAmount: string; // decimal string
  reference?: string | null;
}

export interface TdsRateOption {
  sectionCode: string; // e.g. "194C", "194J" (configurable, not hardcoded law)
  ratePct: string; // e.g. "1", "2", "10"
  tdsReceivableAccountId: string;
}

export interface BankChargeRule {
  pattern: string;
  expenseAccountId: string;
  label: string;
}

export interface ReconMatchOptions {
  /** Configurable rounding tolerance (default "1.00"). */
  amountTolerance?: string;
  /** Configurable TDS rate options for TDS-netted receipt detection. */
  tdsRateOptions?: TdsRateOption[];
  /** Keyword rules for bank charges / auto-fees / interest. */
  chargeRules?: BankChargeRule[];
  /** Max subset size for split/batch invoice matching (default 4). */
  maxSplitInvoices?: number;
}

export type ReconMatchKind =
  | "exact"
  | "tds_netted"
  | "split_invoices"
  | "partial_settlement"
  | "bank_charge_rule"
  | "unmatched";

export interface ReconVoucherLineDraft {
  accountId: string;
  side: "dr" | "cr";
  amount: string;
  narration: string;
}

export interface ReconMatchSuggestion {
  statementRowHash: string;
  txnDate: string;
  direction: "inflow" | "outflow";
  statementAmount: string;
  kind: ReconMatchKind;
  /** Draft-First Law: recon suggestions are strictly drafts until user approval. */
  draftOnly: true;
  status: "suggested";
  confidence: string; // "0.00".."1.00"
  matchedInvoiceIds: string[];
  tdsSectionCode?: string;
  tdsAmount?: string;
  rationale: string;
  draftVoucherLines: ReconVoucherLineDraft[];
}

function findSplitSubset(
  candidates: OpenInvoiceCandidate[],
  targetAmount: ReturnType<typeof toDecimal>,
  tolerance: ReturnType<typeof toDecimal>,
  maxSize: number,
): OpenInvoiceCandidate[] | null {
  const sorted = [...candidates]
    .filter((c) => toDecimal(c.openAmount).lte(targetAmount.plus(tolerance)))
    .slice(0, 16);

  function backtrack(
    startIdx: number,
    picked: OpenInvoiceCandidate[],
    runningSum: ReturnType<typeof toDecimal>,
  ): OpenInvoiceCandidate[] | null {
    if (
      picked.length >= 2 &&
      runningSum.minus(targetAmount).abs().lte(tolerance)
    ) {
      return picked;
    }
    if (picked.length >= maxSize) {
      return null;
    }
    for (let i = startIdx; i < sorted.length; i += 1) {
      const next = sorted[i]!;
      const nextSum = runningSum.plus(toDecimal(next.openAmount));
      if (nextSum.gt(targetAmount.plus(tolerance))) {
        continue;
      }
      const found = backtrack(i + 1, [...picked, next], nextSum);
      if (found) return found;
    }
    return null;
  }

  return backtrack(0, [], ZERO);
}

/**
 * Deterministic bank reconciliation matcher supporting exact matches,
 * TDS-netted receipts, split/batch invoice settlements, partial settlements,
 * and bank-charge keyword rules. Strictly DRAFT-ONLY.
 */
export function suggestBankReconciliationMatches(
  statementLines: ParsedStatementLine[],
  openInvoices: OpenInvoiceCandidate[],
  bankLedgerAccountId: string,
  options: ReconMatchOptions = {},
): ReconMatchSuggestion[] {
  const tolerance = toDecimal(options.amountTolerance ?? "1.00");
  const tdsOptions = options.tdsRateOptions ?? [];
  const chargeRules = options.chargeRules ?? [];
  const maxSplit = options.maxSplitInvoices ?? 4;

  const consumedInvoiceIds = new Set<string>();

  return statementLines.map((line): ReconMatchSuggestion => {
    const credit = toDecimal(line.credit);
    const debit = toDecimal(line.debit);
    const isInflow = credit.gte(debit);
    const direction: "inflow" | "outflow" = isInflow ? "inflow" : "outflow";
    const amt = isInflow ? credit : debit;
    const amtStr = formatMoney(amt);
    const neededDocType = isInflow ? "receivable" : "payable";
    const descLower = line.description.toLowerCase();
    const refLower = (line.reference ?? "").toLowerCase();

    const pool = openInvoices.filter(
      (inv) => inv.docType === neededDocType && !consumedInvoiceIds.has(inv.id),
    );

    // 1. Exact match (with reference/docNumber boost)
    const exactCandidates = pool.filter((inv) =>
      toDecimal(inv.openAmount).minus(amt).abs().lte(tolerance),
    );
    if (exactCandidates.length > 0) {
      exactCandidates.sort((a, b) => {
        const aHit =
          descLower.includes(a.docNumber.toLowerCase()) ||
          refLower.includes(a.docNumber.toLowerCase()) ||
          (a.reference ? descLower.includes(a.reference.toLowerCase()) : false)
            ? 1
            : 0;
        const bHit =
          descLower.includes(b.docNumber.toLowerCase()) ||
          refLower.includes(b.docNumber.toLowerCase()) ||
          (b.reference ? descLower.includes(b.reference.toLowerCase()) : false)
            ? 1
            : 0;
        return bHit - aHit;
      });
      const chosen = exactCandidates[0]!;
      const hasRefHit =
        descLower.includes(chosen.docNumber.toLowerCase()) ||
        (chosen.reference
          ? descLower.includes(chosen.reference.toLowerCase())
          : false);
      consumedInvoiceIds.add(chosen.id);

      return {
        statementRowHash: line.rowHash,
        txnDate: line.txnDate,
        direction,
        statementAmount: amtStr,
        kind: "exact",
        draftOnly: true,
        status: "suggested",
        confidence: hasRefHit ? "0.98" : "0.88",
        matchedInvoiceIds: [chosen.id],
        rationale: `Exact ${direction} match against ${chosen.docNumber} (${chosen.partyName}).`,
        draftVoucherLines: [
          {
            accountId: bankLedgerAccountId,
            side: isInflow ? "dr" : "cr",
            amount: amtStr,
            narration: `${chosen.docNumber} settlement`,
          },
          {
            accountId: chosen.partyAccountId,
            side: isInflow ? "cr" : "dr",
            amount: amtStr,
            narration: `${chosen.docNumber} settlement`,
          },
        ],
      };
    }

    // 2. TDS-netted receipt/payment match (configurable rates only)
    if (tdsOptions.length > 0) {
      for (const inv of pool) {
        const openAmt = toDecimal(inv.openAmount);
        if (openAmt.lte(amt)) continue;
        for (const tds of tdsOptions) {
          const rate = toDecimal(tds.ratePct);
          const tdsAmt = openAmt.mul(rate).div(HUNDRED).toDecimalPlaces(2);
          const expectedNet = openAmt.minus(tdsAmt);
          if (expectedNet.minus(amt).abs().lte(tolerance)) {
            consumedInvoiceIds.add(inv.id);
            const tdsStr = formatMoney(tdsAmt);
            const openStr = formatMoney(openAmt);
            return {
              statementRowHash: line.rowHash,
              txnDate: line.txnDate,
              direction,
              statementAmount: amtStr,
              kind: "tds_netted",
              draftOnly: true,
              status: "suggested",
              confidence: "0.84",
              matchedInvoiceIds: [inv.id],
              tdsSectionCode: tds.sectionCode,
              tdsAmount: tdsStr,
              rationale: `TDS-netted match: ${inv.docNumber} (${openStr}) less ${tds.sectionCode} @ ${tds.ratePct}% (${tdsStr}) = ${formatMoney(expectedNet)}.`,
              draftVoucherLines: [
                {
                  accountId: bankLedgerAccountId,
                  side: isInflow ? "dr" : "cr",
                  amount: amtStr,
                  narration: `Net bank ${direction} for ${inv.docNumber}`,
                },
                {
                  accountId: tds.tdsReceivableAccountId,
                  side: isInflow ? "dr" : "cr",
                  amount: tdsStr,
                  narration: `TDS ${tds.sectionCode} @ ${tds.ratePct}% on ${inv.docNumber}`,
                },
                {
                  accountId: inv.partyAccountId,
                  side: isInflow ? "cr" : "dr",
                  amount: formatMoney(amt.plus(tdsAmt)),
                  narration: `Full settlement of ${inv.docNumber}`,
                },
              ],
            };
          }
        }
      }
    }

    // 3. Split / batch invoice settlement (2..N invoices summing to bank line)
    if (pool.length >= 2) {
      const subset = findSplitSubset(pool, amt, tolerance, maxSplit);
      if (subset) {
        for (const inv of subset) {
          consumedInvoiceIds.add(inv.id);
        }
        return {
          statementRowHash: line.rowHash,
          txnDate: line.txnDate,
          direction,
          statementAmount: amtStr,
          kind: "split_invoices",
          draftOnly: true,
          status: "suggested",
          confidence: "0.80",
          matchedInvoiceIds: subset.map((s) => s.id),
          rationale: `Batch settlement matching ${subset.length} invoices: ${subset.map((s) => s.docNumber).join(", ")}.`,
          draftVoucherLines: [
            {
              accountId: bankLedgerAccountId,
              side: isInflow ? "dr" : "cr",
              amount: amtStr,
              narration: `Batch settlement (${subset.map((s) => s.docNumber).join(", ")})`,
            },
            ...subset.map((inv) => ({
              accountId: inv.partyAccountId,
              side: (isInflow ? "cr" : "dr") as "dr" | "cr",
              amount: formatMoney(toDecimal(inv.openAmount)),
              narration: `Settle ${inv.docNumber}`,
            })),
          ],
        };
      }
    }

    // 4. Bank charge / fee rule match
    for (const rule of chargeRules) {
      if (descLower.includes(rule.pattern.toLowerCase())) {
        return {
          statementRowHash: line.rowHash,
          txnDate: line.txnDate,
          direction,
          statementAmount: amtStr,
          kind: "bank_charge_rule",
          draftOnly: true,
          status: "suggested",
          confidence: "0.78",
          matchedInvoiceIds: [],
          rationale: `Matched bank charge/fee rule "${rule.label}" (pattern: "${rule.pattern}").`,
          draftVoucherLines: [
            {
              accountId: rule.expenseAccountId,
              side: isInflow ? "cr" : "dr",
              amount: amtStr,
              narration: `${rule.label}: ${line.description}`,
            },
            {
              accountId: bankLedgerAccountId,
              side: isInflow ? "dr" : "cr",
              amount: amtStr,
              narration: `${rule.label}: ${line.description}`,
            },
          ],
        };
      }
    }

    // 5. Partial settlement (if narration mentions invoice/docNumber and bank amt < openAmt)
    const partialHit = pool.find(
      (inv) =>
        toDecimal(inv.openAmount).gt(amt) &&
        (descLower.includes(inv.docNumber.toLowerCase()) ||
          refLower.includes(inv.docNumber.toLowerCase()) ||
          descLower.includes(inv.partyName.toLowerCase())),
    );
    if (partialHit) {
      const remaining = toDecimal(partialHit.openAmount).minus(amt);
      return {
        statementRowHash: line.rowHash,
        txnDate: line.txnDate,
        direction,
        statementAmount: amtStr,
        kind: "partial_settlement",
        draftOnly: true,
        status: "suggested",
        confidence: "0.70",
        matchedInvoiceIds: [partialHit.id],
        rationale: `Partial settlement against ${partialHit.docNumber} (${partialHit.partyName}); remaining open balance ${formatMoney(remaining)}.`,
        draftVoucherLines: [
          {
            accountId: bankLedgerAccountId,
            side: isInflow ? "dr" : "cr",
            amount: amtStr,
            narration: `Partial settlement for ${partialHit.docNumber}`,
          },
          {
            accountId: partialHit.partyAccountId,
            side: isInflow ? "cr" : "dr",
            amount: amtStr,
            narration: `Partial settlement for ${partialHit.docNumber}`,
          },
        ],
      };
    }

    return {
      statementRowHash: line.rowHash,
      txnDate: line.txnDate,
      direction,
      statementAmount: amtStr,
      kind: "unmatched",
      draftOnly: true,
      status: "suggested",
      confidence: "0.00",
      matchedInvoiceIds: [],
      rationale: "No deterministic match found; review manually.",
      draftVoucherLines: [],
    };
  });
}
