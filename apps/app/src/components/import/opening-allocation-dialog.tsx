"use client";

import * as React from "react";
import Decimal from "decimal.js";
import {
  mergeDuplicateWorkbookAllocations,
  reconcileItemOpeningStock,
  type OpeningReconciliationResult,
  type WorkbookOpeningAllocationRow,
} from "@coridawn/contracts";
import { Badge } from "@coridawn/ui/components/reui/badge";
import {
  Alert,
  AlertAction,
  AlertDescription,
  AlertTitle,
} from "@coridawn/ui/components/ui/alert";
import { Button } from "@coridawn/ui/components/ui/button";
import {
  Dialog,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "@coridawn/ui/components/ui/dialog";
import { Input } from "@coridawn/ui/components/ui/input";
import { Label } from "@coridawn/ui/components/ui/label";
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from "@coridawn/ui/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@coridawn/ui/components/ui/table";
import { PlusIcon, TrashIcon } from "@coridawn/ui/components/ui/icons";

export interface OpeningAllocationDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  itemName: string;
  itemSku?: string | null;
  isService: boolean;
  baseUnitSymbol: string;
  summaryQty: string;
  summaryRate: string;
  summaryGodown?: string | null;
  summaryBatch?: string | null;
  summaryMfgDate?: string | null;
  summaryExpiryDate?: string | null;
  batchTracking: boolean;
  expiryTracking: boolean;
  unitOptions: Array<{ symbol: string; factor: string }>;
  godownOptions: string[];
  initialAllocations: WorkbookOpeningAllocationRow[];
  onApply: (
    nextAllocations: WorkbookOpeningAllocationRow[],
    summaryOverride?: { qty: string; rate: string },
  ) => Promise<void> | void;
}

const STATUS_BADGE: Record<
  OpeningReconciliationResult["status"],
  {
    label: string;
    variant:
      | "outline"
      | "info-light"
      | "success-light"
      | "warning-light"
      | "destructive-light";
  }
> = {
  none: { label: "No opening", variant: "outline" },
  summary_only: { label: "Single Items row (Rule B)", variant: "info-light" },
  rolled_up: { label: "Auto-summed splits (Rule A)", variant: "success-light" },
  matched: { label: "Reconciled (Rule C)", variant: "success-light" },
  mismatch: { label: "Quantity mismatch", variant: "destructive-light" },
  invalid: { label: "Needs fix", variant: "destructive-light" },
};

