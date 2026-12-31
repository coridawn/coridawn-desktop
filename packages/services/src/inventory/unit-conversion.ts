import Decimal from "decimal.js";
import {
  computeBaseQuantity,
  computeBaseRateFromUnit,
  computeUnitRateFromBase,
  D,
  ensureMoneyDecimalConfig,
  formatConversionRatioLabel,
  formatMoney,
  formatQty,
  formatQty6,
  formatRate6,
  type ItemUnitRole,
} from "@coridawn/contracts";

export {
  computeBaseQuantity,
  computeBaseRateFromUnit,
  computeUnitRateFromBase,
  formatConversionRatioLabel,
};

export interface UnitConversionInputRow {
  altUnitId: string;
  altUnitSymbol?: string | null;
  altUnitName?: string | null;
  baseUnitId?: string | null;
  parentUnitId?: string | null;
  parentUnitSymbol?: string | null;
  parentUnitName?: string | null;
  parentFactor?: string | null;
  factor: string;
  purchaseRate?: string | null;
  salesRate?: string | null;
  role?: ItemUnitRole | string | null;
  sortOrder?: number | null;
}

export interface ItemUnitDescriptor {
  unitId: string | null;
  unitSymbol: string;
  unitName: string;
  isBase: boolean;
  /** Canonical factor to base stock unit (`1 unit = factorToBase * baseUnit`). */
  factorToBase: string;
  parentUnitId: string | null;
  parentUnitSymbol: string | null;
  parentFactor: string | null;
  /** Explicit per-unit override rate when configured on this unit/conversion. */
  explicitPurchaseRate: string | null;
  explicitSalesRate: string | null;
  role: ItemUnitRole;
  /** E.g. `1 Box = 12 Nos` or `1 Carton = 10 Box (120 Nos)`. */
  equationLabel: string;
}

export interface ItemUnitHierarchy {
  baseUnitId: string | null;
  baseUnitSymbol: string;
  baseUnitName: string;
  defaultPurchaseUnitId: string | null;
  defaultSalesUnitId: string | null;
  units: ItemUnitDescriptor[];
}

export interface ResolvedUnitRateResult {
  unitId: string | null;
  unitSymbol: string;
  conversionFactorToBase: string;
  ratePerEnteredUnit: string;
  equivalentBaseRate: string;
  usedExplicitRate: boolean;
}

export interface LineConversionSnapshot {
  enteredQty: string;
  enteredUnitId: string | null;
  enteredUnitSymbol: string;
  conversionFactorToBase: string;
  baseQty: string;
  ratePerEnteredUnit: string;
  baseRate: string;
}

export interface MultiUnitDecimalEquivalent {
  unitId: string | null;
  unitSymbol: string;
  factor: string;
  quantity: string;
  formatted: string;
}

export interface MultiUnitPackPart {
  unitSymbol: string;
  quantity: string;
}

export interface FormattedMultiUnitStock {
  baseQty: string;
  baseUnitSymbol: string;
  baseDisplay: string;
  compoundDisplay: string;
  compoundParts: MultiUnitPackPart[];
  decimalEquivalents: MultiUnitDecimalEquivalent[];
  primaryCompoundOrBase: string;
}

function cleanDecimalString(d: Decimal, maxDp = 4): string {
  const rounded = d.toDecimalPlaces(maxDp, Decimal.ROUND_HALF_UP);
  const s = rounded.toString();
  if (!s.includes(".")) return s;
  return s.replace(/\.?0+$/, "");
}

function parseSafeDecimal(
  raw: string | null | undefined,
  fallback = "0",
): Decimal {
  ensureMoneyDecimalConfig();
  const s = (raw ?? "").trim();
  if (!s) return new Decimal(fallback);
  try {
    const d = new Decimal(s);
    return d.isFinite() ? d : new Decimal(fallback);
  } catch {
    return new Decimal(fallback);
  }
}

