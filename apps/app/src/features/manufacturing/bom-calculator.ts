import {
  HUNDRED,
  MfgDecimal,
  ZERO,
  formatMoney,
  formatPct,
  formatQty,
  formatRate,
  toDecimal,
} from "./decimal";

export interface BomComponent {
  stockItemId: string;
  itemName: string;
  uom: string;
  /** Standard quantity required per `baseOutputQty` units of finished good. */
  standardQtyPerBatch: string;
  /** Expected scrap/wastage % added on top of net standard quantity (e.g. "2.5"). */
  scrapPct?: string;
  /** Standard unit cost rate (decimal string). */
  standardUnitRate: string;
  rawMaterialAccountId: string;
}

export interface BomByProduct {
  stockItemId: string;
  itemName: string;
  uom: string;
  expectedQtyPerBatch: string;
  recoveryUnitRate: string;
  recoveryAccountId: string;
}

export interface BomDefinition {
  bomId: string;
  name: string;
  finishedGoodItemId: string;
  finishedGoodItemName: string;
  finishedGoodAccountId: string;
  uom: string;
  /** Base output quantity that component quantities are expressed against. */
  baseOutputQty: string;
  /** Expected standard yield percentage of the batch (default "100"). */
  standardYieldPct?: string;
  components: BomComponent[];
  byProducts?: BomByProduct[];
  /** Optional absorption cost per finished good unit (labour, power, overhead). */
  overheadPerUnit?: string;
  overheadAccountId?: string;
  usageVarianceAccountId?: string;
}

export interface ActualComponentConsumption {
  stockItemId: string;
  actualQty: string;
  actualUnitRate?: string;
}

export interface ActualByProductRecovery {
  stockItemId: string;
  actualQty: string;
  actualUnitRate?: string;
}

export interface ManufacturingRunInput {
  bom: BomDefinition;
  runDate: string; // YYYY-MM-DD
  batchReference?: string;
  plannedOutputQty: string;
  actualOutputQty?: string;
  actualConsumptions?: ActualComponentConsumption[];
  actualByProducts?: ActualByProductRecovery[];
  /** Override total labour/overhead cost for this run (optional). */
  actualOverheadCost?: string;
  costCentreId?: string | null;
  profitCentreId?: string | null;
}

export interface BomComponentConsumption {
  stockItemId: string;
  itemName: string;
  uom: string;
  rawMaterialAccountId: string;
  netRequiredQty: string;
  scrapAllowanceQty: string;
  standardRequiredQty: string;
  actualConsumedQty: string;
  qtyVariance: string; // actual - standard (+ unfavorable, - favorable)
  standardUnitRate: string;
  actualUnitRate: string;
  standardCost: string;
  actualCost: string;
  usageVarianceCost: string; // (actualQty - stdQty) * stdRate
  rateVarianceCost: string; // (actualRate - stdRate) * actualQty
  totalCostVariance: string; // actualCost - standardCost
}

export interface BomByProductCredit {
  stockItemId: string;
  itemName: string;
  uom: string;
  recoveryAccountId: string;
  expectedQty: string;
  actualQty: string;
  unitRate: string;
  creditAmount: string;
}

export interface ManufacturingJournalLineDraft {
  accountId: string;
  side: "dr" | "cr";
  amount: string;
  narration: string;
  costCentreId?: string | null;
  profitCentreId?: string | null;
}

export interface ManufacturingJournalDraft {
  status: "draft";
  voucherType: "stock_journal";
  date: string;
  reference: string | null;
  narration: string;
  lines: ManufacturingJournalLineDraft[];
  totalDr: string;
  totalCr: string;
  isBalanced: boolean;
}

export interface BomCalculationResult {
  bomId: string;
  plannedOutputQty: string;
  actualOutputQty: string;
  batchMultiplier: string;
  standardYieldPct: string;
  actualYieldPct: string;
  yieldVariancePct: string;
  components: BomComponentConsumption[];
  byProducts: BomByProductCredit[];
  totalStandardMaterialCost: string;
  totalActualMaterialCost: string;
  totalMaterialUsageVariance: string;
  totalMaterialRateVariance: string;
  totalByProductRecovery: string;
  overheadCost: string;
  netFinishedGoodCost: string;
  effectiveUnitCost: string;
  journalDraft: ManufacturingJournalDraft;
}

