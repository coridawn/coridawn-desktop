"use client";

import * as React from "react";
import Link from "next/link";
import Decimal from "decimal.js";
import {
  computeBatchExpiryStatus,
  convertOpeningRowToBase,
  findDuplicateOpeningAllocations,
  mergeDuplicateOpeningRows,
  summarizeOpeningStockRows,
  type OpeningBalanceFormRow,
} from "@coridawn/contracts";
import { resolveChainedFactorsToBase } from "@coridawn/services/inventory/unit-conversion";
import { formatUnitLabel } from "@coridawn/services/inventory/unit-ladder";
import { getMessages, isLocale } from "@coridawn/i18n";
import {
  Alert,
  AlertAction,
  AlertDescription,
} from "@coridawn/ui/components/ui/alert";
import { Badge } from "@coridawn/ui/components/reui/badge";
import { Button } from "@coridawn/ui/components/ui/button";
import { FormWell } from "@coridawn/ui/components/ui/progressive-well";
import {
  InlineTable,
  type InlineTableColumn,
} from "@coridawn/ui/components/ui/inline-table";
import { Input } from "@coridawn/ui/components/ui/input";
import { Label } from "@coridawn/ui/components/ui/label";
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from "@coridawn/ui/components/ui/select";
import { CurrencyInput } from "@coridawn/ui/components/patterns/currency-input";
import { DateField } from "@coridawn/ui/components/patterns/date-field";
import { NumericInput } from "@coridawn/ui/components/patterns/numeric-input";
import { LockIcon } from "@coridawn/ui/components/ui/icons";
import { useItemEditor } from "../context/item-context";
import { MasterPickerCombobox } from "./master-picker-combobox";