function parsePositiveDecimalOrNull(
  raw: string | null | undefined,
): Decimal | null {
  ensureMoneyDecimalConfig();
  const s = (raw ?? "").trim();
  if (!s) return null;
  try {
    const d = new Decimal(s);
    return d.isFinite() && d.gt(0) ? d : null;
  } catch {
    return null;
  }
}

function normalizeRole(raw: string | null | undefined): ItemUnitRole {
  const s = (raw ?? "").trim().toLowerCase();
  if (s === "purchase") return "purchase";
  if (s === "sales") return "sales";
  if (s === "packaging") return "packaging";
  return "both";
}

function formatQtyWithUnit(
  qty: Decimal,
  unitSymbol: string,
  maxDp = 4,
): string {
  const numStr = cleanDecimalString(qty, maxDp);
  return unitSymbol ? `${numStr} ${unitSymbol}` : numStr;
}

/**
 * Computes canonical factor-to-base for an ordered or chained list of alternate unit rows.
 * Supports direct (`factor` vs base) and chained (`1 alt = parentFactor * parentUnit`) rows.
 */
export function resolveChainedFactorsToBase<T extends UnitConversionInputRow>(
  baseUnitId: string | null | undefined,
  rows: ReadonlyArray<T>,
): Array<T & { resolvedFactorToBase: string }> {
  ensureMoneyDecimalConfig();
  const byAltId = new Map<string, T>();
  for (const row of rows) {
    if (row.altUnitId?.trim()) {
      byAltId.set(row.altUnitId.trim(), row);
    }
  }

  const resolvedMemo = new Map<string, Decimal>();

  const computeFactor = (altId: string, stack: Set<string>): Decimal => {
    const cached = resolvedMemo.get(altId);
    if (cached) return cached;
    if (stack.has(altId)) {
      throw new Error("Circular parent unit conversion detected.");
    }
    const row = byAltId.get(altId);
    if (!row) return new Decimal(1);

    const parentId = row.parentUnitId?.trim() || null;
    const parentStep = parsePositiveDecimalOrNull(row.parentFactor);
    if (
      parentId &&
      parentId !== baseUnitId &&
      parentStep &&
      byAltId.has(parentId)
    ) {
      stack.add(altId);
      const parentToBase = computeFactor(parentId, stack);
      stack.delete(altId);
      const total = parentStep
        .mul(parentToBase)
        .toDecimalPlaces(6, Decimal.ROUND_HALF_UP);
      resolvedMemo.set(altId, total);
      return total;
    }

    const direct = parsePositiveDecimalOrNull(row.factor) ?? new Decimal(1);
    const total = direct.toDecimalPlaces(6, Decimal.ROUND_HALF_UP);
    resolvedMemo.set(altId, total);
    return total;
  };

  return rows.map((row) => {
    const altId = row.altUnitId?.trim();
    if (!altId) {
      return { ...row, resolvedFactorToBase: "1.000000" };
    }
    const factor = computeFactor(altId, new Set());
    return {
      ...row,
      resolvedFactorToBase: factor.toFixed(6),
    };
  });
}

/**
 * Builds the canonical unit hierarchy for an item: Base Unit (factor = 1) followed
 * by sorted alternate units with resolved factors, equation labels, and optional
 * explicit purchase/sales rates.
 */
