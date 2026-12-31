"use client";

import * as React from "react";
import type {
  MsmePaymentDueRow,
  PartyBillWiseAgeingRow,
} from "@coridawn/services/billwise";
import { paiseToDecimalString } from "@coridawn/services/billwise/types";
import { Badge } from "@coridawn/ui/components/reui/badge";
import { Button } from "@coridawn/ui/components/ui/button";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@coridawn/ui/components/ui/card";
import { DateText } from "@coridawn/ui/components/ui/date-text";
import {
  Frame,
  FrameDescription,
  FrameHeader,
  FramePanel,
  FrameTitle,
} from "@coridawn/ui/components/ui/frame";
import {
  BellIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  ZapIcon,
} from "@coridawn/ui/components/ui/icons";
import { Money } from "@coridawn/ui/components/ui/money";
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
import {
  allocateHistoricalOnAccountAction,
  sendBillReminderAction,
} from "@/app/(shell)/billwise/actions";
import { BillDrawer } from "./bill-drawer";

export interface BillWiseReportsViewProps {
  receivables: PartyBillWiseAgeingRow[];
  payables: PartyBillWiseAgeingRow[];
  msmeRows: MsmePaymentDueRow[];
  totalMsmeAtRiskPaise: number;
  canEdit: boolean;
}

