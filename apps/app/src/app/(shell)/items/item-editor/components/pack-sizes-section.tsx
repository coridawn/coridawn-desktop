"use client";

import * as React from "react";
import Decimal from "decimal.js";
import { Button } from "@coridawn/ui/components/ui/button";
import { Label } from "@coridawn/ui/components/ui/label";
import { PlusIcon, TrashIcon } from "@coridawn/ui/components/ui/icons";
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from "@coridawn/ui/components/ui/select";
import {
  Tooltip,
  TooltipPopup,
  TooltipTrigger,
} from "@coridawn/ui/components/ui/tooltip";
import { NumericInput } from "@coridawn/ui/components/patterns/numeric-input";
import type { ItemUnitRole } from "@coridawn/contracts";
import {
  applyPackRoleChange,
  buildLiveCheck,
  formatUnitLabel,
  resolvePackRows,
  wouldCreateCycle,
  type PackRole,
} from "@coridawn/services/inventory/unit-ladder";
import { useItemEditor } from "../context/item-context";

interface UnitLite {
  id: string;
  name: string;
  symbol: string | null;
  isActive?: boolean;
}

const ROLE_OPTIONS: ReadonlyArray<{ value: ItemUnitRole; label: string }> = [
  { value: "both", label: "Buy & Sell" },
  { value: "purchase", label: "Buy only" },
  { value: "sales", label: "Sell only" },
  { value: "packaging", label: "Reports / packing only" },
];

function unitLabel(u: UnitLite | undefined): string {
  return u ? formatUnitLabel(u.name, u.symbol) : "Unit";
}
function shortLabel(u: UnitLite | undefined): string {
  return u ? u.symbol?.trim() || u.name : "Unit";
}

function baseHint(
  rate: string | null | undefined,
  factor: Decimal | null,
  sym: string,
) {
  if (!rate || !factor || factor.lte(0)) return null;
  try {
    const r = new Decimal(rate);
    if (!r.isFinite() || r.lte(0)) return null;
    return `₹${r.div(factor).toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toString()} / ${sym}`;
  } catch {
    return null;
  }
}

/**
 * "Larger pack sizes", "Default unit on new bills" and the "Live check" strip.
 * Stacked cards (no spreadsheet), every number derived from unit-ladder.ts.
 */
