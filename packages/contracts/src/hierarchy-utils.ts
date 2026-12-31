import Decimal from "decimal.js";
import {
  HIERARCHY_PATH_SEPARATOR,
  MAX_MASTER_HIERARCHY_DEPTH,
  itemUnitFactorSchema,
  type ItemTaxSlabInput,
} from "./masters-hierarchy";

export interface HierarchyNodeInput {
  id: string;
  name: string;
  parentId: string | null;
}

export interface HierarchyResolvedNode<T extends HierarchyNodeInput> {
  node: T;
  depth: number;
  hierarchyPath: string;
  childrenIds: string[];
}

export function assertNoHierarchyCycleAndDepth<T extends HierarchyNodeInput>(
  nodes: readonly T[],
  targetId: string | null,
  newParentId: string | null,
  maxDepth = MAX_MASTER_HIERARCHY_DEPTH,
): { depth: number; hierarchyPath: string } {
  const byId = new Map<string, T>();
  for (const n of nodes) {
    byId.set(n.id, n);
  }

  if (!newParentId) {
    let maxSubtreeDepth = 1;
    if (targetId) {
      const childrenMap = new Map<string, string[]>();
      for (const n of nodes) {
        if (n.parentId) {
          const list = childrenMap.get(n.parentId) ?? [];
          list.push(n.id);
          childrenMap.set(n.parentId, list);
        }
      }
      const measureDown = (
        id: string,
        curDepth: number,
        seen: Set<string>,
      ): number => {
        if (seen.has(id)) return curDepth;
        seen.add(id);
        let deepest = curDepth;
        for (const ch of childrenMap.get(id) ?? []) {
          deepest = Math.max(deepest, measureDown(ch, curDepth + 1, seen));
        }
        return deepest;
      };
      maxSubtreeDepth = measureDown(targetId, 1, new Set());
    }
    if (Number.isFinite(maxDepth) && maxSubtreeDepth > maxDepth) {
      throw new Error(`Hierarchy depth cannot exceed ${maxDepth} levels.`);
    }
    return {
      depth: 1,
      hierarchyPath: targetId ?? "",
    };
  }

  if (targetId && newParentId === targetId) {
    throw new Error(
      "A master cannot be its own parent (self-referencing cycle).",
    );
  }

  const parent = byId.get(newParentId);
  if (!parent) {
    throw new Error("Selected parent master was not found.");
  }

  const chain: string[] = [];
  const visited = new Set<string>();
  let cur: T | undefined = parent;
  while (cur) {
    if (targetId && cur.id === targetId) {
      throw new Error(
        "Circular hierarchy detected: selected parent is a descendant of this record.",
      );
    }
    if (visited.has(cur.id)) {
      throw new Error(
        "Existing circular hierarchy detected in ancestor chain.",
      );
    }
    visited.add(cur.id);
    chain.unshift(cur.id);
    cur = cur.parentId ? byId.get(cur.parentId) : undefined;
  }

  const depth = chain.length + 1;
  if (Number.isFinite(maxDepth) && depth > maxDepth) {
    throw new Error(
      `Hierarchy depth (${depth}) exceeds the maximum allowed ${maxDepth} levels.`,
    );
  }

  if (targetId) {
    const childrenMap = new Map<string, string[]>();
    for (const n of nodes) {
      if (n.parentId) {
        const list = childrenMap.get(n.parentId) ?? [];
        list.push(n.id);
        childrenMap.set(n.parentId, list);
      }
    }
    const measureSubtreeHeight = (
      id: string,
      offset: number,
      seen: Set<string>,
    ): number => {
      if (seen.has(id)) return offset;
      seen.add(id);
      let maxOffset = offset;
      for (const ch of childrenMap.get(id) ?? []) {
        maxOffset = Math.max(
          maxOffset,
          measureSubtreeHeight(ch, offset + 1, seen),
        );
      }
      return maxOffset;
    };
    const subtreeOffset = measureSubtreeHeight(targetId, 0, new Set());
    if (Number.isFinite(maxDepth) && depth + subtreeOffset > maxDepth) {
      throw new Error(
        `Moving this node would push a child sub-branch to depth ${depth + subtreeOffset} (max ${maxDepth} levels).`,
      );
    }
  }

  return {
    depth,
    hierarchyPath: targetId
      ? `${chain.join("/")}/${targetId}`
      : chain.join("/"),
  };
}

