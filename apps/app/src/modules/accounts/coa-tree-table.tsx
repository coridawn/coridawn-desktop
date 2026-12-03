"use client";

import * as React from "react";
import Link from "next/link";
import Decimal from "decimal.js";
import type { TrialBalanceRow } from "@indisoftpro/contracts";
import type { AccountGroupRow } from "@indisoftpro/services/accounts";
import {
  buildCoaTreeWithRollups,
  type CoaGroupNode,
  type CoaLedgerNode,
  type CoaRootBucket,
} from "@indisoftpro/services/reports/coa-tree";
import { getMessages, isLocale } from "@indisoftpro/i18n";
import { Badge } from "@indisoftpro/ui/components/reui/badge";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { FramePanel } from "@indisoftpro/ui/components/ui/frame";
import { Money } from "@indisoftpro/ui/components/ui/money";
import { Switch } from "@indisoftpro/ui/components/ui/switch";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@indisoftpro/ui/components/ui/table";
import {
  FilterPill,
  TableFilterBar,
} from "@indisoftpro/ui/components/patterns/table-filter-bar";
import {
  ChevronDownIcon,
  ChevronRightIcon,
  ExternalLinkIcon,
  ListTreeIcon,
} from "@indisoftpro/ui/components/ui/icons";
import {
  natureBadgeVariant,
  natureLabel,
} from "@/components/patterns/account-group-combobox";
import { cn } from "@indisoftpro/ui/lib/utils";

type FlatTreeRow =
  | {
      kind: "group";
      key: string;
      depth: number;
      parentId: string | null;
      hasChildren: boolean;
      isExpanded: boolean;
      node: CoaGroupNode;
    }
  | {
      kind: "ledger";
      key: string;
      depth: number;
      parentId: string;
      node: CoaLedgerNode;
    };

const DEPTH_PAD = ["pl-2", "pl-6", "pl-10", "pl-14", "pl-16", "pl-20"] as const;

function padForDepth(depth: number): string {
  return DEPTH_PAD[Math.min(depth, DEPTH_PAD.length - 1)] ?? "pl-20";
}

function formatBal(amountStr: string, _side: "Dr" | "Cr"): string {
  const dec = new Decimal(amountStr || "0");
  if (dec.isZero()) return "—";
  return `${dec.toFixed(2)}`;
}

