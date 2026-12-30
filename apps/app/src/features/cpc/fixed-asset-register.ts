import {
  CpcDecimal,
  HUNDRED,
  ZERO,
  formatMoney,
  formatPct,
  toDecimal,
} from "./decimal";

/**
 * Dual-Method Fixed Asset Register Depreciation Calculator:
 * 1. Book / Companies Act Schedule II (SLM or WDV) — configurable rates & salvage floor.
 * 2. Income Tax Act Block-of-Assets WDV — configurable rate & half-year rule multiplier.
 *
 * STATUTORY NOTE: Exact Schedule II useful lives, residual value caps, and Income Tax
 * block percentages / Section 32 nuances are configurable inputs and marked UNRESOLVED
 * for human CA review in `docs/ca-signoff.md`.
 */

export type BookDepreciationMethod = "SLM" | "WDV";

export interface BookAssetInput {
  assetId: string;
  assetCode: string;
  assetName: string;
  method: BookDepreciationMethod;
  originalCost: string;
  salvageValue: string;
  openingWdv: string;
  /** Used when method === "SLM" (years, e.g. "5"). */
  usefulLifeYears?: string;
  /** Used when method === "WDV" (annual %, e.g. "45.07"). */
  annualRatePct?: string;
  /** Number of active days used in this FY (for pro-rata additions/disposals). */
  daysUsedInPeriod: number;
  /** Total days in the FY (365 or 366). */
  daysInFiscalYear: number;
  depreciationExpenseAccountId: string;
  accumulatedDepreciationAccountId: string;
  costCentreId?: string | null;
  profitCentreId?: string | null;
}

export interface BookAssetDepreciationResult {
  assetId: string;
  assetCode: string;
  assetName: string;
  method: BookDepreciationMethod;
  openingWdv: string;
  depreciationAmount: string;
  closingWdv: string;
  salvageFloorApplied: boolean;
  statutoryStatus: "UNRESOLVED";
  journalDraft: {
    status: "draft";
    voucherType: "journal";
    narration: string;
    lines: Array<{
      accountId: string;
      side: "dr" | "cr";
      amount: string;
      costCentreId?: string | null;
      profitCentreId?: string | null;
    }>;
  };
}

export function calculateBookAssetDepreciation(
  input: BookAssetInput,
): BookAssetDepreciationResult {
  const cost = toDecimal(input.originalCost);
  const salvage = toDecimal(input.salvageValue);
  const openingWdv = toDecimal(input.openingWdv);
  const maxDepreciable = openingWdv.minus(salvage);

  const daysUsed = new CpcDecimal(input.daysUsedInPeriod);
  const daysInFy = new CpcDecimal(input.daysInFiscalYear);
  if (daysInFy.lte(ZERO) || daysUsed.lt(ZERO)) {
    throw new Error("Invalid daysUsedInPeriod or daysInFiscalYear.");
  }

  const proRataFactor = daysUsed.div(daysInFy);
  let rawDep = ZERO;

  if (maxDepreciable.gt(ZERO)) {
    if (input.method === "SLM") {
      const life = toDecimal(input.usefulLifeYears ?? "0");
      if (life.lte(ZERO)) {
        throw new Error(
          `usefulLifeYears must be > 0 for SLM asset ${input.assetCode}.`,
        );
      }
      const annualDep = cost.minus(salvage).div(life);
      rawDep = annualDep.mul(proRataFactor);
    } else {
      const ratePct = toDecimal(input.annualRatePct ?? "0");
      if (ratePct.lt(ZERO)) {
        throw new Error(
          `annualRatePct cannot be negative for WDV asset ${input.assetCode}.`,
        );
      }
      rawDep = openingWdv.mul(ratePct).div(HUNDRED).mul(proRataFactor);
    }
  }

  let dep = rawDep.toDecimalPlaces(2, CpcDecimal.ROUND_HALF_UP);
  let salvageFloorApplied = false;
  if (maxDepreciable.lte(ZERO)) {
    dep = ZERO;
    salvageFloorApplied = true;
  } else if (dep.gt(maxDepreciable)) {
    dep = maxDepreciable.toDecimalPlaces(2, CpcDecimal.ROUND_HALF_UP);
    salvageFloorApplied = true;
  }

  const closingWdv = openingWdv.minus(dep);
  const depStr = formatMoney(dep);

  return {
    assetId: input.assetId,
    assetCode: input.assetCode,
    assetName: input.assetName,
    method: input.method,
    openingWdv: formatMoney(openingWdv),
    depreciationAmount: depStr,
    closingWdv: formatMoney(closingWdv),
    salvageFloorApplied,
    statutoryStatus: "UNRESOLVED",
    journalDraft: {
      status: "draft",
      voucherType: "journal",
      narration: `Book depreciation (${input.method}) for ${input.assetCode} - ${input.assetName}`,
      lines: [
        {
          accountId: input.depreciationExpenseAccountId,
          side: "dr",
          amount: depStr,
          costCentreId: input.costCentreId ?? null,
          profitCentreId: input.profitCentreId ?? null,
        },
        {
          accountId: input.accumulatedDepreciationAccountId,
          side: "cr",
          amount: depStr,
          costCentreId: input.costCentreId ?? null,
          profitCentreId: input.profitCentreId ?? null,
        },
      ],
    },
  };
}

