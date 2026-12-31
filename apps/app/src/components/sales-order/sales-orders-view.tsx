"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import Decimal from "decimal.js";
import {
  resolveItemUnitHierarchy,
  resolveUnitRate,
  type UnitConversionInputRow,
} from "@coridawn/services/inventory/unit-conversion";
import type {
  CostCentreRow,
  CpcSettings,
  ProfitCentreRow,
} from "@coridawn/services/cpc";
import { toIsoDateLocal } from "@coridawn/ui/components/patterns/date-field";
import {
  Alert,
  AlertAction,
  AlertDescription,
} from "@coridawn/ui/components/ui/alert";
import { Badge } from "@coridawn/ui/components/reui/badge";
import { Button } from "@coridawn/ui/components/ui/button";
import { Illustration } from "@coridawn/ui/components/ui/illustration";
import { DateText } from "@coridawn/ui/components/ui/date-text";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogTitle,
} from "@coridawn/ui/components/ui/dialog";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@coridawn/ui/components/ui/empty";
import {
  Frame,
  FrameHeader,
  FramePanel,
  FrameTitle,
} from "@coridawn/ui/components/ui/frame";
import {
  PlusIcon,
  ShoppingCartIcon,
  TrashIcon,
} from "@coridawn/ui/components/ui/icons";
import { Input } from "@coridawn/ui/components/ui/input";
import { Label } from "@coridawn/ui/components/ui/label";
import { Money } from "@coridawn/ui/components/ui/money";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@coridawn/ui/components/ui/select";
import { Skeleton } from "@coridawn/ui/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@coridawn/ui/components/ui/table";
import { Tabs, TabsList, TabsTrigger } from "@coridawn/ui/components/ui/tabs";
import { toastManager } from "@coridawn/ui/components/ui/toast";
import { getCpcBootstrapAction } from "@/app/(shell)/accounting/cpc-actions";
import {
  convertQuotationToOrderAction,
  createSalesOrderAction,
  createSalesQuotationAction,
} from "@/app/(shell)/sales/orders/actions";
import {
  CostCentrePicker,
  ProfitCentrePicker,
  type CentrePickerSuggestion,
} from "@/components/patterns/centre-picker";
import { useOptionalShell } from "@/components/shell/shell-context";
import { suggestCpcForContext } from "@/lib/ai/smart-autofill";
import {
  ItemUnitSelect,
  LineMultiUnitHint,
} from "@/components/stock/item-unit-select";
import { useCompanyHref } from "@/lib/company-urls";

export interface SalesDocRow {
  id: string;
  number: string;
  customerName: string;
  date: string;
  secondaryDate: string | null;
  status: string;
  totalAmount: string;
  convertedOrderId?: string | null;
}

export interface SalesOrderItemOption {
  id: string;
  name: string;
  rate: string;
  unitId?: string | null;
  unitSymbol?: string | null;
  baseUnit?: string | null;
  defaultSalesUnitId?: string | null;
  defaultSalesUnit?: string | null;
  buyingPrice?: string | null;
  sellingPrice?: string | null;
  currentStock?: string | null;
  unitConversions?: ReadonlyArray<UnitConversionInputRow>;
}

export interface SalesOrdersViewProps {
  mode: "orders" | "quotations";
  rows: SalesDocRow[];
  customers: Array<{ id: string; name: string }>;
  items: SalesOrderItemOption[];
  godowns: Array<{ id: string; name: string }>;
  canEdit: boolean;
  costCentres?: CostCentreRow[];
  profitCentres?: ProfitCentreRow[];
  cpcEnabled?: boolean;
}

interface SalesDraftLine {
  key: string;
  stockItemId: string;
  godownId: string;
  quantity: string;
  enteredUnitId: string | null;
  unitSymbol: string;
  conversionFactor: string;
  rate: string;
  profitCentreId: string | null;
  costCentreId: string | null;
  costCentreName: string | null;
}

