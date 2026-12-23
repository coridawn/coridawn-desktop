import { HUNDRED, ZERO, formatMoney, toDecimal } from "./decimal";

export type EliminationCategory =
  | "intercompany_ar_ap"
  | "intercompany_sales_purchase"
  | "intercompany_loan"
  | "unrealized_inventory_profit";

export interface EntityIdentity {
  entityId: string;
  entityName: string;
  gstin?: string | null;
  ownershipPct?: string; // default "100"
}

export interface IntercompanyBalancePair {
  pairId: string;
  category: Exclude<EliminationCategory, "unrealized_inventory_profit">;
  fromEntityId: string;
  toEntityId: string;
  /** Canonical account code in `fromEntityId` (e.g. "IC_AR" or "IC_SALES"). */
  fromAccountCode: string;
  /** Normal debit-positive balance magnitude reported by `fromEntityId` (e.g. Dr AR or Cr Sales). */
  fromAmount: string;
  /** Canonical account code in `toEntityId` (e.g. "IC_AP" or "IC_PURCHASE"). */
  toAccountCode: string;
  /** Corresponding magnitude reported by `toEntityId`. */
  toAmount: string;
}

export interface UnrealizedInventoryInput {
  itemLabel: string;
  sellerEntityId: string;
  buyerEntityId: string;
  closingInventoryValueAtTransferPrice: string;
  sellerGrossMarginPct: string;
  cogsAccountCode: string; // Dr COGS
  inventoryAccountCode: string; // Cr Closing Inventory
}

export interface EliminationJournalLineDraft {
  entityId: string;
  accountCode: string;
  side: "dr" | "cr";
  amount: string;
  narration: string;
}

export interface EliminationJournalDraft {
  pairId: string;
  category: EliminationCategory;
  status: "draft";
  voucherType: "journal";
  date: string;
  narration: string;
  lines: EliminationJournalLineDraft[];
  totalDr: string;
  totalCr: string;
  isBalanced: boolean;
}

export interface IntercompanyMismatchAlert {
  pairId: string;
  category: EliminationCategory;
  fromEntityId: string;
  toEntityId: string;
  fromAmount: string;
  toAmount: string;
  difference: string;
  message: string;
}

export interface EliminationDraftResult {
  asOfDate: string;
  drafts: EliminationJournalDraft[];
  mismatches: IntercompanyMismatchAlert[];
  totalEliminatedAmount: string;
}

/**
 * Generates balanced DRAFT inter-company elimination journals across multiple
 * GSTINs / legal entities and flags asymmetric balances for audit review.
 */
export function buildIntercompanyEliminations(
  asOfDate: string,
  pairs: IntercompanyBalancePair[],
  unrealizedInventory: UnrealizedInventoryInput[] = [],
  mismatchTolerance = "1.00",
): EliminationDraftResult {
  const tol = toDecimal(mismatchTolerance);
  const drafts: EliminationJournalDraft[] = [];
  const mismatches: IntercompanyMismatchAlert[] = [];
  let totalEliminated = ZERO;

  for (const pair of pairs) {
    const fromAmt = toDecimal(pair.fromAmount).abs();
    const toAmt = toDecimal(pair.toAmount).abs();
    const diff = fromAmt.minus(toAmt).abs();
    const matchedAmt = fromAmt.lte(toAmt) ? fromAmt : toAmt;

    if (diff.gt(tol)) {
      mismatches.push({
        pairId: pair.pairId,
        category: pair.category,
        fromEntityId: pair.fromEntityId,
        toEntityId: pair.toEntityId,
        fromAmount: formatMoney(fromAmt),
        toAmount: formatMoney(toAmt),
        difference: formatMoney(diff),
        message: `Asymmetric IC balance (${pair.category}) between ${pair.fromEntityId} and ${pair.toEntityId}: difference ${formatMoney(diff)}.`,
      });
    }

    if (matchedAmt.gt(ZERO)) {
      const amtStr = formatMoney(matchedAmt);
      // Eliminate:
      // - For AR/AP: Dr IC Payable (toEntity) / Cr IC Receivable (fromEntity)
      // - For Sales/Purchase: Dr IC Sales (fromEntity) / Cr IC Purchase (toEntity)
      // - For Loan: Dr IC Loan Payable (toEntity) / Cr IC Loan Receivable (fromEntity)
      const lines: EliminationJournalLineDraft[] =
        pair.category === "intercompany_sales_purchase"
          ? [
              {
                entityId: pair.fromEntityId,
                accountCode: pair.fromAccountCode,
                side: "dr",
                amount: amtStr,
                narration: `Eliminate IC revenue (${pair.pairId})`,
              },
              {
                entityId: pair.toEntityId,
                accountCode: pair.toAccountCode,
                side: "cr",
                amount: amtStr,
                narration: `Eliminate IC purchase (${pair.pairId})`,
              },
            ]
          : [
              {
                entityId: pair.toEntityId,
                accountCode: pair.toAccountCode,
                side: "dr",
                amount: amtStr,
                narration: `Eliminate IC payable/loan (${pair.pairId})`,
              },
              {
                entityId: pair.fromEntityId,
                accountCode: pair.fromAccountCode,
                side: "cr",
                amount: amtStr,
                narration: `Eliminate IC receivable/loan (${pair.pairId})`,
              },
            ];

      totalEliminated = totalEliminated.plus(matchedAmt);
      drafts.push({
        pairId: pair.pairId,
        category: pair.category,
        status: "draft",
        voucherType: "journal",
        date: asOfDate,
        narration: `Draft IC elimination (${pair.category}): ${pair.fromEntityId} <-> ${pair.toEntityId}`,
        lines,
        totalDr: amtStr,
        totalCr: amtStr,
        isBalanced: true,
      });
    }
  }

  unrealizedInventory.forEach((inv, idx) => {
    const closingVal = toDecimal(inv.closingInventoryValueAtTransferPrice);
    const marginPct = toDecimal(inv.sellerGrossMarginPct);
    const unrealizedProfit = closingVal.mul(marginPct).div(HUNDRED);
    if (unrealizedProfit.gt(ZERO)) {
      const amtStr = formatMoney(unrealizedProfit);
      totalEliminated = totalEliminated.plus(unrealizedProfit);
      drafts.push({
        pairId: `ur-inv-${idx + 1}`,
        category: "unrealized_inventory_profit",
        status: "draft",
        voucherType: "journal",
        date: asOfDate,
        narration: `Eliminate unrealized IC inventory profit on ${inv.itemLabel} (${inv.sellerGrossMarginPct}%)`,
        lines: [
          {
            entityId: inv.sellerEntityId,
            accountCode: inv.cogsAccountCode,
            side: "dr",
            amount: amtStr,
            narration: `Reverse unrealized profit in ${inv.itemLabel}`,
          },
          {
            entityId: inv.buyerEntityId,
            accountCode: inv.inventoryAccountCode,
            side: "cr",
            amount: amtStr,
            narration: `Reduce closing inventory carrying value for ${inv.itemLabel}`,
          },
        ],
        totalDr: amtStr,
        totalCr: amtStr,
        isBalanced: true,
      });
    }
  });

  return {
    asOfDate,
    drafts,
    mismatches,
    totalEliminatedAmount: formatMoney(totalEliminated),
  };
}