export interface TaxBlockInput {
  blockId: string;
  blockName: string;
  /** Configurable IT Act depreciation rate % (e.g. "15", "40"). */
  blockRatePct: string;
  /** Multiplier for additions put to use < thresholdDays (configurable, default "0.5"). */
  halfYearMultiplier?: string;
  openingWdv: string;
  additionsFullYear: string; // put to use >= 180 days
  additionsHalfYear: string; // put to use < 180 days
  disposalProceeds: string;
  /** True if all assets in the block were sold/scrapped during the FY. */
  blockExhausted?: boolean;
}

export interface TaxBlockDepreciationResult {
  blockId: string;
  blockName: string;
  blockRatePct: string;
  openingWdv: string;
  netPoolValue: string;
  depreciationFullRatePool: string;
  depreciationHalfRatePool: string;
  totalDepreciation: string;
  closingWdv: string;
  shortTermCapitalGain: string;
  shortTermCapitalLoss: string;
  statutoryStatus: "UNRESOLVED";
}

/**
 * Income Tax Block-of-Assets WDV calculator.
 * All rates & multipliers are configurable inputs (marked UNRESOLVED for CA sign-off).
 */
export function calculateTaxBlockDepreciation(
  input: TaxBlockInput,
): TaxBlockDepreciationResult {
  const ratePct = toDecimal(input.blockRatePct);
  const halfMult = toDecimal(input.halfYearMultiplier ?? "0.5");
  const opening = toDecimal(input.openingWdv);
  const addFull = toDecimal(input.additionsFullYear);
  const addHalf = toDecimal(input.additionsHalfYear);
  const proceeds = toDecimal(input.disposalProceeds);

  const grossPool = opening.plus(addFull).plus(addHalf);
  const netPoolRaw = grossPool.minus(proceeds);

  if (netPoolRaw.lte(ZERO)) {
    const stcg = netPoolRaw.abs();
    return {
      blockId: input.blockId,
      blockName: input.blockName,
      blockRatePct: formatPct(ratePct),
      openingWdv: formatMoney(opening),
      netPoolValue: "0.00",
      depreciationFullRatePool: "0.00",
      depreciationHalfRatePool: "0.00",
      totalDepreciation: "0.00",
      closingWdv: "0.00",
      shortTermCapitalGain: formatMoney(stcg),
      shortTermCapitalLoss: "0.00",
      statutoryStatus: "UNRESOLVED",
    };
  }

  if (input.blockExhausted) {
    return {
      blockId: input.blockId,
      blockName: input.blockName,
      blockRatePct: formatPct(ratePct),
      openingWdv: formatMoney(opening),
      netPoolValue: formatMoney(netPoolRaw),
      depreciationFullRatePool: "0.00",
      depreciationHalfRatePool: "0.00",
      totalDepreciation: "0.00",
      closingWdv: "0.00",
      shortTermCapitalGain: "0.00",
      shortTermCapitalLoss: formatMoney(netPoolRaw),
      statutoryStatus: "UNRESOLVED",
    };
  }

  // Standard IT block convention: disposal proceeds reduce full-rate pool first, then half-rate pool
  const halfEligible = addHalf.gt(netPoolRaw) ? netPoolRaw : addHalf;
  const fullEligible = netPoolRaw.minus(halfEligible);

  const depFull = fullEligible
    .mul(ratePct)
    .div(HUNDRED)
    .toDecimalPlaces(2, CpcDecimal.ROUND_HALF_UP);
  const depHalf = halfEligible
    .mul(ratePct)
    .mul(halfMult)
    .div(HUNDRED)
    .toDecimalPlaces(2, CpcDecimal.ROUND_HALF_UP);
  const totalDep = depFull.plus(depHalf);
  const closing = netPoolRaw.minus(totalDep);

  return {
    blockId: input.blockId,
    blockName: input.blockName,
    blockRatePct: formatPct(ratePct),
    openingWdv: formatMoney(opening),
    netPoolValue: formatMoney(netPoolRaw),
    depreciationFullRatePool: formatMoney(depFull),
    depreciationHalfRatePool: formatMoney(depHalf),
    totalDepreciation: formatMoney(totalDep),
    closingWdv: formatMoney(closing),
    shortTermCapitalGain: "0.00",
    shortTermCapitalLoss: "0.00",
    statutoryStatus: "UNRESOLVED",
  };
}
