"use client";

import React, {
  useCallback,
  useEffect,
  useRef,
  useState,
  useTransition,
} from "react";
import type {
  BillableProcurementLine,
  BillableProcurementSource,
  PurchaseBillProcurementLink,
  ThreeWayMatchEvaluation,
} from "@coridawn/services/procurement";
import {
  evaluateThreeWayMatchAction,
  listBillableProcurementSourcesAction,
} from "@/app/(shell)/purchases/actions";
import { Badge } from "@coridawn/ui/components/reui/badge";
import { Button } from "@coridawn/ui/components/ui/button";
import { Card, CardContent } from "@coridawn/ui/components/patterns";
import { Input } from "@coridawn/ui/components/ui/input";
import { Label } from "@coridawn/ui/components/ui/label";
import { Money } from "@coridawn/ui/components/ui/money";
import { Quantity } from "@coridawn/ui/components/ui/quantity";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@coridawn/ui/components/ui/table";
import { Alert, AlertDescription } from "@coridawn/ui/components/ui/alert";
import { FileTextIcon } from "@coridawn/ui/components/ui/icons";
import { ProcurementSourcePickerDialog } from "./procurement-source-picker-dialog";

export interface ImportedProcurementPayload {
  supplierAccountId: string;
  purchaseOrderId: string | null;
  grnIds: string[];
  costCentreId?: string | null;
  profitCentreId?: string | null;
  lines: Array<{
    itemName: string;
    stockItemId: string | null;
    itemType?: string | null;
    expenseAccountId?: string | null;
    ccApplicability?: string | null;
    hsnSac: string | null;
    unitSymbol: string | null;
    enteredUnitId?: string | null;
    enteredUnitSymbol?: string | null;
    conversionFactor?: string | null;
    ratePerEnteredUnit?: string | null;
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
    internalOrderId?: string | null;
    allocationsJson?: unknown;
  }>;
  internalOrderId?: string | null;
  sourceLabel?: string | null;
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
  const [evaluation, setEvaluation] = useState<ThreeWayMatchEvaluation | null>(
    null,
  );
  const [isFetching, setIsFetching] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [isApplying, startApplyTransition] = useTransition();
  const matchRequestIdRef = useRef(0);
  const [didAutoLoad, setDidAutoLoad] = useState(false);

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
      const sourceLabel = sameSupplier.map((s) => s.number).join(", ");

      onApplyImported({
        supplierAccountId: firstSupplierId,
        purchaseOrderId: poId,
        grnIds,
        sourceLabel,
        costCentreId:
          allLines.find((l) => l.costCentreId)?.costCentreId ?? null,
        profitCentreId:
          allLines.find((l) => l.profitCentreId)?.profitCentreId ?? null,
        internalOrderId:
          allLines.find((l) => l.internalOrderId)?.internalOrderId ?? null,
        lines: allLines.map((l) => ({
          itemName: l.itemName,
          stockItemId: l.stockItemId,
          itemType: l.itemType ?? null,
          expenseAccountId: l.expenseAccountId ?? null,
          ccApplicability: l.ccApplicability ?? null,
          hsnSac: l.hsnSac ?? null,
          unitSymbol: l.enteredUnitSymbol ?? l.unitSymbol ?? null,
          enteredUnitId: l.enteredUnitId ?? null,
          enteredUnitSymbol: l.enteredUnitSymbol ?? l.unitSymbol ?? null,
          conversionFactor: l.conversionFactor ?? null,
          ratePerEnteredUnit: l.ratePerEnteredUnit ?? l.rate,
          gstRate: l.gstRate,
          quantity: l.remainingBillableQty,
          rate: l.ratePerEnteredUnit ?? l.rate,
          discount: l.discount,
          purchaseOrderLineId: l.purchaseOrderLineId,
          grnLineId: l.grnLineId,
          godownId: l.godownId,
          batchName: l.batchName ?? null,
          manufacturingDate: l.manufacturingDate ?? null,
          expiryDate: l.expiryDate ?? null,
          costCentreId: l.costCentreId ?? null,
          profitCentreId: l.profitCentreId ?? null,
          internalOrderId: l.internalOrderId ?? null,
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
      setEvaluation((prev) => (prev === null ? prev : null));
      onRequiresOverrideChange(false);
      return;
    }
    const reqId = ++matchRequestIdRef.current;
    const timer = setTimeout(() => {
      void (async () => {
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
        if (reqId !== matchRequestIdRef.current) return;
        if (evalRes.ok) {
          setEvaluation(evalRes.data);
          onRequiresOverrideChange(evalRes.data.requiresOverride);
        }
      })();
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
                  <TableHead className="w-10 text-left text-xs text-muted-foreground/75 tabular-nums">
                    #
                  </TableHead>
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
                    <TableCell className="w-10 text-left text-xs text-muted-foreground/80 tabular-nums">
                      {i + 1}
                    </TableCell>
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
                <AlertDescription>
                  <span>
                    {evaluation.lines
                      .flatMap((l) => l.reasons)
                      .slice(0, 2)
                      .join(" ")}
                  </span>
                </AlertDescription>
                <div className="mt-2 flex flex-wrap items-center gap-2">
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
              </Alert>
            )}
          </CardContent>
        </Card>
      )}

      <ProcurementSourcePickerDialog
        open={modalOpen}
        onOpenChange={setModalOpen}
        allowedSourceTypes={["po", "grn"]}
        mode="bill"
        supplierAccountId={supplierAccountId}
        sources={sources}
        isFetching={isFetching}
        fetchError={fetchError}
        onRetry={() => void loadSources()}
        isApplying={isApplying}
        onApply={(chosen) => {
          startApplyTransition(() => {
            applySelection(chosen);
          });
        }}
      />
    </div>
  );
}