function resolveDefaultSalesLineState(item?: SalesOrderItemOption | null) {
  if (!item) {
    return {
      enteredUnitId: null as string | null,
      unitSymbol: "Nos",
      conversionFactor: "1.000000",
      rate: "1000.00",
    };
  }
  const hierarchy = resolveItemUnitHierarchy({
    unitId: item.unitId,
    baseUnit: item.baseUnit,
    unitSymbol: item.unitSymbol,
    defaultSalesUnitId: item.defaultSalesUnitId,
    buyingPrice: item.buyingPrice,
    sellingPrice: item.sellingPrice ?? item.rate,
    unitConversions: item.unitConversions,
  });
  const resolved = resolveUnitRate({
    targetUnitId: hierarchy.defaultSalesUnitId,
    targetUnitSymbol: item.defaultSalesUnit ?? hierarchy.baseUnitSymbol,
    transactionKind: "sale",
    item: {
      unitId: item.unitId,
      baseUnit: item.baseUnit,
      unitSymbol: item.unitSymbol,
      buyingPrice: item.buyingPrice,
      sellingPrice: item.sellingPrice ?? item.rate,
      unitConversions: item.unitConversions,
    },
    fallbackBaseRate: item.sellingPrice ?? item.rate,
  });
  return {
    enteredUnitId: resolved.unitId,
    unitSymbol:
      resolved.unitSymbol || item.unitSymbol || item.baseUnit || "Nos",
    conversionFactor: resolved.conversionFactorToBase,
    rate: resolved.ratePerEnteredUnit || item.rate,
  };
}

function makeEmptySalesLine(
  items: SalesOrderItemOption[],
  godowns: Array<{ id: string; name: string }>,
): SalesDraftLine {
  const firstItem = items[0] ?? null;
  const resolved = resolveDefaultSalesLineState(firstItem);
  return {
    key: `sales-line-${crypto.randomUUID()}`,
    stockItemId: firstItem?.id ?? "",
    godownId: godowns[0]?.id ?? "",
    quantity: "10",
    enteredUnitId: resolved.enteredUnitId,
    unitSymbol: resolved.unitSymbol,
    conversionFactor: resolved.conversionFactor,
    rate: resolved.rate,
    profitCentreId: null,
    costCentreId: null,
    costCentreName: null,
  };
}