export function buildHierarchyTree<T extends HierarchyNodeInput>(
  nodes: readonly T[],
): HierarchyResolvedNode<T>[] {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const childrenMap = new Map<string | null, T[]>();
  for (const n of nodes) {
    const key = n.parentId && byId.has(n.parentId) ? n.parentId : null;
    const list = childrenMap.get(key) ?? [];
    list.push(n);
    childrenMap.set(key, list);
  }

  const result: HierarchyResolvedNode<T>[] = [];
  const visited = new Set<string>();

  function visit(node: T, parentPath: string, depth: number) {
    if (visited.has(node.id)) return;
    visited.add(node.id);
    const path = parentPath ? `${parentPath}/${node.id}` : node.id;
    const directChildren = (childrenMap.get(node.id) ?? []).sort((a, b) =>
      a.name.localeCompare(b.name),
    );
    result.push({
      node,
      depth,
      hierarchyPath: path,
      childrenIds: directChildren.map((c) => c.id),
    });
    for (const child of directChildren) {
      visit(child, path, depth + 1);
    }
  }

  const roots = (childrenMap.get(null) ?? []).sort((a, b) =>
    a.name.localeCompare(b.name),
  );
  for (const root of roots) {
    visit(root, "", 1);
  }
  for (const n of nodes) {
    if (!visited.has(n.id)) visit(n, "", 1);
  }

  return result;
}

export interface GodownRollupNode {
  id: string;
  parentId: string | null;
  rollupToParentReports: boolean;
  directQty: string;
  directValue: string;
}

export function computeGodownRollupTotals(
  godowns: readonly GodownRollupNode[],
): Map<
  string,
  {
    directQty: string;
    directValue: string;
    totalQty: string;
    totalValue: string;
  }
> {
  const byId = new Map(godowns.map((g) => [g.id, g]));
  const totals = new Map<
    string,
    {
      directQty: Decimal;
      directValue: Decimal;
      totalQty: Decimal;
      totalValue: Decimal;
    }
  >();

  for (const g of godowns) {
    const dq = new Decimal(g.directQty || "0");
    const dv = new Decimal(g.directValue || "0");
    totals.set(g.id, {
      directQty: dq,
      directValue: dv,
      totalQty: dq,
      totalValue: dv,
    });
  }

  for (const g of godowns) {
    if (!g.rollupToParentReports || !g.parentId) continue;
    const dq = new Decimal(g.directQty || "0");
    const dv = new Decimal(g.directValue || "0");
    if (dq.isZero() && dv.isZero()) continue;

    let curId: string | null = g.parentId;
    const seen = new Set<string>([g.id]);
    while (curId && !seen.has(curId)) {
      seen.add(curId);
      const pTotal = totals.get(curId);
      if (pTotal) {
        pTotal.totalQty = pTotal.totalQty.plus(dq);
        pTotal.totalValue = pTotal.totalValue.plus(dv);
      }
      const parentNode = byId.get(curId);
      if (!parentNode || !parentNode.rollupToParentReports) break;
      curId = parentNode.parentId;
    }
  }

  const out = new Map<
    string,
    {
      directQty: string;
      directValue: string;
      totalQty: string;
      totalValue: string;
    }
  >();
  for (const [id, v] of totals) {
    out.set(id, {
      directQty: v.directQty.toFixed(4),
      directValue: v.directValue.toFixed(2),
      totalQty: v.totalQty.toFixed(4),
      totalValue: v.totalValue.toFixed(2),
    });
  }
  return out;
}

export interface UnitLike {
  id: string;
  symbol: string | null;
  name: string;
  isSimple: boolean;
  baseUnitId: string | null;
  secondaryUnitId: string | null;
  conversion: string | null;
}

export function validateCompoundUnitGraph(
  units: readonly UnitLike[],
  candidate: {
    unitId?: string | null;
    baseUnitId: string | null;
    secondaryUnitId: string | null;
    conversion: string | null;
  },
): void {
  const { unitId, baseUnitId, secondaryUnitId, conversion } = candidate;
  if (!baseUnitId || !secondaryUnitId) {
    throw new Error(
      "Compound unit requires both a Base Unit and a Secondary Unit.",
    );
  }
  if (baseUnitId === secondaryUnitId) {
    throw new Error("Base Unit and Secondary Unit cannot be the same unit.");
  }
  if (unitId && (baseUnitId === unitId || secondaryUnitId === unitId)) {
    throw new Error(
      "A compound unit cannot reference itself as its Base or Secondary unit.",
    );
  }

  const conv = new Decimal(conversion || "0");
  if (!conv.isFinite() || conv.lte(0)) {
    throw new Error(
      "Compound conversion factor must be a positive number > 0.",
    );
  }

  const byId = new Map(units.map((u) => [u.id, u]));
  const baseUnit = byId.get(baseUnitId);
  const secUnit = byId.get(secondaryUnitId);
  if (!baseUnit || !secUnit) {
    throw new Error("Selected Base or Secondary unit does not exist.");
  }
  if (!baseUnit.isSimple || !secUnit.isSimple) {
    throw new Error("Base Unit and Secondary Unit must be a simple unit.");
  }
}

