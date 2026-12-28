"use client";

import * as React from "react";
import {
  type OpenBillSummary,
  type OpenCreditItem,
  paiseToDecimalString,
  parseIndianAmountToPaise,
} from "@coridawn/services/billwise/types";
import { Badge } from "@coridawn/ui/components/reui/badge";
import { Button } from "@coridawn/ui/components/ui/button";
import { Checkbox } from "@coridawn/ui/components/ui/checkbox";
import { DateText } from "@coridawn/ui/components/ui/date-text";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@coridawn/ui/components/ui/empty";
import {
  Frame,
  FrameDescription,
  FrameHeader,
  FramePanel,
  FrameTitle,
} from "@coridawn/ui/components/ui/frame";
import {
  CheckIcon,
  FileTextIcon,
  ScaleIcon,
  ZapIcon,
} from "@coridawn/ui/components/ui/icons";
import { Input } from "@coridawn/ui/components/ui/input";
import { Illustration } from "@coridawn/ui/components/ui/illustration";
import { Label } from "@coridawn/ui/components/ui/label";
import { Money } from "@coridawn/ui/components/ui/money";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@coridawn/ui/components/ui/select";
import { toastManager } from "@coridawn/ui/components/ui/toast";
import {
  listOpenBillsAction,
  listOpenCreditsAction,
  settleBillsAction,
} from "@/app/(shell)/billwise/actions";
import { BillDrawer } from "./bill-drawer";

export interface SettlementPartyOption {
  id: string;
  name: string;
}

export interface SettlementWorkspaceProps {
  parties: SettlementPartyOption[];
  partyLabel: "Customer" | "Supplier";
  canEdit: boolean;
}

