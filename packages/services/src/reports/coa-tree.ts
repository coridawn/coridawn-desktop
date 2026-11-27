import Decimal from "decimal.js";
import type { TrialBalanceRow } from "@indisoftpro/contracts";
import type { AccountGroupRow, LedgerRow } from "../accounts";

export type CoaRootBucket =
  | "assets"
  | "liabilities"
  | "equity"
  | "income"
  | "expenses";

export interface CoaBalanceColumns {
  openingSignedDr: string; // +Dr / -Cr decimal(18,2)
  openingDr: string;
  openingCr: string;
  periodDr: string;
  periodCr: string;
  closingSignedDr: string; // +Dr / -Cr decimal(18,2)
  closingDr: string;
  closingCr: string;
  displayAmount: string;
  displaySide: "Dr" | "Cr";
  normalSignedAmount: string;
}

export interface CoaLedgerNode extends CoaBalanceColumns {
  id: string;
  kind: "ledger";
  name: string;
  code: string | null;
  groupId: string;
  nature: string;
  rootBucket: CoaRootBucket;
  ledger: LedgerRow;
  isNonZero: boolean;
}

export interface CoaGroupNode extends CoaBalanceColumns {
  id: string;
  kind: "group";
  name: string;
  code: string | null;
  parentId: string | null;
  path: string;
  nature: string;
  rootBucket: CoaRootBucket;
  isPredefined: boolean;
  archivedAt: string | null;
  depth: number;
  directLedgerCount: number;
  subtreeLedgerCount: number;
  group: AccountGroupRow;
  children: CoaGroupNode[];
  ledgers: CoaLedgerNode[];
  isNonZero: boolean;
}

export interface CoaRootSummary extends CoaBalanceColumns {
  bucket: CoaRootBucket;
  normalSide: "Dr" | "Cr";
  groupCount: number;
  ledgerCount: number;
}

export interface CoaTreeRollupResult {
  roots: CoaGroupNode[];
  groupById: Record<string, CoaGroupNode>;
  summaries: Record<CoaRootBucket, CoaRootSummary>;
  totalClosingDr: string;
  totalClosingCr: string;
  trialBalanceClosingDr: string;
  trialBalanceClosingCr: string;
  varianceDr: string;
  varianceCr: string;
}

const ZERO_DEC = new Decimal(0);

export function classifyCoaRootBucket(nature: string): CoaRootBucket {
  const n = nature.trim().toLowerCase();
  if (n === "asset" || n === "assets") return "assets";
  if (n === "liability" || n === "liabilities") return "liabilities";
  if (n === "equity" || n === "capital") return "equity";
  if (n === "income" || n === "revenue") return "income";
  return "expenses";
}

export function normalSideForBucket(bucket: CoaRootBucket): "Dr" | "Cr" {
  return bucket === "assets" || bucket === "expenses" ? "Dr" : "Cr";
}

function formatColumns(
  openingSignedDr: Decimal,
  periodDr: Decimal,
  periodCr: Decimal,
  closingSignedDr: Decimal,
  bucket: CoaRootBucket,
): CoaBalanceColumns {
  const normalSide = normalSideForBucket(bucket);
  const openingDr = openingSignedDr.gte(0) ? openingSignedDr : ZERO_DEC;
  const openingCr = openingSignedDr.lt(0) ? openingSignedDr.abs() : ZERO_DEC;
  const closingDr = closingSignedDr.gte(0) ? closingSignedDr : ZERO_DEC;
  const closingCr = closingSignedDr.lt(0) ? closingSignedDr.abs() : ZERO_DEC;
  const displaySide: "Dr" | "Cr" = closingSignedDr.isZero()
    ? normalSide
    : closingSignedDr.lt(0)
      ? "Cr"
      : "Dr";
  const normalSigned =
    normalSide === "Cr" ? closingSignedDr.neg() : closingSignedDr;
  return {
    openingSignedDr: openingSignedDr.toFixed(2),
    openingDr: openingDr.toFixed(2),
    openingCr: openingCr.toFixed(2),
    periodDr: periodDr.toFixed(2),
    periodCr: periodCr.toFixed(2),
    closingSignedDr: closingSignedDr.toFixed(2),
    closingDr: closingDr.toFixed(2),
    closingCr: closingCr.toFixed(2),
    displayAmount: closingSignedDr.abs().toFixed(2),
    displaySide,
    normalSignedAmount: normalSigned.toFixed(2),
  };
}

/**
 * Pure recursive Decimal CoA tree builder with exact rollup across nested account groups
 * and zero-float reconciliation against Trial Balance rows (variance === "0.00").
 */