export function resolveItemUnitHierarchy(item: {
  unitId?: string | null;
  baseUnit?: string | null;
  unitSymbol?: string | null;
  unitName?: string | null;
  defaultPurchaseUnitId?: string | null;
  defaultSalesUnitId?: string | null;
  standardCost?: string | null;
  buyingPrice?: string | null;
  standardSellingPrice?: string | null;
  sellingPrice?: string | null;
  unitConversions?: ReadonlyArray<UnitConversionInputRow> | null;
  conversions?: ReadonlyArray<UnitConversionInputRow> | null;
}): ItemUnitHierarchy {
  ensureMoneyDecimalConfig();
  const baseSymbol =
    (item.unitSymbol ?? item.baseUnit ?? item.unitName ?? "Nos").trim() ||
    "Nos";
  const baseName = (item.unitName ?? baseSymbol).trim() || baseSymbol;
  const baseUnitId = item.unitId?.trim() || null;

  const rawConvs = item.unitConversions ?? item.conversions ?? [];
  const sorted = [...rawConvs].sort(
    (a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0),
  );
  const resolvedConvs = resolveChainedFactorsToBase(baseUnitId, sorted);

  const byAltId = new Map<string, (typeof resolvedConvs)[number]>();
  for (const r of resolvedConvs) {
    if (r.altUnitId?.trim()) {
      byAltId.set(r.altUnitId.trim(), r);
    }
  }

  const basePurchase = parsePositiveDecimalOrNull(
    item.standardCost ?? item.buyingPrice,
  );
  const baseSales = parsePositiveDecimalOrNull(
    item.standardSellingPrice ?? item.sellingPrice,
  );

  const units: ItemUnitDescriptor[] = [
    {
      unitId: baseUnitId,
      unitSymbol: baseSymbol,
      unitName: baseName,
      isBase: true,
      factorToBase: "1.000000",
      parentUnitId: null,
      parentUnitSymbol: null,
      parentFactor: null,
      explicitPurchaseRate: basePurchase ? basePurchase.toFixed(2) : null,
      explicitSalesRate: baseSales ? baseSales.toFixed(2) : null,
      role: "both",
      equationLabel: `Base unit (${baseSymbol})`,
    },
  ];

  for (const conv of resolvedConvs) {
    const sym =
      (conv.altUnitSymbol ?? conv.altUnitName ?? "").trim() || conv.altUnitId;
    const name = (conv.altUnitName ?? sym).trim();
    const factorClean = cleanDecimalString(
      new Decimal(conv.resolvedFactorToBase),
      6,
    );
    const parentId = conv.parentUnitId?.trim() || null;
    const parentRow = parentId ? byAltId.get(parentId) : undefined;
    const parentSym =
      (
        conv.parentUnitSymbol ??
        parentRow?.altUnitSymbol ??
        parentRow?.altUnitName ??
        ""
      )?.trim() || null;
    const pFactorDec = parsePositiveDecimalOrNull(conv.parentFactor);
    const equationLabel =
      parentId && parentSym && pFactorDec
        ? `1 ${sym} = ${cleanDecimalString(pFactorDec, 6)} ${parentSym} (${factorClean} ${baseSymbol})`
        : formatConversionRatioLabel(sym, factorClean, baseSymbol);

    const pRate = parsePositiveDecimalOrNull(conv.purchaseRate);
    const sRate = parsePositiveDecimalOrNull(conv.salesRate);

    units.push({
      unitId: conv.altUnitId,
      unitSymbol: sym,
      unitName: name,
      isBase: false,
      factorToBase: conv.resolvedFactorToBase,
      parentUnitId: parentId,
      parentUnitSymbol: parentSym,
      parentFactor: pFactorDec ? pFactorDec.toFixed(6) : null,
      explicitPurchaseRate: pRate ? pRate.toFixed(2) : null,
      explicitSalesRate: sRate ? sRate.toFixed(2) : null,
      role: normalizeRole(conv.role),
      equationLabel,
    });
  }

  return {
    baseUnitId,
    baseUnitSymbol: baseSymbol,
    baseUnitName: baseName,
    defaultPurchaseUnitId: item.defaultPurchaseUnitId?.trim() || baseUnitId,
    defaultSalesUnitId: item.defaultSalesUnitId?.trim() || baseUnitId,
    units,
  };
}

function findUnitDescriptor(
  hierarchy: ItemUnitHierarchy,
  targetUnitId?: string | null,
  targetUnitSymbol?: string | null,
): ItemUnitDescriptor {
  if (targetUnitId?.trim()) {
    const byId = hierarchy.units.find((u) => u.unitId === targetUnitId.trim());
    if (byId) return byId;
  }
  const cleanSym = (targetUnitSymbol ?? "").trim().toLowerCase();
  if (cleanSym) {
    const bySym = hierarchy.units.find(
      (u) =>
        u.unitSymbol.trim().toLowerCase() === cleanSym ||
        u.unitName.trim().toLowerCase() === cleanSym,
    );
    if (bySym) return bySym;
  }
  return hierarchy.units[0]!;
}

