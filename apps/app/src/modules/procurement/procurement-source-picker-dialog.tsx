"use client";
"use no memo";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Decimal from "decimal.js";
import { useTable, type ColumnDef } from "@tanstack/react-table";
import type {
  BillableProcurementLine,
  BillableProcurementSource,
} from "@coridawn/services/procurement";
import { Badge } from "@coridawn/ui/components/reui/badge";
import { Button } from "@coridawn/ui/components/ui/button";
import { Checkbox } from "@coridawn/ui/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogTitle,
  DialogToolbar,
} from "@coridawn/ui/components/ui/dialog";
import { Money } from "@coridawn/ui/components/ui/money";
import { DateText } from "@coridawn/ui/components/ui/date-text";
import { Quantity } from "@coridawn/ui/components/ui/quantity";
import { Skeleton } from "@coridawn/ui/components/ui/skeleton";
import { Spinner } from "@coridawn/ui/components/ui/spinner";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@coridawn/ui/components/ui/table";
import {
  Alert,
  AlertAction,
  AlertDescription,
} from "@coridawn/ui/components/ui/alert";
import {
  Tooltip,
  TooltipPopup,
  TooltipTrigger,
} from "@coridawn/ui/components/ui/tooltip";
import {
  DataGrid,
  DataGridContainer,
  dataGridFeatures,
  type DataGridFeatures,
} from "@coridawn/ui/components/reui/data-grid/data-grid";
import {
  DataGridTable,
  DataGridTableRowExpand,
} from "@coridawn/ui/components/reui/data-grid/data-grid-table";
import { DataGridScrollArea } from "@coridawn/ui/components/reui/data-grid/data-grid-scroll-area";
import { EmptyState } from "@coridawn/ui/components/patterns/states";
import {
  FilterPill,
  TableFilterBar,
  type SortPopoverOption,
} from "@coridawn/ui/components/patterns/table-filter-bar";
import { FileTextIcon, InfoIcon } from "@coridawn/ui/components/ui/icons";

export type ProcurementSourceType = "po" | "grn";

export const PROCUREMENT_SOURCE_STATUS_LABELS: Record<string, string> = {
  approved: "Approved",
  partially_received: "Partially received",
  fully_received: "Fully received",
  posted: "Unbilled GRN",
  partially_billed: "Partially billed",
};

export const PROCUREMENT_SOURCE_STATUS_BADGES: Record<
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

export interface ProcurementSourcePickerDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Which document types are selectable (e.g. ["po", "grn"] for Bills, ["po"] for GRNs). */
  allowedSourceTypes?: ReadonlyArray<ProcurementSourceType>;
  mode?: "bill" | "receive";
  supplierAccountId?: string;
  /** Keys (`${sourceType}:${id}`) already linked on the form so duplicates are excluded. */
  excludedKeys?: ReadonlyArray<string>;
  sources: ReadonlyArray<BillableProcurementSource>;
  isFetching: boolean;
  fetchError: string | null;
  onRetry: () => void;
  isApplying?: boolean;
  onApply: (chosenSources: BillableProcurementSource[]) => void;
  title?: string;
  description?: string;
}