export function convertAltQtyToPrimary(
  altQty: string | number,
  numerator: string | number,
  denominator: string | number,
  precision = 4,
): string {
  const qty = new Decimal(altQty || 0);
  const num = new Decimal(numerator || 0);
  const den = new Decimal(denominator || 0);
  if (den.lte(0) || num.lte(0)) {
    throw new Error(
      "Unit conversion ratio numerator and denominator must both be > 0.",
    );
  }
  return qty.times(num).div(den).toFixed(precision);
}

export interface StockGroupTaxLike {
  id: string;
  name: string;
  parentId: string | null;
  defaultHsnSac?: string | null;
  defaultGstTaxability?: string | null;
  defaultGstRate?: string | null;
  defaultValuationMethod?: string | null;
  defaultCostCentreId?: string | null;
  defaultProfitCentreId?: string | null;
}

export interface InheritedGroupCpcDefaults {
  defaultProfitCentreId: string | null;
  profitCentreSourceGroupName: string | null;
  defaultCostCentreId: string | null;
  costCentreSourceGroupName: string | null;
}

/**
 * Walks the stock group parent chain (leaf -> ancestor) to find the nearest
 * inherited Cost Centre and Profit Centre defaults.
 */
export function resolveInheritedGroupCpcDefaults(
  groups: readonly Pick<
    StockGroupTaxLike,
    "id" | "name" | "parentId" | "defaultCostCentreId" | "defaultProfitCentreId"
  >[],
  groupId: string | null | undefined,
): InheritedGroupCpcDefaults {
  if (!groupId || groups.length === 0) {
    return {
      defaultProfitCentreId: null,
      profitCentreSourceGroupName: null,
      defaultCostCentreId: null,
      costCentreSourceGroupName: null,
    };
  }
  const byId = new Map(groups.map((g) => [g.id, g]));
  let defaultProfitCentreId: string | null = null;
  let profitCentreSourceGroupName: string | null = null;
  let defaultCostCentreId: string | null = null;
  let costCentreSourceGroupName: string | null = null;

  let cur = byId.get(groupId);
  const seen = new Set<string>();
  while (cur && !seen.has(cur.id)) {
    seen.add(cur.id);
    if (defaultProfitCentreId === null && cur.defaultProfitCentreId) {
      defaultProfitCentreId = cur.defaultProfitCentreId;
      profitCentreSourceGroupName = cur.name;
    }
    if (defaultCostCentreId === null && cur.defaultCostCentreId) {
      defaultCostCentreId = cur.defaultCostCentreId;
      costCentreSourceGroupName = cur.name;
    }
    if (defaultProfitCentreId && defaultCostCentreId) break;
    cur = cur.parentId ? byId.get(cur.parentId) : undefined;
  }

  return {
    defaultProfitCentreId,
    profitCentreSourceGroupName,
    defaultCostCentreId,
    costCentreSourceGroupName,
  };
}