/**
 * Resolves the effective unit rate when selecting or switching units on a transaction line.
 * Uses explicit per-unit rate if configured on that conversion row, otherwise computes
 * `baseRate * conversionFactorToBase` via Decimal.js.
 */
export function resolveUnitRate(params: {
  targetUnitId?: string | null;
  targetUnitSymbol?: string | null;
  transactionKind: "purchase" | "sale";
  item: Parameters<typeof resolveItemUnitHierarchy>[0];
  fallbackBaseRate?: string | null;
}): ResolvedUnitRateResult {
  ensureMoneyDecimalConfig();
  const hierarchy = resolveItemUnitHierarchy(params.item);
  const target = findUnitDescriptor(
    hierarchy,
    params.targetUnitId,
    params.targetUnitSymbol,
  );
  const factorDec =
    parsePositiveDecimalOrNull(target.factorToBase) ?? new Decimal(1);

  const canonicalBaseRateStr =
    params.transactionKind === "purchase"
      ? (params.item.standardCost ??
        params.item.buyingPrice ??
        params.fallbackBaseRate ??
        "0.00")
      : (params.item.standardSellingPrice ??
        params.item.sellingPrice ??
        params.fallbackBaseRate ??
        "0.00");

  const explicitStr =
    params.transactionKind === "purchase"
      ? target.explicitPurchaseRate
      : target.explicitSalesRate;

  if (!target.isBase && explicitStr && D(explicitStr).gte(0)) {
    const explicitDec = D(explicitStr);
    const equivBase = explicitDec
      .div(factorDec)
      .toDecimalPlaces(6, Decimal.ROUND_HALF_UP);
    return {
      unitId: target.unitId,
      unitSymbol: target.unitSymbol,
      conversionFactorToBase: factorDec.toFixed(6),
      ratePerEnteredUnit: formatMoney(explicitDec),
      equivalentBaseRate: formatRate6(equivBase),
      usedExplicitRate: true,
    };
  }

  const baseRateDec = parseSafeDecimal(canonicalBaseRateStr, "0");
  const scaled = target.isBase
    ? baseRateDec
    : computeUnitRateFromBase(baseRateDec.toString(), factorDec.toString());

  return {
    unitId: target.unitId,
    unitSymbol: target.unitSymbol,
    conversionFactorToBase: factorDec.toFixed(6),
    ratePerEnteredUnit: formatMoney(scaled),
    equivalentBaseRate: formatRate6(
      scaled.div(factorDec).toDecimalPlaces(6, Decimal.ROUND_HALF_UP),
    ),
    usedExplicitRate: false,
  };
}

/**
 * Resolves immutable multi-unit snapshot values for persisting voucher, order, GRN,
 * quotation, and delivery lines + stock_movement rows via Decimal.js.
 */
export function resolveLineConversionSnapshot(params: {
  enteredQty: string | null | undefined;
  enteredUnitId?: string | null;
  enteredUnitSymbol?: string | null;
  ratePerEnteredUnit?: string | null;
  explicitFactor?: string | null;
  item?: Parameters<typeof resolveItemUnitHierarchy>[0] | null;
}): LineConversionSnapshot {
  ensureMoneyDecimalConfig();
  const enteredQtyDec = parseSafeDecimal(params.enteredQty, "0");
  const hierarchy = params.item ? resolveItemUnitHierarchy(params.item) : null;
  const matched = hierarchy
    ? findUnitDescriptor(
        hierarchy,
        params.enteredUnitId,
        params.enteredUnitSymbol,
      )
    : null;

  const explicitFactorDec = parsePositiveDecimalOrNull(params.explicitFactor);
  const factorDec =
    explicitFactorDec ??
    parsePositiveDecimalOrNull(matched?.factorToBase) ??
    new Decimal(1);

  const unitId = params.enteredUnitId?.trim() || matched?.unitId || null;
  const unitSymbol =
    (params.enteredUnitSymbol ?? matched?.unitSymbol ?? "").trim() ||
    hierarchy?.baseUnitSymbol ||
    "Nos";

  const baseQtyDec = enteredQtyDec
    .mul(factorDec)
    .toDecimalPlaces(6, Decimal.ROUND_HALF_UP);

  const enteredRateDec = parseSafeDecimal(params.ratePerEnteredUnit, "0");
  const baseRateDec = enteredRateDec
    .div(factorDec)
    .toDecimalPlaces(6, Decimal.ROUND_HALF_UP);

  return {
    enteredQty: formatQty6(enteredQtyDec),
    enteredUnitId: unitId,
    enteredUnitSymbol: unitSymbol,
    conversionFactorToBase: factorDec.toFixed(6),
    baseQty: formatQty6(baseQtyDec),
    ratePerEnteredUnit: formatRate6(enteredRateDec),
    baseRate: formatRate6(baseRateDec),
  };
}

