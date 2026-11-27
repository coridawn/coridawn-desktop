"use client";

import * as React from "react";
import Link from "next/link";
import Decimal from "decimal.js";
import {
  summarizeOpeningStockRows,
  type OpeningBalanceFormRow,
} from "@indisoftpro/contracts";
import { getMessages, isLocale } from "@indisoftpro/i18n";
import { Alert, AlertDescription } from "@indisoftpro/ui/components/ui/alert";
import { Badge } from "@indisoftpro/ui/components/reui/badge";
import { Button } from "@indisoftpro/ui/components/ui/button";
import {
  FormCard,
  FormCardBody,
  FormCardHeader,
} from "@indisoftpro/ui/components/ui/form-card";
import {
  InlineTable,
  type InlineTableColumn,
} from "@indisoftpro/ui/components/ui/inline-table";
import { Input } from "@indisoftpro/ui/components/ui/input";
import { Label } from "@indisoftpro/ui/components/ui/label";
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from "@indisoftpro/ui/components/ui/select";
import { CurrencyInput } from "@indisoftpro/ui/components/patterns/currency-input";
import { DateField } from "@indisoftpro/ui/components/patterns/date-field";
import { NumericInput } from "@indisoftpro/ui/components/patterns/numeric-input";
import { LockIcon } from "@indisoftpro/ui/components/ui/icons";
import { useItemEditor } from "../context/item-context";
import { MasterPickerCombobox } from "./master-picker-combobox";

const ALL_BRANCHES_VALUE = "__all_branches__";

