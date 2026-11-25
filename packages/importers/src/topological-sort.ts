export interface TopologicalNodeInput<T> {
  rowNumber: number;
  name: string;
  parentName: string | null;
  payload: T;
}

export interface TopologicalSortResult<T> {
  ordered: Array<TopologicalNodeInput<T>>;
  cycleRows: Array<{
    rowNumber: number;
    name: string;
    parentName: string;
    reason: string;
  }>;
}

/**
 * Topologically orders hierarchical master import rows so parent records
 * are committed before child records regardless of spreadsheet row order.
 * Detects self-parenting and multi-node cycles (e.g. A -> B -> A).
 */
export function sortHierarchicalImportRows<T>(
  nodes: ReadonlyArray<TopologicalNodeInput<T>>,
): TopologicalSortResult<T> {
  const byNormName = new Map<string, TopologicalNodeInput<T>>();
  for (const node of nodes) {
    const key = node.name.trim().toLowerCase();
    if (key && !byNormName.has(key)) {
      byNormName.set(key, node);
    }
  }

  const cycleRows: TopologicalSortResult<T>["cycleRows"] = [];
  const childrenByParent = new Map<string, TopologicalNodeInput<T>[]>();
  const inDegree = new Map<string, number>();

  for (const node of nodes) {
    const key = node.name.trim().toLowerCase();
    inDegree.set(key, 0);
  }

  for (const node of nodes) {
    const key = node.name.trim().toLowerCase();
    const pKey = (node.parentName ?? "").trim().toLowerCase();
    if (!pKey) continue;
    if (pKey === key) {
      cycleRows.push({
        rowNumber: node.rowNumber,
        name: node.name,
        parentName: node.parentName ?? node.name,
        reason: `Row ${node.rowNumber}: "${node.name}" cannot list itself as parent.`,
      });
      continue;
    }
    if (byNormName.has(pKey)) {
      const list = childrenByParent.get(pKey) ?? [];
      list.push(node);
      childrenByParent.set(pKey, list);
      inDegree.set(key, (inDegree.get(key) ?? 0) + 1);
    }
  }

  const cycleSet = new Set(cycleRows.map((c) => c.name.trim().toLowerCase()));
  const queue: TopologicalNodeInput<T>[] = [];
  for (const node of nodes) {
    const key = node.name.trim().toLowerCase();
    if (cycleSet.has(key)) continue;
    if ((inDegree.get(key) ?? 0) === 0) {
      queue.push(node);
    }
  }

  const ordered: Array<TopologicalNodeInput<T>> = [];
  const emitted = new Set<string>();

  while (queue.length > 0) {
    const current = queue.shift()!;
    const cKey = current.name.trim().toLowerCase();
    if (emitted.has(cKey)) continue;
    emitted.add(cKey);
    ordered.push(current);

    for (const child of childrenByParent.get(cKey) ?? []) {
      const chKey = child.name.trim().toLowerCase();
      if (cycleSet.has(chKey)) continue;
      const remaining = (inDegree.get(chKey) ?? 1) - 1;
      inDegree.set(chKey, remaining);
      if (remaining === 0) {
        queue.push(child);
      }
    }
  }

  // Any remaining non-emitted non-self-cycle nodes are part of a cycle
  for (const node of nodes) {
    const key = node.name.trim().toLowerCase();
    if (!emitted.has(key) && !cycleSet.has(key)) {
      cycleRows.push({
        rowNumber: node.rowNumber,
        name: node.name,
        parentName: node.parentName ?? "",
        reason: `Row ${node.rowNumber}: Circular hierarchy detected involving "${node.name}" and "${node.parentName}".`,
      });
    }
  }

  return { ordered, cycleRows };
}