export function resolveInheritedGroupDefaults(
  groups: readonly StockGroupTaxLike[],
  groupId: string | null | undefined,
): {
  hsnSac: string | null;
  gstTaxability: string | null;
  gstRate: string | null;
  defaultGstRate: string | null;
  valuationMethod: string | null;
  sourceGroupName: string | null;
} {
  if (!groupId) {
    return {
      hsnSac: null,
      gstTaxability: null,
      gstRate: null,
      defaultGstRate: null,
      valuationMethod: null,
      sourceGroupName: null,
    };
  }
  const byId = new Map(groups.map((g) => [g.id, g]));
  let hsnSac: string | null = null;
  let gstTaxability: string | null = null;
  let gstRate: string | null = null;
  let valuationMethod: string | null = null;
  let sourceGroupName: string | null = null;

  let cur = byId.get(groupId);
  const seen = new Set<string>();
  while (cur && !seen.has(cur.id)) {
    seen.add(cur.id);
    if (hsnSac === null && cur.defaultHsnSac) {
      hsnSac = cur.defaultHsnSac;
      sourceGroupName ??= cur.name;
    }
    if (gstTaxability === null && cur.defaultGstTaxability) {
      gstTaxability = cur.defaultGstTaxability;
      sourceGroupName ??= cur.name;
    }
    if (
      gstRate === null &&
      cur.defaultGstRate !== null &&
      cur.defaultGstRate !== undefined
    ) {
      gstRate = cur.defaultGstRate;
      sourceGroupName ??= cur.name;
    }
    if (valuationMethod === null && cur.defaultValuationMethod) {
      valuationMethod = cur.defaultValuationMethod;
    }
    if (hsnSac && gstTaxability && gstRate && valuationMethod) break;
    cur = cur.parentId ? byId.get(cur.parentId) : undefined;
  }

  return {
    hsnSac,
    gstTaxability,
    gstRate,
    defaultGstRate: gstRate,
    valuationMethod,
    sourceGroupName,
  };
}

export function resolveRateSlabForUnitPrice<T extends ItemTaxSlabInput>(
  slabs: readonly T[],
  unitPricePaise: number,
): T | null {
  if (!slabs || slabs.length === 0) {
    return null;
  }
  const sorted = [...slabs].sort((a, b) => a.minRatePaise - b.minRatePaise);
  for (const s of sorted) {
    const withinLower = unitPricePaise >= s.minRatePaise;
    const withinUpper =
      s.maxRatePaise === null || unitPricePaise <= s.maxRatePaise;
    if (withinLower && withinUpper) {
      return s;
    }
  }
  return sorted[sorted.length - 1] ?? null;
}

/**
 * Builds deterministic human-readable hierarchy paths (e.g. `Electronics > Cables > Copper`)
 * for all nodes in a master tree using `separator` (`" > "` by default).
 */
export function buildFullPathMap<T extends HierarchyNodeInput>(
  nodes: readonly T[],
  separator = HIERARCHY_PATH_SEPARATOR,
): Map<string, string> {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const result = new Map<string, string>();

  for (const node of nodes) {
    const segments: string[] = [];
    const seen = new Set<string>();
    let cur: T | undefined = node;
    while (cur && !seen.has(cur.id)) {
      seen.add(cur.id);
      segments.unshift(cur.name.trim());
      cur = cur.parentId ? byId.get(cur.parentId) : undefined;
    }
    result.set(node.id, segments.join(separator));
  }

  return result;
}

/**
 * Computes the human-readable full path for a single node (e.g. `Primary > Electricals > Wires`).
 */
export function buildFullHierarchyPath<T extends HierarchyNodeInput>(
  nodes: readonly T[],
  targetId: string,
  separator = HIERARCHY_PATH_SEPARATOR,
): string {
  const map = buildFullPathMap(nodes, separator);
  return map.get(targetId) ?? "";
}

/**
 * Splits a user-entered or spreadsheet hierarchy path into ordered segment names.
 */