export function SettlementWorkspace({
  parties,
  partyLabel,
  canEdit,
}: SettlementWorkspaceProps) {
  const [partyId, setPartyId] = React.useState(parties[0]?.id ?? "");
  const [bills, setBills] = React.useState<OpenBillSummary[]>([]);
  const [credits, setCredits] = React.useState<OpenCreditItem[]>([]);
  const [billAmounts, setBillAmounts] = React.useState<Record<string, number>>(
    {},
  );
  const [creditAmounts, setCreditAmounts] = React.useState<
    Record<string, number>
  >({});
  const [loading, setLoading] = React.useState(false);
  const [submitting, setSubmitting] = React.useState(false);
  const [drawerBillId, setDrawerBillId] = React.useState<string | null>(null);

  const loadParty = React.useCallback(async (id: string) => {
    if (!id) return;
    setLoading(true);
    setBillAmounts({});
    setCreditAmounts({});
    try {
      const [bRes, cRes] = await Promise.all([
        listOpenBillsAction(id),
        listOpenCreditsAction(id),
      ]);
      if (bRes.ok) {
        setBills(bRes.data.filter((b) => b.kind !== "advance"));
      }
      if (cRes.ok) {
        setCredits(cRes.data);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    if (partyId) void loadParty(partyId);
  }, [partyId, loadParty]);

  const totalBillsPaise = React.useMemo(
    () => Object.values(billAmounts).reduce((s, v) => s + v, 0),
    [billAmounts],
  );
  const totalCreditsPaise = React.useMemo(
    () => Object.values(creditAmounts).reduce((s, v) => s + v, 0),
    [creditAmounts],
  );

  const handleAutoMatch = () => {
    const totalAvailBills = bills.reduce((s, b) => s + b.outstandingPaise, 0);
    const totalAvailCredits = credits.reduce((s, c) => s + c.availablePaise, 0);
    const target = Math.min(totalAvailBills, totalAvailCredits);
    if (target <= 0) return;

    const nextBills: Record<string, number> = {};
    let remB = target;
    for (const b of bills) {
      if (remB <= 0) break;
      const take = Math.min(remB, b.outstandingPaise);
      if (take > 0) {
        nextBills[b.billRefId] = take;
        remB -= take;
      }
    }

    const nextCredits: Record<string, number> = {};
    let remC = target;
    for (const c of credits) {
      if (remC <= 0) break;
      const take = Math.min(remC, c.availablePaise);
      if (take > 0) {
        nextCredits[c.id] = take;
        remC -= take;
      }
    }

    setBillAmounts(nextBills);
    setCreditAmounts(nextCredits);
  };

  const handleConfirm = async () => {
    if (
      !partyId ||
      totalBillsPaise <= 0 ||
      totalBillsPaise !== totalCreditsPaise
    ) {
      return;
    }
    setSubmitting(true);
    try {
      const res = await settleBillsAction({
        ledgerId: partyId,
        billAllocations: Object.entries(billAmounts)
          .filter(([, amt]) => amt > 0)
          .map(([billRefId, amountPaise]) => ({ billRefId, amountPaise })),
        creditItems: credits
          .filter((c) => (creditAmounts[c.id] ?? 0) > 0)
          .map((c) => ({
            kind: c.kind,
            id: c.id,
            billRefId: c.billRefId,
            amountPaise: creditAmounts[c.id] ?? 0,
          })),
      });
      if (!res.ok) {
        toastManager.add({
          title: "Settlement failed",
          description: res.error,
          type: "error",
        });
        return;
      }
      toastManager.add({
        title: "Bills settled",
        description: `Posted adjustment voucher settling ₹${paiseToDecimalString(totalBillsPaise)}.`,
        type: "success",
      });
      await loadParty(partyId);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex flex-col gap-4" data-testid="settlement-workspace">
      <Frame>
        <FrameHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex flex-col gap-1">
              <Label htmlFor="settle-party-select">{partyLabel}</Label>
              <Select value={partyId} onValueChange={(v) => v && setPartyId(v)}>
                <SelectTrigger
                  id="settle-party-select"
                  className="w-72"
                  data-testid="settle-party-select"
                >
                  <SelectValue placeholder={`Select ${partyLabel}`} />
                </SelectTrigger>
                <SelectContent>
                  {parties.map((p) => (
                    <SelectItem key={p.id} value={p.id}>
                      {p.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <Button
              type="button"
              size="sm"
              variant="secondary"
              data-testid="settle-auto-match"
              disabled={bills.length === 0 || credits.length === 0}
              onClick={handleAutoMatch}
            >
              <ZapIcon className="size-3.5" aria-hidden="true" />
              Auto-match
            </Button>
          </div>

          <div className="flex items-center gap-3">
            <div className="text-xs text-muted-foreground">
              Bills: <Money value={paiseToDecimalString(totalBillsPaise)} /> ·
              Credits: <Money value={paiseToDecimalString(totalCreditsPaise)} />
            </div>
            {canEdit && (
              <Button
                type="button"
                size="sm"
                variant="primary"
                data-testid="settle-confirm-btn"
                disabled={
                  submitting ||
                  totalBillsPaise <= 0 ||
                  totalBillsPaise !== totalCreditsPaise
                }
                onClick={() => void handleConfirm()}
                loading={submitting}
              >
                <CheckIcon className="size-3.5" aria-hidden="true" />
                Confirm settlement
              </Button>
            )}
          </div>
        </FrameHeader>
      </Frame>

      <div className="grid gap-4 lg:grid-cols-2">
        <Frame>
          <FrameHeader>
            <FrameTitle>Open bills</FrameTitle>
            <FrameDescription>
              Select unpaid invoices or bills to clear.
            </FrameDescription>
          </FrameHeader>
          <FramePanel className="flex flex-col gap-2">
            {loading ? (
              <p className="text-xs text-muted-foreground">Loading…</p>
            ) : bills.length === 0 ? (
              <Empty>
                <EmptyHeader>
                  <Illustration
                    name="sales-bills-settled"
                    size="sm"
                    fallback={
                      <EmptyMedia variant="icon">
                        <FileTextIcon className="size-5" aria-hidden="true" />
                      </EmptyMedia>
                    }
                  />
                  <EmptyTitle>No open bills</EmptyTitle>
                  <EmptyDescription>
                    All bills for this {partyLabel.toLowerCase()} are settled.
                  </EmptyDescription>
                </EmptyHeader>
              </Empty>
            ) : (
              bills.map((b) => {
                const amt = billAmounts[b.billRefId] ?? 0;
                return (
                  <div
                    key={b.billRefId}
                    className="flex items-center justify-between gap-2 rounded-lg border border-border p-2.5 text-xs"
                  >
                    <div className="flex items-center gap-2">
                      <Checkbox
                        checked={amt > 0}
                        onCheckedChange={(chk) =>
                          setBillAmounts((prev) => ({
                            ...prev,
                            [b.billRefId]: chk ? b.outstandingPaise : 0,
                          }))
                        }
                      />
                      <div>
                        <Button
                          type="button"
                          size="sm"
                          variant="tertiary"
                          onClick={() => setDrawerBillId(b.billRefId)}
                          className="h-auto p-0 font-semibold"
                        >
                          {b.refNo}
                        </Button>
                        <div className="text-muted-foreground">
                          Due{" "}
                          {b.dueDate ? (
                            <DateText value={b.dueDate} />
                          ) : (
                            <DateText value={b.refDate} />
                          )}{" "}
                          · Open{" "}
                          <Money
                            value={paiseToDecimalString(b.outstandingPaise)}
                          />
                        </div>
                      </div>
                    </div>
                    <Input
                      size="sm"
                      className="w-28 text-right tabular-nums"
                      value={amt > 0 ? paiseToDecimalString(amt) : ""}
                      placeholder="0.00"
                      onChange={(e) => {
                        const p = parseIndianAmountToPaise(e.target.value);
                        if (p !== null) {
                          setBillAmounts((prev) => ({
                            ...prev,
                            [b.billRefId]: Math.min(
                              b.outstandingPaise,
                              Math.max(0, p),
                            ),
                          }));
                        }
                      }}
                    />
                  </div>
                );
              })
            )}
          </FramePanel>
        </Frame>

        <Frame>
          <FrameHeader>
            <FrameTitle>Open credits &amp; advances</FrameTitle>
            <FrameDescription>
              Advances, On Account payments, and unadjusted notes.
            </FrameDescription>
          </FrameHeader>
          <FramePanel className="flex flex-col gap-2">
            {loading ? (
              <p className="text-xs text-muted-foreground">Loading…</p>
            ) : credits.length === 0 ? (
              <Empty>
                <EmptyHeader>
                  <EmptyMedia variant="icon">
                    <ScaleIcon className="size-5" aria-hidden="true" />
                  </EmptyMedia>
                  <EmptyTitle>No unallocated credits</EmptyTitle>
                  <EmptyDescription>
                    Advances and On Account receipts/payments appear here.
                  </EmptyDescription>
                </EmptyHeader>
              </Empty>
            ) : (
              credits.map((c) => {
                const amt = creditAmounts[c.id] ?? 0;
                return (
                  <div
                    key={c.id}
                    className="flex items-center justify-between gap-2 rounded-lg border border-border p-2.5 text-xs"
                  >
                    <div className="flex items-center gap-2">
                      <Checkbox
                        checked={amt > 0}
                        onCheckedChange={(chk) =>
                          setCreditAmounts((prev) => ({
                            ...prev,
                            [c.id]: chk ? c.availablePaise : 0,
                          }))
                        }
                      />
                      <div>
                        <div className="flex items-center gap-1.5 font-semibold">
                          <span>{c.refNo}</span>
                          <Badge variant="outline">
                            {c.kind === "advance"
                              ? "Advance"
                              : c.kind === "on_account"
                                ? "On account"
                                : c.kind}
                          </Badge>
                        </div>
                        <div className="text-muted-foreground">
                          <DateText value={c.date} /> · Available{" "}
                          <Money
                            value={paiseToDecimalString(c.availablePaise)}
                          />
                        </div>
                      </div>
                    </div>
                    <Input
                      size="sm"
                      className="w-28 text-right tabular-nums"
                      value={amt > 0 ? paiseToDecimalString(amt) : ""}
                      placeholder="0.00"
                      onChange={(e) => {
                        const p = parseIndianAmountToPaise(e.target.value);
                        if (p !== null) {
                          setCreditAmounts((prev) => ({
                            ...prev,
                            [c.id]: Math.min(c.availablePaise, Math.max(0, p)),
                          }));
                        }
                      }}
                    />
                  </div>
                );
              })
            )}
          </FramePanel>
        </Frame>
      </div>

      <BillDrawer
        billRefId={drawerBillId}
        open={drawerBillId !== null}
        onOpenChange={(o) => {
          if (!o) setDrawerBillId(null);
        }}
        onUpdated={() => void loadParty(partyId)}
      />
    </div>
  );
}
