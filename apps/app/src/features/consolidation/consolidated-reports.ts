import { HUNDRED, ZERO, formatMoney, toDecimal } from "./decimal";
import type { EliminationJournalDraft, EntityIdentity } from "./elimination";

export type AccountClassification =
  | "asset"
  | "liability"
  | "equity"
  | "revenue"
  | "cogs"
  | "operating_expense"
  | "other_income"
  | "other_expense";

export interface EntityTrialBalanceLine {
  accountCode: string;
  accountName: string;
  classification: AccountClassification;
  /** Signed debit-positive balance: Dr > 0, Cr < 0. */
  debitBalance: string;
  creditBalance: string;
}

export interface EntityTrialBalanceInput extends EntityIdentity {
  lines: EntityTrialBalanceLine[];
}

export interface ConsolidatedTrialBalanceRow {
  accountCode: string;
  accountName: string;
  classification: AccountClassification;
  entityBreakdown: Record<string, string>; // net signed Dr(+)/Cr(-) per entityId
  preEliminationNet: string;
  eliminationAdjustment: string;
  consolidatedNet: string;
  consolidatedDebit: string;
  consolidatedCredit: string;
}

export interface ConsolidatedFinancialStatements {
  asOfDate: string;
  entities: EntityIdentity[];
  trialBalance: {
    rows: ConsolidatedTrialBalanceRow[];
    totalDebit: string;
    totalCredit: string;
    isBalanced: boolean;
  };
  profitAndLoss: {
    revenue: string;
    cogs: string;
    grossProfit: string;
    operatingExpenses: string;
    operatingProfit: string;
    otherIncome: string;
    otherExpenses: string;
    netProfit: string;
  };
  balanceSheet: {
    totalAssets: string;
    totalLiabilities: string;
    equityBeforeCurrentProfit: string;
    currentPeriodNetProfit: string;
    totalEquity: string;
    totalLiabilitiesAndEquity: string;
    difference: string;
    isBalanced: boolean;
  };
}

/**
 * Aggregates Trial Balances across multiple GSTINs / legal entities,
 * applies optional ownership weighting (default 100%) and DRAFT elimination
 * journals, and derives Consolidated Trial Balance, P&L, and Balance Sheet.
 */
