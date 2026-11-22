"use client";

import * as React from "react";
import Link from "next/link";
import {
  paiseToDecimalString,
  parseDueDateOrCreditDays,
} from "@indisoftpro/services/billwise/types";
import { Badge } from "@indisoftpro/ui/components/reui/badge";
import {
  Alert,
  AlertDescription,
  AlertTitle,
} from "@indisoftpro/ui/components/ui/alert";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { DateText } from "@indisoftpro/ui/components/ui/date-text";
import {
  CalendarIcon,
  CheckIcon,
  ExternalLinkIcon,
  TriangleAlertIcon,
} from "@indisoftpro/ui/components/ui/icons";
import { Input } from "@indisoftpro/ui/components/ui/input";
import { Label } from "@indisoftpro/ui/components/ui/label";
import { Money } from "@indisoftpro/ui/components/ui/money";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@indisoftpro/ui/components/ui/sheet";
import { Skeleton } from "@indisoftpro/ui/components/ui/skeleton";
import { toastManager } from "@indisoftpro/ui/components/ui/toast";
import {
  getBillDrawerAction,
  setBillTermsAction,
} from "@/app/(shell)/billwise/actions";
import { useCompanyHref } from "@/lib/company-urls";

type DrawerData = Extract<
  Awaited<ReturnType<typeof getBillDrawerAction>>,
  { ok: true }
>["data"];

export interface BillDrawerProps {
  billRefId: string | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onUpdated?: () => void;
}

