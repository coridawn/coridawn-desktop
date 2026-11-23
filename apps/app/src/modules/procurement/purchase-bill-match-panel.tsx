"use client";

import React, {
  useCallback,
  useEffect,
  useMemo,
  useState,
  useTransition,
} from "react";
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
  DialogTitle,
} from "@indisoftpro/ui/components/ui/dialog";
import { DateField } from "@indisoftpro/ui/components/ui/date-field";
import { Input } from "@indisoftpro/ui/components/ui/input";
import { Label } from "@indisoftpro/ui/components/ui/label";
import { Money } from "@indisoftpro/ui/components/ui/money";
import { DateText } from "@indisoftpro/ui/components/ui/date-text";
import { Quantity } from "@indisoftpro/ui/components/ui/quantity";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@indisoftpro/ui/components/ui/select";
import { Table } from "@indisoftpro/ui/components/ui/table";
import { Alert, AlertDescription } from "@indisoftpro/ui/components/ui/alert";
import { FileTextIcon, SearchIcon } from "@indisoftpro/ui/components/ui/icons";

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
    costCentreId?: string | null;
    profitCentreId?: string | null;
    allocationsJson?: unknown;
  }>;
}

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
  const [isPending, startTransition] = useTransition();
  const [didAutoLoad, setDidAutoLoad] = useState(false);

  // Dialog filters
  const [searchQuery, setSearchQuery] = useState("");
  const [sourceTypeFilter, setSourceTypeFilter] = useState<
    "all" | "po" | "grn"
  >("all");
  const [supplierFilterId, setSupplierFilterId] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [minQty, setMinQty] = useState("");

  const supplierFilterOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const s of sources) {
      if (!map.has(s.supplierAccountId)) {
        map.set(s.supplierAccountId, s.supplierName);
      }
    }
    return Array.from(map.entries())
      .map(([id, name]) => ({ id, name }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [sources]);

  const filteredSources = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const minQtyNum = minQty.trim() ? Number(minQty) : null;
    return sources.filter((src) => {
      if (sourceTypeFilter !== "all" && src.sourceType !== sourceTypeFilter) {
        return false;
      }
      if (
        !supplierAccountId &&
        supplierFilterId &&
        src.supplierAccountId !== supplierFilterId
      ) {
        return false;
      }
      if (dateFrom && src.date < dateFrom) return false;
      if (dateTo && src.date > dateTo) return false;
      if (
        minQtyNum !== null &&
        Number.isFinite(minQtyNum) &&
        Number(src.totalBillableQty) < minQtyNum
      ) {
        return false;
      }
      if (q) {
        const matchesHeader =
          src.number.toLowerCase().includes(q) ||
          src.supplierName.toLowerCase().includes(q) ||
          (src.poNumber ?? "").toLowerCase().includes(q);
        const matchesLine = src.lines.some(
          (l) =>
            l.itemName.toLowerCase().includes(q) ||
            (l.hsnSac ?? "").toLowerCase().includes(q),
        );
        if (!matchesHeader && !matchesLine) return false;
      }
      return true;
    });
  }, [
    sources,
    searchQuery,
    sourceTypeFilter,
    supplierAccountId,
    supplierFilterId,
    dateFrom,
    dateTo,
    minQty,
  ]);

  const hasActiveFilters = Boolean(
    searchQuery.trim() ||
    sourceTypeFilter !== "all" ||
    (!supplierAccountId && supplierFilterId) ||
    dateFrom ||
    dateTo ||
    minQty.trim(),
  );

  const loadSources = useCallback(() => {
    startTransition(async () => {
      const res = await listBillableProcurementSourcesAction(
        supplierAccountId || undefined,
      );
      if (res.ok) setSources(res.data);
    });
  }, [supplierAccountId]);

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
    startTransition(async () => {
      const res = await listBillableProcurementSourcesAction();
      if (!res.ok) return;
      const target = res.data.find(
        (s) =>
          (initialGrnId && s.sourceType === "grn" && s.id === initialGrnId) ||
          (initialPoId && s.sourceType === "po" && s.id === initialPoId),
      );
      if (target) applySelection([target]);
    });
  }, [applySelection, didAutoLoad, initialGrnId, initialPoId]);

  // Live 3-way match evaluation when procurement lines are linked
  useEffect(() => {
    if (!procurementLink || !procurementLink.lines.length) {
      setEvaluation(null);
      onRequiresOverrideChange(false);
      return;
    }
    const timer = setTimeout(() => {
      startTransition(async () => {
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
              loadSources();
              setModalOpen(true);
            }}
          >
            <FileTextIcon className="size-3.5" aria-hidden="true" />
            Import from PO / GRN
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
              <thead>
                <tr className="border-b border-border/50 text-muted-foreground">
                  <th className="py-1 text-left font-medium">Item</th>
                  <th className="py-1 text-right font-medium">Ordered (PO)</th>
                  <th className="py-1 text-right font-medium">
                    Received (GRN)
                  </th>
                  <th className="py-1 text-right font-medium">Billed total</th>
                  <th className="py-1 text-right font-medium">
                    PO vs Bill rate
                  </th>
                  <th className="py-1 text-right font-medium">Status</th>
                </tr>
              </thead>
              <tbody>
                {evaluation.lines.map((l, i) => (
                  <tr
                    key={`${l.itemName}-${i}`}
                    className="border-b border-border/30 last:border-0"
                  >
                    <td className="py-1 font-medium text-foreground">
                      {l.itemName}
                    </td>
                    <td className="py-1 text-right tabular-nums">
                      <Quantity decimals={2} value={l.orderedQty} />
                    </td>
                    <td className="py-1 text-right tabular-nums">
                      <Quantity decimals={2} value={l.receivedQty} />
                    </td>
                    <td className="py-1 text-right tabular-nums">
                      <Quantity decimals={2} value={l.totalBilledQtyAfter} />
                    </td>
                    <td className="py-1 text-right tabular-nums">
                      <Money value={l.poRate} tabular /> vs{" "}
                      <Money value={l.billedRate} tabular />
                    </td>
                    <td className="py-1 text-right">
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
                    </td>
                  </tr>
                ))}
              </tbody>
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
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>Import from Purchase Order or GRN</DialogTitle>
            <DialogDescription>
              {supplierAccountId
                ? "Showing open Purchase Orders and unbilled GRNs for the selected supplier."
                : "No supplier selected yet — choose a PO or GRN below to auto-fill the supplier and line items."}
            </DialogDescription>
          </DialogHeader>

          {/* Filter bar */}
          <div className="flex flex-col gap-2 rounded-md border border-border bg-muted/30 p-2.5">
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-12">
              <div className="relative sm:col-span-5">
                <SearchIcon className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
                <Input
                  size="sm"
                  aria-label="Search PO, GRN, supplier, item, or HSN"
                  placeholder="Search #, supplier, item, HSN…"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="pl-8"
                />
              </div>

              <div className="sm:col-span-3">
                <Select
                  items={[
                    { value: "all", label: "All types (PO & GRN)" },
                    { value: "po", label: "Purchase Orders (PO)" },
                    { value: "grn", label: "Goods Receipts (GRN)" },
                  ]}
                  value={sourceTypeFilter}
                  onValueChange={(v) =>
                    setSourceTypeFilter((v as "all" | "po" | "grn") ?? "all")
                  }
                >
                  <SelectTrigger aria-label="Document type" size="sm">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">
                      All types (PO &amp; GRN)
                    </SelectItem>
                    <SelectItem value="po">Purchase Orders (PO)</SelectItem>
                    <SelectItem value="grn">Goods Receipts (GRN)</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              {!supplierAccountId ? (
                <div className="sm:col-span-4">
                  <Select
                    items={[
                      { value: "", label: "All suppliers" },
                      ...supplierFilterOptions.map((s) => ({
                        value: s.id,
                        label: s.name,
                      })),
                    ]}
                    value={supplierFilterId}
                    onValueChange={(v) => setSupplierFilterId(v ?? "")}
                  >
                    <SelectTrigger aria-label="Filter by supplier" size="sm">
                      <SelectValue placeholder="All suppliers" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="">All suppliers</SelectItem>
                      {supplierFilterOptions.map((s) => (
                        <SelectItem key={s.id} value={s.id}>
                          {s.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              ) : (
                <div className="sm:col-span-4">
                  <Input
                    size="sm"
                    inputMode="decimal"
                    aria-label="Minimum remaining quantity"
                    placeholder="Min remaining qty"
                    className="tabular-nums"
                    value={minQty}
                    onChange={(e) => setMinQty(e.target.value)}
                  />
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 items-center gap-2 sm:grid-cols-12">
              <div className="sm:col-span-4">
                <DateField
                  ariaLabel="From date"
                  placeholder="From date"
                  value={dateFrom}
                  onChange={setDateFrom}
                />
              </div>
              <div className="sm:col-span-4">
                <DateField
                  ariaLabel="To date"
                  placeholder="To date"
                  value={dateTo}
                  min={dateFrom || undefined}
                  onChange={setDateTo}
                />
              </div>
              {!supplierAccountId && (
                <div className="sm:col-span-2">
                  <Input
                    size="sm"
                    inputMode="decimal"
                    aria-label="Minimum remaining quantity"
                    placeholder="Min qty"
                    className="tabular-nums"
                    value={minQty}
                    onChange={(e) => setMinQty(e.target.value)}
                  />
                </div>
              )}
              <div className="flex items-center justify-end gap-2 sm:col-span-2">
                {hasActiveFilters && (
                  <Button
                    type="button"
                    size="sm"
                    variant="tertiary"
                    onClick={() => {
                      setSearchQuery("");
                      setSourceTypeFilter("all");
                      setSupplierFilterId("");
                      setDateFrom("");
                      setDateTo("");
                      setMinQty("");
                    }}
                  >
                    Clear
                  </Button>
                )}
              </div>
            </div>
          </div>

          <div className="max-h-72 overflow-y-auto flex flex-col gap-2 py-1">
            {isPending && sources.length === 0 ? (
              <p className="text-xs text-muted-foreground">
                Loading POs &amp; GRNs...
              </p>
            ) : filteredSources.length === 0 ? (
              <p className="text-xs text-muted-foreground">
                {sources.length === 0
                  ? "No pending POs or unbilled GRNs found for this supplier."
                  : "No POs or GRNs match the current filters."}
              </p>
            ) : (
              filteredSources.map((src) => {
                const key = `${src.sourceType}:${src.id}`;
                const checked = selectedSourceKeys.includes(key);
                return (
                  <label
                    key={key}
                    className="flex cursor-pointer items-center justify-between gap-3 rounded-md border border-border p-3 text-xs hover:bg-muted/40"
                  >
                    <div className="flex items-center gap-2.5">
                      <Checkbox
                        checked={checked}
                        onCheckedChange={(val) =>
                          setSelectedSourceKeys((prev) =>
                            val
                              ? [...prev, key]
                              : prev.filter((k) => k !== key),
                          )
                        }
                      />
                      <div className="flex flex-col gap-0.5">
                        <div className="flex items-center gap-1.5">
                          <Badge
                            variant={
                              src.sourceType === "grn"
                                ? "info-light"
                                : "secondary"
                            }
                          >
                            {src.sourceType.toUpperCase()}
                          </Badge>
                          <span className="font-semibold text-foreground">
                            {src.number}
                          </span>
                          <span className="text-muted-foreground">
                            · {src.supplierName}
                          </span>
                        </div>
                        <span className="text-muted-foreground">
                          <DateText value={src.date} /> · {src.lines.length}{" "}
                          line(s) · Remaining qty{" "}
                          <Quantity decimals={2} value={src.totalBillableQty} />
                        </span>
                      </div>
                    </div>
                  </label>
                );
              })
            )}
          </div>
          <DialogFooter>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={() => setModalOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={selectedSourceKeys.length === 0}
              onClick={() => {
                const chosen = sources.filter((s) =>
                  selectedSourceKeys.includes(`${s.sourceType}:${s.id}`),
                );
                applySelection(chosen);
              }}
            >
              Apply selected ({selectedSourceKeys.length})
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