export function SalesOrdersView({
  mode,
  rows,
  customers,
  items,
  godowns,
  canEdit,
  costCentres: costCentresProp,
  profitCentres: profitCentresProp,
  cpcEnabled: cpcEnabledProp,
}: SalesOrdersViewProps) {
  const router = useRouter();
  const hrefFor = useCompanyHref();
  const shell = useOptionalShell();
  const [statusFilter, setStatusFilter] = React.useState("all");
  const [createOpen, setCreateOpen] = React.useState(false);
  const [customerId, setCustomerId] = React.useState(customers[0]?.id ?? "");
  const [lines, setLines] = React.useState<SalesDraftLine[]>(() => [
    makeEmptySalesLine(items, godowns),
  ]);
  const [submitting, setSubmitting] = React.useState(false);

  const [cpcLoaded, setCpcLoaded] = React.useState(
    Boolean(costCentresProp || profitCentresProp),
  );
  const [cpcLoading, setCpcLoading] = React.useState(false);
  const [cpcError, setCpcError] = React.useState<string | null>(null);
  const [costCentres, setCostCentres] = React.useState<CostCentreRow[]>(
    () => costCentresProp ?? [],
  );
  const [profitCentres, setProfitCentres] = React.useState<ProfitCentreRow[]>(
    () => (profitCentresProp ?? []).filter((p) => !p.isSystem),
  );
  const [cpcSettings, setCpcSettings] = React.useState<CpcSettings | null>(
    null,
  );
  const [cpcReloadTick, setCpcReloadTick] = React.useState(0);

  const todayIso = React.useMemo(() => toIsoDateLocal(new Date()), []);

  const effectiveCpcEnabled =
    cpcEnabledProp ??
    cpcSettings?.effectiveEnabled ??
    shell?.cpcEnabled ??
    ((costCentresProp?.length ?? 0) > 0 ||
      (profitCentresProp?.length ?? 0) > 0);

  React.useEffect(() => {
    if (!createOpen) return;
    if (cpcEnabledProp === false) return;
    if (shell && shell.cpcEnabled === false) return;
    if (cpcLoaded && cpcReloadTick === 0) return;
    if (costCentresProp && profitCentresProp && cpcReloadTick === 0) return;

    let cancelled = false;
    setCpcLoading(true);
    setCpcError(null);
    void getCpcBootstrapAction()
      .then((res) => {
        if (cancelled) return;
        if (!res.ok) {
          setCpcError(res.error);
          return;
        }
        setCostCentres(res.data.costCentres);
        setProfitCentres(res.data.profitCentres.filter((p) => !p.isSystem));
        setCpcSettings(res.data.settings);
        setCpcLoaded(true);
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setCpcError(
            err instanceof Error
              ? err.message
              : "Failed to load cost and profit centres.",
          );
        }
      })
      .finally(() => {
        if (!cancelled) setCpcLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [
    createOpen,
    cpcEnabledProp,
    shell,
    cpcLoaded,
    cpcReloadTick,
    costCentresProp,
    profitCentresProp,
  ]);

  const openCreateDialog = () => {
    setCustomerId((prev) => prev || customers[0]?.id || "");
    setLines([makeEmptySalesLine(items, godowns)]);
    setCreateOpen(true);
  };

  const validLines = React.useMemo(
    () =>
      lines.filter((l) => {
        if (!l.stockItemId) return false;
        try {
          return new Decimal(l.quantity || "0").gt(0);
        } catch {
          return false;
        }
      }),
    [lines],
  );

  const draftGrandTotal = React.useMemo(() => {
    return lines.reduce((sum, l) => {
      try {
        const q = new Decimal(l.quantity || "0");
        const r = new Decimal(l.rate || "0");
        if (q.lte(0) || r.lt(0)) return sum;
        return sum.plus(q.times(r));
      } catch {
        return sum;
      }
    }, new Decimal(0));
  }, [lines]);

  const filtered = React.useMemo(
    () =>
      statusFilter === "all"
        ? rows
        : rows.filter((r) => r.status === statusFilter),
    [rows, statusFilter],
  );

  const handleCreate = async () => {
    if (!customerId || validLines.length === 0) return;
    setSubmitting(true);
    try {
      const base = new Date();
      const today = toIsoDateLocal(base);
      const validDate = new Date(
        base.getFullYear(),
        base.getMonth(),
        base.getDate() + 14,
        12,
        0,
        0,
      );
      const valid = toIsoDateLocal(validDate);
      const payloadLines = validLines.map((l) => ({
        stockItemId: l.stockItemId,
        quantity: l.quantity,
        unitName: l.unitSymbol || null,
        enteredUnitId: l.enteredUnitId,
        enteredUnitSymbol: l.unitSymbol || null,
        conversionFactor: l.conversionFactor,
        ratePerEnteredUnit: l.rate,
        rate: l.rate,
        godownId: l.godownId || null,
        profitCentreId: l.profitCentreId ?? null,
        costCentreId: l.costCentreId ?? null,
        allocationsJson: l.costCentreId
          ? [
              {
                costCentreId: l.costCentreId,
                costCentreName: l.costCentreName ?? undefined,
                percent: "100.00",
                shareBasis: "derived" as const,
              },
            ]
          : null,
      }));

      if (mode === "quotations") {
        const res = await createSalesQuotationAction({
          customerAccountId: customerId,
          quoteDate: today,
          validUntil: valid,
          lines: payloadLines,
        });
        if (!res.ok) {
          toastManager.add({
            title: "Error",
            description: res.error,
            type: "error",
          });
          return;
        }
        toastManager.add({
          title: "Quotation created",
          description: res.data.quotationNumber,
          type: "success",
        });
      } else {
        const res = await createSalesOrderAction({
          customerAccountId: customerId,
          orderDate: today,
          expectedDeliveryDate: valid,
          deliveryGodownId: validLines[0]?.godownId || null,
          lines: payloadLines,
        });
        if (!res.ok) {
          toastManager.add({
            title: "Error",
            description: res.error,
            type: "error",
          });
          return;
        }
        toastManager.add({
          title: "Sales order created",
          description: res.data.orderNumber,
          type: "success",
        });
        router.push(hrefFor(`/sales/orders/${res.data.id}`));
      }
      setCreateOpen(false);
      router.refresh();
    } finally {
      setSubmitting(false);
    }
  };

  const handleConvert = async (quotationId: string) => {
    const res = await convertQuotationToOrderAction(quotationId);
    if (!res.ok) {
      toastManager.add({
        title: "Conversion failed",
        description: res.error,
        type: "error",
      });
      return;
    }
    toastManager.add({
      title: "Converted to Sales Order",
      description: res.data.orderNumber,
      type: "success",
    });
    router.push(hrefFor(`/sales/orders/${res.data.id}`));
  };

  return (
    <div className="flex flex-col gap-4" data-testid={`sales-${mode}-view`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Tabs value={statusFilter} onValueChange={setStatusFilter}>
          <TabsList>
            <TabsTrigger value="all">All ({rows.length})</TabsTrigger>
            <TabsTrigger value="draft">Draft</TabsTrigger>
            {mode === "orders" ? (
              <>
                <TabsTrigger value="pending_approval">
                  Pending approval
                </TabsTrigger>
                <TabsTrigger value="confirmed">Confirmed</TabsTrigger>
                <TabsTrigger value="fulfilled">Fulfilled</TabsTrigger>
              </>
            ) : (
              <TabsTrigger value="converted">Converted</TabsTrigger>
            )}
          </TabsList>
        </Tabs>

        {canEdit && (
          <Button
            type="button"
            size="sm"
            variant="primary"
            data-testid={`create-sales-${mode}-btn`}
            onClick={openCreateDialog}
          >
            <PlusIcon className="size-3.5" aria-hidden="true" />
            {mode === "quotations" ? "New quotation" : "New sales order"}
          </Button>
        )}
      </div>

      <Frame>
        <FrameHeader>
          <FrameTitle>
            {mode === "quotations" ? "Sales quotations" : "Sales orders"}
          </FrameTitle>
        </FrameHeader>
        <FramePanel className="p-0">
          {filtered.length === 0 ? (
            <Empty>
              <EmptyHeader>
                <Illustration
                  name="sales-orders-empty"
                  size="md"
                  fallback={
                    <EmptyMedia variant="icon">
                      <ShoppingCartIcon className="size-5" aria-hidden="true" />
                    </EmptyMedia>
                  }
                />
                <EmptyTitle>
                  No {mode === "quotations" ? "quotations" : "sales orders"} yet
                </EmptyTitle>
                <EmptyDescription>
                  Create your first{" "}
                  {mode === "quotations" ? "quotation" : "sales order"} to track
                  stock reservations, deliveries, and bill-wise invoicing.
                </EmptyDescription>
              </EmptyHeader>
              {canEdit && (
                <EmptyContent>
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    onClick={openCreateDialog}
                  >
                    Create {mode === "quotations" ? "quotation" : "sales order"}
                  </Button>
                </EmptyContent>
              )}
            </Empty>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-11 text-left text-xs text-muted-foreground/75 tabular-nums">
                    #
                  </TableHead>
                  <TableHead>Number</TableHead>
                  <TableHead>Customer</TableHead>
                  <TableHead>Date</TableHead>
                  <TableHead>
                    {mode === "quotations"
                      ? "Valid until"
                      : "Expected delivery"}
                  </TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Total</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filtered.map((r, rowIdx) => (
                  <TableRow key={r.id}>
                    <TableCell className="w-11 text-left text-xs text-muted-foreground/80 tabular-nums">
                      {rowIdx + 1}
                    </TableCell>
                    <TableCell className="font-medium">
                      {mode === "orders" ? (
                        <Link
                          href={hrefFor(`/sales/orders/${r.id}`)}
                          className="text-primary hover:underline"
                        >
                          {r.number}
                        </Link>
                      ) : (
                        r.number
                      )}
                    </TableCell>
                    <TableCell>{r.customerName}</TableCell>
                    <TableCell>
                      <DateText value={r.date} />
                    </TableCell>
                    <TableCell>
                      {r.secondaryDate ? (
                        <DateText value={r.secondaryDate} />
                      ) : (
                        "—"
                      )}
                    </TableCell>
                    <TableCell>
                      <Badge
                        variant={
                          r.status === "confirmed" ||
                          r.status === "fulfilled" ||
                          r.status === "converted"
                            ? "success-light"
                            : r.status === "pending_approval"
                              ? "warning-light"
                              : r.status === "cancelled"
                                ? "destructive-light"
                                : "outline"
                        }
                      >
                        {r.status.replace(/_/g, " ")}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-right">
                      <Money value={r.totalAmount} alignRight />
                    </TableCell>
                    <TableCell className="text-right">
                      {mode === "quotations" &&
                        r.status !== "converted" &&
                        canEdit && (
                          <Button
                            type="button"
                            size="sm"
                            variant="secondary"
                            onClick={() => void handleConvert(r.id)}
                          >
                            Convert to SO
                          </Button>
                        )}
                      {mode === "orders" && (
                        <Button
                          type="button"
                          size="sm"
                          variant="tertiary"
                          render={
                            <Link href={hrefFor(`/sales/orders/${r.id}`)} />
                          }
                        >
                          Open
                        </Button>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </FramePanel>
      </Frame>

      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent size="lg">
          <DialogHeader>
            <DialogTitle>
              {mode === "quotations"
                ? "New sales quotation"
                : "New sales order"}
            </DialogTitle>
            <DialogDescription>
              Select customer and configure line items with godown, quantity,
              rate, and controlling centres.
            </DialogDescription>
          </DialogHeader>

          <DialogPanel className="flex flex-col gap-4">
            <div className="flex flex-col gap-1.5">
              <Label>Customer</Label>
              <Select
                value={customerId}
                onValueChange={(v) => v && setCustomerId(v)}
              >
                <SelectTrigger size="sm">
                  <SelectValue placeholder="Choose customer" />
                </SelectTrigger>
                <SelectContent>
                  {customers.map((c) => (
                    <SelectItem key={c.id} value={c.id}>
                      {c.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {cpcError && (
              <Alert variant="warning">
                <AlertDescription>{cpcError}</AlertDescription>
                <AlertAction>
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    onClick={() => setCpcReloadTick((n) => n + 1)}
                  >
                    Retry
                  </Button>
                </AlertAction>
              </Alert>
            )}

            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between gap-2">
                <Label>Line items ({lines.length})</Label>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() =>
                    setLines((prev) => [
                      ...prev,
                      makeEmptySalesLine(items, godowns),
                    ])
                  }
                >
                  <PlusIcon className="size-3.5" aria-hidden="true" />
                  Add line
                </Button>
              </div>

              <div className="flex flex-col divide-y divide-border">
                {lines.map((line, idx) => {
                  const selectedCustomer =
                    customers.find((c) => c.id === customerId) ?? null;
                  const selectedItem =
                    items.find((i) => i.id === line.stockItemId) ?? null;
                  const selectedGodown =
                    godowns.find((g) => g.id === line.godownId) ?? null;

                  let lineAmount: Decimal;
                  try {
                    lineAmount = new Decimal(line.quantity || "0").times(
                      new Decimal(line.rate || "0"),
                    );
                  } catch {
                    lineAmount = new Decimal(0);
                  }

                  const cpcSug = effectiveCpcEnabled
                    ? suggestCpcForContext({
                        flowType: "sales_order",
                        postingDate: todayIso,
                        costCentres,
                        profitCentres,
                        selectedCostCentreId: line.costCentreId,
                        party: selectedCustomer
                          ? {
                              id: selectedCustomer.id,
                              name: selectedCustomer.name,
                            }
                          : null,
                        godown: selectedGodown
                          ? { id: selectedGodown.id, name: selectedGodown.name }
                          : null,
                        stockItem: selectedItem
                          ? { id: selectedItem.id, name: selectedItem.name }
                          : null,
                        companyDefaultProfitCentreId:
                          cpcSettings?.defaultProfitCentreId ?? null,
                      })
                    : null;

                  const pcSuggestions: CentrePickerSuggestion[] =
                    cpcSug?.profitCentre
                      ? [
                          {
                            id: cpcSug.profitCentre.id,
                            confidenceLabel:
                              cpcSug.profitCentre.confidenceLabel,
                            reason: cpcSug.profitCentre.reason,
                          },
                        ]
                      : [];
                  const ccSuggestions: CentrePickerSuggestion[] =
                    cpcSug?.costCentre
                      ? [
                          {
                            id: cpcSug.costCentre.id,
                            confidenceLabel: cpcSug.costCentre.confidenceLabel,
                            reason: cpcSug.costCentre.reason,
                          },
                        ]
                      : [];

                  const showPc =
                    effectiveCpcEnabled &&
                    cpcSettings?.trackProfitCentres !== false;
                  const showCc =
                    effectiveCpcEnabled &&
                    cpcSettings?.trackCostCentres !== false;

                  return (
                    <div
                      key={line.key}
                      className="flex flex-col gap-2 py-3 first:pt-1 last:pb-1"
                    >
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-12 sm:items-end">
                        <div
                          className={
                            godowns.length > 0
                              ? "flex flex-col gap-1 sm:col-span-3"
                              : "flex flex-col gap-1 sm:col-span-5"
                          }
                        >
                          <Label className="text-xs text-muted-foreground">
                            Item
                          </Label>
                          <Select
                            value={line.stockItemId}
                            onValueChange={(v) => {
                              if (!v) return;
                              const found = items.find((i) => i.id === v);
                              const nextUnit =
                                resolveDefaultSalesLineState(found);
                              setLines((prev) =>
                                prev.map((row, rowIdx) =>
                                  rowIdx === idx
                                    ? {
                                        ...row,
                                        stockItemId: v,
                                        enteredUnitId: nextUnit.enteredUnitId,
                                        unitSymbol: nextUnit.unitSymbol,
                                        conversionFactor:
                                          nextUnit.conversionFactor,
                                        rate: found ? nextUnit.rate : row.rate,
                                      }
                                    : row,
                                ),
                              );
                            }}
                          >
                            <SelectTrigger size="sm">
                              <SelectValue placeholder="Choose item" />
                            </SelectTrigger>
                            <SelectContent>
                              {items.map((i) => (
                                <SelectItem key={i.id} value={i.id}>
                                  {i.name}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>

                        {godowns.length > 0 && (
                          <div className="flex flex-col gap-1 sm:col-span-2">
                            <Label className="text-xs text-muted-foreground">
                              Godown
                            </Label>
                            <Select
                              value={line.godownId}
                              onValueChange={(v) => {
                                if (!v) return;
                                setLines((prev) =>
                                  prev.map((row, rowIdx) =>
                                    rowIdx === idx
                                      ? { ...row, godownId: v }
                                      : row,
                                  ),
                                );
                              }}
                            >
                              <SelectTrigger size="sm">
                                <SelectValue placeholder="Choose godown" />
                              </SelectTrigger>
                              <SelectContent>
                                {godowns.map((g) => (
                                  <SelectItem key={g.id} value={g.id}>
                                    {g.name}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          </div>
                        )}

                        <div className="flex flex-col gap-1 sm:col-span-4">
                          <Label className="text-xs text-muted-foreground">
                            Qty &amp; unit
                          </Label>
                          <div className="flex items-center gap-1.5">
                            <Input
                              size="sm"
                              inputMode="decimal"
                              className="min-w-0 flex-1 text-right tabular-nums"
                              aria-label={`Line ${idx + 1} quantity`}
                              value={line.quantity}
                              onChange={(e) => {
                                const nextQty = e.target.value;
                                setLines((prev) =>
                                  prev.map((row, rowIdx) =>
                                    rowIdx === idx
                                      ? { ...row, quantity: nextQty }
                                      : row,
                                  ),
                                );
                              }}
                            />
                            <ItemUnitSelect
                              item={selectedItem}
                              transactionKind="sale"
                              valueUnitId={line.enteredUnitId}
                              valueUnitSymbol={line.unitSymbol}
                              ariaLabel={`Line ${idx + 1} unit`}
                              onUnitChange={(sel) =>
                                setLines((prev) =>
                                  prev.map((row, rowIdx) =>
                                    rowIdx === idx
                                      ? {
                                          ...row,
                                          enteredUnitId: sel.unitId,
                                          unitSymbol: sel.unitSymbol,
                                          conversionFactor:
                                            sel.conversionFactorToBase,
                                          rate: sel.resolvedRate || row.rate,
                                        }
                                      : row,
                                  ),
                                )
                              }
                            />
                          </div>
                        </div>

                        <div className="flex flex-col gap-1 sm:col-span-2">
                          <Label className="text-xs text-muted-foreground">
                            Rate (₹)
                          </Label>
                          <Input
                            size="sm"
                            inputMode="decimal"
                            className="text-right tabular-nums"
                            aria-label={`Line ${idx + 1} rate`}
                            value={line.rate}
                            onChange={(e) => {
                              const nextRate = e.target.value;
                              setLines((prev) =>
                                prev.map((row, rowIdx) =>
                                  rowIdx === idx
                                    ? { ...row, rate: nextRate }
                                    : row,
                                ),
                              );
                            }}
                          />
                        </div>

                        <div className="flex items-center justify-between gap-2 sm:col-span-1 sm:justify-end">
                          <span className="text-xs font-medium tabular-nums sm:hidden">
                            <Money value={lineAmount.toFixed(2)} tabular />
                          </span>
                          {lines.length > 1 && (
                            <Button
                              type="button"
                              size="icon"
                              variant="tertiary"
                              aria-label={`Remove line ${idx + 1}`}
                              onClick={() =>
                                setLines((prev) =>
                                  prev.filter((_, rowIdx) => rowIdx !== idx),
                                )
                              }
                            >
                              <TrashIcon
                                className="size-3.5"
                                aria-hidden="true"
                              />
                            </Button>
                          )}
                        </div>
                      </div>

                      {selectedItem && (
                        <LineMultiUnitHint
                          item={selectedItem}
                          enteredQty={line.quantity}
                          enteredUnitId={line.enteredUnitId}
                          enteredUnitSymbol={line.unitSymbol}
                          conversionFactor={line.conversionFactor}
                          showStock
                        />
                      )}

                      {cpcLoading ? (
                        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                          <Skeleton className="h-control-xs w-full" />
                          <Skeleton className="h-control-xs w-full" />
                        </div>
                      ) : (
                        (showPc || showCc) && (
                          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                            {showPc && (
                              <div className="flex flex-col gap-1">
                                <span className="text-xs text-muted-foreground">
                                  Profit centre
                                </span>
                                <ProfitCentrePicker
                                  size="xs"
                                  profitCentres={profitCentres}
                                  value={line.profitCentreId}
                                  suggested={pcSuggestions[0] ?? null}
                                  suggestions={pcSuggestions}
                                  onChange={(nextPcId) =>
                                    setLines((prev) =>
                                      prev.map((row, rowIdx) =>
                                        rowIdx === idx
                                          ? { ...row, profitCentreId: nextPcId }
                                          : row,
                                      ),
                                    )
                                  }
                                  postingDate={todayIso}
                                  allowClear
                                  placeholder="Profit centre…"
                                  ariaLabel={`Line ${idx + 1} profit centre`}
                                  onCreated={() =>
                                    setCpcReloadTick((n) => n + 1)
                                  }
                                />
                              </div>
                            )}
                            {showCc && (
                              <div className="flex flex-col gap-1">
                                <span className="text-xs text-muted-foreground">
                                  Cost centre
                                </span>
                                <CostCentrePicker
                                  size="xs"
                                  costCentres={costCentres}
                                  value={line.costCentreId}
                                  suggested={ccSuggestions[0] ?? null}
                                  suggestions={ccSuggestions}
                                  onChange={(nextCcId, ccItem) =>
                                    setLines((prev) =>
                                      prev.map((row, rowIdx) =>
                                        rowIdx === idx
                                          ? {
                                              ...row,
                                              costCentreId: nextCcId,
                                              costCentreName:
                                                ccItem?.name ?? null,
                                            }
                                          : row,
                                      ),
                                    )
                                  }
                                  postingDate={todayIso}
                                  allowClear
                                  placeholder="Cost centre…"
                                  ariaLabel={`Line ${idx + 1} cost centre`}
                                  onCreated={() =>
                                    setCpcReloadTick((n) => n + 1)
                                  }
                                />
                              </div>
                            )}
                          </div>
                        )
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </DialogPanel>

          <DialogFooter
            summary={
              <span className="tabular-nums">
                Estimated total ({validLines.length}{" "}
                {validLines.length === 1 ? "line" : "lines"}):{" "}
                <strong className="text-foreground">
                  <Money value={draftGrandTotal.toFixed(2)} tabular />
                </strong>
              </span>
            }
          >
            <Button
              type="button"
              variant="secondary"
              onClick={() => setCreateOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="primary"
              disabled={submitting || !customerId || validLines.length === 0}
              onClick={() => void handleCreate()}
              loading={submitting}
            >
              Create
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
