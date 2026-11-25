import Decimal from "decimal.js";
import { MAX_MASTER_HIERARCHY_DEPTH, type ItemTaxSlabInput } from "./masters-hierarchy";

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
      const measureDown = (id: string, curDepth: number, seen: Set<string>): number => {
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
    if (maxSubtreeDepth > maxDepth) {
      throw new Error(
        `Hierarchy depth cannot exceed ${maxDepth} levels.`,
      );
    }
    return {
      depth: 1,
      hierarchyPath: targetId ?? "",
    };
  }

  if (targetId && newParentId === targetId) {
    throw new Error("A master cannot be its own parent (self-referencing cycle).");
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
      throw new Error("Existing circular hierarchy detected in ancestor chain.");
    }
    visited.add(cur.id);
    chain.unshift(cur.id);
    cur = cur.parentId ? byId.get(cur.parentId) : undefined;
  }

  const depth = chain.length + 1;
  if (depth > maxDepth) {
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
    const measureSubtreeHeight = (id: string, offset: number, seen: Set<string>): number => {
      if (seen.has(id)) return offset;
      seen.add(id);
      let maxOffset = offset;
      for (const ch of childrenMap.get(id) ?? []) {
        maxOffset = Math.max(maxOffset, measureSubtreeHeight(ch, offset + 1, seen));
      }
      return maxOffset;
    };
    const subtreeOffset = measureSubtreeHeight(targetId, 0, new Set());
    if (depth + subtreeOffset > maxDepth) {
      throw new Error(
        `Moving this node would push a child sub-branch to depth ${depth + subtreeOffset} (max ${maxDepth} levels).`,
      );
    }
  }

  return {
    depth,
    hierarchyPath: targetId ? `${chain.join("/")}/${targetId}` : chain.join("/"),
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
    throw new Error("Compound unit requires both a Base Unit and a Secondary Unit.");
  }
  if (baseUnitId === secondaryUnitId) {
    throw new Error("Base Unit and Secondary Unit cannot be the same unit.");
  }
  if (unitId && (baseUnitId === unitId || secondaryUnitId === unitId)) {
    throw new Error("A compound unit cannot reference itself as its Base or Secondary unit.");
  }

  const conv = new Decimal(conversion || "0");
  if (!conv.isFinite() || conv.lte(0)) {
    throw new Error("Compound conversion factor must be a positive number > 0.");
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
    throw new Error("Unit conversion ratio numerator and denominator must both be > 0.");
  }
  return qty.times(num).div(den).toFixed(precision);
}

export interface StockGroupTaxLike {
  id: string;
  name: string;
  parentId: string | null;
  defaultHsnSac: string | null;
  defaultGstTaxability: string | null;
  defaultGstRate: string | null;
  defaultValuationMethod: string | null;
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
    if (gstRate === null && cur.defaultGstRate !== null && cur.defaultGstRate !== undefined) {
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
    const withinUpper = s.maxRatePaise === null || unitPricePaise <= s.maxRatePaise;
    if (withinLower && withinUpper) {
      return s;
    }
  }
  return sorted[sorted.length - 1] ?? null;
}