export function PackSizesSection({
  allUnits,
  baseUnit,
}: {
  allUnits: ReadonlyArray<UnitLite>;
  baseUnit: UnitLite | undefined;
}) {
  const { state, dispatch } = useItemEditor();
  const { data, errors } = state;
  const rows = data.unitConversions;
  const baseId = data.unitId ?? null;
  const [notice, setNotice] = React.useState<string | null>(null);

  const unitById = React.useMemo(
    () => new Map(allUnits.map((u) => [u.id, u])),
    [allUnits],
  );
  const choices = React.useMemo(
    () => allUnits.filter((u) => u.isActive !== false && u.id !== baseId),
    [allUnits, baseId],
  );

  const resolved = React.useMemo(
    () =>
      resolvePackRows(
        baseId,
        rows.map((r) => ({
          altUnitId: r.altUnitId,
          parentUnitId: r.parentUnitId ?? baseId,
          parentFactor: r.parentFactor ?? r.factor ?? null,
          role: r.role,
        })),
      ),
    [rows, baseId],
  );

  const commit = (next: typeof rows) => {
    const res = resolvePackRows(
      baseId,
      next.map((r) => ({
        altUnitId: r.altUnitId,
        parentUnitId: r.parentUnitId ?? baseId,
        parentFactor: r.parentFactor ?? null,
      })),
    );
    dispatch({
      type: "SET_FIELD",
      field: "unitConversions",
      value: next.map((r, i) => ({
        ...r,
        sortOrder: i,
        // Never silently fall back to 1: invalid input leaves the factor empty
        // so validation can flag it and the live check hides the row.
        factor: res[i]?.factorToBase ? res[i]!.factorToBase!.toFixed(6) : "",
      })),
    });
  };

  const setDefault = (
    field: "defaultPurchaseUnitId" | "defaultSalesUnitId",
    id: string | null,
  ) => {
    const u = id ? unitById.get(id) : undefined;
    dispatch({ type: "SET_FIELD", field, value: id });
    dispatch({
      type: "SET_FIELD",
      field:
        field === "defaultPurchaseUnitId"
          ? "defaultPurchaseUnit"
          : "defaultSalesUnit",
      value: u ? shortLabel(u) : null,
    });
  };

  const updateRow = (idx: number, patch: Partial<(typeof rows)[number]>) => {
    commit(rows.map((r, i) => (i === idx ? { ...r, ...patch } : r)));
  };

  const addRow = () => {
    const used = new Set(rows.map((r) => r.altUnitId));
    const candidate = choices.find((u) => !used.has(u.id));
    if (!candidate || !baseId) return;
    commit([
      ...rows,
      {
        altUnitId: candidate.id,
        parentUnitId: baseId,
        parentFactor: "",
        purchaseRate: null,
        salesRate: null,
        factor: "",
        role: "both" as ItemUnitRole,
        sortOrder: rows.length,
      },
    ]);
  };

  const removeRow = (idx: number) => {
    const removed = rows[idx];
    if (!removed) return;
    commit(
      rows
        .filter((_, i) => i !== idx)
        .map((r) =>
          r.parentUnitId === removed.altUnitId
            ? { ...r, parentUnitId: baseId }
            : r,
        ),
    );
    if (data.defaultPurchaseUnitId === removed.altUnitId)
      setDefault("defaultPurchaseUnitId", baseId);
    if (data.defaultSalesUnitId === removed.altUnitId)
      setDefault("defaultSalesUnitId", baseId);
  };

  const changeRole = (idx: number, nextRole: ItemUnitRole) => {
    const row = rows[idx];
    if (!row) return;
    updateRow(idx, {
      role: nextRole,
      purchaseRate:
        nextRole === "sales" || nextRole === "packaging"
          ? null
          : row.purchaseRate,
      salesRate:
        nextRole === "purchase" || nextRole === "packaging"
          ? null
          : row.salesRate,
    });
    const out = applyPackRoleChange({
      baseUnitId: baseId,
      altUnitId: row.altUnitId,
      nextRole: nextRole as PackRole,
      defaultPurchaseUnitId: data.defaultPurchaseUnitId ?? baseId,
      defaultSalesUnitId: data.defaultSalesUnitId ?? baseId,
    });
    const label = shortLabel(unitById.get(row.altUnitId));
    const baseSym = shortLabel(baseUnit);
    const msgs: string[] = [];
    if (out.resetPurchase) {
      setDefault("defaultPurchaseUnitId", out.defaultPurchaseUnitId);
      msgs.push(
        `${label} is no longer allowed when buying, so new bills start in ${baseSym}.`,
      );
    }
    if (out.resetSales) {
      setDefault("defaultSalesUnitId", out.defaultSalesUnitId);
      msgs.push(
        `${label} is no longer allowed when selling, so new invoices start in ${baseSym}.`,
      );
    }
    setNotice(msgs.length ? msgs.join(" ") : null);
  };

  const baseSym = shortLabel(baseUnit);
  const factorOf = (altId: string) =>
    resolved.find((r) => r.altUnitId === altId)?.factorToBase ?? null;

  const defaultOptions = (kind: "purchase" | "sales") => {
    const out: Array<{ value: string; label: string }> = [];
    if (baseUnit)
      out.push({ value: baseUnit.id, label: `${shortLabel(baseUnit)} (Base)` });
    for (const r of rows) {
      const role = r.role ?? "both";
      if (role !== "both" && role !== kind) continue;
      const f = factorOf(r.altUnitId);
      if (!f) continue;
      out.push({
        value: r.altUnitId,
        label: `${shortLabel(unitById.get(r.altUnitId))} (${f.toDecimalPlaces(4).toString()} ${baseSym})`,
      });
    }
    return out;
  };

  const live = buildLiveCheck({
    baseLabel: baseSym,
    packs: rows.flatMap((r) => {
      const f = factorOf(r.altUnitId);
      if (!f) return [];
      const chained = r.parentUnitId && r.parentUnitId !== baseId;
      const step = chained ? Number.isFinite(Number(r.parentFactor)) : false;
      return [
        {
          label: shortLabel(unitById.get(r.altUnitId)),
          factorToBase: f,
          parentLabel:
            chained && step ? shortLabel(unitById.get(r.parentUnitId!)) : null,
          parentFactor: chained && step ? new Decimal(r.parentFactor!) : null,
        },
      ];
    }),
  });

  const purchaseOptions = defaultOptions("purchase");
  const salesOptions = defaultOptions("sales");
  const buyName = unitById.get(data.defaultPurchaseUnitId ?? baseId ?? "");
  const sellName = unitById.get(data.defaultSalesUnitId ?? baseId ?? "");

  return (
    <div className="flex flex-col gap-5">
      {/* 2. Larger pack sizes */}
      <section
        className="flex flex-col gap-3"
        aria-labelledby="pack-sizes-title"
      >
        <div className="flex flex-col gap-0.5">
          <Label id="pack-sizes-title" className="text-foreground">
            Larger pack sizes{" "}
            <span className="font-normal text-muted-foreground">
              (optional)
            </span>
          </Label>
          <span className="text-xs text-muted-foreground">
            Add boxes, dozens, or cartons if you buy or sell in bulk.
          </span>
        </div>

        {rows.length === 0 && (
          <p className="text-sm text-muted-foreground">
            {baseId
              ? `Only tracking in ${baseSym} right now.`
              : "Select a base unit above first to add larger pack sizes."}
          </p>
        )}

        {rows.map((row, idx) => {
          const role = (row.role ?? "both") as ItemUnitRole;
          const resolvedRow = resolved[idx];
          const f = resolvedRow?.factorToBase ?? null;
          const takenByOthers = new Set(
            rows.filter((_, i) => i !== idx).map((r) => r.altUnitId),
          );
          const unitChoices = choices.filter(
            (u) => u.id === row.altUnitId || !takenByOthers.has(u.id),
          );
          const refOptions = [
            ...(baseUnit
              ? [{ value: baseUnit.id, label: shortLabel(baseUnit) }]
              : []),
            ...rows
              .filter(
                (o, oi) =>
                  oi !== idx &&
                  !wouldCreateCycle(
                    rows.map((r) => ({
                      altUnitId: r.altUnitId,
                      parentUnitId: r.parentUnitId ?? baseId,
                      parentFactor: r.parentFactor ?? null,
                    })),
                    row.altUnitId,
                    o.altUnitId,
                    baseId,
                  ),
              )
              .map((o) => ({
                value: o.altUnitId,
                label: shortLabel(unitById.get(o.altUnitId)),
              })),
          ];
          const parentId = row.parentUnitId ?? baseId ?? "";
          const chained = Boolean(parentId) && parentId !== baseId;
          const packSym = shortLabel(unitById.get(row.altUnitId));
          const showBuy = role === "both" || role === "purchase";
          const showSell = role === "both" || role === "sales";
          const buyHint = baseHint(row.purchaseRate, f, baseSym);
          const sellHint = baseHint(row.salesRate, f, baseSym);
          const err =
            resolvedRow?.error && (row.parentFactor ?? "") !== ""
              ? resolvedRow.error
              : null;

          return (
            <div
              key={`${row.altUnitId}-${idx}`}
              className="flex flex-col gap-2.5 rounded-xl border border-border/60 bg-surface p-3.5"
            >
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-medium tabular-nums">1</span>
                <Select
                  items={unitChoices.map((u) => ({
                    value: u.id,
                    label: unitLabel(u),
                  }))}
                  value={row.altUnitId}
                  onValueChange={(val) => {
                    if (!val || val === row.altUnitId) return;
                    const old = row.altUnitId;
                    commit(
                      rows.map((r, i) =>
                        i === idx
                          ? { ...r, altUnitId: val }
                          : r.parentUnitId === old
                            ? { ...r, parentUnitId: val }
                            : r,
                      ),
                    );
                    if (data.defaultPurchaseUnitId === old)
                      setDefault("defaultPurchaseUnitId", val);
                    if (data.defaultSalesUnitId === old)
                      setDefault("defaultSalesUnitId", val);
                  }}
                >
                  <SelectTrigger
                    aria-label={`Pack unit ${idx + 1}`}
                    size="sm"
                    className="w-auto min-w-32"
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectPopup>
                    {unitChoices.map((u) => (
                      <SelectItem key={u.id} value={u.id}>
                        {unitLabel(u)}
                      </SelectItem>
                    ))}
                  </SelectPopup>
                </Select>
                <span className="text-sm text-muted-foreground">=</span>
                <NumericInput
                  aria-label={`Quantity in one ${packSym}`}
                  size="sm"
                  placeholder="12"
                  maxDecimals={6}
                  value={row.parentFactor ?? ""}
                  invalid={Boolean(err)}
                  className="w-24 tabular-nums"
                  onChange={(val) =>
                    updateRow(idx, { parentFactor: val ?? "" })
                  }
                />
                <Select
                  items={refOptions}
                  value={parentId}
                  onValueChange={(next) => {
                    if (next) updateRow(idx, { parentUnitId: next });
                  }}
                >
                  <SelectTrigger
                    aria-label={`Reference unit ${idx + 1}`}
                    size="sm"
                    className="w-auto min-w-24"
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectPopup>
                    {refOptions.map((o) => (
                      <SelectItem key={o.value} value={o.value}>
                        {o.label}
                      </SelectItem>
                    ))}
                  </SelectPopup>
                </Select>
                {chained && f && (
                  <span className="rounded-full bg-fill-secondary px-2 py-0.5 text-xs font-medium tabular-nums text-foreground">
                    = {f.toDecimalPlaces(4).toString()} {baseSym}
                  </span>
                )}
                <Button
                  type="button"
                  variant="tertiary"
                  tone="critical"
                  size="icon"
                  className="ms-auto"
                  aria-label="Remove pack size"
                  onClick={() => removeRow(idx)}
                >
                  <TrashIcon aria-hidden="true" />
                </Button>
              </div>
              {err && (
                <span className="text-xs font-medium text-destructive">
                  {err}
                </span>
              )}

              <div className="flex flex-wrap items-end gap-x-4 gap-y-2.5 rounded-lg bg-surface-subdued/60 px-3 py-2.5">
                <div className="flex flex-col gap-1">
                  <span className="flex items-center gap-1 text-xs text-muted-foreground">
                    Available in:
                    <Tooltip>
                      <TooltipTrigger
                        render={
                          <Button
                            type="button"
                            variant="tertiary"
                            size="icon"
                            className="size-5 rounded-full text-xs"
                            aria-label="About Available in"
                          />
                        }
                      >
                        ?
                      </TooltipTrigger>
                      <TooltipPopup>
                        Limits which bills allow this pack unit. Pick your
                        auto-selected unit below.
                      </TooltipPopup>
                    </Tooltip>
                  </span>
                  <Select
                    items={ROLE_OPTIONS.map((o) => ({
                      value: o.value,
                      label: o.label,
                    }))}
                    value={role}
                    onValueChange={(v) =>
                      changeRole(idx, (v ?? "both") as ItemUnitRole)
                    }
                  >
                    <SelectTrigger
                      aria-label={`Available in, pack ${idx + 1}`}
                      size="sm"
                      className="w-auto min-w-44"
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectPopup>
                      {ROLE_OPTIONS.map((o) => (
                        <SelectItem key={o.value} value={o.value}>
                          {o.label}
                        </SelectItem>
                      ))}
                    </SelectPopup>
                  </Select>
                </div>
                {showBuy && (
                  <div className="flex flex-col gap-1">
                    <NumericInput
                      aria-label={`Buy rate per ${packSym}`}
                      size="sm"
                      prefix="Buy ₹"
                      suffix={`/ ${packSym}`}
                      maxDecimals={2}
                      placeholder="0.00"
                      value={row.purchaseRate ?? ""}
                      className="w-44 tabular-nums"
                      onChange={(val) => updateRow(idx, { purchaseRate: val })}
                    />
                    {buyHint && (
                      <span className="text-xs text-muted-foreground tabular-nums">
                        {buyHint}
                      </span>
                    )}
                  </div>
                )}
                {showSell && (
                  <div className="flex flex-col gap-1">
                    <NumericInput
                      aria-label={`Sell rate per ${packSym}`}
                      size="sm"
                      prefix="Sell ₹"
                      suffix={`/ ${packSym}`}
                      maxDecimals={2}
                      placeholder="0.00"
                      value={row.salesRate ?? ""}
                      className="w-44 tabular-nums"
                      onChange={(val) => updateRow(idx, { salesRate: val })}
                    />
                    {sellHint && (
                      <span className="text-xs text-muted-foreground tabular-nums">
                        {sellHint}
                      </span>
                    )}
                  </div>
                )}
              </div>
            </div>
          );
        })}

        <div>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            className="rounded-full"
            disabled={!baseId || choices.length <= rows.length}
            onClick={addRow}
          >
            <PlusIcon className="size-3.5" aria-hidden="true" />
            Add pack size
          </Button>
        </div>
        {errors.unitConversions && (
          <span className="text-xs font-medium text-destructive">
            {errors.unitConversions}
          </span>
        )}
      </section>

      {/* 3. Default unit on new bills */}
      {baseId && (
        <section
          className="flex flex-col gap-2"
          aria-labelledby="default-units-title"
        >
          <Label id="default-units-title" className="text-foreground">
            Default unit on new bills
          </Label>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <span className="text-xs text-muted-foreground">
                When buying (PO / Bill)
              </span>
              <Select
                items={purchaseOptions}
                value={data.defaultPurchaseUnitId ?? baseId}
                onValueChange={(v) =>
                  setDefault("defaultPurchaseUnitId", v || baseId)
                }
              >
                <SelectTrigger aria-label="Default unit when buying" size="sm">
                  <SelectValue />
                </SelectTrigger>
                <SelectPopup>
                  {purchaseOptions.map((o) => (
                    <SelectItem key={o.value} value={o.value}>
                      {o.label}
                    </SelectItem>
                  ))}
                </SelectPopup>
              </Select>
            </div>
            <div className="flex flex-col gap-1.5">
              <span className="text-xs text-muted-foreground">
                When selling (Invoice / Order)
              </span>
              <Select
                items={salesOptions}
                value={data.defaultSalesUnitId ?? baseId}
                onValueChange={(v) =>
                  setDefault("defaultSalesUnitId", v || baseId)
                }
              >
                <SelectTrigger aria-label="Default unit when selling" size="sm">
                  <SelectValue />
                </SelectTrigger>
                <SelectPopup>
                  {salesOptions.map((o) => (
                    <SelectItem key={o.value} value={o.value}>
                      {o.label}
                    </SelectItem>
                  ))}
                </SelectPopup>
              </Select>
            </div>
          </div>
          {notice && (
            <span role="status" className="text-xs text-muted-foreground">
              {notice}
            </span>
          )}
        </section>
      )}

      {/* 4. Live check */}
      {baseId && rows.length > 0 && (
        <div
          role="status"
          aria-label="Live check"
          className="flex flex-col gap-1 rounded-xl bg-fill-secondary/60 px-3.5 py-3 text-xs tabular-nums text-muted-foreground"
        >
          <span className="font-medium text-foreground">Live check</span>
          {live.equations.length > 0 && (
            <span>{live.equations.join(" · ")}</span>
          )}
          <span>
            New PO/Bill starts in:{" "}
            <strong className="text-foreground">
              {shortLabel(buyName ?? baseUnit)}
            </strong>{" "}
            · New Invoice starts in:{" "}
            <strong className="text-foreground">
              {shortLabel(sellName ?? baseUnit)}
            </strong>
          </span>
          {live.example && <span>Example: {live.example}</span>}
        </div>
      )}
    </div>
  );
}
