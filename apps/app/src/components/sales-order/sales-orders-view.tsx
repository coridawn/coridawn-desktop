"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Badge } from "@indisoftpro/ui/components/reui/badge";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { DateText } from "@indisoftpro/ui/components/ui/date-text";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@indisoftpro/ui/components/ui/dialog";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@indisoftpro/ui/components/ui/empty";
import {
  Frame,
  FrameHeader,
  FramePanel,
  FrameTitle,
} from "@indisoftpro/ui/components/ui/frame";
import {
  PlusIcon,
  ShoppingCartIcon,
} from "@indisoftpro/ui/components/ui/icons";
import { Input } from "@indisoftpro/ui/components/ui/input";
import { Label } from "@indisoftpro/ui/components/ui/label";
import { Money } from "@indisoftpro/ui/components/ui/money";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@indisoftpro/ui/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@indisoftpro/ui/components/ui/table";
import {
  Tabs,
  TabsList,
  TabsTrigger,
} from "@indisoftpro/ui/components/ui/tabs";
import { toastManager } from "@indisoftpro/ui/components/ui/toast";
import {
  convertQuotationToOrderAction,
  createSalesOrderAction,
  createSalesQuotationAction,
} from "@/app/(shell)/sales/orders/actions";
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

export interface SalesOrdersViewProps {
  mode: "orders" | "quotations";
  rows: SalesDocRow[];
  customers: Array<{ id: string; name: string }>;
  items: Array<{ id: string; name: string; rate: string }>;
  godowns: Array<{ id: string; name: string }>;
  canEdit: boolean;
}

export function SalesOrdersView({
  mode,
  rows,
  customers,
  items,
  godowns,
  canEdit,
}: SalesOrdersViewProps) {
  const router = useRouter();
  const hrefFor = useCompanyHref();
  const [statusFilter, setStatusFilter] = React.useState("all");
  const [createOpen, setCreateOpen] = React.useState(false);
  const [customerId, setCustomerId] = React.useState(customers[0]?.id ?? "");
  const [itemId, setItemId] = React.useState(items[0]?.id ?? "");
  const [godownId, setGodownId] = React.useState(godowns[0]?.id ?? "");
  const [qty, setQty] = React.useState("10");
  const [rate, setRate] = React.useState(items[0]?.rate ?? "1000.00");
  const [submitting, setSubmitting] = React.useState(false);

  const filtered = React.useMemo(
    () =>
      statusFilter === "all"
        ? rows
        : rows.filter((r) => r.status === statusFilter),
    [rows, statusFilter],
  );

  const handleCreate = async () => {
    if (!customerId || !itemId) return;
    setSubmitting(true);
    try {
      const today = new Date().toISOString().slice(0, 10);
      const valid = new Date(Date.now() + 14 * 86_400_000)
        .toISOString()
        .slice(0, 10);
      if (mode === "quotations") {
        const res = await createSalesQuotationAction({
          customerAccountId: customerId,
          quoteDate: today,
          validUntil: valid,
          lines: [
            {
              stockItemId: itemId,
              quantity: qty,
              rate,
              godownId: godownId || null,
            },
          ],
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
          deliveryGodownId: godownId || null,
          lines: [
            {
              stockItemId: itemId,
              quantity: qty,
              rate,
              godownId: godownId || null,
            },
          ],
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
            onClick={() => setCreateOpen(true)}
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
                <EmptyMedia variant="icon">
                  <ShoppingCartIcon className="size-5" aria-hidden="true" />
                </EmptyMedia>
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
                    onClick={() => setCreateOpen(true)}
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
                {filtered.map((r) => (
                  <TableRow key={r.id}>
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
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {mode === "quotations"
                ? "New sales quotation"
                : "New sales order"}
            </DialogTitle>
            <DialogDescription>
              Select customer, item, godown, quantity, and rate.
            </DialogDescription>
          </DialogHeader>

          <div className="flex flex-col gap-3 py-2">
            <div className="flex flex-col gap-1">
              <Label>Customer</Label>
              <Select
                value={customerId}
                onValueChange={(v) => v && setCustomerId(v)}
              >
                <SelectTrigger>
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

            <div className="flex flex-col gap-1">
              <Label>Item</Label>
              <Select
                value={itemId}
                onValueChange={(v) => {
                  if (!v) return;
                  setItemId(v);
                  const found = items.find((i) => i.id === v);
                  if (found) setRate(found.rate);
                }}
              >
                <SelectTrigger>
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
              <div className="flex flex-col gap-1">
                <Label>Godown</Label>
                <Select
                  value={godownId}
                  onValueChange={(v) => v && setGodownId(v)}
                >
                  <SelectTrigger>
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

            <div className="grid grid-cols-2 gap-2">
              <div className="flex flex-col gap-1">
                <Label>Quantity</Label>
                <Input value={qty} onChange={(e) => setQty(e.target.value)} />
              </div>
              <div className="flex flex-col gap-1">
                <Label>Rate (₹)</Label>
                <Input value={rate} onChange={(e) => setRate(e.target.value)} />
              </div>
            </div>
          </div>

          <DialogFooter>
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
              disabled={submitting}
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
