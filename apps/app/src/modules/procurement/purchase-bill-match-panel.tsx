"use client";
"use no memo";

import React, {
  useCallback,
  useEffect,
  useMemo,
  useState,
  useTransition,
} from "react";
import Decimal from "decimal.js";
import { useTable, type ColumnDef } from "@tanstack/react-table";
import type {
  BillableProcurementLine,
  BillableProcurementSource,
  PurchaseBillProcurementLink,
  ThreeWayMatchEvaluation,
} from "@indisoftpro/services/procurement";
import {
  evaluateThreeWayMatchAction,
  listBillableProcurementSourcesAction,
} from "@/app/(shell)/purchases/actions";
import { Badge } from "@indisoftpro/ui/components/reui/badge";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { Card, CardContent } from "@indisoftpro/ui/components/patterns";
import { Checkbox } from "@indisoftpro/ui/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogTitle,
  DialogToolbar,
} from "@indisoftpro/ui/components/ui/dialog";
import { Input } from "@indisoftpro/ui/components/ui/input";
import { Label } from "@indisoftpro/ui/components/ui/label";
import { Money } from "@indisoftpro/ui/components/ui/money";
import { DateText } from "@indisoftpro/ui/components/ui/date-text";
import { Quantity } from "@indisoftpro/ui/components/ui/quantity";
import { Skeleton } from "@indisoftpro/ui/components/ui/skeleton";
import { Spinner } from "@indisoftpro/ui/components/ui/spinner";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@indisoftpro/ui/components/ui/table";
import { Alert, AlertDescription } from "@indisoftpro/ui/components/ui/alert";
import {
  Tooltip,
  TooltipPopup,
  TooltipTrigger,
} from "@indisoftpro/ui/components/ui/tooltip";
import {
  DataGrid,
  DataGridContainer,
  dataGridFeatures,
  type DataGridFeatures,
} from "@indisoftpro/ui/components/reui/data-grid/data-grid";
import {
  DataGridTable,
  DataGridTableRowExpand,
} from "@indisoftpro/ui/components/reui/data-grid/data-grid-table";
import { DataGridScrollArea } from "@indisoftpro/ui/components/reui/data-grid/data-grid-scroll-area";
import { EmptyState } from "@indisoftpro/ui/components/patterns/states";
import {
  FilterPill,
  TableFilterBar,
  type SortPopoverOption,
} from "@indisoftpro/ui/components/patterns/table-filter-bar";
import { FileTextIcon, InfoIcon } from "@indisoftpro/ui/components/ui/icons";

export interface ImportedProcurementPayload {
  supplierAccountId: string;
  purchaseOrderId: string | null;
  grnIds: string[];
  costCentreId?: string | null;
  profitCentreId?: string | null;
  lines: Array<{
    itemName: string;
    stockItemId: string | null;
    hsnSac: string | null;
    unitSymbol: string | null;
    gstRate: string;
    quantity: string;
    rate: string;
    discount: string;
    purchaseOrderLineId: string | null;
    grnLineId: string | null;
    godownId: string | null;
    batchName?: string | null;
    manufacturingDate?: string | null;
    expiryDate?: string | null;
    costCentreId?: string | null;
    profitCentreId?: string | null;
    allocationsJson?: unknown;
  }>;
}

const SOURCE_STATUS_LABELS: Record<string, string> = {
  approved: "Approved",
  partially_received: "Partially received",
  fully_received: "Fully received",
  posted: "Unbilled GRN",
  partially_billed: "Partially billed",
};

const SOURCE_STATUS_BADGES: Record<
  string,
  "info-light" | "warning-light" | "success-light" | "secondary"
> = {
  approved: "info-light",
  partially_received: "warning-light",
  fully_received: "success-light",
  posted: "info-light",
  partially_billed: "warning-light",
};

const SORT_OPTIONS: SortPopoverOption[] = [
  {
    id: "updated_desc",
    label: "Date pushed / updated (newest first)",
    columnId: "updatedAt",
    direction: "desc",
  },
  {
    id: "updated_asc",
    label: "Date pushed / updated (oldest first)",
    columnId: "updatedAt",
    direction: "asc",
  },
  {
    id: "date_desc",
    label: "Document date (newest first)",
    columnId: "date",
    direction: "desc",
  },
  {
    id: "date_asc",
    label: "Document date (oldest first)",
    columnId: "date",
    direction: "asc",
  },
  {
    id: "remaining_desc",
    label: "Remaining qty (highest first)",
    columnId: "remaining",
    direction: "desc",
  },
  {
    id: "number_asc",
    label: "Document number (A–Z)",
    columnId: "number",
    direction: "asc",
  },
];

