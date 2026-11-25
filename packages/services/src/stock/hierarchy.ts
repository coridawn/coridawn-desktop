import Decimal from "decimal.js";
import {
  GODOWN_TYPES,
  ITEM_GST_APPLICABILITY,
  ITEM_ITC_ELIGIBILITY,
  MAX_MASTER_HIERARCHY_DEPTH,
  OFFICIAL_GST_UQC_LIST,
  TAX_CALCULATION_TYPES,
  VALUATION_METHODS,
  type ItemTaxSlabInput,
} from "@indisoftpro/contracts";

export {
  GODOWN_TYPES,
  ITEM_GST_APPLICABILITY,
  ITEM_ITC_ELIGIBILITY,
  OFFICIAL_GST_UQC_LIST,
  TAX_CALCULATION_TYPES,
  VALUATION_METHODS,
};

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

/**
 * Validates that assigning `parentId` to `nodeId` does not create a self-parent,
 * ancestor/descendant cycle, or exceed `MAX_MASTER_HIERARCHY_DEPTH` (6 levels).
 */
export function assertNoHierarchyCycleAndDepth<T extends HierarchyNodeInput>(
  nodes: readonly T[],
  nodeId: string,
  proposedParentId: string | null,
  maxDepth = MAX_MASTER_HIERARCHY_DEPTH,
): { depth: number; hierarchyPath: string } {
  if (!proposedParentId) {
    const childSubtreeHeight = getMaxDescendantHeight(nodes, nodeId);
    if (1 + childSubtreeHeight > maxDepth) {
      throw new Error(
        `Hierarchy depth exceeds maximum of ${maxDepth} levels.`,
      );
    }
    return { depth: 1, hierarchyPath: nodeId };
  }

  if (proposedParentId === nodeId) {
    throw new Error("A master record cannot be its own parent.");
  }

  const byId = new Map(nodes.map((n) => [n.id, n]));
  const chain: string[] = [];
  const visited = new Set<string>([nodeId]);

  let cursor: string | null = proposedParentId;
  while (cursor) {
    if (visited.has(cursor)) {
      throw new Error(
        "Circular parent hierarchy detected (ancestor/descendant loop is not allowed).",
      );
    }
    visited.add(cursor);
    const parent = byId.get(cursor);
    if (!parent) {
      throw new Error("Selected parent record does not exist.");
    }
    chain.unshift(parent.id);
    cursor = parent.parentId;
  }

  const depth = chain.length + 1;
  const childSubtreeHeight = getMaxDescendantHeight(nodes, nodeId);
  if (depth + childSubtreeHeight > maxDepth) {
    throw new Error(
      `Moving this node would exceed the maximum hierarchy depth of ${maxDepth} levels.`,
    );
  }

  return {
    depth,
    hierarchyPath: [...chain, nodeId].join("/"),
  };
}

function getMaxDescendantHeight<T extends HierarchyNodeInput>(
  nodes: readonly T[],
  rootId: string,
): number {
  const childrenByParent = new Map<string, string[]>();
  for (const n of nodes) {
    if (n.parentId) {
      const list = childrenByParent.get(n.parentId) ?? [];
      list.push(n.id);
      childrenByParent.set(n.parentId, list);
    }
  }

  let maxH = 0;
  const stack: Array<{ id: string; h: number }> = [{ id: rootId, h: 0 }];
  const seen = new Set<string>();
  while (stack.length > 0) {
    const cur = stack.pop()!;
    if (seen.has(cur.id)) continue;
    seen.add(cur.id);
    if (cur.h > maxH) maxH = cur.h;
    const children = childrenByParent.get(cur.id) ?? [];
    for (const cid of children) {
      stack.push({ id: cid, h: cur.h + 1 });
    }
  }
  return maxH;
}

/**
 * Computes full `hierarchyPath` and `depth` for every node in a tree,
 * returning nodes in topological parent-before-child order.
 */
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
  // Orphan fallback (in case of corrupted cycle in legacy data)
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

/**
 * Aggregates direct stock quantities & values upward into parent godowns
 * when `rollupToParentReports === true`. Returns a map `godownId -> { totalQty, totalValue }`.
 */
export function computeGodownRollupTotals(
  godowns: readonly GodownRollupNode[],
): Map<string, { directQty: string; directValue: string; totalQty: string; totalValue: string }> {
  const byId = new Map(godowns.map((g) => [g.id, g]));
  const totals = new Map<
    string,
    { directQty: Decimal; directValue: Decimal; totalQty: Decimal; totalValue: Decimal }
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
    { directQty: string; directValue: string; totalQty: string; totalValue: string }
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
  name: string;
  symbol: string | null;
  isSimple: boolean;
  baseUnitId: string | null;
  secondaryUnitId: string | null;
  conversion: string | null;
}

/**
 * Validates compound unit definition:
 * - Primary and secondary units must exist and be different
 * - Rejects circular unit references and ambiguous nested compound-of-compound chains
 *   unless explicitly normalized to simple base units.
 */