export function buildCoaTreeWithRollups(
  groups: readonly AccountGroupRow[],
  options?: {
    trialBalanceRows?: readonly TrialBalanceRow[];
    includeArchived?: boolean;
  },
): CoaTreeRollupResult {
  const includeArchived = options?.includeArchived ?? false;
  const activeGroups = groups.filter((g) => includeArchived || !g.archivedAt);
  const activeIds = new Set(activeGroups.map((g) => g.id));

  const tbByAccount = new Map<string, TrialBalanceRow>();
  let tbTotalDr = ZERO_DEC;
  let tbTotalCr = ZERO_DEC;
  for (const row of options?.trialBalanceRows ?? []) {
    tbByAccount.set(row.accountId, row);
    tbTotalDr = tbTotalDr.plus(row.closingDr || "0");
    tbTotalCr = tbTotalCr.plus(row.closingCr || "0");
  }

  const childrenByParent = new Map<string, AccountGroupRow[]>();
  const rootGroups: AccountGroupRow[] = [];
  for (const g of activeGroups) {
    if (g.parentId && activeIds.has(g.parentId)) {
      const arr = childrenByParent.get(g.parentId) ?? [];
      arr.push(g);
      childrenByParent.set(g.parentId, arr);
    } else {
      rootGroups.push(g);
    }
  }

  const sortGroups = (list: AccountGroupRow[]) =>
    list.sort(
      (a, b) =>
        (a.sortOrder ?? 0) - (b.sortOrder ?? 0) || a.name.localeCompare(b.name),
    );

  const groupById: Record<string, CoaGroupNode> = {};
  const visiting = new Set<string>();

  const buildNode = (g: AccountGroupRow, depth: number): CoaGroupNode => {
    visiting.add(g.id);
    const bucket = classifyCoaRootBucket(g.nature);

    let openingSignedDr = ZERO_DEC;
    let periodDr = ZERO_DEC;
    let periodCr = ZERO_DEC;
    let closingSignedDr = ZERO_DEC;

    const ledgerNodes: CoaLedgerNode[] = [];
    for (const l of g.ledgers) {
      if (!includeArchived && l.isArchived) continue;
      const tb = tbByAccount.get(l.id);

      let lOpenSigned: Decimal;
      let lPeriodDr: Decimal;
      let lPeriodCr: Decimal;
      let lCloseSigned: Decimal;

      if (tb) {
        lOpenSigned = new Decimal(tb.openingDr || "0").minus(
          tb.openingCr || "0",
        );
        lPeriodDr = new Decimal(tb.periodDr || "0");
        lPeriodCr = new Decimal(tb.periodCr || "0");
        lCloseSigned = new Decimal(tb.closingDr || "0").minus(
          tb.closingCr || "0",
        );
      } else {
        const openRaw = new Decimal(l.openingBalance || "0");
        lOpenSigned =
          l.openingBalanceType === "Cr" ? openRaw.neg() : openRaw;
        lPeriodDr = ZERO_DEC;
        lPeriodCr = ZERO_DEC;
        const closeRaw = new Decimal(l.netBalance ?? l.openingBalance ?? "0");
        const closeSide = l.netBalanceType ?? l.openingBalanceType;
        lCloseSigned = closeSide === "Cr" ? closeRaw.neg() : closeRaw;
      }

      openingSignedDr = openingSignedDr.plus(lOpenSigned);
      periodDr = periodDr.plus(lPeriodDr);
      periodCr = periodCr.plus(lPeriodCr);
      closingSignedDr = closingSignedDr.plus(lCloseSigned);

      const cols = formatColumns(
        lOpenSigned,
        lPeriodDr,
        lPeriodCr,
        lCloseSigned,
        bucket,
      );
      ledgerNodes.push({
        ...cols,
        id: l.id,
        kind: "ledger",
        name: l.name,
        code: l.code,
        groupId: g.id,
        nature: l.nature,
        rootBucket: bucket,
        ledger: l,
        isNonZero:
          !lOpenSigned.isZero() ||
          !lPeriodDr.isZero() ||
          !lPeriodCr.isZero() ||
          !lCloseSigned.isZero(),
      });
    }
    ledgerNodes.sort((a, b) => a.name.localeCompare(b.name));

    const childRaw = sortGroups([
      ...(childrenByParent.get(g.id) ?? []).filter((c) => !visiting.has(c.id)),
    ]);
    const childNodes = childRaw.map((c) => buildNode(c, depth + 1));

    let subtreeLedgerCount = ledgerNodes.length;
    for (const c of childNodes) {
      openingSignedDr = openingSignedDr.plus(c.openingSignedDr);
      periodDr = periodDr.plus(c.periodDr);
      periodCr = periodCr.plus(c.periodCr);
      closingSignedDr = closingSignedDr.plus(c.closingSignedDr);
      subtreeLedgerCount += c.subtreeLedgerCount;
    }

    visiting.delete(g.id);
    const cols = formatColumns(
      openingSignedDr,
      periodDr,
      periodCr,
      closingSignedDr,
      bucket,
    );
    const node: CoaGroupNode = {
      ...cols,
      id: g.id,
      kind: "group",
      name: g.name,
      code: g.code,
      parentId: g.parentId,
      path: g.path,
      nature: g.nature,
      rootBucket: bucket,
      isPredefined: g.isPredefined,
      archivedAt: g.archivedAt,
      depth,
      directLedgerCount: ledgerNodes.length,
      subtreeLedgerCount,
      group: g,
      children: childNodes,
      ledgers: ledgerNodes,
      isNonZero:
        !openingSignedDr.isZero() ||
        !periodDr.isZero() ||
        !periodCr.isZero() ||
        !closingSignedDr.isZero() ||
        ledgerNodes.some((ln) => ln.isNonZero) ||
        childNodes.some((cn) => cn.isNonZero),
    };
    groupById[node.id] = node;
    return node;
  };

  const roots = sortGroups([...rootGroups]).map((g) => buildNode(g, 0));

  const rootAccum: Record<
    CoaRootBucket,
    {
      openSigned: Decimal;
      periodDr: Decimal;
      periodCr: Decimal;
      closeSigned: Decimal;
      groupCount: number;
      ledgerCount: number;
    }
  > = {
    assets: {
      openSigned: ZERO_DEC,
      periodDr: ZERO_DEC,
      periodCr: ZERO_DEC,
      closeSigned: ZERO_DEC,
      groupCount: 0,
      ledgerCount: 0,
    },
    liabilities: {
      openSigned: ZERO_DEC,
      periodDr: ZERO_DEC,
      periodCr: ZERO_DEC,
      closeSigned: ZERO_DEC,
      groupCount: 0,
      ledgerCount: 0,
    },
    equity: {
      openSigned: ZERO_DEC,
      periodDr: ZERO_DEC,
      periodCr: ZERO_DEC,
      closeSigned: ZERO_DEC,
      groupCount: 0,
      ledgerCount: 0,
    },
    income: {
      openSigned: ZERO_DEC,
      periodDr: ZERO_DEC,
      periodCr: ZERO_DEC,
      closeSigned: ZERO_DEC,
      groupCount: 0,
      ledgerCount: 0,
    },
    expenses: {
      openSigned: ZERO_DEC,
      periodDr: ZERO_DEC,
      periodCr: ZERO_DEC,
      closeSigned: ZERO_DEC,
      groupCount: 0,
      ledgerCount: 0,
    },
  };

  let leafClosingDr = ZERO_DEC;
  let leafClosingCr = ZERO_DEC;

  const visitGroupStats = (node: CoaGroupNode) => {
    rootAccum[node.rootBucket].groupCount += 1;
    rootAccum[node.rootBucket].ledgerCount += node.directLedgerCount;
    for (const ln of node.ledgers) {
      leafClosingDr = leafClosingDr.plus(ln.closingDr);
      leafClosingCr = leafClosingCr.plus(ln.closingCr);
    }
    for (const ch of node.children) visitGroupStats(ch);
  };
  for (const r of roots) {
    rootAccum[r.rootBucket].openSigned = rootAccum[
      r.rootBucket
    ].openSigned.plus(r.openingSignedDr);
    rootAccum[r.rootBucket].periodDr = rootAccum[r.rootBucket].periodDr.plus(
      r.periodDr,
    );
    rootAccum[r.rootBucket].periodCr = rootAccum[r.rootBucket].periodCr.plus(
      r.periodCr,
    );
    rootAccum[r.rootBucket].closeSigned = rootAccum[
      r.rootBucket
    ].closeSigned.plus(r.closingSignedDr);
    visitGroupStats(r);
  }

  const summaries = {} as Record<CoaRootBucket, CoaRootSummary>;
  (Object.keys(rootAccum) as CoaRootBucket[]).forEach((bucket) => {
    const a = rootAccum[bucket];
    summaries[bucket] = {
      ...formatColumns(
        a.openSigned,
        a.periodDr,
        a.periodCr,
        a.closeSigned,
        bucket,
      ),
      bucket,
      normalSide: normalSideForBucket(bucket),
      groupCount: a.groupCount,
      ledgerCount: a.ledgerCount,
    };
  });

  const hasTb = (options?.trialBalanceRows?.length ?? 0) > 0;
  const varianceDr = hasTb ? leafClosingDr.minus(tbTotalDr).abs() : ZERO_DEC;
  const varianceCr = hasTb ? leafClosingCr.minus(tbTotalCr).abs() : ZERO_DEC;

  return {
    roots,
    groupById,
    summaries,
    totalClosingDr: leafClosingDr.toFixed(2),
    totalClosingCr: leafClosingCr.toFixed(2),
    trialBalanceClosingDr: tbTotalDr.toFixed(2),
    trialBalanceClosingCr: tbTotalCr.toFixed(2),
    varianceDr: varianceDr.toFixed(2),
    varianceCr: varianceCr.toFixed(2),
  };
}