export function parseHierarchyPathSegments(
  rawPath: string | null | undefined,
  separator = HIERARCHY_PATH_SEPARATOR,
): string[] {
  if (!rawPath) return [];
  return rawPath
    .split(separator.trim())
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

export interface ItemUnitConversionCandidate {
  altUnitId: string;
  baseUnitId?: string | null;
  parentUnitId?: string | null;
  parentFactor?: string | null;
  purchaseRate?: string | null;
  salesRate?: string | null;
  factor: string;
  role?: "both" | "purchase" | "sales" | "packaging" | string | null;
  sortOrder?: number;
}

export function normalizeItemUnitRole(
  raw: string | null | undefined,
): "both" | "purchase" | "sales" | "packaging" {
  const s = (raw ?? "").trim().toLowerCase();
  if (
    !s ||
    s === "both" ||
    s === "sales & purchase" ||
    s === "sales and purchase" ||
    s === "all"
  ) {
    return "both";
  }
  if (
    s === "purchase" ||
    s === "purchase only" ||
    s === "purchasing" ||
    s === "buy"
  ) {
    return "purchase";
  }
  if (s === "sales" || s === "sale" || s === "sales only" || s === "sell") {
    return "sales";
  }
  if (
    s === "packaging" ||
    s === "packaging / reporting" ||
    s === "packaging/reporting" ||
    s === "reporting" ||
    s === "pack"
  ) {
    return "packaging";
  }
  throw new Error(
    `Invalid alternate unit role "${raw}". Use "Sales & Purchase", "Purchase only", "Sales only", or "Packaging".`,
  );
}

/**
 * Validates normalized item alternate-unit conversions:
 * - Explicit semantics: `1 alt_unit = factor × base_unit`
 * - `factor > 0` with at most 6 decimal places
 * - Valid role (`both`, `purchase`, `sales`, `packaging`)
 * - No self-conversion (`altUnitId !== baseUnitId`)
 * - No duplicate `altUnitId` rows on the same item
 * - No circular conversion chains
 */
export function validateItemUnitConversions(
  itemBaseUnitId: string | null | undefined,
  candidates: readonly ItemUnitConversionCandidate[],
): Array<{
  altUnitId: string;
  baseUnitId: string;
  parentUnitId: string | null;
  parentFactor: string | null;
  purchaseRate: string | null;
  salesRate: string | null;
  factor: string;
  role: "both" | "purchase" | "sales" | "packaging";
  sortOrder: number;
}> {
  if (candidates.length === 0) return [];
  if (!itemBaseUnitId) {
    throw new Error(
      "Select a Base Unit on the item before defining alternate unit conversions.",
    );
  }

  const seenAltIds = new Set<string>();
  const edges = new Map<string, string>();
  const parentEdges = new Map<string, string>();
  const normalized: Array<{
    altUnitId: string;
    baseUnitId: string;
    parentUnitId: string | null;
    parentFactor: string | null;
    purchaseRate: string | null;
    salesRate: string | null;
    factor: string;
    role: "both" | "purchase" | "sales" | "packaging";
    sortOrder: number;
  }> = [];

  for (let idx = 0; idx < candidates.length; idx += 1) {
    const row = candidates[idx]!;
    const altId = row.altUnitId?.trim();
    const rowBaseId: string = (
      row.baseUnitId?.trim() ||
      itemBaseUnitId ||
      ""
    ).trim();
    if (!altId) {
      throw new Error("Choose an alternate unit for each conversion row.");
    }
    if (altId === itemBaseUnitId || altId === rowBaseId) {
      throw new Error(
        "Alternate unit cannot be the same as the item's base unit.",
      );
    }
    if (seenAltIds.has(altId)) {
      throw new Error(
        "Each alternate unit can appear only once per item conversion list.",
      );
    }
    seenAltIds.add(altId);

    const parsedFactor = itemUnitFactorSchema.safeParse(
      String(row.factor ?? "").trim(),
    );
    if (!parsedFactor.success) {
      throw new Error(
        parsedFactor.error.issues[0]?.message ??
          "Conversion factor must be greater than 0 with up to 6 decimal places.",
      );
    }
    const factorDec = new Decimal(parsedFactor.data);
    if (
      !factorDec.isFinite() ||
      factorDec.lte(0) ||
      factorDec.decimalPlaces() > 6
    ) {
      throw new Error(
        "Conversion factor must be greater than 0 with up to 6 decimal places.",
      );
    }

    // Cycle check in unit conversion edges (in case chained baseUnitIds are passed)
    edges.set(altId, rowBaseId);
    const chain = new Set<string>([altId]);
    let walk: string | undefined = rowBaseId;
    while (walk) {
      if (chain.has(walk)) {
        throw new Error(
          "Circular unit conversion detected between alternate and base units.",
        );
      }
      chain.add(walk);
      walk = edges.get(walk);
    }

    const parentUnitId = row.parentUnitId?.trim() || null;
    if (parentUnitId === altId) {
      throw new Error(
        "Parent conversion unit cannot be the same as the alternate unit.",
      );
    }
    let normalizedParentFactor: string | null = null;
    if (parentUnitId && parentUnitId !== itemBaseUnitId) {
      const pfRaw = String(row.parentFactor ?? "").trim();
      if (pfRaw) {
        const parsedPf = itemUnitFactorSchema.safeParse(pfRaw);
        if (!parsedPf.success) {
          throw new Error(
            parsedPf.error.issues[0]?.message ??
              "Chained conversion step factor must be > 0 with up to 6 decimals.",
          );
        }
        normalizedParentFactor = new Decimal(parsedPf.data).toFixed(6);
      }
      parentEdges.set(altId, parentUnitId);
      const pChain = new Set<string>([altId]);
      let pWalk: string | undefined = parentUnitId;
      while (pWalk) {
        if (pChain.has(pWalk)) {
          throw new Error("Circular parent unit conversion chain detected.");
        }
        pChain.add(pWalk);
        pWalk = parentEdges.get(pWalk);
      }
    }

    const cleanRate = (
      raw: string | null | undefined,
      label: string,
    ): string | null => {
      const trimmed = (raw ?? "").trim();
      if (!trimmed) return null;
      let d: Decimal;
      try {
        d = new Decimal(trimmed);
      } catch {
        throw new Error(`${label} must be a valid decimal amount.`);
      }
      if (!d.isFinite() || d.lt(0)) {
        throw new Error(`${label} cannot be negative.`);
      }
      return d.toFixed(2);
    };

    normalized.push({
      altUnitId: altId,
      baseUnitId: rowBaseId,
      parentUnitId:
        parentUnitId && parentUnitId !== itemBaseUnitId ? parentUnitId : null,
      parentFactor:
        parentUnitId && parentUnitId !== itemBaseUnitId
          ? normalizedParentFactor
          : null,
      purchaseRate: cleanRate(row.purchaseRate, "Unit purchase rate"),
      salesRate: cleanRate(row.salesRate, "Unit sales rate"),
      factor: factorDec.toFixed(6),
      role: normalizeItemUnitRole(row.role),
      sortOrder: row.sortOrder ?? idx,
    });
  }

  return normalized;
}

/**
 * Validates default purchase and sales units against the item's Base Unit and
 * configured Alternate Unit roles (`both`, `purchase`, `sales`, `packaging`).
 */
export function validateDefaultTransactionUnits(params: {
  baseUnitId: string | null | undefined;
  conversions: ReadonlyArray<{
    altUnitId: string;
    role?: "both" | "purchase" | "sales" | "packaging" | string | null;
  }>;
  defaultPurchaseUnitId?: string | null;
  defaultSalesUnitId?: string | null;
}): { valid: boolean; errors: Record<string, string> } {
  const errors: Record<string, string> = {};
  const baseId = params.baseUnitId?.trim() || null;
  const purchaseUnitId = params.defaultPurchaseUnitId?.trim() || null;
  const salesUnitId = params.defaultSalesUnitId?.trim() || null;

  const convRoleByUnitId = new Map<
    string,
    "both" | "purchase" | "sales" | "packaging"
  >();
  for (const c of params.conversions) {
    if (c.altUnitId?.trim()) {
      convRoleByUnitId.set(c.altUnitId.trim(), normalizeItemUnitRole(c.role));
    }
  }

  if (purchaseUnitId && purchaseUnitId !== baseId) {
    const role = convRoleByUnitId.get(purchaseUnitId);
    if (!role) {
      errors.defaultPurchaseUnitId =
        "Default purchase unit must be the Base Unit or one of this item's Alternate Units.";
    } else if (role !== "both" && role !== "purchase") {
      errors.defaultPurchaseUnitId =
        "Selected unit role is restricted and cannot be used as the Default Purchase Unit.";
    }
  }

  if (salesUnitId && salesUnitId !== baseId) {
    const role = convRoleByUnitId.get(salesUnitId);
    if (!role) {
      errors.defaultSalesUnitId =
        "Default sales unit must be the Base Unit or one of this item's Alternate Units.";
    } else if (role !== "both" && role !== "sales") {
      errors.defaultSalesUnitId =
        "Selected unit role is restricted and cannot be used as the Default Sales Unit.";
    }
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
  };
}

/** Converts an alternate-unit quantity into base-unit quantity (`qty * factor`, `1 alt = factor × base`). */
export function convertAltToBaseQty(
  altQty: string | number,
  factor: string | number,
  precision = 6,
): string {
  const q = new Decimal(altQty || "0");
  const f = new Decimal(factor || "0");
  if (!f.isFinite() || f.lte(0)) {
    throw new Error("Conversion factor must be > 0.");
  }
  return q.times(f).toFixed(precision);
}

/** Converts a base-unit quantity into alternate-unit quantity (`qty / factor`, `1 alt = factor × base`). */
export function convertBaseToAltQty(
  baseQty: string | number,
  factor: string | number,
  precision = 6,
): string {
  const q = new Decimal(baseQty || "0");
  const f = new Decimal(factor || "0");
  if (!f.isFinite() || f.lte(0)) {
    throw new Error("Conversion factor must be > 0.");
  }
  return q.div(f).toFixed(precision);
}
