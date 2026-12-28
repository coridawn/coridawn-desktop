"use client";

import * as React from "react";
import type {
  GodownRow,
  StockCategoryRow,
  StockGroupRow,
} from "@coridawn/services/stock";
import {
  buildHierarchyTree,
  computeGodownRollupTotals,
  resolveInheritedGroupDefaults,
} from "@coridawn/contracts";
import { Badge } from "@coridawn/ui/components/reui/badge";
import { Button } from "@coridawn/ui/components/ui/button";
import { Card, CardPanel } from "@coridawn/ui/components/patterns";
import { EmptyState } from "@coridawn/ui/components/patterns/states";
import {
  ChevronDownIcon,
  ChevronRightIcon,
  CornerDownRightIcon,
  EditIcon,
  ListTreeIcon,
  PlusIcon,
  TrashIcon,
  WarehouseIcon,
} from "@coridawn/ui/components/ui/icons";
import { Money } from "@coridawn/ui/components/ui/money";
import { Quantity } from "@coridawn/ui/components/ui/quantity";

export type GodownDirectStockMap = Record<
  string,
  { qty: string; value: string }
>;

const GODOWN_TYPE_LABELS: Record<string, string> = {
  standard: "Standard",
  sub_godown_group: "Container group",
  third_party_with_us: "Third-party (held with us)",
  our_stock_with_third_party: "Our stock with third-party",
  in_transit: "In transit",
  damaged_quarantine: "Damaged / Quarantine",
};

interface SharedTreeProps {
  canWrite: boolean;
  pending?: boolean;
  query?: string;
  onCreate?: () => void;
  createLabel?: string;
}