function formatShortTimestamp(iso?: string): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function progressBucket(
  orderedStr: string,
  receivedStr: string,
  remainingStr: string,
): "0" | "25" | "50" | "75" | "100" {
  const ordered = new Decimal(orderedStr || "0");
  const received = new Decimal(receivedStr || "0");
  const remaining = new Decimal(remainingStr || "0");
  if (ordered.lte(0)) return "0";
  const pct = received.gt(0)
    ? received.div(ordered).mul(100)
    : ordered.minus(remaining).div(ordered).mul(100);
  if (pct.gte(95)) return "100";
  if (pct.gte(65)) return "75";
  if (pct.gte(40)) return "50";
  if (pct.gt(0)) return "25";
  return "0";
}

const PROGRESS_WIDTH_CLASS = {
  "0": "w-0",
  "25": "w-1/4",
  "50": "w-1/2",
  "75": "w-3/4",
  "100": "w-full",
} as const;

export function PurchaseBillMatchPanel({
  supplierAccountId,
  initialPoId,
  initialGrnId,
  currentLines,
  procurementLink,
  overrideReason,
  onOverrideReasonChange,
  onApplyImported,
  onClearLink,
  onRequiresOverrideChange,
}: {
  supplierAccountId: string;
  initialPoId?: string | null;
  initialGrnId?: string | null;
  currentLines: Array<{
    stockItemId: string | null;
    description: string;
    quantity: string;
    rate: string;
  }>;
  procurementLink: PurchaseBillProcurementLink | null;
  overrideReason: string;
  onOverrideReasonChange: (reason: string) => void;
  onApplyImported: (payload: ImportedProcurementPayload) => void;
  onClearLink: () => void;
  onRequiresOverrideChange: (required: boolean) => void;
}) {
  const [modalOpen, setModalOpen] = useState(false);
  const [sources, setSources] = useState<BillableProcurementSource[]>([]);
  const [selectedSourceKeys, setSelectedSourceKeys] = useState<string[]>([]);
  const [evaluation, setEvaluation] = useState<ThreeWayMatchEvaluation | null>(
    null,
  );
  const [isFetching, setIsFetching] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [isApplying, startApplyTransition] = useTransition();
  const [, startMatchTransition] = useTransition();
  const [didAutoLoad, setDidAutoLoad] = useState(false);

  // Shopify Filter Pills & Sort state
  const [searchQuery, setSearchQuery] = useState("");
  const [typeValues, setTypeValues] = useState<string[]>([]);
  const [supplierValues, setSupplierValues] = useState<string[]>([]);
  const [statusValues, setStatusValues] = useState<string[]>([]);
  const [godownValues, setGodownValues] = useState<string[]>([]);
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [sortId, setSortId] = useState<string>("updated_desc");

  const loadSources = useCallback(async () => {
    setIsFetching(true);
    setFetchError(null);
    try {
      const res = await listBillableProcurementSourcesAction(
        supplierAccountId || undefined,
      );
      if (res.ok) {
        setSources(res.data);
      } else {
        setFetchError(res.error || "Could not load purchase orders and GRNs.");
      }
    } catch (err) {
      setFetchError(
        err instanceof Error
          ? err.message
          : "Could not load purchase orders and GRNs.",
      );
    } finally {
      setIsFetching(false);
    }
  }, [supplierAccountId]);

  const supplierOptions = useMemo(() => {
    const map = new Map<string, { value: string; label: string; count: number }>();
    for (const s of sources) {
      const existing = map.get(s.supplierAccountId);
      if (existing) {
        existing.count += 1;
      } else {
        map.set(s.supplierAccountId, {
          value: s.supplierAccountId,
          label: s.supplierName,
          count: 1,
        });
      }
    }
    return Array.from(map.values()).sort((a, b) =>
      a.label.localeCompare(b.label),
    );
  }, [sources]);

  const statusOptions = useMemo(() => {
    const map = new Map<string, number>();
    for (const s of sources) {
      map.set(s.status, (map.get(s.status) ?? 0) + 1);
    }
    return Array.from(map.entries()).map(([status, count]) => ({
      value: status,
      label: SOURCE_STATUS_LABELS[status] ?? status.replace(/_/g, " "),
      count,
    }));
  }, [sources]);

  const godownOptions = useMemo(() => {
    const map = new Map<string, number>();
    for (const s of sources) {
      const names = s.godownNames?.length ? s.godownNames : ["Primary"];
      for (const name of names) {
        map.set(name, (map.get(name) ?? 0) + 1);
      }
    }
    return Array.from(map.entries())
      .map(([name, count]) => ({ value: name, label: name, count }))
      .sort((a, b) => a.label.localeCompare(b.label));
  }, [sources]);

  const filteredAndSortedSources = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = sources.filter((src) => {
      if (typeValues.length > 0 && !typeValues.includes(src.sourceType)) {
        return false;
      }
      if (
        !supplierAccountId &&
        supplierValues.length > 0 &&
        !supplierValues.includes(src.supplierAccountId)
      ) {
        return false;
      }
      if (statusValues.length > 0 && !statusValues.includes(src.status)) {
        return false;
      }
      if (godownValues.length > 0) {
        const names = src.godownNames?.length ? src.godownNames : ["Primary"];
        if (!names.some((n) => godownValues.includes(n))) return false;
      }
      if (dateFrom && src.date < dateFrom) return false;
      if (dateTo && src.date > dateTo) return false;
      if (q) {
        const matchesHeader =
          src.number.toLowerCase().includes(q) ||
          src.supplierName.toLowerCase().includes(q) ||
          (src.poNumber ?? "").toLowerCase().includes(q);
        const matchesLine = src.lines.some(
          (l) =>
            l.itemName.toLowerCase().includes(q) ||
            (l.hsnSac ?? "").toLowerCase().includes(q) ||
            (l.batchName ?? "").toLowerCase().includes(q),
        );
        if (!matchesHeader && !matchesLine) return false;
      }
      return true;
    });

    const activeSort =
      SORT_OPTIONS.find((opt) => opt.id === sortId) ?? SORT_OPTIONS[0]!;
    return [...list].sort((a, b) => {
      const dir = activeSort.direction === "asc" ? 1 : -1;
      if (activeSort.columnId === "updatedAt") {
        const au = a.updatedAt ?? a.date;
        const bu = b.updatedAt ?? b.date;
        return au.localeCompare(bu) * dir;
      }
      if (activeSort.columnId === "date") {
        return a.date.localeCompare(b.date) * dir;
      }
      if (activeSort.columnId === "remaining") {
        return (
          new Decimal(a.totalBillableQty || "0").cmp(
            new Decimal(b.totalBillableQty || "0"),
          ) * dir
        );
      }
      return a.number.localeCompare(b.number) * dir;
    });
  }, [
    dateFrom,
    dateTo,
    godownValues,
    searchQuery,
    sortId,
    sources,
    statusValues,
    supplierAccountId,
    supplierValues,
    typeValues,
  ]);

  const hasActiveFilters = Boolean(
    searchQuery.trim() ||
      typeValues.length > 0 ||
      (!supplierAccountId && supplierValues.length > 0) ||
      statusValues.length > 0 ||
      godownValues.length > 0 ||
      dateFrom ||
      dateTo,
  );

  const clearAllFilters = () => {
    setSearchQuery("");
    setTypeValues([]);
    setSupplierValues([]);
    setStatusValues([]);
    setGodownValues([]);
    setDateFrom("");
    setDateTo("");
  };

  const selectedSources = useMemo(
    () =>
      sources.filter((s) =>
        selectedSourceKeys.includes(`${s.sourceType}:${s.id}`),
      ),
    [selectedSourceKeys, sources],
  );

  const activeSelectionSupplierId =
    supplierAccountId ||
    selectedSources[0]?.supplierAccountId ||
    null;

  const selectionSummary = useMemo(() => {
    let linesCount = 0;
    let remainingQty = new Decimal(0);
    for (const s of selectedSources) {
      linesCount += s.lines.length;
      remainingQty = remainingQty.plus(new Decimal(s.totalBillableQty || "0"));
    }
    return {
      docsCount: selectedSources.length,
      linesCount,
      remainingQty: remainingQty.toFixed(2),
    };
  }, [selectedSources]);

  const applySelection = useCallback(
    (chosenSources: BillableProcurementSource[]) => {
      if (!chosenSources.length) return;
      const firstSupplierId = chosenSources[0]!.supplierAccountId;
      const sameSupplier = chosenSources.filter(
        (s) => s.supplierAccountId === firstSupplierId,
      );
      const allLines: BillableProcurementLine[] = sameSupplier.flatMap(
        (s) => s.lines,
      );
      const grnIds = sameSupplier
        .filter((s) => s.sourceType === "grn")
        .map((s) => s.id);
      const poId =
        sameSupplier.find((s) => s.purchaseOrderId)?.purchaseOrderId ?? null;

      onApplyImported({
        supplierAccountId: firstSupplierId,
        purchaseOrderId: poId,
        grnIds,
        costCentreId:
          allLines.find((l) => l.costCentreId)?.costCentreId ?? null,
        profitCentreId:
          allLines.find((l) => l.profitCentreId)?.profitCentreId ?? null,
        lines: allLines.map((l) => ({
          itemName: l.itemName,
          stockItemId: l.stockItemId,
          hsnSac: l.hsnSac ?? null,
          unitSymbol: l.unitSymbol ?? null,
          gstRate: l.gstRate,
          quantity: l.remainingBillableQty,
          rate: l.rate,
          discount: l.discount,
          purchaseOrderLineId: l.purchaseOrderLineId,
          grnLineId: l.grnLineId,
          godownId: l.godownId,
          batchName: l.batchName ?? null,
          manufacturingDate: l.manufacturingDate ?? null,
          expiryDate: l.expiryDate ?? null,
          costCentreId: l.costCentreId ?? null,
          profitCentreId: l.profitCentreId ?? null,
          allocationsJson: l.allocationsJson ?? null,
        })),
      });
      setModalOpen(false);
    },
    [onApplyImported],
  );

  // Auto-import when navigated directly via ?poId= or ?grnId=
  useEffect(() => {
    if (didAutoLoad || (!initialPoId && !initialGrnId)) return;
    setDidAutoLoad(true);
    void (async () => {
      const res = await listBillableProcurementSourcesAction();
      if (!res.ok) return;
      const target = res.data.find(
        (s) =>
          (initialGrnId && s.sourceType === "grn" && s.id === initialGrnId) ||
          (initialPoId && s.sourceType === "po" && s.id === initialPoId),
      );
      if (target) applySelection([target]);
    })();
  }, [applySelection, didAutoLoad, initialGrnId, initialPoId]);

  // Live 3-way match evaluation when procurement lines are linked
  useEffect(() => {
    if (!procurementLink || !procurementLink.lines.length) {
      setEvaluation(null);
      onRequiresOverrideChange(false);
      return;
    }
    const timer = setTimeout(() => {
      startMatchTransition(async () => {
        const evalRes = await evaluateThreeWayMatchAction(
          procurementLink.lines.map((pl, idx) => {
            const uiLine = currentLines[idx];
            return {
              stockItemId: uiLine?.stockItemId ?? pl.stockItemId ?? null,
              itemName: uiLine?.description || pl.itemName || "Item",
              billedQty: uiLine?.quantity ?? pl.billedQty,
              billedRate: uiLine?.rate ?? pl.billedRate,
              purchaseOrderLineId: pl.purchaseOrderLineId ?? null,
              grnLineId: pl.grnLineId ?? null,
            };
          }),
        );
        if (evalRes.ok) {
          setEvaluation(evalRes.data);
          onRequiresOverrideChange(evalRes.data.requiresOverride);
        }
      });
    }, 220);
    return () => clearTimeout(timer);
  }, [currentLines, onRequiresOverrideChange, procurementLink]);

  const selectableFilteredKeys = useMemo(() => {
    return filteredAndSortedSources
      .filter(
        (s) =>
          !activeSelectionSupplierId ||
          s.supplierAccountId === activeSelectionSupplierId,
      )
      .map((s) => `${s.sourceType}:${s.id}`);
  }, [activeSelectionSupplierId, filteredAndSortedSources]);

  const allSelectableChecked =
    selectableFilteredKeys.length > 0 &&
    selectableFilteredKeys.every((k) => selectedSourceKeys.includes(k));

  const someSelectableChecked =
    !allSelectableChecked &&
    selectableFilteredKeys.some((k) => selectedSourceKeys.includes(k));

  const toggleSelectAll = useCallback(
    (checked: boolean) => {
      if (!checked) {
        setSelectedSourceKeys([]);
        return;
      }
      if (activeSelectionSupplierId) {
        setSelectedSourceKeys(selectableFilteredKeys);
        return;
      }
      // If no supplier locked yet, lock to first visible row's supplier
      const firstSupplier = filteredAndSortedSources[0]?.supplierAccountId;
      if (!firstSupplier) return;
      setSelectedSourceKeys(
        filteredAndSortedSources
          .filter((s) => s.supplierAccountId === firstSupplier)
          .map((s) => `${s.sourceType}:${s.id}`),
      );
    },
    [
      activeSelectionSupplierId,
      filteredAndSortedSources,
      selectableFilteredKeys,
    ],
  );

  const columns = useMemo<
    ColumnDef<DataGridFeatures, BillableProcurementSource, unknown>[]
  >(
    () => [
      {
        id: "expand",
        header: "",
        size: 36,
        minSize: 36,
        enableResizing: false,
        cell: ({ row }) => <DataGridTableRowExpand row={row} />,
        meta: {
          skeleton: <Skeleton className="h-4 w-4" />,
          expandedContent: (src: BillableProcurementSource) => (
            <div className="bg-surface-secondary/60 px-6 py-3">
              <Table className="w-full text-xs">
                <TableHeader>
                  <TableRow>
                    <TableHead>Item</TableHead>
                    <TableHead>Godown</TableHead>
                    <TableHead>Batch / Expiry</TableHead>
                    <TableHead className="text-right">Ordered</TableHead>
                    <TableHead className="text-right">GRN Received</TableHead>
                    <TableHead className="text-right">Remaining</TableHead>
                    <TableHead className="text-right">Rate</TableHead>
                    <TableHead className="text-right">Tax %</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {src.lines.map((line: BillableProcurementLine, i: number) => (
                    <TableRow key={`${src.id}-line-${i}`}>
                      <TableCell className="font-medium text-foreground">
                        <div className="flex flex-col">
                          <span>{line.itemName}</span>
                          {line.hsnSac && (
                            <span className="text-muted-foreground tabular-nums">
                              HSN {line.hsnSac}
                            </span>
                          )}
                        </div>
                      </TableCell>
                      <TableCell className="text-muted-foreground">
                        {line.godownName || "Primary"}
                      </TableCell>
                      <TableCell className="text-muted-foreground tabular-nums">
                        {line.batchName || line.expiryDate ? (
                          <span>
                            {line.batchName || "—"}
                            {line.expiryDate ? ` · Exp ${line.expiryDate}` : ""}
                          </span>
                        ) : (
                          "—"
                        )}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        <Quantity decimals={2} value={line.orderedQty} />
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        <Quantity decimals={2} value={line.receivedQty} />
                      </TableCell>
                      <TableCell className="text-right font-medium tabular-nums">
                        <Quantity
                          decimals={2}
                          value={line.remainingBillableQty}
                        />
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        <Money value={line.rate} tabular />
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {line.gstRate}%
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          ),
        },
      },
      {
        id: "select",
        size: 40,
        minSize: 40,
        enableResizing: false,
        header: () => (
          <Checkbox
            aria-label="Select all visible rows for current supplier"
            checked={allSelectableChecked}
            indeterminate={someSelectableChecked}
            disabled={filteredAndSortedSources.length === 0}
            onCheckedChange={(val) => toggleSelectAll(Boolean(val))}
          />
        ),
        cell: ({ row }) => {
          const src = row.original;
          const key = `${src.sourceType}:${src.id}`;
          const checked = selectedSourceKeys.includes(key);
          const supplierMismatch =
            Boolean(activeSelectionSupplierId) &&
            src.supplierAccountId !== activeSelectionSupplierId;
          return (
            <Tooltip>
              <TooltipTrigger
                render={
                  <span className="inline-flex">
                    <Checkbox
                      aria-label={`Select ${src.sourceType.toUpperCase()} ${src.number}`}
                      checked={checked}
                      disabled={supplierMismatch}
                      onCheckedChange={(val) =>
                        setSelectedSourceKeys((prev) =>
                          val
                            ? [...prev, key]
                            : prev.filter((k) => k !== key),
                        )
                      }
                    />
                  </span>
                }
              />
              {supplierMismatch && (
                <TooltipPopup side="right">
                  Only one supplier can be imported per purchase bill
                </TooltipPopup>
              )}
            </Tooltip>
          );
        },
        meta: { skeleton: <Skeleton className="h-4 w-4" /> },
      },
      {
        id: "document",
        header: "Doc Type & Number",
        size: 175,
        minSize: 150,
        cell: ({ row }) => {
          const src = row.original;
          return (
            <div className="flex flex-col gap-0.5 min-w-0">
              <div className="flex items-center gap-1.5 min-w-0">
                <Badge
                  variant={
                    src.sourceType === "grn" ? "info-light" : "secondary"
                  }
                >
                  {src.sourceType.toUpperCase()}
                </Badge>
                <span className="truncate font-semibold text-foreground tabular-nums">
                  {src.number}
                </span>
              </div>
              {src.sourceType === "grn" && src.poNumber && (
                <span className="truncate text-xs text-muted-foreground tabular-nums">
                  Against PO {src.poNumber}
                </span>
              )}
            </div>
          );
        },
        meta: { skeleton: <Skeleton className="h-5 w-32" /> },
      },
      {
        id: "supplier",
        header: "Supplier",
        size: 165,
        minSize: 130,
        cell: ({ row }) => (
          <span
            className="block min-w-0 truncate font-medium text-foreground"
            title={row.original.supplierName}
          >
            {row.original.supplierName}
          </span>
        ),
        meta: { skeleton: <Skeleton className="h-4 w-28" /> },
      },
      {
        id: "dates",
        header: "Doc & Updated Date",
        size: 145,
        minSize: 125,
        cell: ({ row }) => {
          const src = row.original;
          const updatedLabel = formatShortTimestamp(src.updatedAt);
          return (
            <div className="flex flex-col gap-0.5 tabular-nums">
              <span className="text-foreground">
                <DateText value={src.date} />
              </span>
              {updatedLabel && (
                <span className="text-xs text-muted-foreground">
                  Updated {updatedLabel}
                </span>
              )}
            </div>
          );
        },
        meta: { skeleton: <Skeleton className="h-5 w-24" /> },
      },
      {
        id: "progress",
        header: "PO & GRN Progress",
        size: 175,
        minSize: 155,
        cell: ({ row }) => {
          const src = row.original;
          const ordered = src.orderedQtyTotal ?? src.totalBillableQty;
          const received = src.receivedQtyTotal ?? "0";
          const remaining = src.totalBillableQty;
          const bucket = progressBucket(ordered, received, remaining);
          return (
            <div className="flex flex-col gap-1 min-w-0 tabular-nums">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="text-muted-foreground">
                  Ord <Quantity decimals={0} value={ordered} /> · GRN{" "}
                  <Quantity decimals={0} value={received} />
                </span>
                <span className="font-semibold text-foreground">
                  Rem <Quantity decimals={0} value={remaining} />
                </span>
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-secondary">
                <div
                  className={`h-full rounded-full bg-primary ${PROGRESS_WIDTH_CLASS[bucket]}`}
                />
              </div>
            </div>
          );
        },
        meta: { skeleton: <Skeleton className="h-5 w-36" /> },
      },
      {
        id: "godown",
        header: "Godown / Branch",
        size: 120,
        minSize: 100,
        cell: ({ row }) => {
          const names = row.original.godownNames ?? [];
          if (names.length === 0) {
            return <span className="text-xs text-muted-foreground">Primary</span>;
          }
          if (names.length === 1) {
            return (
              <span className="block truncate text-xs text-foreground">
                {names[0]}
              </span>
            );
          }
          return (
            <Tooltip>
              <TooltipTrigger
                render={
                  <span className="inline-flex cursor-default items-center gap-1 text-xs font-medium text-foreground">
                    <span>Multiple ({names.length})</span>
                  </span>
                }
              />
              <TooltipPopup>{names.join(", ")}</TooltipPopup>
            </Tooltip>
          );
        },
        meta: { skeleton: <Skeleton className="h-4 w-20" /> },
      },
      {
        id: "status",
        header: "Status",
        size: 120,
        minSize: 100,
        cell: ({ row }) => {
          const st = row.original.status;
          return (
            <Badge variant={SOURCE_STATUS_BADGES[st] ?? "secondary"}>
              {SOURCE_STATUS_LABELS[st] ?? st.replace(/_/g, " ")}
            </Badge>
          );
        },
        meta: { skeleton: <Skeleton className="h-5 w-20 rounded-full" /> },
      },
    ],
    [
      activeSelectionSupplierId,
      allSelectableChecked,
      filteredAndSortedSources,
      selectedSourceKeys,
      someSelectableChecked,
      toggleSelectAll,
    ],
  );

  const table = useTable({
    features: dataGridFeatures,
    data: filteredAndSortedSources,
    columns,
    getRowId: (row) => `${row.sourceType}:${row.id}`,
    getRowCanExpand: (row) => row.original.lines.length > 0,
  });

  return (
    <div className="flex flex-col gap-2 border-b border-border bg-surface/60 px-4 py-2 sm:px-6 voucher-no-print">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <Button
            type="button"
            size="sm"
            variant="secondary"
            onClick={() => {
              setSelectedSourceKeys([]);
              void loadSources();
              setModalOpen(true);
            }}
          >
            <FileTextIcon className="size-3.5" aria-hidden="true" />
            <span className="truncate">Import from PO / GRN</span>
          </Button>
          {!supplierAccountId && !procurementLink && (
            <span className="text-muted-foreground">
              Select a supplier first to filter open POs &amp; GRNs
            </span>
          )}
          {procurementLink && (
            <>
              <Badge
                variant={
                  evaluation?.overallStatus === "variance_exceeds_tolerance"
                    ? "destructive-light"
                    : evaluation?.overallStatus === "variance_within_tolerance"
                      ? "warning-light"
                      : "success-light"
                }
              >
                {evaluation?.overallStatus === "variance_exceeds_tolerance"
                  ? "3-Way Match: Override required"
                  : evaluation?.overallStatus === "variance_within_tolerance"
                    ? "3-Way Match: Within tolerance"
                    : "3-Way Matched"}
              </Badge>
              <span className="text-muted-foreground">
                {procurementLink.grnIds?.length
                  ? `${procurementLink.grnIds.length} GRN(s) linked`
                  : "PO linked"}
              </span>
              <Button
                type="button"
                size="sm"
                variant="tertiary"
                onClick={onClearLink}
              >
                Unlink
              </Button>
            </>
          )}
        </div>
      </div>

      {evaluation && evaluation.lines.some((l) => l.status !== "unlinked") && (
        <Card>
          <CardContent className="flex flex-col gap-2 p-3 text-xs">
            <Table className="w-full text-xs">
              <TableHeader>
                <TableRow className="text-muted-foreground">
                  <TableHead className="text-left">Item</TableHead>
                  <TableHead className="text-right">Ordered (PO)</TableHead>
                  <TableHead className="text-right">Received (GRN)</TableHead>
                  <TableHead className="text-right">Billed total</TableHead>
                  <TableHead className="text-right">PO vs Bill rate</TableHead>
                  <TableHead className="text-right">Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {evaluation.lines.map((l, i) => (
                  <TableRow key={`${l.itemName}-${i}`}>
                    <TableCell className="font-medium text-foreground">
                      {l.itemName}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      <Quantity decimals={2} value={l.orderedQty} />
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      <Quantity decimals={2} value={l.receivedQty} />
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      <Quantity decimals={2} value={l.totalBilledQtyAfter} />
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      <Money value={l.poRate} tabular /> vs{" "}
                      <Money value={l.billedRate} tabular />
                    </TableCell>
                    <TableCell className="text-right">
                      <Badge
                        variant={
                          l.status === "variance_exceeds_tolerance"
                            ? "destructive-light"
                            : l.status === "variance_within_tolerance"
                              ? "warning-light"
                              : "success-light"
                        }
                      >
                        {l.status.replace(/_/g, " ")}
                      </Badge>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>

            {evaluation.requiresOverride && (
              <Alert variant="warning">
                <AlertDescription className="flex flex-col gap-1.5">
                  <span>
                    {evaluation.lines
                      .flatMap((l) => l.reasons)
                      .slice(0, 2)
                      .join(" ")}
                  </span>
                  <div className="flex flex-wrap items-center gap-2">
                    <Label
                      htmlFor="match-override-reason"
                      className="text-xs font-medium"
                    >
                      Override reason (required):
                    </Label>
                    <Input
                      id="match-override-reason"
                      size="sm"
                      className="max-w-md"
                      value={overrideReason}
                      onChange={(e) => onOverrideReasonChange(e.target.value)}
                      placeholder="e.g. Approved freight/rate revision by supplier email"
                    />
                  </div>
                </AlertDescription>
              </Alert>
            )}
          </CardContent>
        </Card>
      )}

      <Dialog open={modalOpen} onOpenChange={setModalOpen}>
        <DialogContent size="xl">
          <DialogHeader>
            <DialogTitle>Import from Purchase Order or GRN</DialogTitle>
            <DialogDescription>
              {supplierAccountId
                ? "Select one or more open Purchase Orders or unbilled GRNs for this supplier."
                : "Select open Purchase Orders or unbilled GRNs below to pre-fill supplier and line items."}
            </DialogDescription>
          </DialogHeader>

          <DialogToolbar>
            <TableFilterBar
              search={searchQuery}
              onSearchChange={setSearchQuery}
              searchPlaceholder="Search PO #, GRN #, supplier, item, or batch..."
              searchAriaLabel="Search PO, GRN, supplier, item, or batch"
              sortOptions={SORT_OPTIONS}
              sortValue={sortId}
              onSortChange={(nextId) => setSortId(nextId)}
              hasActiveFilters={hasActiveFilters}
              onClearAll={clearAllFilters}
              pills={
                <>
                  <FilterPill
                    label="Doc Type"
                    mode="multi"
                    options={[
                      {
                        value: "po",
                        label: "Purchase Orders (PO)",
                        count: sources.filter((s) => s.sourceType === "po")
                          .length,
                      },
                      {
                        value: "grn",
                        label: "Goods Receipts (GRN)",
                        count: sources.filter((s) => s.sourceType === "grn")
                          .length,
                      },
                    ]}
                    selectedValues={typeValues}
                    onSelectedValuesChange={setTypeValues}
                  />
                  {!supplierAccountId && supplierOptions.length > 0 && (
                    <FilterPill
                      label="Supplier"
                      mode="multi"
                      searchable
                      searchPlaceholder="Search suppliers..."
                      options={supplierOptions}
                      selectedValues={supplierValues}
                      onSelectedValuesChange={setSupplierValues}
                    />
                  )}
                  <FilterPill
                    label="Status"
                    mode="multi"
                    options={statusOptions}
                    selectedValues={statusValues}
                    onSelectedValuesChange={setStatusValues}
                  />
                  {godownOptions.length > 0 && (
                    <FilterPill
                      label="Godown"
                      mode="multi"
                      options={godownOptions}
                      selectedValues={godownValues}
                      onSelectedValuesChange={setGodownValues}
                    />
                  )}
                  <FilterPill
                    label="Date range"
                    mode="date-range"
                    dateFrom={dateFrom}
                    dateTo={dateTo}
                    onDateRangeChange={(from, to) => {
                      setDateFrom(from);
                      setDateTo(to);
                    }}
                  />
                </>
              }
            />
            {!supplierAccountId && selectedSources.length > 0 && (
              <div className="mt-2 flex items-center gap-1.5 text-xs text-muted-foreground">
                <InfoIcon aria-hidden="true" className="size-3.5 shrink-0" />
                <span>
                  Locked to{" "}
                  <strong className="text-foreground">
                    {selectedSources[0]?.supplierName}
                  </strong>{" "}
                  for this bill (one supplier per purchase bill).
                </span>
              </div>
            )}
          </DialogToolbar>

          <DialogPanel className="min-h-64 py-3">
            {fetchError ? (
              <Alert variant="error">
                <AlertDescription className="flex items-center justify-between gap-3">
                  <span>{fetchError}</span>
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    onClick={() => void loadSources()}
                  >
                    Retry
                  </Button>
                </AlertDescription>
              </Alert>
            ) : !isFetching && filteredAndSortedSources.length === 0 ? (
              <EmptyState
                icon={FileTextIcon}
                title={
                  sources.length === 0
                    ? "No open Purchase Orders or unbilled GRNs"
                    : "No matching Purchase Orders or GRNs"
                }
                description={
                  sources.length === 0
                    ? "Approved Purchase Orders or posted GRNs with remaining billable quantities will appear here."
                    : "Adjust your search or filter pills to see other documents."
                }
                primaryAction={
                  hasActiveFilters ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      onClick={clearAllFilters}
                    >
                      Clear filters
                    </Button>
                  ) : undefined
                }
              />
            ) : (
              <DataGridContainer>
                <DataGrid
                  table={table}
                  recordCount={filteredAndSortedSources.length}
                  isLoading={isFetching && sources.length === 0}
                  loadingMode="skeleton"
                  tableLayout={{
                    dense: true,
                    rowBorder: true,
                    headerBackground: true,
                    width: "auto",
                  }}
                >
                  <DataGridScrollArea>
                    <DataGridTable />
                  </DataGridScrollArea>
                </DataGrid>
              </DataGridContainer>
            )}
          </DialogPanel>

          <DialogFooter
            variant="divided"
            summary={
              <span className="tabular-nums">
                {selectionSummary.docsCount}{" "}
                {selectionSummary.docsCount === 1 ? "document" : "documents"}{" "}
                selected · {selectionSummary.linesCount}{" "}
                {selectionSummary.linesCount === 1 ? "line" : "lines"} ·{" "}
                <Quantity decimals={2} value={selectionSummary.remainingQty} />{" "}
                remaining qty
              </span>
            }
          >
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={() => setModalOpen(false)}
            >
              <span className="truncate">Cancel</span>
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={selectedSourceKeys.length === 0 || isApplying}
              onClick={() => {
                startApplyTransition(() => {
                  const chosen = sources.filter((s) =>
                    selectedSourceKeys.includes(`${s.sourceType}:${s.id}`),
                  );
                  applySelection(chosen);
                });
              }}
            >
              {isApplying && <Spinner className="size-3.5" />}
              <span className="truncate">
                Apply selected ({selectedSourceKeys.length})
              </span>
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