export function CoaTreeTable({
  groups,
  trialBalanceRows,
  activeNature = "all",
  onSelectNature,
  showPeriodColumns = true,
  emptyCtaHref = "/accounts",
}: {
  groups: AccountGroupRow[];
  trialBalanceRows?: TrialBalanceRow[];
  activeNature?: "all" | CoaRootBucket;
  onSelectNature?: (bucket: "all" | CoaRootBucket) => void;
  showPeriodColumns?: boolean;
  emptyCtaHref?: string;
}) {
  const locale =
    typeof document !== "undefined" && isLocale(document.documentElement.lang)
      ? document.documentElement.lang
      : "en";
  const m = getMessages(locale).workhubReports;

  const [search, setSearch] = React.useState("");
  const [naturePills, setNaturePills] = React.useState<CoaRootBucket[]>([]);
  const [showZeroBalances, setShowZeroBalances] = React.useState(true);
  const [collapsedIds, setCollapsedIds] = React.useState<Set<string>>(
    () => new Set(),
  );
  const [focusedIndex, setFocusedIndex] = React.useState(0);
  const rowRefs = React.useRef<Array<HTMLTableRowElement | null>>([]);

  const tree = React.useMemo(
    () => buildCoaTreeWithRollups(groups, { trialBalanceRows }),
    [groups, trialBalanceRows],
  );

  const effectiveNatureSet = React.useMemo(() => {
    if (naturePills.length > 0) return new Set<CoaRootBucket>(naturePills);
    if (activeNature !== "all") return new Set<CoaRootBucket>([activeNature]);
    return null;
  }, [naturePills, activeNature]);

  const query = search.trim().toLowerCase();

  const matchingGroupIds = React.useMemo(() => {
    const matched = new Set<string>();
    const ancestors = new Set<string>();
    const visit = (node: CoaGroupNode, chain: string[]): boolean => {
      if (effectiveNatureSet && !effectiveNatureSet.has(node.rootBucket)) {
        return false;
      }
      if (!showZeroBalances && !node.isNonZero) {
        return false;
      }
      const selfMatches =
        !query ||
        node.name.toLowerCase().includes(query) ||
        (node.code ?? "").toLowerCase().includes(query) ||
        node.path.toLowerCase().includes(query);

      let childMatched = false;
      for (const l of node.ledgers) {
        if (!showZeroBalances && !l.isNonZero) continue;
        const lm =
          !query ||
          l.name.toLowerCase().includes(query) ||
          (l.code ?? "").toLowerCase().includes(query);
        if (lm) childMatched = true;
      }
      for (const ch of node.children) {
        if (visit(ch, [...chain, node.id])) childMatched = true;
      }
      if (selfMatches || childMatched) {
        matched.add(node.id);
        for (const a of chain) ancestors.add(a);
        if (query && childMatched) ancestors.add(node.id);
        return true;
      }
      return false;
    };
    for (const root of tree.roots) visit(root, []);
    return { matched, ancestors };
  }, [tree.roots, effectiveNatureSet, showZeroBalances, query]);

  const rows = React.useMemo<FlatTreeRow[]>(() => {
    const out: FlatTreeRow[] = [];
    const walk = (node: CoaGroupNode) => {
      if (!matchingGroupIds.matched.has(node.id)) return;
      const visibleChildren = node.children.filter((ch) =>
        matchingGroupIds.matched.has(ch.id),
      );
      const visibleLedgers = node.ledgers.filter((l) => {
        if (!showZeroBalances && !l.isNonZero) return false;
        if (!query) return true;
        return (
          l.name.toLowerCase().includes(query) ||
          (l.code ?? "").toLowerCase().includes(query) ||
          node.name.toLowerCase().includes(query)
        );
      });
      const hasChildren =
        visibleChildren.length > 0 || visibleLedgers.length > 0;
      const forceExpanded =
        Boolean(query) && matchingGroupIds.ancestors.has(node.id);
      const isExpanded = forceExpanded || !collapsedIds.has(node.id);

      out.push({
        kind: "group",
        key: `grp:${node.id}`,
        depth: node.depth,
        parentId: node.parentId,
        hasChildren,
        isExpanded,
        node,
      });

      if (isExpanded) {
        for (const ch of visibleChildren) walk(ch);
        for (const l of visibleLedgers) {
          out.push({
            kind: "ledger",
            key: `ldg:${l.id}`,
            depth: node.depth + 1,
            parentId: node.id,
            node: l,
          });
        }
      }
    };
    for (const r of tree.roots) walk(r);
    return out;
  }, [tree.roots, matchingGroupIds, showZeroBalances, query, collapsedIds]);

  const expandAll = () => setCollapsedIds(new Set());
  const collapseAll = () => {
    const allIds = Object.keys(tree.groupById);
    setCollapsedIds(new Set(allIds));
  };

  const toggleGroup = (id: string) => {
    setCollapsedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleKeyDown = (e: React.KeyboardEvent, idx: number, row: FlatTreeRow) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      const next = Math.min(rows.length - 1, idx + 1);
      setFocusedIndex(next);
      rowRefs.current[next]?.focus();
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      const prev = Math.max(0, idx - 1);
      setFocusedIndex(prev);
      rowRefs.current[prev]?.focus();
    } else if (e.key === "ArrowRight") {
      if (row.kind === "group" && row.hasChildren && !row.isExpanded) {
        e.preventDefault();
        toggleGroup(row.node.id);
      }
    } else if (e.key === "ArrowLeft") {
      if (row.kind === "group" && row.hasChildren && row.isExpanded) {
        e.preventDefault();
        toggleGroup(row.node.id);
      } else if (row.parentId) {
        const pIdx = rows.findIndex(
          (r) => r.kind === "group" && r.node.id === row.parentId,
        );
        if (pIdx !== -1) {
          e.preventDefault();
          setFocusedIndex(pIdx);
          rowRefs.current[pIdx]?.focus();
        }
      }
    } else if (e.key === "Enter" && row.kind === "group" && row.hasChildren) {
      e.preventDefault();
      toggleGroup(row.node.id);
    }
  };

  const clearAll = () => {
    setSearch("");
    setNaturePills([]);
    setShowZeroBalances(true);
    onSelectNature?.("all");
  };

  return (
    <div className="flex flex-col gap-3">
      <TableFilterBar
        search={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search groups, ledgers, or codes…"
        hasActiveFilters={
          naturePills.length > 0 ||
          !showZeroBalances ||
          search.trim().length > 0
        }
        onClearAll={clearAll}
        pills={
          <div className="flex flex-wrap items-center gap-1.5">
            <FilterPill
              label="Nature"
              options={[
                { value: "assets", label: m.assets },
                { value: "liabilities", label: m.liabilities },
                { value: "equity", label: m.equity },
                { value: "income", label: m.income },
                { value: "expenses", label: m.expenses },
              ]}
              selectedValues={naturePills}
              onSelectedValuesChange={(vals: string[]) => {
                setNaturePills(vals as CoaRootBucket[]);
                if (vals.length === 1) {
                  onSelectNature?.(vals[0] as CoaRootBucket);
                } else {
                  onSelectNature?.("all");
                }
              }}
            />
            <label className="inline-flex h-8 cursor-pointer items-center gap-2 rounded-full border border-border bg-surface-secondary px-3 text-xs font-medium text-foreground">
              <Switch
                aria-label={m.showZeroBalances}
                checked={showZeroBalances}
                onCheckedChange={(v) => setShowZeroBalances(Boolean(v))}
              />
              <span>{m.showZeroBalances}</span>
            </label>
          </div>
        }
        rightControls={
          <div className="flex flex-wrap items-center gap-2">
            {(trialBalanceRows?.length ?? 0) > 0 && (
              <Badge variant="success-light" size="sm">
                {m.varianceLabel}: ₹{tree.varianceDr}
              </Badge>
            )}
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={expandAll}
            >
              {m.expandAll}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={collapseAll}
            >
              {m.collapseAll}
            </Button>
          </div>
        }
      />

      <FramePanel className="overflow-hidden">
        {rows.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-2 px-6 py-12 text-center">
            <ListTreeIcon
              aria-hidden="true"
              className="size-8 text-muted-foreground"
            />
            <p className="text-sm font-medium text-foreground">
              No matching account groups or ledgers
            </p>
            <p className="text-xs text-muted-foreground">
              Adjust your filters or toggle zero-balance accounts to inspect the full tree.
            </p>
            <div className="flex items-center gap-2 pt-1">
              <Button
                type="button"
                size="sm"
                variant="secondary"
                onClick={clearAll}
              >
                Reset filters
              </Button>
              <Button
                type="button"
                size="sm"
                render={<Link href={emptyCtaHref} />}
              >
                Manage Chart of Accounts
              </Button>
            </div>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <Table role="treegrid" aria-label="Chart of Accounts Tree">
              <TableHeader>
                <TableRow>
                  <TableHead className="min-w-64">Account / Group</TableHead>
                  <TableHead className="w-28">Nature</TableHead>
                  <TableHead className="w-32 text-right">{m.openingCol}</TableHead>
                  {showPeriodColumns && (
                    <>
                      <TableHead className="w-32 text-right">
                        {m.periodDrCol}
                      </TableHead>
                      <TableHead className="w-32 text-right">
                        {m.periodCrCol}
                      </TableHead>
                    </>
                  )}
                  <TableHead className="w-36 text-right">{m.closingCol}</TableHead>
                  <TableHead className="w-24 text-right">Action</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((row, idx) => {
                  const isGroup = row.kind === "group";
                  const node = row.node;
                  const openAmt = new Decimal(node.openingSignedDr);
                  const closeAmt = new Decimal(node.closingSignedDr);

                  return (
                    <TableRow
                      key={row.key}
                      ref={(el) => {
                        rowRefs.current[idx] = el;
                      }}
                      role="row"
                      tabIndex={idx === focusedIndex ? 0 : -1}
                      aria-level={row.depth + 1}
                      aria-expanded={
                        isGroup && row.hasChildren ? row.isExpanded : undefined
                      }
                      onFocus={() => setFocusedIndex(idx)}
                      onKeyDown={(e) => handleKeyDown(e, idx, row)}
                      className={cn(
                        "outline-none focus-visible:bg-surface-hover",
                        isGroup ? "bg-surface-secondary/30 font-medium" : "",
                      )}
                    >
                      <TableCell>
                        <div
                          className={cn(
                            "flex items-center gap-1.5 min-w-0",
                            padForDepth(row.depth),
                          )}
                        >
                          {isGroup && row.hasChildren ? (
                            <Button
                              type="button"
                              variant="tertiary"
                              size="icon"
                              aria-label={
                                row.isExpanded
                                  ? `Collapse ${node.name}`
                                  : `Expand ${node.name}`
                              }
                              onClick={() => toggleGroup(node.id)}
                              className="size-6 shrink-0"
                            >
                              {row.isExpanded ? (
                                <ChevronDownIcon className="size-3.5" />
                              ) : (
                                <ChevronRightIcon className="size-3.5" />
                              )}
                            </Button>
                          ) : (
                            <span className="inline-block size-6 shrink-0" />
                          )}
                          {isGroup ? (
                            <span className="truncate font-semibold text-foreground">
                              {node.name}
                            </span>
                          ) : (
                            <Link
                              href={`/reports/ledger?account=${node.id}`}
                              className="truncate text-foreground hover:text-primary hover:underline"
                            >
                              {node.name}
                            </Link>
                          )}
                          {node.code && (
                            <Badge variant="outline" size="xs">
                              {node.code}
                            </Badge>
                          )}
                          {node.kind === "group" && (
                            <span className="text-xs text-muted-foreground tabular-nums">
                              ({node.subtreeLedgerCount})
                            </span>
                          )}
                        </div>
                      </TableCell>
                      <TableCell>
                        <Badge
                          variant={natureBadgeVariant(node.nature)}
                          size="xs"
                        >
                          {natureLabel(node.nature)}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right tabular-nums text-xs">
                        {openAmt.isZero() ? (
                          <span className="text-muted-foreground">—</span>
                        ) : (
                          <span>
                            <Money
                              value={openAmt.abs().toFixed(2)}
                              alignRight={false}
                            />{" "}
                            <span className="text-muted-foreground">
                              {openAmt.lt(0) ? "Cr" : "Dr"}
                            </span>
                          </span>
                        )}
                      </TableCell>
                      {showPeriodColumns && (
                        <>
                          <TableCell className="text-right tabular-nums text-xs">
                            {new Decimal(node.periodDr).isZero() ? (
                              <span className="text-muted-foreground">—</span>
                            ) : (
                              <Money
                                value={formatBal(node.periodDr, "Dr")}
                                alignRight={false}
                              />
                            )}
                          </TableCell>
                          <TableCell className="text-right tabular-nums text-xs">
                            {new Decimal(node.periodCr).isZero() ? (
                              <span className="text-muted-foreground">—</span>
                            ) : (
                              <Money
                                value={formatBal(node.periodCr, "Cr")}
                                alignRight={false}
                              />
                            )}
                          </TableCell>
                        </>
                      )}
                      <TableCell className="text-right tabular-nums text-xs font-medium">
                        {closeAmt.isZero() ? (
                          <span className="text-muted-foreground">—</span>
                        ) : (
                          <span>
                            <Money
                              value={closeAmt.abs().toFixed(2)}
                              alignRight={false}
                            />{" "}
                            <span className="text-muted-foreground">
                              {node.displaySide}
                            </span>
                          </span>
                        )}
                      </TableCell>
                      <TableCell className="text-right">
                        {!isGroup && (
                          <Button
                            type="button"
                            size="sm"
                            variant="tertiary"
                            render={
                              <Link href={`/reports/ledger?account=${node.id}`} />
                            }
                            className="text-xs"
                          >
                            <span>{m.viewLedger}</span>
                            <ExternalLinkIcon
                              aria-hidden="true"
                              className="size-3"
                            />
                          </Button>
                        )}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        )}
      </FramePanel>
    </div>
  );
}