export function BillWiseReportsView({
  receivables,
  payables,
  msmeRows,
  totalMsmeAtRiskPaise,
  canEdit,
}: BillWiseReportsViewProps) {
  const [tab, setTab] = React.useState<"receivables" | "payables" | "msme">(
    "receivables",
  );
  const [expanded, setExpanded] = React.useState<Record<string, boolean>>({});
  const [drawerBillId, setDrawerBillId] = React.useState<string | null>(null);
  const [allocating, setAllocating] = React.useState(false);

  const activeParties = tab === "receivables" ? receivables : payables;

  const totalOpen = activeParties.reduce(
    (s, p) => s + p.buckets.totalOpenPaise,
    0,
  );
  const totalOverdue = activeParties.reduce(
    (s, p) =>
      s +
      p.buckets.days1To30Paise +
      p.buckets.days31To60Paise +
      p.buckets.days61To90Paise +
      p.buckets.over90Paise,
    0,
  );
  const totalOnAccount = activeParties.reduce(
    (s, p) => s + p.buckets.onAccountPaise,
    0,
  );

  const handleAllocateHistorical = async () => {
    setAllocating(true);
    try {
      const preview = await allocateHistoricalOnAccountAction({
        previewOnly: true,
      });
      if (!preview.ok) {
        toastManager.add({
          title: "Historical allocation failed",
          description: preview.error,
          type: "error",
        });
        return;
      }
      if (preview.data.preview.length === 0) {
        toastManager.add({
          title: "Nothing to allocate",
          description:
            "No unallocated on-account items can be matched to open bills.",
          type: "info",
        });
        return;
      }
      const applyRes = await allocateHistoricalOnAccountAction({
        previewOnly: false,
      });
      if (applyRes.ok) {
        toastManager.add({
          title: "Historical items allocated",
          description: `Allocated ${applyRes.data.appliedCount} on-account items oldest-first.`,
          type: "success",
        });
      }
    } finally {
      setAllocating(false);
    }
  };

  const handleSendReminder = async (billRefId: string) => {
    const res = await sendBillReminderAction({
      billRefId,
      channel: "email",
    });
    if (!res.ok) {
      toastManager.add({
        title: "Reminder failed",
        description: res.error,
        type: "error",
      });
      return;
    }
    toastManager.add({
      title: "Payment reminder queued",
      description: `Queued reminder for ${res.data.refNo}.`,
      type: "success",
    });
  };

  return (
    <div className="flex flex-col gap-4" data-testid="billwise-reports-view">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Tabs value={tab} onValueChange={(v) => setTab(v as typeof tab)}>
          <TabsList>
            <TabsTrigger value="receivables">
              Receivables Ageing ({receivables.length})
            </TabsTrigger>
            <TabsTrigger value="payables">
              Payables Ageing ({payables.length})
            </TabsTrigger>
            <TabsTrigger value="msme">
              MSME Sec 43B(h) ({msmeRows.length})
            </TabsTrigger>
          </TabsList>
        </Tabs>

        {canEdit && totalOnAccount > 0 && tab !== "msme" && (
          <Button
            type="button"
            size="sm"
            variant="secondary"
            disabled={allocating}
            onClick={() => void handleAllocateHistorical()}
          >
            <ZapIcon className="size-3.5" aria-hidden="true" />
            {allocating
              ? "Allocating…"
              : "Allocate historical on-account oldest-first"}
          </Button>
        )}
      </div>

      {tab !== "msme" ? (
        <>
          <div className="grid gap-3 sm:grid-cols-3">
            <Card>
              <CardHeader>
                <CardTitle className="text-xs text-muted-foreground">
                  Total open bills
                </CardTitle>
              </CardHeader>
              <CardContent className="text-lg font-semibold tabular-nums">
                <Money value={paiseToDecimalString(totalOpen)} />
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle className="text-xs text-muted-foreground">
                  Overdue (by due date)
                </CardTitle>
              </CardHeader>
              <CardContent className="text-lg font-semibold tabular-nums text-red-700">
                <Money value={paiseToDecimalString(totalOverdue)} />
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle className="text-xs text-muted-foreground">
                  Unallocated / On Account
                </CardTitle>
              </CardHeader>
              <CardContent className="text-lg font-semibold tabular-nums">
                <Money value={paiseToDecimalString(totalOnAccount)} />
              </CardContent>
            </Card>
          </div>

          <Frame>
            <FrameHeader>
              <FrameTitle>
                {tab === "receivables"
                  ? "Customer bill-wise ageing"
                  : "Supplier bill-wise ageing"}
              </FrameTitle>
              <FrameDescription>
                Buckets computed by bill due date and reconciled to party ledger
                balances.
              </FrameDescription>
            </FrameHeader>
            <FramePanel className="overflow-x-auto p-0">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-11 text-left text-xs text-muted-foreground/75 tabular-nums">
                      #
                    </TableHead>
                    <TableHead>Party / Bill</TableHead>
                    <TableHead className="text-right">Not due</TableHead>
                    <TableHead className="text-right">1–30d</TableHead>
                    <TableHead className="text-right">31–60d</TableHead>
                    <TableHead className="text-right">61–90d</TableHead>
                    <TableHead className="text-right">90+d</TableHead>
                    <TableHead className="text-right">On account</TableHead>
                    <TableHead className="text-right">Net open</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {activeParties.map((p, rowIdx) => {
                    const isOpen = Boolean(expanded[p.ledgerId]);
                    return (
                      <React.Fragment key={p.ledgerId}>
                        <TableRow className="font-medium">
                          <TableCell className="w-11 text-left text-xs text-muted-foreground/80 tabular-nums">
                            {rowIdx + 1}
                          </TableCell>
                          <TableCell>
                            <Button
                              type="button"
                              size="sm"
                              variant="tertiary"
                              onClick={() =>
                                setExpanded((prev) => ({
                                  ...prev,
                                  [p.ledgerId]: !prev[p.ledgerId],
                                }))
                              }
                            >
                              {isOpen ? (
                                <ChevronDownIcon
                                  className="size-3.5"
                                  aria-hidden="true"
                                />
                              ) : (
                                <ChevronRightIcon
                                  className="size-3.5"
                                  aria-hidden="true"
                                />
                              )}
                              <span>{p.partyName}</span>
                            </Button>
                          </TableCell>
                          <TableCell className="text-right">
                            <Money
                              value={paiseToDecimalString(
                                p.buckets.notDuePaise,
                              )}
                              alignRight
                            />
                          </TableCell>
                          <TableCell className="text-right">
                            <Money
                              value={paiseToDecimalString(
                                p.buckets.days1To30Paise,
                              )}
                              alignRight
                            />
                          </TableCell>
                          <TableCell className="text-right">
                            <Money
                              value={paiseToDecimalString(
                                p.buckets.days31To60Paise,
                              )}
                              alignRight
                            />
                          </TableCell>
                          <TableCell className="text-right">
                            <Money
                              value={paiseToDecimalString(
                                p.buckets.days61To90Paise,
                              )}
                              alignRight
                            />
                          </TableCell>
                          <TableCell className="text-right">
                            <Money
                              value={paiseToDecimalString(
                                p.buckets.over90Paise,
                              )}
                              alignRight
                            />
                          </TableCell>
                          <TableCell className="text-right">
                            <Money
                              value={paiseToDecimalString(
                                p.buckets.onAccountPaise,
                              )}
                              alignRight
                            />
                          </TableCell>
                          <TableCell className="text-right">
                            <Money
                              value={paiseToDecimalString(
                                p.buckets.netPayableOrReceivablePaise,
                              )}
                              alignRight
                            />
                          </TableCell>
                        </TableRow>

                        {isOpen &&
                          p.bills.map((b, bIdx) => (
                            <TableRow
                              key={b.billRefId}
                              className="bg-muted/20 text-xs"
                            >
                              <TableCell className="w-11 text-left text-xs text-muted-foreground/70 tabular-nums">
                                {rowIdx + 1}.{bIdx + 1}
                              </TableCell>
                              <TableCell className="pl-10">
                                <div className="flex items-center gap-2">
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="tertiary"
                                    onClick={() => setDrawerBillId(b.billRefId)}
                                    className="h-auto p-0 font-medium"
                                  >
                                    {b.refNo}
                                  </Button>
                                  <span className="text-muted-foreground">
                                    Due{" "}
                                    {b.dueDate ? (
                                      <DateText value={b.dueDate} />
                                    ) : (
                                      <DateText value={b.refDate} />
                                    )}
                                  </span>
                                  {tab === "receivables" &&
                                    b.daysOverdue > 0 &&
                                    canEdit && (
                                      <Button
                                        type="button"
                                        size="sm"
                                        variant="secondary"
                                        onClick={() =>
                                          void handleSendReminder(b.billRefId)
                                        }
                                      >
                                        <BellIcon
                                          className="size-3"
                                          aria-hidden="true"
                                        />
                                        Remind
                                      </Button>
                                    )}
                                </div>
                              </TableCell>
                              <TableCell
                                colSpan={6}
                                className="text-right text-muted-foreground"
                              >
                                {b.daysOverdue > 0
                                  ? `${b.daysOverdue} days overdue`
                                  : "Not due"}
                              </TableCell>
                              <TableCell className="text-right">
                                <Money
                                  value={paiseToDecimalString(
                                    b.outstandingPaise,
                                  )}
                                  alignRight
                                />
                              </TableCell>
                            </TableRow>
                          ))}
                      </React.Fragment>
                    );
                  })}
                </TableBody>
              </Table>
            </FramePanel>
          </Frame>
        </>
      ) : (
        <Frame>
          <FrameHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
            <div>
              <FrameTitle>MSME Sec 43B(h) payments due</FrameTitle>
              <FrameDescription>
                Unpaid bills of Micro &amp; Small suppliers approaching or past
                statutory 45-day / 15-day limits.
              </FrameDescription>
            </div>
            <Badge
              variant={
                totalMsmeAtRiskPaise > 0 ? "destructive-light" : "success-light"
              }
            >
              At risk: ₹{paiseToDecimalString(totalMsmeAtRiskPaise)}
            </Badge>
          </FrameHeader>
          <FramePanel className="overflow-x-auto p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-11 text-left text-xs text-muted-foreground/75 tabular-nums">
                    #
                  </TableHead>
                  <TableHead>Supplier</TableHead>
                  <TableHead>Category</TableHead>
                  <TableHead>Bill ref</TableHead>
                  <TableHead>Bill date</TableHead>
                  <TableHead className="text-right">Age / Limit</TableHead>
                  <TableHead className="text-right">Outstanding</TableHead>
                  <TableHead>43B(h) status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {msmeRows.map((r, rowIdx) => (
                  <TableRow key={r.billRefId}>
                    <TableCell className="w-11 text-left text-xs text-muted-foreground/80 tabular-nums">
                      {rowIdx + 1}
                    </TableCell>
                    <TableCell className="font-medium">
                      {r.supplierName}
                    </TableCell>
                    <TableCell className="capitalize">
                      {r.msmeCategory}
                    </TableCell>
                    <TableCell>
                      <Button
                        type="button"
                        size="sm"
                        variant="tertiary"
                        onClick={() => setDrawerBillId(r.billRefId)}
                        className="h-auto p-0"
                      >
                        {r.refNo}
                      </Button>
                    </TableCell>
                    <TableCell>
                      <DateText value={r.refDate} />
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {r.ageDays}d / {r.maxAllowedDays}d
                    </TableCell>
                    <TableCell className="text-right">
                      <Money
                        value={paiseToDecimalString(r.outstandingPaise)}
                        alignRight
                      />
                    </TableCell>
                    <TableCell>
                      <Badge
                        variant={
                          r.atRisk43bh ? "destructive-light" : "success-light"
                        }
                      >
                        {r.atRisk43bh ? "At risk 43B(h)" : "Within limit"}
                      </Badge>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </FramePanel>
        </Frame>
      )}

      <BillDrawer
        billRefId={drawerBillId}
        open={drawerBillId !== null}
        onOpenChange={(o) => {
          if (!o) setDrawerBillId(null);
        }}
      />
    </div>
  );
}