export function ProcurementSourcePickerDialog({
  open,
  onOpenChange,
  allowedSourceTypes = ["po", "grn"],
  mode = "bill",
  supplierAccountId = "",
  excludedKeys = [],
  sources,
  isFetching,
  fetchError,
  onRetry,
  isApplying = false,
  onApply,
  title,
  description,
}: ProcurementSourcePickerDialogProps) {
  const [selectedSourceKeys, setSelectedSourceKeys] = useState<string[]>([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [typeValues, setTypeValues] = useState<string[]>([]);
  const [supplierValues, setSupplierValues] = useState<string[]>([]);
  const [statusValues, setStatusValues] = useState<string[]>([]);
  const [godownValues, setGodownValues] = useState<string[]>([]);
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [sortId, setSortId] = useState<string>("updated_desc");

  useEffect(() => {
    if (open) {
      setSelectedSourceKeys([]);
    }
  }, [open]);

  const allowedSet = useMemo(
    () => new Set<ProcurementSourceType>(allowedSourceTypes),
    [allowedSourceTypes],
  );
  const excludedSet = useMemo(() => new Set(excludedKeys), [excludedKeys]);
  const showDocTypeFilter = allowedSourceTypes.length > 1;
  const isPoOnly =
    allowedSourceTypes.length === 1 && allowedSourceTypes[0] === "po";

  const scopedSources = useMemo(
    () =>
      sources.filter((s) => {
        if (!allowedSet.has(s.sourceType)) return false;
        if (excludedSet.has(`${s.sourceType}:${s.id}`)) return false;
        if (supplierAccountId && s.supplierAccountId !== supplierAccountId) {
          return false;
        }
        return true;
      }),
    [allowedSet, excludedSet, sources, supplierAccountId],
  );

  const supplierOptions = useMemo(() => {
    const map = new Map<
      string,
      { value: string; label: string; count: number }
    >();
    for (const s of scopedSources) {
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
  }, [scopedSources]);

  const statusOptions = useMemo(() => {
    const map = new Map<string, number>();
    for (const s of scopedSources) {
      map.set(s.status, (map.get(s.status) ?? 0) + 1);
    }
    return Array.from(map.entries()).map(([status, count]) => ({
      value: status,
      label:
        PROCUREMENT_SOURCE_STATUS_LABELS[status] ?? status.replace(/_/g, " "),
      count,
    }));
  }, [scopedSources]);

  const godownOptions = useMemo(() => {
    const map = new Map<string, number>();
    for (const s of scopedSources) {
      const names = s.godownNames?.length ? s.godownNames : ["Primary"];
      for (const name of names) {
        map.set(name, (map.get(name) ?? 0) + 1);
      }
    }
    return Array.from(map.entries())
      .map(([name, count]) => ({ value: name, label: name, count }))
      .sort((a, b) => a.label.localeCompare(b.label));
  }, [scopedSources]);

  const filteredAndSortedSources = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = scopedSources.filter((src) => {
      if (
        showDocTypeFilter &&
        typeValues.length > 0 &&
        !typeValues.includes(src.sourceType)
      ) {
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
    scopedSources,
    searchQuery,
    showDocTypeFilter,
    sortId,
    statusValues,
    supplierAccountId,
    supplierValues,
    typeValues,
  ]);

  const hasActiveFilters = Boolean(
    searchQuery.trim() ||
    (showDocTypeFilter && typeValues.length > 0) ||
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
      scopedSources.filter((s) =>
        selectedSourceKeys.includes(`${s.sourceType}:${s.id}`),
      ),
    [scopedSources, selectedSourceKeys],
  );

  const activeSelectionSupplierId =
    supplierAccountId || selectedSources[0]?.supplierAccountId || null;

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

  const supplierLockNote =
    mode === "receive"
      ? "Only one supplier can be linked per GRN"
      : "Only one supplier can be imported per purchase bill";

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
                    <TableHead className="w-10 text-left text-xs text-muted-foreground/75 tabular-nums">
                      #
                    </TableHead>
                    <TableHead>Item</TableHead>
                    <TableHead>Godown</TableHead>
                    <TableHead>Batch / Expiry</TableHead>
                    <TableHead className="text-right">Ordered</TableHead>
                    <TableHead className="text-right">GRN Received</TableHead>
                    <TableHead className="text-right">
                      {mode === "receive" ? "Pending" : "Remaining"}
                    </TableHead>
                    <TableHead className="text-right">Rate</TableHead>
                    <TableHead className="text-right">Tax %</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {src.lines.map((line: BillableProcurementLine, i: number) => (
                    <TableRow key={`${src.id}-line-${i}`}>
                      <TableCell className="w-10 text-left text-xs text-muted-foreground/80 tabular-nums">
                        {i + 1}
                      </TableCell>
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
                          val ? [...prev, key] : prev.filter((k) => k !== key),
                        )
                      }
                    />
                  </span>
                }
              />
              {supplierMismatch && (
                <TooltipPopup side="right">{supplierLockNote}</TooltipPopup>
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
        header:
          mode === "receive" ? "PO Receipt Progress" : "PO & GRN Progress",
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
            return (
              <span className="text-xs text-muted-foreground">Primary</span>
            );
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
            <Badge
              variant={PROCUREMENT_SOURCE_STATUS_BADGES[st] ?? "secondary"}
            >
              {PROCUREMENT_SOURCE_STATUS_LABELS[st] ?? st.replace(/_/g, " ")}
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
      mode,
      selectedSourceKeys,
      someSelectableChecked,
      supplierLockNote,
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

  const resolvedTitle =
    title ??
    (isPoOnly
      ? "Select Purchase Order(s)"
      : "Import from Purchase Order or GRN");

  const resolvedDescription =
    description ??
    (isPoOnly
      ? supplierAccountId
        ? "Select one or more open Purchase Orders for this supplier to receive goods against."
        : "Select open Purchase Orders below to pre-fill supplier, godown, and pending line quantities."
      : supplierAccountId
        ? "Select one or more open Purchase Orders or unbilled GRNs for this supplier."
        : "Select open Purchase Orders or unbilled GRNs below to pre-fill supplier and line items.");

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="xl">
        <DialogHeader>
          <DialogTitle>{resolvedTitle}</DialogTitle>
          <DialogDescription>{resolvedDescription}</DialogDescription>
        </DialogHeader>

        <DialogToolbar>
          <TableFilterBar
            search={searchQuery}
            onSearchChange={setSearchQuery}
            searchPlaceholder={
              isPoOnly
                ? "Search PO #, supplier, item, or HSN..."
                : "Search PO #, GRN #, supplier, item, or batch..."
            }
            searchAriaLabel={
              isPoOnly
                ? "Search PO, supplier, item, or HSN"
                : "Search PO, GRN, supplier, item, or batch"
            }
            sortOptions={SORT_OPTIONS}
            sortValue={sortId}
            onSortChange={(nextId) => setSortId(nextId)}
            hasActiveFilters={hasActiveFilters}
            onClearAll={clearAllFilters}
            pills={
              <>
                {showDocTypeFilter && (
                  <FilterPill
                    label="Doc Type"
                    mode="multi"
                    options={[
                      {
                        value: "po",
                        label: "Purchase Orders (PO)",
                        count: scopedSources.filter(
                          (s) => s.sourceType === "po",
                        ).length,
                      },
                      {
                        value: "grn",
                        label: "Goods Receipts (GRN)",
                        count: scopedSources.filter(
                          (s) => s.sourceType === "grn",
                        ).length,
                      },
                    ]}
                    selectedValues={typeValues}
                    onSelectedValuesChange={setTypeValues}
                  />
                )}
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
                {statusOptions.length > 0 && (
                  <FilterPill
                    label="Status"
                    mode="multi"
                    options={statusOptions}
                    selectedValues={statusValues}
                    onSelectedValuesChange={setStatusValues}
                  />
                )}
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
                (
                {mode === "receive"
                  ? "one supplier per GRN"
                  : "one supplier per purchase bill"}
                ).
              </span>
            </div>
          )}
        </DialogToolbar>

        <DialogPanel className="min-h-64 py-3">
          {fetchError ? (
            <Alert variant="error">
              <AlertDescription>{fetchError}</AlertDescription>
              <AlertAction>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={onRetry}
                >
                  Retry
                </Button>
              </AlertAction>
            </Alert>
          ) : !isFetching && filteredAndSortedSources.length === 0 ? (
            <EmptyState
              illustration={
                scopedSources.length === 0
                  ? "purchases-bills-empty"
                  : "system-search-empty"
              }
              illustrationSize="sm"
              icon={FileTextIcon}
              title={
                scopedSources.length === 0
                  ? isPoOnly
                    ? "No open Purchase Orders to receive"
                    : "No open Purchase Orders or unbilled GRNs"
                  : isPoOnly
                    ? "No matching Purchase Orders"
                    : "No matching Purchase Orders or GRNs"
              }
              description={
                scopedSources.length === 0
                  ? isPoOnly
                    ? "Approved or partially received Purchase Orders with pending quantities will appear here."
                    : "Approved Purchase Orders or posted GRNs with remaining billable quantities will appear here."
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
                isLoading={isFetching && scopedSources.length === 0}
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
              {mode === "receive" ? "pending qty" : "remaining qty"}
            </span>
          }
        >
          <Button
            type="button"
            size="sm"
            variant="secondary"
            onClick={() => onOpenChange(false)}
          >
            <span className="truncate">Cancel</span>
          </Button>
          <Button
            type="button"
            size="sm"
            disabled={selectedSourceKeys.length === 0 || isApplying}
            onClick={() => onApply(selectedSources)}
          >
            {isApplying && <Spinner className="size-3.5" />}
            <span className="truncate">
              Apply selected ({selectedSourceKeys.length})
            </span>
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