export function OpeningAllocationDialog({
  open,
  onOpenChange,
  itemName,
  itemSku,
  isService,
  baseUnitSymbol,
  summaryQty,
  summaryRate,
  summaryGodown,
  summaryBatch,
  summaryMfgDate,
  summaryExpiryDate,
  batchTracking,
  expiryTracking,
  unitOptions,
  godownOptions,
  initialAllocations,
  onApply,
}: OpeningAllocationDialogProps) {
  const [rows, setRows] = React.useState<WorkbookOpeningAllocationRow[]>([]);
  const [saving, setSaving] = React.useState(false);

  React.useEffect(() => {
    if (!open) return;
    setRows(
      initialAllocations.map((r, idx) => ({
        ...r,
        id: r.id ?? `split-${idx}`,
      })),
    );
  }, [open, initialAllocations]);

  const unitFactorsMap = React.useMemo(() => {
    const m = new Map<string, string>();
    const baseUpper = baseUnitSymbol.trim().toUpperCase();
    if (baseUpper) m.set(baseUpper, "1");
    for (const u of unitOptions) {
      const sym = u.symbol.trim().toUpperCase();
      if (sym) m.set(sym, u.factor);
    }
    return m;
  }, [baseUnitSymbol, unitOptions]);

  const itemKey = (itemSku?.trim() || itemName.trim()).trim();

  const liveReconciliation = React.useMemo(
    () =>
      reconcileItemOpeningStock({
        isService,
        baseUnitSymbol,
        summaryQty,
        summaryRate,
        summaryGodown,
        summaryBatch,
        summaryMfgDate,
        summaryExpiryDate,
        allocations: rows,
        unitFactorsBySymbol: unitFactorsMap,
        batchTracking,
        expiryTracking,
      }),
    [
      batchTracking,
      baseUnitSymbol,
      expiryTracking,
      isService,
      rows,
      summaryBatch,
      summaryExpiryDate,
      summaryGodown,
      summaryMfgDate,
      summaryQty,
      summaryRate,
      unitFactorsMap,
    ],
  );

  const godownChoices = React.useMemo(() => {
    const s = new Set<string>(godownOptions.filter(Boolean));
    for (const r of rows) {
      if (r.godownName.trim()) s.add(r.godownName.trim());
    }
    return Array.from(s);
  }, [godownOptions, rows]);

  const unitChoices = React.useMemo(() => {
    const s = new Set<string>();
    const baseUpper = baseUnitSymbol.trim().toUpperCase();
    if (baseUpper) s.add(baseUpper);
    for (const u of unitOptions) {
      if (u.symbol.trim()) s.add(u.symbol.trim().toUpperCase());
    }
    return Array.from(s);
  }, [baseUnitSymbol, unitOptions]);

  const handleAddRow = () => {
    setRows((prev) => [
      ...prev,
      {
        id: `split-${Date.now()}-${prev.length}`,
        itemKey,
        godownName: godownChoices[0] ?? "Main Location",
        batchName: null,
        manufacturingDate: null,
        expiryDate: null,
        quantity: "0",
        unitSymbol: baseUnitSymbol.trim().toUpperCase() || null,
        rate: summaryRate || "0.00",
      },
    ]);
  };

  const handlePatchRow = (
    idx: number,
    patch: Partial<WorkbookOpeningAllocationRow>,
  ) => {
    setRows((prev) => prev.map((r, i) => (i === idx ? { ...r, ...patch } : r)));
  };

  const handleRemoveRow = (idx: number) => {
    setRows((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleMergeDuplicates = () => {
    const merged = mergeDuplicateWorkbookAllocations(
      rows,
      baseUnitSymbol,
      unitFactorsMap,
    );
    setRows(
      merged.map((r, idx) => ({
        ...r,
        id: `merged-${Date.now()}-${idx}`,
      })),
    );
  };

  const handleSave = async (summaryOverride?: {
    qty: string;
    rate: string;
  }) => {
    setSaving(true);
    try {
      await onApply(rows, summaryOverride);
      onOpenChange(false);
    } finally {
      setSaving(false);
    }
  };

  const badgeMeta = STATUS_BADGE[liveReconciliation.status];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogPopup className="sm:max-w-4xl">
        <DialogHeader>
          <DialogTitle className="flex flex-wrap items-center gap-2">
            <span>Opening stock allocations — {itemName}</span>
            <Badge variant={badgeMeta.variant}>{badgeMeta.label}</Badge>
          </DialogTitle>
        </DialogHeader>
        <DialogPanel className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-muted/30 px-3 py-2 text-xs">
            <div className="flex flex-wrap items-center gap-4">
              <span>
                <strong>Items sheet qty:</strong>{" "}
                <span className="tabular-nums">
                  {Number(summaryQty || "0").toFixed(4)} {baseUnitSymbol}
                </span>
              </span>
              <span>
                <strong>Split sheet sum:</strong>{" "}
                <span className="tabular-nums">
                  {liveReconciliation.allocationsBaseTotal} {baseUnitSymbol}
                </span>
              </span>
              <span>
                <strong>Weighted avg rate:</strong>{" "}
                <span className="tabular-nums">
                  ₹{liveReconciliation.effectiveRate}/{baseUnitSymbol}
                </span>
              </span>
              <span>
                <strong>Value:</strong>{" "}
                <span className="tabular-nums">
                  ₹{liveReconciliation.effectiveValue}
                </span>
              </span>
            </div>
            {!isService && (
              <Button
                type="button"
                size="sm"
                variant="secondary"
                onClick={handleAddRow}
              >
                <PlusIcon aria-hidden="true" className="size-3.5" />
                <span>Add split row</span>
              </Button>
            )}
          </div>

          {liveReconciliation.status === "mismatch" && (
            <Alert variant="warning">
              <AlertTitle>Opening quantity mismatch (Rule C)</AlertTitle>
              <AlertDescription>
                Items sheet shows {Number(summaryQty || "0").toFixed(4)}{" "}
                {baseUnitSymbol}, while split rows sum to{" "}
                {liveReconciliation.allocationsBaseTotal} {baseUnitSymbol}.
              </AlertDescription>
              <AlertAction>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  loading={saving}
                  onClick={() =>
                    void handleSave({
                      qty: liveReconciliation.allocationsBaseTotal,
                      rate: liveReconciliation.effectiveRate,
                    })
                  }
                >
                  Use Opening Stock sum
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() => setRows([])}
                >
                  Clear Opening Stock split
                </Button>
              </AlertAction>
            </Alert>
          )}

          {liveReconciliation.duplicatePairs.length > 0 && (
            <Alert variant="warning">
              <AlertTitle>Duplicate godown + batch rows</AlertTitle>
              <AlertDescription>
                Duplicate allocations found for:{" "}
                {liveReconciliation.duplicatePairs.join(", ")}.
              </AlertDescription>
              <AlertAction>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={handleMergeDuplicates}
                >
                  Merge duplicate rows
                </Button>
              </AlertAction>
            </Alert>
          )}

          {liveReconciliation.errors.length > 0 && (
            <Alert variant="error">
              <AlertTitle>Blocking issues</AlertTitle>
              <AlertDescription>
                {liveReconciliation.errors.map((err, i) => (
                  <span key={i}>{err}</span>
                ))}
              </AlertDescription>
            </Alert>
          )}

          {liveReconciliation.warnings.length > 0 && (
            <Alert variant="warning">
              <AlertTitle>Warnings</AlertTitle>
              <AlertDescription>
                {liveReconciliation.warnings.map((w, i) => (
                  <span key={i}>{w}</span>
                ))}
              </AlertDescription>
            </Alert>
          )}

          {rows.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-border py-8 text-center">
              <p className="text-sm text-muted-foreground">
                No per-godown or per-batch split rows defined on the Opening
                Stock sheet.
              </p>
              {!isService && (
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={handleAddRow}
                >
                  <PlusIcon aria-hidden="true" className="size-3.5" />
                  <span>Add godown / batch allocation</span>
                </Button>
              )}
            </div>
          ) : (
            <div className="overflow-x-auto rounded-lg border border-border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-10 text-left text-xs text-muted-foreground/75 tabular-nums">
                      #
                    </TableHead>
                    <TableHead>Godown</TableHead>
                    <TableHead>Batch</TableHead>
                    <TableHead>Mfg date</TableHead>
                    <TableHead>Expiry date</TableHead>
                    <TableHead className="text-right">Qty</TableHead>
                    <TableHead>Unit</TableHead>
                    <TableHead className="text-right">Rate (₹)</TableHead>
                    <TableHead className="w-10" />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {rows.map((r, idx) => {
                    const sym = (r.unitSymbol ?? baseUnitSymbol)
                      .trim()
                      .toUpperCase();
                    const factor = new Decimal(unitFactorsMap.get(sym) ?? "1");
                    let basePreview = "";
                    try {
                      const q = new Decimal(r.quantity || "0");
                      if (
                        q.isFinite() &&
                        q.gt(0) &&
                        sym !== baseUnitSymbol.toUpperCase()
                      ) {
                        basePreview = `= ${q.mul(factor).toFixed(4)} ${baseUnitSymbol}`;
                      }
                    } catch {
                      // ignore preview
                    }
                    return (
                      <TableRow key={r.id ?? idx}>
                        <TableCell className="w-10 text-left text-xs text-muted-foreground/80 tabular-nums">
                          {idx + 1}
                        </TableCell>
                        <TableCell>
                          <Label className="sr-only">
                            Godown row {idx + 1}
                          </Label>
                          <Select
                            value={r.godownName}
                            onValueChange={(v) =>
                              handlePatchRow(idx, { godownName: v ?? "" })
                            }
                          >
                            <SelectTrigger size="sm" className="min-w-36">
                              <SelectValue>
                                {r.godownName || "Select godown"}
                              </SelectValue>
                            </SelectTrigger>
                            <SelectPopup>
                              {godownChoices.map((g) => (
                                <SelectItem key={g} value={g}>
                                  {g}
                                </SelectItem>
                              ))}
                            </SelectPopup>
                          </Select>
                        </TableCell>
                        <TableCell>
                          <Input
                            size="sm"
                            aria-label={`Batch row ${idx + 1}`}
                            placeholder={
                              batchTracking ? "Required" : "Optional"
                            }
                            value={r.batchName ?? ""}
                            onChange={(e) =>
                              handlePatchRow(idx, {
                                batchName: e.target.value || null,
                              })
                            }
                          />
                        </TableCell>
                        <TableCell>
                          <Input
                            size="sm"
                            aria-label={`Mfg date row ${idx + 1}`}
                            placeholder="YYYY-MM-DD"
                            value={r.manufacturingDate ?? ""}
                            onChange={(e) =>
                              handlePatchRow(idx, {
                                manufacturingDate: e.target.value || null,
                              })
                            }
                          />
                        </TableCell>
                        <TableCell>
                          <Input
                            size="sm"
                            aria-label={`Expiry date row ${idx + 1}`}
                            placeholder={
                              expiryTracking ? "YYYY-MM-DD *" : "YYYY-MM-DD"
                            }
                            value={r.expiryDate ?? ""}
                            onChange={(e) =>
                              handlePatchRow(idx, {
                                expiryDate: e.target.value || null,
                              })
                            }
                          />
                        </TableCell>
                        <TableCell className="text-right">
                          <div className="flex flex-col items-end gap-0.5">
                            <Input
                              size="sm"
                              aria-label={`Quantity row ${idx + 1}`}
                              inputMode="decimal"
                              className="w-24 text-right tabular-nums"
                              value={r.quantity}
                              onChange={(e) =>
                                handlePatchRow(idx, {
                                  quantity: e.target.value,
                                })
                              }
                            />
                            {basePreview && (
                              <span className="text-xs text-muted-foreground tabular-nums">
                                {basePreview}
                              </span>
                            )}
                          </div>
                        </TableCell>
                        <TableCell>
                          <Select
                            value={sym}
                            onValueChange={(v) =>
                              handlePatchRow(idx, {
                                unitSymbol: v ?? baseUnitSymbol,
                              })
                            }
                          >
                            <SelectTrigger size="sm" className="w-24">
                              <SelectValue>{sym}</SelectValue>
                            </SelectTrigger>
                            <SelectPopup>
                              {unitChoices.map((u) => (
                                <SelectItem key={u} value={u}>
                                  {u}
                                </SelectItem>
                              ))}
                            </SelectPopup>
                          </Select>
                        </TableCell>
                        <TableCell className="text-right">
                          <Input
                            size="sm"
                            aria-label={`Rate row ${idx + 1}`}
                            inputMode="decimal"
                            className="w-24 text-right tabular-nums"
                            value={r.rate}
                            onChange={(e) =>
                              handlePatchRow(idx, { rate: e.target.value })
                            }
                          />
                        </TableCell>
                        <TableCell>
                          <Button
                            type="button"
                            size="icon"
                            variant="tertiary"
                            aria-label={`Remove split row ${idx + 1}`}
                            onClick={() => handleRemoveRow(idx)}
                          >
                            <TrashIcon
                              aria-hidden="true"
                              className="size-3.5"
                            />
                          </Button>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          )}
        </DialogPanel>
        <DialogFooter>
          <Button
            type="button"
            variant="secondary"
            onClick={() => onOpenChange(false)}
          >
            Cancel
          </Button>
          <Button
            type="button"
            variant="primary"
            loading={saving}
            onClick={() => void handleSave()}
          >
            Save &amp; re-validate
          </Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}