export function GodownHierarchyTree({
  godowns,
  directStockByGodown = {},
  canWrite,
  pending = false,
  query = "",
  onEdit,
  onDelete,
  onCreate,
  createLabel = "Add godown",
}: SharedTreeProps & {
  godowns: GodownRow[];
  directStockByGodown?: GodownDirectStockMap;
  onEdit: (godown: GodownRow) => void;
  onDelete: (godown: GodownRow) => void;
}) {
  const treeNodes = React.useMemo(
    () =>
      buildHierarchyTree(godowns.map((g) => ({ ...g, parentId: g.parentId }))),
    [godowns],
  );

  const rollups = React.useMemo(
    () =>
      computeGodownRollupTotals(
        godowns.map((g) => {
          const direct = directStockByGodown[g.id];
          return {
            id: g.id,
            parentId: g.parentId,
            rollupToParentReports: g.rollupToParentReports,
            directQty: direct?.qty ?? "0.0000",
            directValue: direct?.value ?? "0.00",
          };
        }),
      ),
    [godowns, directStockByGodown],
  );

  const [collapsedIds, setCollapsedIds] = React.useState<Set<string>>(
    () => new Set(),
  );

  const normalizedQuery = query.trim().toLowerCase();
  const visibleNodes = React.useMemo(() => {
    const matchedIds = new Set<string>();
    if (normalizedQuery) {
      for (const item of treeNodes) {
        const g = item.node;
        const hits =
          g.name.toLowerCase().includes(normalizedQuery) ||
          (g.code ?? "").toLowerCase().includes(normalizedQuery) ||
          (g.city ?? "").toLowerCase().includes(normalizedQuery) ||
          (g.address ?? "").toLowerCase().includes(normalizedQuery);
        if (hits) {
          for (const seg of item.hierarchyPath.split("/")) {
            matchedIds.add(seg);
          }
        }
      }
    }

    return treeNodes.filter((item) => {
      if (normalizedQuery && !matchedIds.has(item.node.id)) return false;
      if (normalizedQuery) return true;
      const ancestors = item.hierarchyPath.split("/").slice(0, -1);
      return !ancestors.some((aid) => collapsedIds.has(aid));
    });
  }, [treeNodes, collapsedIds, normalizedQuery]);

  if (visibleNodes.length === 0) {
    return (
      <EmptyState
        illustration={
          normalizedQuery ? "system-search-empty" : "inventory-warehouses-empty"
        }
        illustrationSize={normalizedQuery ? "sm" : "md"}
        icon={WarehouseIcon}
        title="No godowns found"
        description="Configure parent containers and warehouse locations to track multi-location stock."
        primaryAction={
          canWrite && onCreate ? (
            <Button
              type="button"
              size="md"
              variant="primary"
              onClick={onCreate}
            >
              <PlusIcon aria-hidden="true" className="size-3.5" />
              {createLabel}
            </Button>
          ) : undefined
        }
      />
    );
  }

  const toggleCollapse = (id: string) => {
    setCollapsedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const expandAll = () => setCollapsedIds(new Set());
  const collapseAll = () =>
    setCollapsedIds(
      new Set(
        treeNodes.filter((n) => n.childrenIds.length > 0).map((n) => n.node.id),
      ),
    );

  return (
    <Card>
      <CardPanel className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-2">
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <ListTreeIcon aria-hidden="true" className="size-3.5" />
            <span>
              {treeNodes.length}{" "}
              {treeNodes.length === 1 ? "location" : "locations"} in hierarchy
            </span>
          </div>
          <div className="flex items-center gap-1">
            <Button
              type="button"
              size="sm"
              variant="tertiary"
              onClick={expandAll}
            >
              Expand all
            </Button>
            <Button
              type="button"
              size="sm"
              variant="tertiary"
              onClick={collapseAll}
            >
              Collapse all
            </Button>
          </div>
        </div>

        <div className="flex flex-col gap-2">
          {visibleNodes.map((item) => {
            const g = item.node;
            const hasChildren = item.childrenIds.length > 0;
            const isCollapsed = collapsedIds.has(g.id);
            const rollup = rollups.get(g.id);
            const directQty = rollup?.directQty ?? "0.0000";
            const totalQty = rollup?.totalQty ?? "0.0000";
            const totalValue = rollup?.totalValue ?? "0.00";
            const hasDirectStock = Number(directQty) !== 0;

            return (
              <div
                key={g.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-border bg-background px-3 py-2.5 transition-colors hover:bg-muted/40"
                style={{
                  marginInlineStart: `${Math.max(0, item.depth - 1) * 1.25}rem`,
                }}
              >
                <div className="flex min-w-0 flex-1 items-start gap-2">
                  {hasChildren ? (
                    <Button
                      type="button"
                      size="icon"
                      variant="tertiary"
                      aria-label={
                        isCollapsed ? `Expand ${g.name}` : `Collapse ${g.name}`
                      }
                      onClick={() => toggleCollapse(g.id)}
                    >
                      {isCollapsed ? (
                        <ChevronRightIcon
                          aria-hidden="true"
                          className="size-3.5"
                        />
                      ) : (
                        <ChevronDownIcon
                          aria-hidden="true"
                          className="size-3.5"
                        />
                      )}
                    </Button>
                  ) : item.depth > 1 ? (
                    <span className="flex size-7 shrink-0 items-center justify-center text-muted-foreground">
                      <CornerDownRightIcon
                        aria-hidden="true"
                        className="size-3.5"
                      />
                    </span>
                  ) : (
                    <span className="flex size-7 shrink-0 items-center justify-center text-muted-foreground">
                      <WarehouseIcon aria-hidden="true" className="size-3.5" />
                    </span>
                  )}

                  <div className="flex min-w-0 flex-col gap-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="truncate text-sm font-medium text-foreground">
                        {g.name}
                      </span>
                      {g.code && (
                        <Badge variant="outline" className="tabular-nums">
                          {g.code}
                        </Badge>
                      )}
                      {g.isDefault && (
                        <Badge variant="success-light">Default</Badge>
                      )}
                      {!g.allowDirectStock && (
                        <Badge variant="info-light">Container only</Badge>
                      )}
                      {g.godownType !== "standard" && (
                        <Badge variant="secondary">
                          {GODOWN_TYPE_LABELS[g.godownType] ?? g.godownType}
                        </Badge>
                      )}
                      {!g.includeInStockReports && (
                        <Badge variant="warning-light">
                          Excluded from reports
                        </Badge>
                      )}
                      {!g.includeInAvailableStock && (
                        <Badge variant="warning-light">Not sellable</Badge>
                      )}
                      {!g.isActive && (
                        <Badge variant="destructive-light">Inactive</Badge>
                      )}
                    </div>
                    <p className="text-xs text-muted-foreground">
                      {[
                        g.city,
                        g.stateCode ? `State ${g.stateCode}` : null,
                        g.pincode ? `PIN ${g.pincode}` : null,
                        g.managerName ? `Mgr: ${g.managerName}` : null,
                        `${g.usageCount} movements`,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-4">
                  <div className="flex flex-col items-end gap-0.5 text-right tabular-nums">
                    <span className="text-xs font-medium text-foreground">
                      <Money value={totalValue} tabular />
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {hasChildren && g.rollupToParentReports ? (
                        <>
                          Rolled-up qty:{" "}
                          <Quantity decimals={2} value={totalQty} />
                          {hasDirectStock ? (
                            <>
                              {" "}
                              (direct{" "}
                              <Quantity decimals={2} value={directQty} />)
                            </>
                          ) : null}
                        </>
                      ) : (
                        <>
                          Qty: <Quantity decimals={2} value={directQty} />
                        </>
                      )}
                    </span>
                  </div>

                  {canWrite && (
                    <div className="flex items-center gap-1">
                      <Button
                        type="button"
                        size="icon"
                        variant="tertiary"
                        aria-label={`Edit godown ${g.name}`}
                        onClick={() => onEdit(g)}
                      >
                        <EditIcon aria-hidden="true" className="size-3.5" />
                      </Button>
                      <Button
                        type="button"
                        size="icon"
                        variant="tertiary"
                        aria-label={`Delete godown ${g.name}`}
                        disabled={pending}
                        onClick={() => onDelete(g)}
                      >
                        <TrashIcon aria-hidden="true" className="size-3.5" />
                      </Button>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </CardPanel>
    </Card>
  );
}

export function StockGroupHierarchyTree({
  groups,
  canWrite,
  pending = false,
  query = "",
  onEdit,
  onDelete,
  onCreate,
  createLabel = "Add stock group",
}: SharedTreeProps & {
  groups: StockGroupRow[];
  onEdit: (group: StockGroupRow) => void;
  onDelete: (group: StockGroupRow) => void;
}) {
  const treeNodes = React.useMemo(
    () =>
      buildHierarchyTree(groups.map((g) => ({ ...g, parentId: g.parentId }))),
    [groups],
  );

  const [collapsedIds, setCollapsedIds] = React.useState<Set<string>>(
    () => new Set(),
  );

  const normalizedQuery = query.trim().toLowerCase();
  const visibleNodes = React.useMemo(() => {
    const matchedIds = new Set<string>();
    if (normalizedQuery) {
      for (const item of treeNodes) {
        const g = item.node;
        const hits =
          g.name.toLowerCase().includes(normalizedQuery) ||
          (g.alias ?? "").toLowerCase().includes(normalizedQuery) ||
          (g.defaultHsnSac ?? "").toLowerCase().includes(normalizedQuery);
        if (hits) {
          for (const seg of item.hierarchyPath.split("/")) {
            matchedIds.add(seg);
          }
        }
      }
    }

    return treeNodes.filter((item) => {
      if (normalizedQuery && !matchedIds.has(item.node.id)) return false;
      if (normalizedQuery) return true;
      const ancestors = item.hierarchyPath.split("/").slice(0, -1);
      return !ancestors.some((aid) => collapsedIds.has(aid));
    });
  }, [treeNodes, collapsedIds, normalizedQuery]);

  if (visibleNodes.length === 0) {
    return (
      <EmptyState
        illustration={
          normalizedQuery ? "system-search-empty" : "inventory-warehouses-empty"
        }
        illustrationSize={normalizedQuery ? "sm" : "md"}
        icon={ListTreeIcon}
        title="No stock groups found"
        description="Organize stock items into hierarchical groups with GST and valuation defaults."
        primaryAction={
          canWrite && onCreate ? (
            <Button
              type="button"
              size="md"
              variant="primary"
              onClick={onCreate}
            >
              <PlusIcon aria-hidden="true" className="size-3.5" />
              {createLabel}
            </Button>
          ) : undefined
        }
      />
    );
  }

  const toggleCollapse = (id: string) => {
    setCollapsedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  return (
    <Card>
      <CardPanel className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-2">
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <ListTreeIcon aria-hidden="true" className="size-3.5" />
            <span>
              {treeNodes.length} stock{" "}
              {treeNodes.length === 1 ? "group" : "groups"}
            </span>
          </div>
          <div className="flex items-center gap-1">
            <Button
              type="button"
              size="sm"
              variant="tertiary"
              onClick={() => setCollapsedIds(new Set())}
            >
              Expand all
            </Button>
            <Button
              type="button"
              size="sm"
              variant="tertiary"
              onClick={() =>
                setCollapsedIds(
                  new Set(
                    treeNodes
                      .filter((n) => n.childrenIds.length > 0)
                      .map((n) => n.node.id),
                  ),
                )
              }
            >
              Collapse all
            </Button>
          </div>
        </div>

        <div className="flex flex-col gap-2">
          {visibleNodes.map((item) => {
            const g = item.node;
            const hasChildren = item.childrenIds.length > 0;
            const isCollapsed = collapsedIds.has(g.id);
            const resolved = resolveInheritedGroupDefaults(groups, g.id);

            return (
              <div
                key={g.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-border bg-background px-3 py-2.5 transition-colors hover:bg-muted/40"
                style={{
                  marginInlineStart: `${Math.max(0, item.depth - 1) * 1.25}rem`,
                }}
              >
                <div className="flex min-w-0 flex-1 items-start gap-2">
                  {hasChildren ? (
                    <Button
                      type="button"
                      size="icon"
                      variant="tertiary"
                      aria-label={
                        isCollapsed ? `Expand ${g.name}` : `Collapse ${g.name}`
                      }
                      onClick={() => toggleCollapse(g.id)}
                    >
                      {isCollapsed ? (
                        <ChevronRightIcon
                          aria-hidden="true"
                          className="size-3.5"
                        />
                      ) : (
                        <ChevronDownIcon
                          aria-hidden="true"
                          className="size-3.5"
                        />
                      )}
                    </Button>
                  ) : item.depth > 1 ? (
                    <span className="flex size-7 shrink-0 items-center justify-center text-muted-foreground">
                      <CornerDownRightIcon
                        aria-hidden="true"
                        className="size-3.5"
                      />
                    </span>
                  ) : (
                    <span className="flex size-7 shrink-0 items-center justify-center text-muted-foreground">
                      <ListTreeIcon aria-hidden="true" className="size-3.5" />
                    </span>
                  )}

                  <div className="flex min-w-0 flex-col gap-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="truncate text-sm font-medium text-foreground">
                        {g.name}
                      </span>
                      {g.isPrimary && (
                        <Badge variant="secondary">Primary</Badge>
                      )}
                      {g.shouldQuantitiesBeAdded ? (
                        <Badge variant="success-light">Qty added</Badge>
                      ) : (
                        <Badge variant="warning-light">Qty not summed</Badge>
                      )}
                      {resolved.gstRate && (
                        <Badge variant="info-light" className="tabular-nums">
                          {g.defaultGstRate
                            ? `GST ${resolved.gstRate}%`
                            : `Inherited GST ${resolved.gstRate}%`}
                        </Badge>
                      )}
                      {resolved.hsnSac && (
                        <Badge variant="outline" className="tabular-nums">
                          HSN {resolved.hsnSac}
                        </Badge>
                      )}
                      {!g.isActive && (
                        <Badge variant="destructive-light">Inactive</Badge>
                      )}
                    </div>
                    <p className="text-xs text-muted-foreground">
                      {[
                        g.alias ? `Alias: ${g.alias}` : null,
                        resolved.valuationMethod
                          ? `Valuation: ${resolved.valuationMethod.toUpperCase()}`
                          : null,
                        `${g.itemCount} ${g.itemCount === 1 ? "item" : "items"}`,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                  </div>
                </div>

                {canWrite && (
                  <div className="flex items-center gap-1">
                    <Button
                      type="button"
                      size="icon"
                      variant="tertiary"
                      aria-label={`Edit stock group ${g.name}`}
                      onClick={() => onEdit(g)}
                    >
                      <EditIcon aria-hidden="true" className="size-3.5" />
                    </Button>
                    {!g.isPrimary && (
                      <Button
                        type="button"
                        size="icon"
                        variant="tertiary"
                        aria-label={`Delete stock group ${g.name}`}
                        disabled={pending}
                        onClick={() => onDelete(g)}
                      >
                        <TrashIcon aria-hidden="true" className="size-3.5" />
                      </Button>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </CardPanel>
    </Card>
  );
}

export function StockCategoryHierarchyTree({
  categories,
  canWrite,
  pending = false,
  query = "",
  onEdit,
  onDelete,
  onCreate,
  createLabel = "Add category",
}: SharedTreeProps & {
  categories: StockCategoryRow[];
  onEdit: (category: StockCategoryRow) => void;
  onDelete: (category: StockCategoryRow) => void;
}) {
  const treeNodes = React.useMemo(
    () =>
      buildHierarchyTree(
        categories.map((c) => ({ ...c, parentId: c.parentId })),
      ),
    [categories],
  );

  const [collapsedIds, setCollapsedIds] = React.useState<Set<string>>(
    () => new Set(),
  );

  const normalizedQuery = query.trim().toLowerCase();
  const visibleNodes = React.useMemo(() => {
    const matchedIds = new Set<string>();
    if (normalizedQuery) {
      for (const item of treeNodes) {
        const c = item.node;
        const hits =
          c.name.toLowerCase().includes(normalizedQuery) ||
          (c.alias ?? "").toLowerCase().includes(normalizedQuery) ||
          (c.description ?? "").toLowerCase().includes(normalizedQuery);
        if (hits) {
          for (const seg of item.hierarchyPath.split("/")) {
            matchedIds.add(seg);
          }
        }
      }
    }

    return treeNodes.filter((item) => {
      if (normalizedQuery && !matchedIds.has(item.node.id)) return false;
      if (normalizedQuery) return true;
      const ancestors = item.hierarchyPath.split("/").slice(0, -1);
      return !ancestors.some((aid) => collapsedIds.has(aid));
    });
  }, [treeNodes, collapsedIds, normalizedQuery]);

  if (visibleNodes.length === 0) {
    return (
      <EmptyState
        illustration={
          normalizedQuery ? "system-search-empty" : "inventory-warehouses-empty"
        }
        illustrationSize={normalizedQuery ? "sm" : "md"}
        icon={ListTreeIcon}
        title="No categories found"
        description="Classify items across brands, sizes, or quality grades independently of stock groups."
        primaryAction={
          canWrite && onCreate ? (
            <Button
              type="button"
              size="md"
              variant="primary"
              onClick={onCreate}
            >
              <PlusIcon aria-hidden="true" className="size-3.5" />
              {createLabel}
            </Button>
          ) : undefined
        }
      />
    );
  }

  const toggleCollapse = (id: string) => {
    setCollapsedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  return (
    <Card>
      <CardPanel className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-2">
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <ListTreeIcon aria-hidden="true" className="size-3.5" />
            <span>
              {treeNodes.length}{" "}
              {treeNodes.length === 1 ? "category" : "categories"}
            </span>
          </div>
          <div className="flex items-center gap-1">
            <Button
              type="button"
              size="sm"
              variant="tertiary"
              onClick={() => setCollapsedIds(new Set())}
            >
              Expand all
            </Button>
            <Button
              type="button"
              size="sm"
              variant="tertiary"
              onClick={() =>
                setCollapsedIds(
                  new Set(
                    treeNodes
                      .filter((n) => n.childrenIds.length > 0)
                      .map((n) => n.node.id),
                  ),
                )
              }
            >
              Collapse all
            </Button>
          </div>
        </div>

        <div className="flex flex-col gap-2">
          {visibleNodes.map((item) => {
            const c = item.node;
            const hasChildren = item.childrenIds.length > 0;
            const isCollapsed = collapsedIds.has(c.id);

            return (
              <div
                key={c.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-border bg-background px-3 py-2.5 transition-colors hover:bg-muted/40"
                style={{
                  marginInlineStart: `${Math.max(0, item.depth - 1) * 1.25}rem`,
                }}
              >
                <div className="flex min-w-0 flex-1 items-start gap-2">
                  {hasChildren ? (
                    <Button
                      type="button"
                      size="icon"
                      variant="tertiary"
                      aria-label={
                        isCollapsed ? `Expand ${c.name}` : `Collapse ${c.name}`
                      }
                      onClick={() => toggleCollapse(c.id)}
                    >
                      {isCollapsed ? (
                        <ChevronRightIcon
                          aria-hidden="true"
                          className="size-3.5"
                        />
                      ) : (
                        <ChevronDownIcon
                          aria-hidden="true"
                          className="size-3.5"
                        />
                      )}
                    </Button>
                  ) : item.depth > 1 ? (
                    <span className="flex size-7 shrink-0 items-center justify-center text-muted-foreground">
                      <CornerDownRightIcon
                        aria-hidden="true"
                        className="size-3.5"
                      />
                    </span>
                  ) : (
                    <span className="flex size-7 shrink-0 items-center justify-center text-muted-foreground">
                      <ListTreeIcon aria-hidden="true" className="size-3.5" />
                    </span>
                  )}

                  <div className="flex min-w-0 flex-col gap-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="truncate text-sm font-medium text-foreground">
                        {c.name}
                      </span>
                      {c.alias && <Badge variant="outline">{c.alias}</Badge>}
                      {!c.isActive && (
                        <Badge variant="destructive-light">Inactive</Badge>
                      )}
                    </div>
                    <p className="text-xs text-muted-foreground">
                      {[
                        c.description,
                        `${c.itemCount} ${c.itemCount === 1 ? "item" : "items"}`,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                  </div>
                </div>

                {canWrite && (
                  <div className="flex items-center gap-1">
                    <Button
                      type="button"
                      size="icon"
                      variant="tertiary"
                      aria-label={`Edit category ${c.name}`}
                      onClick={() => onEdit(c)}
                    >
                      <EditIcon aria-hidden="true" className="size-3.5" />
                    </Button>
                    <Button
                      type="button"
                      size="icon"
                      variant="tertiary"
                      aria-label={`Delete category ${c.name}`}
                      disabled={pending}
                      onClick={() => onDelete(c)}
                    >
                      <TrashIcon aria-hidden="true" className="size-3.5" />
                    </Button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </CardPanel>
    </Card>
  );
}