export function buildConsolidatedStatements(
  asOfDate: string,
  entities: EntityTrialBalanceInput[],
  eliminations: EliminationJournalDraft[] = [],
): ConsolidatedFinancialStatements {
  const rowMap = new Map<
    string,
    {
      accountCode: string;
      accountName: string;
      classification: AccountClassification;
      entityBreakdown: Record<string, ReturnType<typeof toDecimal>>;
      eliminationNet: ReturnType<typeof toDecimal>;
    }
  >();

  for (const entity of entities) {
    const ownershipFactor = toDecimal(entity.ownershipPct ?? "100").div(
      HUNDRED,
    );
    for (const line of entity.lines) {
      const dr = toDecimal(line.debitBalance);
      const cr = toDecimal(line.creditBalance);
      const net = dr.minus(cr).mul(ownershipFactor);

      let bucket = rowMap.get(line.accountCode);
      if (!bucket) {
        bucket = {
          accountCode: line.accountCode,
          accountName: line.accountName,
          classification: line.classification,
          entityBreakdown: {},
          eliminationNet: ZERO,
        };
        rowMap.set(line.accountCode, bucket);
      }
      const prev = bucket.entityBreakdown[entity.entityId] ?? ZERO;
      bucket.entityBreakdown[entity.entityId] = prev.plus(net);
    }
  }

  for (const draft of eliminations) {
    for (const line of draft.lines) {
      const amt = toDecimal(line.amount);
      const signed = line.side === "dr" ? amt : amt.negated();
      let bucket = rowMap.get(line.accountCode);
      if (!bucket) {
        bucket = {
          accountCode: line.accountCode,
          accountName: line.accountCode,
          classification: "asset",
          entityBreakdown: {},
          eliminationNet: ZERO,
        };
        rowMap.set(line.accountCode, bucket);
      }
      bucket.eliminationNet = bucket.eliminationNet.plus(signed);
    }
  }

  let totalDr = ZERO;
  let totalCr = ZERO;

  let revenue = ZERO;
  let cogs = ZERO;
  let opEx = ZERO;
  let otherInc = ZERO;
  let otherExp = ZERO;
  let totalAssets = ZERO;
  let totalLiabilities = ZERO;
  let equityBeforeProfit = ZERO;

  const tbRows: ConsolidatedTrialBalanceRow[] = [];

  for (const bucket of rowMap.values()) {
    let preElim = ZERO;
    const formattedBreakdown: Record<string, string> = {};
    for (const [eid, val] of Object.entries(bucket.entityBreakdown)) {
      preElim = preElim.plus(val);
      formattedBreakdown[eid] = formatMoney(val);
    }
    const consolidated = preElim.plus(bucket.eliminationNet);
    const drAmt = consolidated.gt(ZERO) ? consolidated : ZERO;
    const crAmt = consolidated.lt(ZERO) ? consolidated.abs() : ZERO;
    totalDr = totalDr.plus(drAmt);
    totalCr = totalCr.plus(crAmt);

    // Roll into P&L / BS using standard accounting sign convention:
    // Assets, COGS, Expenses are debit-normal (+); Liabilities, Equity, Revenue, Other Income are credit-normal (-).
    switch (bucket.classification) {
      case "revenue":
        revenue = revenue.plus(consolidated.negated());
        break;
      case "cogs":
        cogs = cogs.plus(consolidated);
        break;
      case "operating_expense":
        opEx = opEx.plus(consolidated);
        break;
      case "other_income":
        otherInc = otherInc.plus(consolidated.negated());
        break;
      case "other_expense":
        otherExp = otherExp.plus(consolidated);
        break;
      case "asset":
        totalAssets = totalAssets.plus(consolidated);
        break;
      case "liability":
        totalLiabilities = totalLiabilities.plus(consolidated.negated());
        break;
      case "equity":
        equityBeforeProfit = equityBeforeProfit.plus(consolidated.negated());
        break;
    }

    tbRows.push({
      accountCode: bucket.accountCode,
      accountName: bucket.accountName,
      classification: bucket.classification,
      entityBreakdown: formattedBreakdown,
      preEliminationNet: formatMoney(preElim),
      eliminationAdjustment: formatMoney(bucket.eliminationNet),
      consolidatedNet: formatMoney(consolidated),
      consolidatedDebit: formatMoney(drAmt),
      consolidatedCredit: formatMoney(crAmt),
    });
  }

  tbRows.sort((a, b) => a.accountCode.localeCompare(b.accountCode));

  const grossProfit = revenue.minus(cogs);
  const operatingProfit = grossProfit.minus(opEx);
  const netProfit = operatingProfit.plus(otherInc).minus(otherExp);
  const totalEquity = equityBeforeProfit.plus(netProfit);
  const totalLiabAndEquity = totalLiabilities.plus(totalEquity);
  const bsDiff = totalAssets.minus(totalLiabAndEquity);

  return {
    asOfDate,
    entities: entities.map((e) => ({
      entityId: e.entityId,
      entityName: e.entityName,
      gstin: e.gstin,
      ownershipPct: e.ownershipPct ?? "100",
    })),
    trialBalance: {
      rows: tbRows,
      totalDebit: formatMoney(totalDr),
      totalCredit: formatMoney(totalCr),
      isBalanced: totalDr.minus(totalCr).abs().isZero(),
    },
    profitAndLoss: {
      revenue: formatMoney(revenue),
      cogs: formatMoney(cogs),
      grossProfit: formatMoney(grossProfit),
      operatingExpenses: formatMoney(opEx),
      operatingProfit: formatMoney(operatingProfit),
      otherIncome: formatMoney(otherInc),
      otherExpenses: formatMoney(otherExp),
      netProfit: formatMoney(netProfit),
    },
    balanceSheet: {
      totalAssets: formatMoney(totalAssets),
      totalLiabilities: formatMoney(totalLiabilities),
      equityBeforeCurrentProfit: formatMoney(equityBeforeProfit),
      currentPeriodNetProfit: formatMoney(netProfit),
      totalEquity: formatMoney(totalEquity),
      totalLiabilitiesAndEquity: formatMoney(totalLiabAndEquity),
      difference: formatMoney(bsDiff),
      isBalanced: bsDiff.abs().isZero(),
    },
  };
}
