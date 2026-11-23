import Decimal from "decimal.js";
import { formatINR } from "@indisoftpro/i18n";

export type MetricFormatKind = "money" | "percent" | "count";

export function formatIndianMetric(
  raw: string | number,
  options?: { compact?: boolean; kind?: MetricFormatKind },
): string {
  const kind = options?.kind ?? "money";
  const compact = options?.compact ?? false;

  let dec: Decimal;
  try {
    dec = new Decimal(raw ?? 0);
  } catch {
    return String(raw ?? "0");
  }

  if (kind === "percent") {
    return `${dec.toDecimalPlaces(1).toFixed(1)}%`;
  }

  if (kind === "count") {
    const abs = dec.abs();
    const sign = dec.isNegative() ? "-" : "";
    if (compact && abs.gte(100_000)) {
      return `${sign}${abs.div(100_000).toFixed(2)} L`;
    }
    if (compact && abs.gte(1_000)) {
      return `${sign}${abs.div(1_000).toFixed(1)} K`;
    }
    return dec.toFixed(0);
  }

  if (!compact) {
    return formatINR(dec.toFixed(2));
  }

  const abs = dec.abs();
  const sign = dec.isNegative() ? "-" : "";
  if (abs.gte(10_000_000)) {
    return `${sign}₹${abs.div(10_000_000).toFixed(2)} Cr`;
  }
  if (abs.gte(100_000)) {
    return `${sign}₹${abs.div(100_000).toFixed(2)} L`;
  }
  if (abs.gte(1_000)) {
    return `${sign}₹${abs.div(1_000).toFixed(1)} K`;
  }
  return formatINR(dec.toFixed(2));
}