function addDaysIso(isoDate: string, days: number): string | null {
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(isoDate) ||
    !Number.isFinite(days) ||
    days <= 0
  ) {
    return null;
  }
  const parsed = Date.parse(`${isoDate}T00:00:00Z`);
  if (!Number.isFinite(parsed)) return null;
  const next = new Date(parsed + Math.round(days) * 86_400_000);
  const y = next.getUTCFullYear();
  const m = String(next.getUTCMonth() + 1).padStart(2, "0");
  const d = String(next.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function isPositiveDecimal(value: string | null | undefined): boolean {
  if (!value) return false;
  try {
    return new Decimal(value).gt(0);
  } catch {
    return false;
  }
}

export function OpeningStockDistributionCard({
  embedded = false,
}: {
  embedded?: boolean;
}) {
  const locale =
    typeof document !== "undefined" && isLocale(document.documentElement.lang)
      ? document.documentElement.lang
      : "en";
  const m = getMessages(locale).stockSync;

  const { state, dispatch, bundle, openingLocked } = useItemEditor();
  const { data, errors } = state;

  const isService = data.itemType === "service";
  const baseUnit = React.useMemo(
    () => bundle.units.find((u) => u.id === data.unitId),
    [bundle.units, data.unitId],
  );
  const unitSuffix =
    baseUnit?.symbol?.trim() || baseUnit?.name?.trim() || "";

  const directGodowns = React.useMemo(
    () =>
      bundle.godowns.filter((g) => g.isActive && g.allowDirectStock !== false),
    [bundle.godowns],
  );

  const branches = React.useMemo(
    () => bundle.branches ?? [],
    [bundle.branches],
  );

  const branchById = React.useMemo(() => {
    const map = new Map<string, (typeof branches)[number]>();
    for (const b of branches) {
      map.set(b.id, b);
    }
    return map;
  }, [branches]);

  const rows: OpeningBalanceFormRow[] = React.useMemo(() => {
    if (data.openingBalances && data.openingBalances.length > 0) {
      return data.openingBalances;
    }
    if (data.godownId || isPositiveDecimal(data.openingQuantity)) {
      return [
        {
          key: "opening-row-0",
          branchGstinId: null,
          branchLabel: null,
          godownId: data.godownId ?? directGodowns[0]?.id ?? null,
          batchName: null,
          manufacturingDate: null,
          expiryDate: null,
          quantity: data.openingQuantity || "0",
          rate: data.openingRate || data.buyingPrice || "0.00",
        },
      ];
    }
    return [];
  }, [
    data.openingBalances,
    data.godownId,
    data.openingQuantity,
    data.openingRate,
    data.buyingPrice,
    directGodowns,
  ]);

  const unitFactorsByUnitId = React.useMemo(() => {
    const map = new Map<string, string>();
    const resolved = resolveChainedFactorsToBase(
      data.unitId,
      data.unitConversions ?? [],
    );
    for (const c of resolved) {
      if (c.altUnitId && c.resolvedFactorToBase) {
        map.set(c.altUnitId, c.resolvedFactorToBase);
      }
    }
    return map;
  }, [data.unitId, data.unitConversions]);

  const openingUnitOptions = React.useMemo(() => {
    const opts: Array<{ value: string; label: string }> = [];
    if (baseUnit) {
      opts.push({
        value: baseUnit.id,
        label: `${unitSuffix || formatUnitLabel(baseUnit.name, baseUnit.symbol)} (Base)`,
      });
    }
    for (const c of data.unitConversions ?? []) {
      const u = bundle.units.find((x) => x.id === c.altUnitId);
      if (u) {
        const effFactor = unitFactorsByUnitId.get(u.id) ?? c.factor;
        const cleanFactor = new Decimal(effFactor || "1")
          .toDecimalPlaces(4)
          .toString();
        const uSym = u.symbol?.trim() || u.name.trim();
        opts.push({
          value: u.id,
          label: `${uSym} (×${cleanFactor} ${unitSuffix || "Base"})`,
        });
      }
    }
    return opts;
  }, [baseUnit, data.unitConversions, bundle.units, unitFactorsByUnitId, unitSuffix]);

  const summary = React.useMemo(
    () =>
      summarizeOpeningStockRows(
        rows,
        data.openingRate || data.buyingPrice || "0.00",
        unitFactorsByUnitId,
      ),
    [rows, data.openingRate, data.buyingPrice, unitFactorsByUnitId],
  );

  const duplicateGroups = React.useMemo(
    () => findDuplicateOpeningAllocations(rows),
    [rows],
  );
  const duplicateRowIndices = React.useMemo(() => {
    const set = new Set<number>();
    for (const g of duplicateGroups) {
      for (const idx of g.indices) set.add(idx);
    }
    return set;
  }, [duplicateGroups]);
  const todayIso = React.useMemo(
    () => new Date().toISOString().slice(0, 10),
    [],
  );
  const distinctGodownCount = React.useMemo(() => {
    const ids = new Set(
      rows
        .filter((r) => {
          if (r.godownId) return true;
          try {
            return new Decimal(r.quantity || "0").gt(0);
          } catch {
            return false;
          }
        })
        .map((r) => r.godownId ?? "__primary__"),
    );
    return ids.size;
  }, [rows]);

  const showBatchCol = Boolean(data.isBatchWise || data.trackExpiry);
  const showExpiryCols = Boolean(data.trackExpiry || data.isBatchWise);
  const hasPositiveQty = React.useMemo(() => {
    try {
      return new Decimal(summary.totalQuantity || "0").gt(0);
    } catch {
      return false;
    }
  }, [summary.totalQuantity]);

  const updateRows = React.useCallback(
    (nextRows: OpeningBalanceFormRow[]) => {
      dispatch({
        type: "SET_FIELD",
        field: "openingBalances",
        value: nextRows,
      });
    },
    [dispatch],
  );

  const handleAddRow = React.useCallback(() => {
    if (openingLocked) return;
    const defaultGodown =
      directGodowns.find((g) => g.id === data.defaultGodownId) ??
      directGodowns.find((g) => g.isDefault) ??
      directGodowns[0] ??
      null;
    const matchedBranch = defaultGodown?.parentId
      ? branchById.get(defaultGodown.parentId)
      : defaultGodown?.branchGstinId
        ? branchById.get(defaultGodown.branchGstinId)
        : undefined;
    const nextRow: OpeningBalanceFormRow = {
      key: `opening-row-${Date.now()}-${rows.length}`,
      branchGstinId: null,
      branchLabel:
        matchedBranch?.name ??
        defaultGodown?.parentName ??
        defaultGodown?.branchGstin ??
        null,
      godownId: defaultGodown?.id ?? null,
      batchName: null,
      manufacturingDate: null,
      expiryDate: null,
      quantity: "0",
      rate: data.buyingPrice || data.openingRate || "0.00",
    };
    updateRows([...rows, nextRow]);
  }, [
    openingLocked,
    directGodowns,
    data.defaultGodownId,
    data.buyingPrice,
    data.openingRate,
    branchById,
    rows,
    updateRows,
  ]);

  const handleRemoveRow = React.useCallback(
    (index: number) => {
      if (openingLocked) return;
      updateRows(rows.filter((_, idx) => idx !== index));
    },
    [openingLocked, rows, updateRows],
  );

  const updateRowAt = React.useCallback(
    (index: number, patch: Partial<OpeningBalanceFormRow>) => {
      if (openingLocked) return;
      const next = rows.map((row, idx) =>
        idx === index ? { ...row, ...patch } : row,
      );
      updateRows(next);
    },
    [openingLocked, rows, updateRows],
  );

  const columns: InlineTableColumn<OpeningBalanceFormRow>[] = React.useMemo(
    () => [
      {
        key: "godown",
        header: m.godownLabel,
        size: 176,
        minSize: 150,
        renderCell: (row, idx) => {
          const godownItems = directGodowns.map((g) => ({
            value: g.id,
            label: g.parentName ? `${g.parentName} / ${g.name}` : g.name,
          }));
          const selectedGodown = directGodowns.find(
            (g) => g.id === row.godownId,
          );
          const derivedBranch = selectedGodown?.parentId
            ? branchById.get(selectedGodown.parentId)?.name
            : selectedGodown?.branchGstinId
              ? branchById.get(selectedGodown.branchGstinId)?.name
              : undefined;
          const branchDisplay =
            derivedBranch ??
            row.branchLabel ??
            selectedGodown?.branchGstin ??
            selectedGodown?.parentName ??
            "Main Branch";
          const isDuplicate = duplicateRowIndices.has(idx);
          return (
            <div className="flex flex-col gap-1">
              <Select
                items={godownItems}
                value={row.godownId ?? ""}
                disabled={openingLocked || godownItems.length === 0}
                onValueChange={(value) => {
                  const picked = directGodowns.find((g) => g.id === value);
                  const inferredBranch = picked?.parentId
                    ? branchById.get(picked.parentId)
                    : picked?.branchGstinId
                      ? branchById.get(picked.branchGstinId)
                      : undefined;
                  updateRowAt(idx, {
                    godownId: value || null,
                    branchGstinId: picked?.branchGstinId ?? null,
                    branchLabel:
                      inferredBranch?.name ??
                      picked?.parentName ??
                      picked?.branchGstin ??
                      null,
                  });
                }}
              >
                <SelectTrigger
                  size="sm"
                  variant="inline"
                  aria-label={m.godownLabel}
                >
                  <SelectValue placeholder="Select godown..." />
                </SelectTrigger>
                <SelectPopup>
                  {godownItems.map((opt) => (
                    <SelectItem key={opt.value} value={opt.value}>
                      {opt.label}
                    </SelectItem>
                  ))}
                </SelectPopup>
              </Select>
              <span className="truncate text-xs text-muted-foreground">
                Branch: {branchDisplay}
              </span>
              {isDuplicate && (
                <Badge variant="warning-light">Duplicate godown + batch</Badge>
              )}
            </div>
          );
        },
      },
      ...(showBatchCol
        ? ([
            {
              key: "batchName",
              header: m.batchNoLabel,
              size: 140,
              minSize: 120,
              renderCell: (row: OpeningBalanceFormRow, idx: number) => (
                <Input
                  size="sm"
                  variant="inline"
                  value={row.batchName ?? ""}
                  disabled={openingLocked}
                  placeholder="e.g. B-2401"
                  aria-label={m.batchNoLabel}
                  onChange={(e) =>
                    updateRowAt(idx, {
                      batchName: e.target.value || null,
                    })
                  }
                />
              ),
            },
          ] satisfies InlineTableColumn<OpeningBalanceFormRow>[])
        : []),
      ...(showExpiryCols
        ? ([
            {
              key: "manufacturingDate",
              header: m.mfgDateLabel,
              size: 164,
              minSize: 144,
              renderCell: (row: OpeningBalanceFormRow, idx: number) => (
                <DateField
                  size="sm"
                  variant="inline"
                  value={row.manufacturingDate ?? ""}
                  disabled={openingLocked}
                  ariaLabel={m.mfgDateLabel}
                  onChange={(val) => {
                    const mfg = val || null;
                    const autoExpiry =
                      mfg && !row.expiryDate && data.shelfLifeDays
                        ? addDaysIso(mfg, data.shelfLifeDays)
                        : (row.expiryDate ?? null);
                    updateRowAt(idx, {
                      manufacturingDate: mfg,
                      expiryDate: autoExpiry,
                    });
                  }}
                />
              ),
            },
            {
              key: "expiryDate",
              header: m.expiryDateLabel,
              size: 164,
              minSize: 144,
              renderCell: (row: OpeningBalanceFormRow, idx: number) => {
                const invalidRange = Boolean(
                  row.manufacturingDate &&
                  row.expiryDate &&
                  row.expiryDate < row.manufacturingDate,
                );
                const expiryStatus = computeBatchExpiryStatus(
                  row.expiryDate,
                  todayIso,
                  data.expiryAlertDays ?? 30,
                );
                return (
                  <div className="flex flex-col gap-1">
                    <DateField
                      size="sm"
                      variant="inline"
                      value={row.expiryDate ?? ""}
                      disabled={openingLocked}
                      invalid={invalidRange}
                      minDate={row.manufacturingDate || undefined}
                      ariaLabel={m.expiryDateLabel}
                      onChange={(val) =>
                        updateRowAt(idx, {
                          expiryDate: val || null,
                        })
                      }
                    />
                    {invalidRange && (
                      <span className="text-xs text-destructive">
                        Expiry before Mfg date
                      </span>
                    )}
                    {!invalidRange && expiryStatus.status === "expired" && (
                      <Badge variant="warning-light">
                        Batch already expired
                      </Badge>
                    )}
                  </div>
                );
              },
            },
          ] satisfies InlineTableColumn<OpeningBalanceFormRow>[])
        : []),
      ...(openingUnitOptions.length > 1
        ? ([
            {
              key: "unitId",
              header: "Unit",
              size: 144,
              minSize: 120,
              renderCell: (row: OpeningBalanceFormRow, idx: number) => (
                <Select
                  items={openingUnitOptions}
                  value={row.unitId ?? data.unitId ?? ""}
                  disabled={openingLocked}
                  onValueChange={(val) =>
                    updateRowAt(idx, {
                      unitId: val && val !== data.unitId ? val : null,
                    })
                  }
                >
                  <SelectTrigger
                    size="sm"
                    variant="inline"
                    className="w-full min-w-0"
                    aria-label="Allocation unit"
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectPopup>
                    {openingUnitOptions.map((opt) => (
                      <SelectItem key={opt.value} value={opt.value}>
                        {opt.label}
                      </SelectItem>
                    ))}
                  </SelectPopup>
                </Select>
              ),
            },
          ] satisfies InlineTableColumn<OpeningBalanceFormRow>[])
        : []),
      {
        key: "quantity",
        header: "Qty",
        align: "right",
        size: 112,
        minSize: 96,
        renderCell: (row, idx) => {
          const altFactor =
            row.unitId && unitFactorsByUnitId.get(row.unitId)
              ? unitFactorsByUnitId.get(row.unitId)
              : null;
          const conv = altFactor
            ? convertOpeningRowToBase({
                quantity: row.quantity || "0",
                rate: row.rate || data.buyingPrice || "0",
                factor: altFactor,
              })
            : null;
          return (
            <div className="flex flex-col items-end gap-0.5">
              <NumericInput
                size="sm"
                variant="inline"
                value={row.quantity}
                disabled={openingLocked}
                placeholder="0.0000"
                aria-label="Opening quantity"
                onChange={(val) =>
                  updateRowAt(idx, {
                    quantity: val || "0",
                  })
                }
              />
              {conv && isPositiveDecimal(row.quantity) && (
                <span className="text-xs tabular-nums text-muted-foreground">
                  = {conv.baseQuantity} {unitSuffix}
                </span>
              )}
            </div>
          );
        },
      },
      {
        key: "rate",
        header: "Rate (₹)",
        align: "right",
        size: 116,
        minSize: 100,
        renderCell: (row, idx) => (
          <CurrencyInput
            size="sm"
            variant="inline"
            className="w-full"
            value={row.rate}
            disabled={openingLocked}
            placeholder={data.buyingPrice || "0.00"}
            aria-label="Opening rate"
            onChange={(val) =>
              updateRowAt(idx, {
                rate: val || "0.00",
              })
            }
          />
        ),
      },
      {
        key: "lineValue",
        header: "Value (₹)",
        align: "right",
        size: 96,
        minSize: 84,
        renderCell: (_row, idx) => (
          <span className="text-sm font-medium tabular-nums text-foreground">
            ₹{summary.rowValues[idx] ?? "0.00"}
          </span>
        ),
      },
    ],
    [
      m,
      branchById,
      directGodowns,
      duplicateRowIndices,
      openingLocked,
      showBatchCol,
      showExpiryCols,
      openingUnitOptions,
      unitFactorsByUnitId,
      todayIso,
      data.unitId,
      data.shelfLifeDays,
      data.expiryAlertDays,
      data.buyingPrice,
      unitSuffix,
      summary.rowValues,
      updateRowAt,
    ],
  );

  if (isService) return null;

  const badge = openingLocked ? (
    <Badge variant="warning-light">
      <LockIcon className="size-3.5" />
      <span>Locked</span>
    </Badge>
  ) : rows.length > 0 ? (
    <Badge variant="info-light">
      {rows.length} {rows.length === 1 ? "batch" : "batches"} across{" "}
      {distinctGodownCount}{" "}
      {distinctGodownCount === 1 ? "godown" : "godowns"}
    </Badge>
  ) : undefined;

  const body = (
    <div className="@container/card flex flex-col gap-4">
        {openingLocked && (
          <Alert variant="warning">
            <AlertDescription className="text-xs">
              {m.openingLockedNotice}
            </AlertDescription>
            <AlertAction>
              <Button
                size="sm"
                variant="secondary"
                render={<Link href="/stock" />}
              >
                {m.goToStockAdjustments}
              </Button>
            </AlertAction>
          </Alert>
        )}

        <div className="grid grid-cols-1 gap-3 @[21rem]/card:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="item-opening-date" className="text-foreground">
              {m.openingDateLabel}
            </Label>
            <DateField
              id="item-opening-date"
              name="openingDate"
              value={data.openingDate || bundle.booksBeginDate || ""}
              disabled={openingLocked}
              onChange={(val) =>
                dispatch({
                  type: "SET_FIELD",
                  field: "openingDate",
                  value: val || null,
                })
              }
            />
          </div>

          <div className="flex flex-col justify-end gap-1.5">
            <div className="grid grid-cols-3 gap-2 rounded-xl bg-surface-secondary px-3.5 py-2.5">
              <div className="flex flex-col">
                <span className="text-xs text-muted-foreground">
                  {m.totalQtyLabel}
                </span>
                <span className="text-sm font-semibold tabular-nums text-foreground">
                  {summary.totalQuantity}
                  {unitSuffix ? ` ${unitSuffix}` : ""}
                </span>
              </div>
              <div className="flex flex-col">
                <span className="text-xs text-muted-foreground">
                  {m.weightedAvgRateLabel}
                </span>
                <span className="text-sm font-semibold tabular-nums text-foreground">
                  ₹{summary.weightedAverageRate}
                </span>
              </div>
              <div className="flex flex-col">
                <span className="text-xs text-muted-foreground">
                  {m.totalValueLabel}
                </span>
                <span className="text-sm font-semibold tabular-nums text-foreground">
                  ₹{summary.totalValue}
                </span>
              </div>
            </div>
          </div>
        </div>

        <InlineTable<OpeningBalanceFormRow>
          rows={rows}
          columns={columns}
          getRowKey={(row, idx) => row.key ?? `opening-row-${idx}`}
          onAddRow={openingLocked ? undefined : handleAddRow}
          addRowLabel="Add batch / godown split"
          onRemoveRow={openingLocked ? undefined : handleRemoveRow}
          removeRowLabel="Remove opening balance row"
          disabled={openingLocked}
          emptyTitle="No opening stock configured"
          emptyDescription="Add godown-wise opening quantities, rates, and batch/expiry details when migrating books."
          emptyActionLabel="Add batch / godown split"
        />

        {duplicateGroups.length > 0 && !openingLocked && (
          <Alert variant="warning">
            <AlertDescription className="text-xs">
              Duplicate opening rows detected for the same godown and batch
              number.
            </AlertDescription>
            <AlertAction>
              <Button
                type="button"
                size="sm"
                variant="secondary"
                onClick={() =>
                  updateRows(
                    mergeDuplicateOpeningRows(
                      rows,
                      data.openingRate || data.buyingPrice || "0.00",
                      data.unitId ?? null,
                      unitFactorsByUnitId,
                    ),
                  )
                }
              >
                Merge duplicate rows
              </Button>
            </AlertAction>
          </Alert>
        )}

        {errors.openingBalances && (
          <span className="text-xs font-medium text-destructive">
            {errors.openingBalances}
          </span>
        )}
        {errors.openingQuantity && (
          <span className="text-xs font-medium text-destructive">
            {errors.openingQuantity}
          </span>
        )}

        {hasPositiveQty && (
          <div className="grid grid-cols-1 gap-2.5 border-t border-border-subdued pt-3 @[20rem]/card:grid-cols-2">
            <div className="flex flex-col gap-1">
              <Label
                htmlFor="item-opening-po"
                className="text-xs font-medium text-muted-foreground"
              >
                Initial Purchase Order (optional)
              </Label>
              <MasterPickerCombobox
                id="item-opening-po"
                label="Purchase Order"
                value={data.openingPoId ?? null}
                options={bundle.purchaseOrders ?? []}
                placeholder="Search PO..."
                searchPlaceholder="Search PO number..."
                onSelect={(id) =>
                  dispatch({
                    type: "SET_FIELD",
                    field: "openingPoId",
                    value: id,
                  })
                }
              />
            </div>
            <div className="flex flex-col gap-1">
              <Label
                htmlFor="item-opening-grn"
                className="text-xs font-medium text-muted-foreground"
              >
                Initial GRN reference (optional)
              </Label>
              <MasterPickerCombobox
                id="item-opening-grn"
                label="GRN"
                value={data.openingGrnId ?? null}
                options={bundle.grns ?? []}
                placeholder="Search GRN..."
                searchPlaceholder="Search GRN number..."
                onSelect={(id) =>
                  dispatch({
                    type: "SET_FIELD",
                    field: "openingGrnId",
                    value: id,
                  })
                }
              />
            </div>
          </div>
        )}
    </div>
  );

  if (embedded) {
    return (
      <div
        id="card-opening-stock"
        className="flex flex-col gap-3 border-t border-border-subdued pt-4 animate-in fade-in-0 duration-200 motion-reduce:animate-none"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-col gap-0.5">
            <span className="text-label font-medium text-foreground">
              {m.openingDistributionTitle}
            </span>
            <span className="text-caption text-muted-foreground">
              {m.openingDistributionDesc}
            </span>
          </div>
          {badge}
        </div>
        {body}
      </div>
    );
  }

  return (
    <FormWell
      id="card-opening-stock"
      title={m.openingDistributionTitle}
      description={m.openingDistributionDesc}
      action={badge}
    >
      {body}
    </FormWell>
  );
}