const METRIC_SUBUNITS: ReadonlyArray<{
  baseAliases: readonly string[];
  subUnitSymbol: string;
  subUnitsPerBase: string;
}> = [
  {
    baseAliases: ["kg", "kgs", "kilogram", "kilograms"],
    subUnitSymbol: "g",
    subUnitsPerBase: "1000",
  },
  {
    baseAliases: ["ltr", "ltrs", "l", "liter", "litre", "liters", "litres"],
    subUnitSymbol: "ml",
    subUnitsPerBase: "1000",
  },
  {
    baseAliases: ["m", "mtr", "mtrs", "meter", "metre", "meters", "metres"],
    subUnitSymbol: "cm",
    subUnitsPerBase: "100",
  },
];

/**
 * Formats base-unit stock into exact base display, hierarchical compound pack
 * breakdown (e.g. `2 Carton · 5 Nos`), and decimal equivalents per unit.
 * Handles 0, negative stock, multi-level alternate packs, and fractional metric
 * base units (`2.5 Kg` -> `2 Kg · 500 g`) cleanly in Decimal.js.
 */
export function formatMultiUnitStock(params: {
  baseQty: string | null | undefined;
  baseUnitSymbol: string | null | undefined;
  baseDecimalPlaces?: number | null;
  conversions?: ReadonlyArray<UnitConversionInputRow> | null;
}): FormattedMultiUnitStock {
  ensureMoneyDecimalConfig();
  const baseSym = (params.baseUnitSymbol ?? "").trim() || "Nos";
  const maxDp =
    typeof params.baseDecimalPlaces === "number" &&
    params.baseDecimalPlaces >= 0
      ? Math.min(params.baseDecimalPlaces, 6)
      : 4;
  const qty = parseSafeDecimal(params.baseQty, "0");
  const absQty = qty.abs();
  const sign = qty.isNegative() && absQty.gt(0) ? "-" : "";

  const baseDisplay = `${sign}${formatQtyWithUnit(absQty, baseSym, maxDp)}`;
  const rawConvs = params.conversions ?? [];
  const resolved = resolveChainedFactorsToBase(undefined, rawConvs);

  // Build sorted pack ladder descending by factorToBase
  const seenSyms = new Set<string>([baseSym.toLowerCase()]);
  const packUnits: Array<{
    unitId: string | null;
    unitSymbol: string;
    factor: Decimal;
  }> = [];

  for (const row of resolved) {
    const sym = (row.altUnitSymbol ?? row.altUnitName ?? "").trim();
    if (!sym || seenSyms.has(sym.toLowerCase())) continue;
    const f = parsePositiveDecimalOrNull(row.resolvedFactorToBase);
    if (!f) continue;
    seenSyms.add(sym.toLowerCase());
    packUnits.push({
      unitId: row.altUnitId?.trim() || null,
      unitSymbol: sym,
      factor: f,
    });
  }

  packUnits.sort((a, b) => b.factor.comparedTo(a.factor));

  const decimalEquivalents: MultiUnitDecimalEquivalent[] = packUnits.map(
    (u) => {
      const eqQty = qty.div(u.factor).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
      const cleanEq = cleanDecimalString(eqQty, 2);
      return {
        unitId: u.unitId,
        unitSymbol: u.unitSymbol,
        factor: cleanDecimalString(u.factor, 6),
        quantity: cleanEq,
        formatted: `${cleanEq} ${u.unitSymbol}`,
      };
    },
  );

  if (absQty.isZero()) {
    return {
      baseQty: formatQty(new Decimal(0)),
      baseUnitSymbol: baseSym,
      baseDisplay,
      compoundDisplay: baseDisplay,
      compoundParts: [{ unitSymbol: baseSym, quantity: "0" }],
      decimalEquivalents,
      primaryCompoundOrBase: baseDisplay,
    };
  }

  const parts: MultiUnitPackPart[] = [];

  if (packUnits.length > 0) {
    let remaining = absQty;
    // Greedy decomposition from largest pack unit down to >= 1 base unit packs
    for (const u of packUnits) {
      if (u.factor.lt(1)) continue;
      if (remaining.gte(u.factor)) {
        const wholePacks = remaining.divToInt(u.factor);
        if (wholePacks.gt(0)) {
          parts.push({
            unitSymbol: u.unitSymbol,
            quantity: wholePacks.toString(),
          });
          remaining = remaining.minus(wholePacks.mul(u.factor));
        }
      }
    }

    // Remainder in base unit (or sub-unit with factor < 1 if configured)
    if (remaining.gt(new Decimal("0.00005"))) {
      const subUnit = packUnits.find(
        (u) => u.factor.lt(1) && remaining.gte(u.factor),
      );
      if (subUnit && remaining.lt(1)) {
        const wholeSub = remaining.div(subUnit.factor);
        parts.push({
          unitSymbol: subUnit.unitSymbol,
          quantity: cleanDecimalString(wholeSub, 2),
        });
      } else {
        parts.push({
          unitSymbol: baseSym,
          quantity: cleanDecimalString(remaining, maxDp),
        });
      }
    }
  } else {
    // Check natural metric fractional breakdown (2.5 Kg -> 2 Kg · 500 g)
    const lowerBase = baseSym.toLowerCase();
    const metric = METRIC_SUBUNITS.find((m) =>
      m.baseAliases.includes(lowerBase),
    );
    const wholeBase = absQty.trunc();
    const fracBase = absQty.minus(wholeBase);
    if (metric && fracBase.gt(new Decimal("0.00005"))) {
      if (wholeBase.gt(0)) {
        parts.push({ unitSymbol: baseSym, quantity: wholeBase.toString() });
      }
      const subQty = fracBase.mul(new Decimal(metric.subUnitsPerBase));
      parts.push({
        unitSymbol: metric.subUnitSymbol,
        quantity: cleanDecimalString(subQty, 2),
      });
    }
  }

  if (parts.length === 0) {
    parts.push({
      unitSymbol: baseSym,
      quantity: cleanDecimalString(absQty, maxDp),
    });
  }

  const compoundBody = parts
    .map((p) => `${p.quantity} ${p.unitSymbol}`)
    .join(" · ");
  const compoundDisplay = `${sign}${compoundBody}`;

  return {
    baseQty: formatQty(qty),
    baseUnitSymbol: baseSym,
    baseDisplay,
    compoundDisplay,
    compoundParts: parts,
    decimalEquivalents,
    primaryCompoundOrBase: compoundDisplay,
  };
}

/**
 * Resolves candidate units allowed for a transaction context (`purchase`, `sale`, or `all`).
 */
export function getSelectableTransactionUnits(
  hierarchy: ItemUnitHierarchy,
  context: "purchase" | "sale" | "all",
): ItemUnitDescriptor[] {
  if (context === "all") return hierarchy.units;
  return hierarchy.units.filter((u) => {
    if (u.isBase) return true;
    if (u.role === "both") return true;
    return u.role === context;
  });
}

export { formatMoney, formatQty, formatQty6, formatRate6 };