export function validateCompoundUnitGraph(
  units: readonly UnitLike[],
  input: {
    editingUnitId?: string;
    baseUnitId: string;
    secondaryUnitId: string;
    conversion: string;
  },
): { normalizedToBaseFactor: string } {
  const factor = new Decimal(input.conversion);
  if (!factor.isFinite() || factor.lte(0)) {
    throw new Error("Compound unit conversion factor must be greater than zero.");
  }
  if (input.baseUnitId === input.secondaryUnitId) {
    throw new Error("Primary and secondary units cannot be the same.");
  }
  if (
    input.editingUnitId &&
    (input.baseUnitId === input.editingUnitId ||
      input.secondaryUnitId === input.editingUnitId)
  ) {
    throw new Error("A compound unit cannot reference itself.");
  }

  const byId = new Map(units.map((u) => [u.id, u]));
  const primary = byId.get(input.baseUnitId);
  const secondary = byId.get(input.secondaryUnitId);
  if (!primary || !secondary) {
    throw new Error("Selected base or secondary unit was not found.");
  }
  if (!primary.isSimple) {
    throw new Error(
      `Primary unit "${primary.name}" must be a simple unit (cannot nest compound primary units).`,
    );
  }
  if (!secondary.isSimple) {
    // Normalize compound secondary unit cleanly (e.g. 1 Carton = 10 Boxes where 1 Box = 12 Pcs => 120 Pcs)
    const secFactor = new Decimal(secondary.conversion || "0");
    if (!secondary.baseUnitId || !secondary.secondaryUnitId || secFactor.lte(0)) {
      throw new Error(
        `Secondary unit "${secondary.name}" has an incomplete compound definition.`,
      );
    }
    const secBase = byId.get(secondary.baseUnitId);
    const secLeaf = byId.get(secondary.secondaryUnitId);
    if (!secBase?.isSimple || !secLeaf?.isSimple) {
      throw new Error(
        "Compound units deeper than 2 levels are ambiguous and not supported. Normalize to a simple base unit.",
      );
    }
    return {
      normalizedToBaseFactor: factor.times(secFactor).toFixed(6),
    };
  }

  return { normalizedToBaseFactor: factor.toFixed(6) };
}

/**
 * Converts a quantity from alternate unit to primary unit using
 * `altUnitNumerator / altUnitDenominator` (e.g. 1 BOX = 12 PCS => num=12, den=1).
 */
export function convertAltQtyToPrimary(
  altQty: string | number,
  numerator: string | number,
  denominator: string | number = "1",
): string {
  const q = new Decimal(altQty);
  const num = new Decimal(numerator);
  const den = new Decimal(denominator);
  if (num.lte(0) || den.lte(0)) {
    throw new Error("Alternate unit conversion ratio must be positive.");
  }
  return q.times(num).dividedBy(den).toFixed(4);
}

export interface StockGroupTaxLike {
  id: string;
  name: string;
  parentId: string | null;
  defaultHsnSac?: string | null;
  defaultGstTaxability?: string | null;
  defaultGstRate?: string | null;
  defaultValuationMethod?: string | null;
}

/**
 * Walks up the Stock Group tree to resolve inherited GST/HSN/Valuation defaults
 * when an item leaves them unset.
 */
export function resolveInheritedGroupDefaults(
  groups: readonly StockGroupTaxLike[],
  groupId: string | null | undefined,
): {
  hsnSac: string | null;
  gstTaxability: string | null;
  gstRate: string | null;
  valuationMethod: string | null;
  sourceGroupName: string | null;
} {
  if (!groupId) {
    return {
      hsnSac: null,
      gstTaxability: null,
      gstRate: null,
      valuationMethod: null,
      sourceGroupName: null,
    };
  }
  const byId = new Map(groups.map((g) => [g.id, g]));
  let cur: StockGroupTaxLike | undefined = byId.get(groupId);
  const visited = new Set<string>();

  let hsnSac: string | null = null;
  let gstTaxability: string | null = null;
  let gstRate: string | null = null;
  let valuationMethod: string | null = null;
  let sourceGroupName: string | null = null;

  while (cur && !visited.has(cur.id)) {
    visited.add(cur.id);
    if (!hsnSac && cur.defaultHsnSac) {
      hsnSac = cur.defaultHsnSac;
      sourceGroupName ??= cur.name;
    }
    if (!gstTaxability && cur.defaultGstTaxability) {
      gstTaxability = cur.defaultGstTaxability;
      sourceGroupName ??= cur.name;
    }
    if (!gstRate && cur.defaultGstRate !== null && cur.defaultGstRate !== undefined) {
      gstRate = cur.defaultGstRate;
      sourceGroupName ??= cur.name;
    }
    if (!valuationMethod && cur.defaultValuationMethod) {
      valuationMethod = cur.defaultValuationMethod;
      sourceGroupName ??= cur.name;
    }
    cur = cur.parentId ? byId.get(cur.parentId) : undefined;
  }

  return { hsnSac, gstTaxability, gstRate, valuationMethod, sourceGroupName };
}

/**
 * Resolves the effective GST & Cess rate from value/rate-based slabs (`on_item_rate_slab`),
 * e.g., apparel <= ₹1000 @ 5% vs > ₹1000 @ 12%.
 */
export function resolveRateSlabForUnitPrice(
  slabs: readonly ItemTaxSlabInput[],
  unitRatePaise: number,
  asOfDate?: string | null,
): { gstRate: string; cessRate: string } | null {
  if (slabs.length === 0) return null;
  const eligible = slabs
    .filter((s) => !s.effectiveFrom || !asOfDate || s.effectiveFrom <= asOfDate)
    .sort((a, b) => a.minRatePaise - b.minRatePaise);

  for (const slab of eligible) {
    const withinMin = unitRatePaise >= slab.minRatePaise;
    const withinMax =
      slab.maxRatePaise === null || unitRatePaise <= slab.maxRatePaise;
    if (withinMin && withinMax) {
      return { gstRate: slab.gstRate, cessRate: slab.cessRate };
    }
  }
  return null;
}