function addDaysIso(isoDate: string, days: number): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDate) || !Number.isFinite(days) || days <= 0) {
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

export function OpeningStockDistributionCard() {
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
  const unitSuffix = baseUnit?.symbol || baseUnit?.name || "";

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
    if (data.godownId || Number(data.openingQuantity || "0") > 0) {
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

  const summary = React.useMemo(
    () =>
      summarizeOpeningStockRows(
        rows,
        data.openingRate || data.buyingPrice || "0.00",
      ),
    [rows, data.openingRate, data.buyingPrice],
  );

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
    (
      index: number,
      patch: Partial<OpeningBalanceFormRow>,
    ) => {
      if (openingLocked) return;
      const next = rows.map((row, idx) =>
        idx === index ? { ...row, ...patch } : row,
      );
      updateRows(next);
    },
    [openingLocked, rows, updateRows],
  );

  const godownOptionsForBranch = React.useCallback(
    (branchId: string | null | undefined) => {
      if (!branchId) return directGodowns;
      const branch = branchById.get(branchId);
      if (!branch) return directGodowns;
      const narrowed = directGodowns.filter((g) => {
        if (branch.kind === "container_godown") {
          return g.parentId === branch.id || g.id === branch.id;
        }
        return (
          g.branchGstinId === branch.id ||
          (branch.branchGstin && g.branchGstin === branch.branchGstin)
        );
      });
      return narrowed.length > 0 ? narrowed : directGodowns;
    },
    [directGodowns, branchById],
  );

  const columns: InlineTableColumn<OpeningBalanceFormRow>[] = React.useMemo(
    () => [
      {
        key: "branch",
        header: m.branchLabel,
        className: "min-w-36",
        renderCell: (row, idx) => {
          if (branches.length === 0) {
            return (
              <span className="text-xs text-muted-foreground">
                {row.branchLabel || "Main Branch"}
              </span>
            );
          }
          const branchItems = [
            { value: ALL_BRANCHES_VALUE, label: "All branches" },
            ...branches.map((b) => ({
              value: b.id,
              label: b.branchGstin ? `${b.name} (${b.branchGstin})` : b.name,
            })),
          ];
          return (
            <Select
              items={branchItems}
              value={row.branchGstinId ?? ALL_BRANCHES_VALUE}
              disabled={openingLocked}
              onValueChange={(value) => {
                if (!value || value === ALL_BRANCHES_VALUE) {
                  updateRowAt(idx, { branchGstinId: null, branchLabel: null });
                  return;
                }
                const branch = branchById.get(value);
                const validGodowns = godownOptionsForBranch(value);
                const keepCurrentGodown = validGodowns.some(
                  (g) => g.id === row.godownId,
                );
                updateRowAt(idx, {
                  branchGstinId: value,
                  branchLabel: branch?.name ?? row.branchLabel ?? null,
                  godownId: keepCurrentGodown
                    ? row.godownId
                    : (validGodowns[0]?.id ?? null),
                });
              }}
            >
              <SelectTrigger size="sm" aria-label={m.branchLabel}>
                <SelectValue />
              </SelectTrigger>
              <SelectPopup>
                {branchItems.map((opt) => (
                  <SelectItem key={opt.value} value={opt.value}>
                    {opt.label}
                  </SelectItem>
                ))}
              </SelectPopup>
            </Select>
          );
        },
      },
      {
        key: "godown",
        header: m.godownLabel,
        className: "min-w-40",
        renderCell: (row, idx) => {
          const filtered = godownOptionsForBranch(row.branchGstinId);
          const godownItems = filtered.map((g) => ({
            value: g.id,
            label: g.parentName ? `${g.parentName} / ${g.name}` : g.name,
          }));
          return (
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
                  branchGstinId: row.branchGstinId ?? null,
                  branchLabel: row.branchGstinId
                    ? (row.branchLabel ??
                      inferredBranch?.name ??
                      picked?.parentName ??
                      picked?.branchGstin ??
                      null)
                    : (inferredBranch?.name ??
                      picked?.parentName ??
                      picked?.branchGstin ??
                      null),
                });
              }}
            >
              <SelectTrigger size="sm" aria-label={m.godownLabel}>
                <SelectValue />
              </SelectTrigger>
              <SelectPopup>
                {godownItems.map((opt) => (
                  <SelectItem key={opt.value} value={opt.value}>
                    {opt.label}
                  </SelectItem>
                ))}
              </SelectPopup>
            </Select>
          );
        },
      },
      ...(showBatchCol
        ? ([
            {
              key: "batchName",
              header: m.batchNoLabel,
              className: "min-w-28",
              renderCell: (row: OpeningBalanceFormRow, idx: number) => (
                <Input
                  size="sm"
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
              className: "min-w-44",
              renderCell: (row: OpeningBalanceFormRow, idx: number) => (
                <DateField
                  size="sm"
                  value={row.manufacturingDate ?? ""}
                  disabled={openingLocked}
                  ariaLabel={m.mfgDateLabel}
                  onChange={(val) => {
                    const mfg = val || null;
                    const autoExpiry =
                      mfg && !row.expiryDate && data.shelfLifeDays
                        ? addDaysIso(mfg, data.shelfLifeDays)
                        : row.expiryDate ?? null;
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
              className: "min-w-44",
              renderCell: (row: OpeningBalanceFormRow, idx: number) => {
                const invalidRange = Boolean(
                  row.manufacturingDate &&
                    row.expiryDate &&
                    row.expiryDate < row.manufacturingDate,
                );
                return (
                  <div className="flex flex-col gap-1">
                    <DateField
                      size="sm"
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
                  </div>
                );
              },
            },
          ] satisfies InlineTableColumn<OpeningBalanceFormRow>[])
        : []),
      {
        key: "quantity",
        header: unitSuffix ? `Qty (${unitSuffix})` : "Qty",
        align: "right",
        className: "min-w-28",
        renderCell: (row, idx) => (
          <NumericInput
            size="sm"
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
        ),
      },
      {
        key: "rate",
        header: "Rate (₹)",
        align: "right",
        className: "min-w-28",
        renderCell: (row, idx) => (
          <CurrencyInput
            size="sm"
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
        className: "min-w-24",
        renderCell: (_row, idx) => (
          <span className="text-sm font-medium tabular-nums text-foreground">
            ₹{summary.rowValues[idx] ?? "0.00"}
          </span>
        ),
      },
    ],
    [
      m,
      branches,
      branchById,
      directGodowns,
      godownOptionsForBranch,
      openingLocked,
      showBatchCol,
      showExpiryCols,
      data.shelfLifeDays,
      data.buyingPrice,
      unitSuffix,
      summary.rowValues,
      updateRowAt,
    ],
  );

  if (isService) return null;

  return (
    <FormCard id="card-opening-stock">
      <FormCardHeader
        title={m.openingDistributionTitle}
        description={m.openingDistributionDesc}
        badge={
          openingLocked ? (
            <Badge variant="warning-light">
              <LockIcon className="size-3" />
              <span>Locked</span>
            </Badge>
          ) : rows.length > 0 ? (
            <Badge variant="info-light">{rows.length} rows</Badge>
          ) : undefined
        }
      />
      <FormCardBody className="@container/card flex flex-col gap-4">
        {openingLocked && (
          <Alert variant="warning">
            <AlertDescription className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span>{m.openingLockedNotice}</span>
              <Button
                size="sm"
                variant="secondary"
                render={<Link href="/stock" />}
              >
                {m.goToStockAdjustments}
              </Button>
            </AlertDescription>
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

          <div className="flex flex-col gap-1.5 justify-end">
            <div className="grid grid-cols-3 gap-2 rounded-md border border-border/60 bg-muted/50 px-3 py-2">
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
          addRowLabel="Add godown opening balance"
          onRemoveRow={openingLocked ? undefined : handleRemoveRow}
          removeRowLabel="Remove opening balance row"
          disabled={openingLocked}
          emptyTitle="No opening stock configured"
          emptyDescription="Add godown-wise opening quantities, rates, and batch/expiry details when migrating books."
          emptyActionLabel="Add opening balance row"
        />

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
          <div className="grid grid-cols-1 gap-2.5 pt-2 border-t border-border/50 @[20rem]/card:grid-cols-2">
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
      </FormCardBody>
    </FormCard>
  );
}