/**
 * Pure Decimal.js Bill of Materials consumption, yield, and variance calculator.
 * Emits a balanced, reviewable DRAFT manufacturing journal (never posts).
 */
export function calculateBomManufacturingRun(
  input: ManufacturingRunInput,
): BomCalculationResult {
  const { bom } = input;
  const baseOutput = toDecimal(bom.baseOutputQty);
  if (baseOutput.lte(ZERO)) {
    throw new Error("BOM baseOutputQty must be greater than zero.");
  }

  const plannedOutput = toDecimal(input.plannedOutputQty);
  if (plannedOutput.lte(ZERO)) {
    throw new Error("plannedOutputQty must be greater than zero.");
  }

  const actualOutput =
    input.actualOutputQty !== undefined
      ? toDecimal(input.actualOutputQty)
      : plannedOutput;
  if (actualOutput.lt(ZERO)) {
    throw new Error("actualOutputQty cannot be negative.");
  }

  const batchMultiplier = plannedOutput.div(baseOutput);
  const standardYieldPct = toDecimal(bom.standardYieldPct ?? "100");
  const actualYieldPct = actualOutput.div(plannedOutput).mul(HUNDRED);
  const yieldVariancePct = actualYieldPct.minus(standardYieldPct);

  const actualConsumptionMap = new Map<string, ActualComponentConsumption>();
  for (const row of input.actualConsumptions ?? []) {
    actualConsumptionMap.set(row.stockItemId, row);
  }

  let totalStandardMaterialCost = ZERO;
  let totalActualMaterialCost = ZERO;
  let totalUsageVariance = ZERO;
  let totalRateVariance = ZERO;

  const components: BomComponentConsumption[] = bom.components.map((comp) => {
    const netRequired = toDecimal(comp.standardQtyPerBatch).mul(
      batchMultiplier,
    );
    const scrapPct = toDecimal(comp.scrapPct ?? "0");
    if (scrapPct.lt(ZERO)) {
      throw new Error(`scrapPct cannot be negative for ${comp.itemName}.`);
    }
    const scrapAllowance = netRequired.mul(scrapPct).div(HUNDRED);
    const standardRequired = netRequired.plus(scrapAllowance);

    const actualEntry = actualConsumptionMap.get(comp.stockItemId);
    const actualConsumed = actualEntry
      ? toDecimal(actualEntry.actualQty)
      : standardRequired;
    const stdRate = toDecimal(comp.standardUnitRate);
    const actRate =
      actualEntry?.actualUnitRate !== undefined
        ? toDecimal(actualEntry.actualUnitRate)
        : stdRate;

    const standardCost = standardRequired.mul(stdRate);
    const actualCost = actualConsumed.mul(actRate);
    const qtyVariance = actualConsumed.minus(standardRequired);
    const usageVarianceCost = qtyVariance.mul(stdRate);
    const rateVarianceCost = actRate.minus(stdRate).mul(actualConsumed);
    const totalCostVariance = actualCost.minus(standardCost);

    totalStandardMaterialCost = totalStandardMaterialCost.plus(standardCost);
    totalActualMaterialCost = totalActualMaterialCost.plus(actualCost);
    totalUsageVariance = totalUsageVariance.plus(usageVarianceCost);
    totalRateVariance = totalRateVariance.plus(rateVarianceCost);

    return {
      stockItemId: comp.stockItemId,
      itemName: comp.itemName,
      uom: comp.uom,
      rawMaterialAccountId: comp.rawMaterialAccountId,
      netRequiredQty: formatQty(netRequired),
      scrapAllowanceQty: formatQty(scrapAllowance),
      standardRequiredQty: formatQty(standardRequired),
      actualConsumedQty: formatQty(actualConsumed),
      qtyVariance: formatQty(qtyVariance),
      standardUnitRate: formatRate(stdRate),
      actualUnitRate: formatRate(actRate),
      standardCost: formatMoney(standardCost),
      actualCost: formatMoney(actualCost),
      usageVarianceCost: formatMoney(usageVarianceCost),
      rateVarianceCost: formatMoney(rateVarianceCost),
      totalCostVariance: formatMoney(totalCostVariance),
    };
  });

  const actualByProductMap = new Map<string, ActualByProductRecovery>();
  for (const bp of input.actualByProducts ?? []) {
    actualByProductMap.set(bp.stockItemId, bp);
  }

  let totalByProductRecovery = ZERO;
  const byProducts: BomByProductCredit[] = (bom.byProducts ?? []).map((bp) => {
    const expectedQty = toDecimal(bp.expectedQtyPerBatch).mul(batchMultiplier);
    const actualEntry = actualByProductMap.get(bp.stockItemId);
    const actualQty = actualEntry
      ? toDecimal(actualEntry.actualQty)
      : expectedQty;
    const unitRate =
      actualEntry?.actualUnitRate !== undefined
        ? toDecimal(actualEntry.actualUnitRate)
        : toDecimal(bp.recoveryUnitRate);
    const creditAmount = actualQty.mul(unitRate);
    totalByProductRecovery = totalByProductRecovery.plus(creditAmount);

    return {
      stockItemId: bp.stockItemId,
      itemName: bp.itemName,
      uom: bp.uom,
      recoveryAccountId: bp.recoveryAccountId,
      expectedQty: formatQty(expectedQty),
      actualQty: formatQty(actualQty),
      unitRate: formatRate(unitRate),
      creditAmount: formatMoney(creditAmount),
    };
  });

  const overheadCost =
    input.actualOverheadCost !== undefined
      ? toDecimal(input.actualOverheadCost)
      : toDecimal(bom.overheadPerUnit ?? "0").mul(actualOutput);

  const rawMaterialCreditRounded = components.reduce(
    (sum, c) => sum.plus(new MfgDecimal(c.actualCost)),
    ZERO,
  );
  const byProductDebitRounded = byProducts.reduce(
    (sum, bp) => sum.plus(new MfgDecimal(bp.creditAmount)),
    ZERO,
  );
  const overheadRounded = overheadCost.toDecimalPlaces(
    2,
    MfgDecimal.ROUND_HALF_UP,
  );

  // If a separate variance account is configured, absorb total variance there
  // so finished good is capitalised at standard material cost + overhead - by-products.
  const separateVariance = Boolean(bom.usageVarianceAccountId);
  const totalVarianceRounded = separateVariance
    ? totalUsageVariance
        .plus(totalRateVariance)
        .toDecimalPlaces(2, MfgDecimal.ROUND_HALF_UP)
    : ZERO;

  const grossCredits = rawMaterialCreditRounded.plus(overheadRounded);
  const netFinishedGoodCostDec = grossCredits
    .minus(byProductDebitRounded)
    .minus(totalVarianceRounded);

  const effectiveUnitCost = actualOutput.gt(ZERO)
    ? netFinishedGoodCostDec.div(actualOutput)
    : ZERO;

  const lines: ManufacturingJournalLineDraft[] = [];

  for (const c of components) {
    const amt = new MfgDecimal(c.actualCost);
    if (amt.gt(ZERO)) {
      lines.push({
        accountId: c.rawMaterialAccountId,
        side: "cr",
        amount: formatMoney(amt),
        narration: `Consume ${c.actualConsumedQty} ${c.uom} of ${c.itemName}`,
        costCentreId: input.costCentreId ?? null,
        profitCentreId: input.profitCentreId ?? null,
      });
    }
  }

  if (overheadRounded.gt(ZERO)) {
    const overheadAccountId =
      bom.overheadAccountId ?? bom.finishedGoodAccountId;
    lines.push({
      accountId: overheadAccountId,
      side: "cr",
      amount: formatMoney(overheadRounded),
      narration: `Manufacturing overhead absorption for ${bom.finishedGoodItemName}`,
      costCentreId: input.costCentreId ?? null,
      profitCentreId: input.profitCentreId ?? null,
    });
  }

  for (const bp of byProducts) {
    const amt = new MfgDecimal(bp.creditAmount);
    if (amt.gt(ZERO)) {
      lines.push({
        accountId: bp.recoveryAccountId,
        side: "dr",
        amount: formatMoney(amt),
        narration: `By-product/scrap recovery: ${bp.actualQty} ${bp.uom} of ${bp.itemName}`,
        costCentreId: input.costCentreId ?? null,
        profitCentreId: input.profitCentreId ?? null,
      });
    }
  }

  if (
    separateVariance &&
    bom.usageVarianceAccountId &&
    !totalVarianceRounded.isZero()
  ) {
    lines.push({
      accountId: bom.usageVarianceAccountId,
      side: totalVarianceRounded.gt(ZERO) ? "dr" : "cr",
      amount: formatMoney(totalVarianceRounded.abs()),
      narration: totalVarianceRounded.gt(ZERO)
        ? "Unfavorable manufacturing cost variance"
        : "Favorable manufacturing cost variance",
      costCentreId: input.costCentreId ?? null,
      profitCentreId: input.profitCentreId ?? null,
    });
  }

  if (netFinishedGoodCostDec.gt(ZERO)) {
    lines.push({
      accountId: bom.finishedGoodAccountId,
      side: "dr",
      amount: formatMoney(netFinishedGoodCostDec),
      narration: `Produce ${formatQty(actualOutput)} ${bom.uom} of ${bom.finishedGoodItemName}`,
      costCentreId: input.costCentreId ?? null,
      profitCentreId: input.profitCentreId ?? null,
    });
  } else if (netFinishedGoodCostDec.lt(ZERO)) {
    lines.push({
      accountId: bom.finishedGoodAccountId,
      side: "cr",
      amount: formatMoney(netFinishedGoodCostDec.abs()),
      narration: `By-product excess credit adjustment for ${bom.finishedGoodItemName}`,
      costCentreId: input.costCentreId ?? null,
      profitCentreId: input.profitCentreId ?? null,
    });
  }

  const totalDr = lines
    .filter((l) => l.side === "dr")
    .reduce((sum, l) => sum.plus(new MfgDecimal(l.amount)), ZERO);
  const totalCr = lines
    .filter((l) => l.side === "cr")
    .reduce((sum, l) => sum.plus(new MfgDecimal(l.amount)), ZERO);

  return {
    bomId: bom.bomId,
    plannedOutputQty: formatQty(plannedOutput),
    actualOutputQty: formatQty(actualOutput),
    batchMultiplier: formatQty(batchMultiplier),
    standardYieldPct: formatPct(standardYieldPct),
    actualYieldPct: formatPct(actualYieldPct),
    yieldVariancePct: formatPct(yieldVariancePct),
    components,
    byProducts,
    totalStandardMaterialCost: formatMoney(totalStandardMaterialCost),
    totalActualMaterialCost: formatMoney(totalActualMaterialCost),
    totalMaterialUsageVariance: formatMoney(totalUsageVariance),
    totalMaterialRateVariance: formatMoney(totalRateVariance),
    totalByProductRecovery: formatMoney(totalByProductRecovery),
    overheadCost: formatMoney(overheadRounded),
    netFinishedGoodCost: formatMoney(netFinishedGoodCostDec),
    effectiveUnitCost: formatRate(effectiveUnitCost),
    journalDraft: {
      status: "draft",
      voucherType: "stock_journal",
      date: input.runDate,
      reference: input.batchReference ?? null,
      narration: `Draft manufacturing journal for ${bom.name} (${formatQty(actualOutput)} ${bom.uom})`,
      lines,
      totalDr: formatMoney(totalDr),
      totalCr: formatMoney(totalCr),
      isBalanced: totalDr.eq(totalCr),
    },
  };
}
