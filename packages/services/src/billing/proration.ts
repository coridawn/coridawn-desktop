import Decimal from "decimal.js";

export interface ProrationResult {
  currentPlanAmount: string;
  newPlanAmount: string;
  totalDaysInPeriod: number;
  remainingDays: number;
  unusedCredit: string;
  netPayable: string;
  immediateChargeRequired: boolean;
}

export function calculateProration(params: {
  currentPlanAmount: string;
  newPlanAmount: string;
  periodStart: Date;
  periodEnd: Date;
  changeDate?: Date;
}): ProrationResult {
  const change = params.changeDate || new Date();
  const start = params.periodStart.getTime();
  const end = params.periodEnd.getTime();
  const now = change.getTime();

  const totalMs = Math.max(1, end - start);
  const remainingMs = Math.max(0, end - now);

  const totalDays = Math.ceil(totalMs / (1000 * 60 * 60 * 24));
  const remainingDays = Math.min(
    totalDays,
    Math.ceil(remainingMs / (1000 * 60 * 60 * 24)),
  );

  const currentPrice = new Decimal(params.currentPlanAmount);
  const newPrice = new Decimal(params.newPlanAmount);

  // Unused credit = (currentPrice / totalDays) * remainingDays
  const unusedCredit = currentPrice
    .times(remainingDays)
    .dividedBy(totalDays)
    .toDecimalPlaces(2, Decimal.ROUND_HALF_UP);

  const diff = newPrice.minus(unusedCredit);
  const netPayable = diff.isNegative()
    ? new Decimal(0)
    : diff.toDecimalPlaces(2);

  return {
    currentPlanAmount: currentPrice.toFixed(2),
    newPlanAmount: newPrice.toFixed(2),
    totalDaysInPeriod: totalDays,
    remainingDays,
    unusedCredit: unusedCredit.toFixed(2),
    netPayable: netPayable.toFixed(2),
    immediateChargeRequired: netPayable.gt(0),
  };
}