export function BillDrawer({
  billRefId,
  open,
  onOpenChange,
  onUpdated,
}: BillDrawerProps) {
  const hrefFor = useCompanyHref();
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [data, setData] = React.useState<DrawerData | null>(null);
  const [termsInput, setTermsInput] = React.useState("");
  const [savingTerms, setSavingTerms] = React.useState(false);

  const load = React.useCallback(async () => {
    if (!billRefId) return;
    setLoading(true);
    setError(null);
    try {
      const res = await getBillDrawerAction(billRefId);
      if (!res.ok) {
        setError(res.error);
        return;
      }
      setData(res.data);
      setTermsInput(res.data.bill.dueDate ?? "");
    } finally {
      setLoading(false);
    }
  }, [billRefId]);

  React.useEffect(() => {
    if (open && billRefId) {
      void load();
    }
  }, [open, billRefId, load]);

  const handleSaveTerms = async () => {
    if (!data) return;
    const parsed = parseDueDateOrCreditDays(termsInput, data.bill.refDate);
    if (!parsed) {
      toastManager.add({
        title: "Invalid due date or credit days",
        description: "Enter e.g. 30, 30d, 31-Mar-25, or 31/03/2025.",
        type: "warning",
      });
      return;
    }
    setSavingTerms(true);
    try {
      const res = await setBillTermsAction({
        billRefId: data.bill.billRefId,
        dueDate: parsed.dueDate,
        creditDays: parsed.creditDays,
      });
      if (!res.ok) {
        toastManager.add({
          title: "Update failed",
          description: res.error,
          type: "error",
        });
        return;
      }
      toastManager.add({
        title: "Bill terms updated",
        description: `Due date set to ${parsed.dueDate} (${parsed.creditDays} days).`,
        type: "success",
      });
      await load();
      onUpdated?.();
    } finally {
      setSavingTerms(false);
    }
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="w-full overflow-y-auto sm:max-w-lg">
        <SheetHeader>
          <SheetTitle>
            {data ? `Bill ${data.bill.refNo}` : "Bill details"}
          </SheetTitle>
          <SheetDescription>
            {data
              ? `${data.party.name} · ${data.bill.kind === "opening" ? "Opening balance" : data.bill.kind === "advance" ? "Advance" : "Bill reference"}`
              : "Bill-wise timeline, due dates, instalments, and audit log."}
          </SheetDescription>
        </SheetHeader>

        <div className="flex flex-col gap-4 py-4">
          {loading && (
            <div className="flex flex-col gap-2">
              <Skeleton className="h-12 w-full" />
              <Skeleton className="h-24 w-full" />
            </div>
          )}

          {error && (
            <Alert variant="error">
              <TriangleAlertIcon className="size-4" aria-hidden="true" />
              <AlertTitle>Could not load bill</AlertTitle>
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}

          {data && !loading && (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-muted/30 p-3">
                <div className="flex flex-col gap-0.5">
                  <span className="text-xs text-muted-foreground">
                    Outstanding
                  </span>
                  <span className="text-lg font-semibold tabular-nums">
                    <Money
                      value={paiseToDecimalString(data.bill.outstandingPaise)}
                    />
                  </span>
                  <span className="text-xs text-muted-foreground">
                    Original:{" "}
                    <Money
                      value={paiseToDecimalString(
                        data.bill.originalAmountPaise,
                      )}
                    />
                  </span>
                </div>

                <div className="flex flex-col items-end gap-1">
                  <Badge
                    variant={
                      data.bill.status === "closed"
                        ? "success-light"
                        : data.bill.daysOverdue > 0
                          ? "destructive-light"
                          : "info-light"
                    }
                  >
                    {data.bill.status === "closed"
                      ? "Settled"
                      : data.bill.daysOverdue > 0
                        ? `Overdue by ${data.bill.daysOverdue} days`
                        : "Open"}
                  </Badge>
                  {data.bill.dueDate && (
                    <span className="text-xs text-muted-foreground">
                      Due <DateText value={data.bill.dueDate} />
                    </span>
                  )}
                </div>
              </div>

              <div className="flex flex-col gap-2 rounded-lg border border-border p-3">
                <Label htmlFor="drawer-terms-input">
                  Due date or credit days
                </Label>
                <div className="flex items-center gap-2">
                  <Input
                    id="drawer-terms-input"
                    size="sm"
                    value={termsInput}
                    onChange={(e) => setTermsInput(e.target.value)}
                    placeholder="e.g. 30, 30d, 31-Mar-25"
                  />
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={savingTerms}
                    onClick={() => void handleSaveTerms()}
                  >
                    <CheckIcon className="size-3.5" aria-hidden="true" />
                    Update
                  </Button>
                </div>
              </div>

              {data.instalments.length > 0 && (
                <div className="flex flex-col gap-2 rounded-lg border border-border p-3">
                  <div className="flex items-center gap-1.5 text-xs font-semibold">
                    <CalendarIcon className="size-3.5" aria-hidden="true" />
                    Instalment schedule
                  </div>
                  {data.instalments.map((inst) => (
                    <div
                      key={inst.id}
                      className="flex items-center justify-between text-xs"
                    >
                      <span>
                        #{inst.instalmentNo} · Due{" "}
                        <DateText value={inst.dueDate} />
                      </span>
                      <Money
                        value={paiseToDecimalString(Number(inst.amountPaise))}
                      />
                    </div>
                  ))}
                </div>
              )}

              <div className="flex flex-col gap-2">
                <div className="text-xs font-semibold text-muted-foreground">
                  Settlement timeline
                </div>
                {data.timeline.length === 0 ? (
                  <p className="text-xs text-muted-foreground">
                    No voucher settlements recorded yet.
                  </p>
                ) : (
                  <div className="flex flex-col gap-1.5">
                    {data.timeline.map((t, i) => (
                      <div
                        key={`${t.voucher_id}-${i}`}
                        className="flex items-center justify-between rounded-md border border-border/60 px-3 py-2 text-xs"
                      >
                        <div className="flex flex-col gap-0.5">
                          <div className="flex items-center gap-1.5 font-medium">
                            <Link
                              href={hrefFor(`/vouchers/${t.voucher_id}`)}
                              className="inline-flex items-center gap-1 text-primary hover:underline"
                            >
                              {t.voucher_number}
                              <ExternalLinkIcon
                                className="size-3"
                                aria-hidden="true"
                              />
                            </Link>
                            <Badge variant="outline">{t.bill_type}</Badge>
                          </div>
                          <span className="text-muted-foreground">
                            <DateText value={t.voucher_date} /> ·{" "}
                            {t.voucher_type}
                          </span>
                        </div>
                        <Money value={paiseToDecimalString(t.amountPaise)} />
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {data.audit.length > 0 && (
                <div className="flex flex-col gap-1.5 border-t border-border pt-3">
                  <div className="text-xs font-semibold text-muted-foreground">
                    Audit history
                  </div>
                  {data.audit.slice(0, 8).map((a) => (
                    <div
                      key={a.id}
                      className="flex items-center justify-between text-xs text-muted-foreground"
                    >
                      <span>{a.action}</span>
                      <span>
                        {new Date(a.createdAt).toLocaleDateString("en-IN")}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
