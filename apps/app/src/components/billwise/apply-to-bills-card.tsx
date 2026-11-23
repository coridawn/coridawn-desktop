"use client";

import * as React from "react";
import {
  type OpenBillSummary,
  type SuggestedBillAllocation,
  paiseToDecimalString,
} from "@indisoftpro/services/billwise/types";
import { Badge } from "@indisoftpro/ui/components/reui/badge";
import { Button } from "@indisoftpro/ui/components/ui/button";
import {
  Frame,
  FrameDescription,
  FrameHeader,
  FramePanel,
  FrameTitle,
} from "@indisoftpro/ui/components/ui/frame";
import { Input } from "@indisoftpro/ui/components/ui/input";
import { Label } from "@indisoftpro/ui/components/ui/label";
import {
  Tabs,
  TabsList,
  TabsTrigger,
} from "@indisoftpro/ui/components/ui/tabs";
import {
  listOpenBillsAction,
  suggestBillAllocationsAction,
} from "@/app/(shell)/billwise/actions";
import { BillBreakupGrid } from "./bill-breakup-grid";
import { BillDrawer } from "./bill-drawer";

export type ApplyBillsMode = "against_ref" | "advance" | "on_account";

export interface ApplyAllocationPayload {
  billRefId?: string | null;
  billName: string;
  billType: "against_ref" | "advance" | "on_account";
  amount: string;
}

export interface ApplyToBillsCardProps {
  partyAccountId: string;
  partyName: string;
  amountPaise: number;
  narration?: string;
  orderRefDefault?: string;
  onAllocationsChange: (allocations: ApplyAllocationPayload[]) => void;
}

export function ApplyToBillsCard({
  partyAccountId,
  partyName,
  amountPaise,
  narration,
  orderRefDefault,
  onAllocationsChange,
}: ApplyToBillsCardProps) {
  const [mode, setMode] = React.useState<ApplyBillsMode>("against_ref");
  const [bills, setBills] = React.useState<OpenBillSummary[]>([]);
  const [suggestions, setSuggestions] = React.useState<
    SuggestedBillAllocation[]
  >([]);
  const [selections, setSelections] = React.useState<Record<string, number>>(
    {},
  );
  const [advanceRef, setAdvanceRef] = React.useState(orderRefDefault ?? "");
  const [loading, setLoading] = React.useState(false);
  const [drawerBillId, setDrawerBillId] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!partyAccountId) return;
    let cancelled = false;
    setLoading(true);
    void Promise.all([
      listOpenBillsAction(partyAccountId),
      suggestBillAllocationsAction({
        ledgerId: partyAccountId,
        amountPaise,
        narration,
      }),
    ]).then(([billsRes, sugRes]) => {
      if (cancelled) return;
      setLoading(false);
      if (billsRes.ok) {
        const onlyBills = billsRes.data.filter((b) => b.kind !== "advance");
        setBills(onlyBills);
        if (onlyBills.length === 0) {
          setMode("on_account");
        } else {
          setMode("against_ref");
        }
      }
      if (sugRes.ok) {
        setSuggestions(sugRes.data.suggestions);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [partyAccountId, amountPaise, narration]);

  React.useEffect(() => {
    if (mode === "on_account") {
      onAllocationsChange(
        amountPaise > 0
          ? [
              {
                billName: "On Account",
                billType: "on_account",
                amount: paiseToDecimalString(amountPaise),
              },
            ]
          : [],
      );
      return;
    }

    if (mode === "advance") {
      onAllocationsChange(
        amountPaise > 0
          ? [
              {
                billName: advanceRef.trim() || "ADVANCE",
                billType: "advance",
                amount: paiseToDecimalString(amountPaise),
              },
            ]
          : [],
      );
      return;
    }

    const out: ApplyAllocationPayload[] = [];
    let allocated = 0;
    for (const b of bills) {
      const amt = selections[b.billRefId] ?? 0;
      if (amt > 0) {
        allocated += amt;
        out.push({
          billRefId: b.billRefId,
          billName: b.refNo,
          billType: "against_ref",
          amount: paiseToDecimalString(amt),
        });
      }
    }
    const rem = Math.max(0, amountPaise - allocated);
    if (rem > 0) {
      out.push({
        billName: "On Account",
        billType: "on_account",
        amount: paiseToDecimalString(rem),
      });
    }
    onAllocationsChange(out);
  }, [advanceRef, amountPaise, bills, mode, onAllocationsChange, selections]);

  const applySuggestion = () => {
    const next: Record<string, number> = {};
    for (const s of suggestions) {
      next[s.billRefId] = s.amountPaise;
    }
    setSelections(next);
  };

  if (!partyAccountId) return null;

  const allocatedTotal = Object.values(selections).reduce((s, v) => s + v, 0);
  const unallocated = Math.max(0, amountPaise - allocatedTotal);

  return (
    <Frame data-testid="apply-to-bills-card">
      <FrameHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
        <div>
          <FrameTitle>Apply to bills</FrameTitle>
          <FrameDescription>
            Which bills of {partyName} is this payment for?
          </FrameDescription>
        </div>

        <Tabs value={mode} onValueChange={(v) => setMode(v as ApplyBillsMode)}>
          <TabsList>
            <TabsTrigger value="against_ref" data-testid="billwise-tab-against">
              Against bills
            </TabsTrigger>
            <TabsTrigger value="advance" data-testid="billwise-tab-advance">
              Advance for a future bill
            </TabsTrigger>
            <TabsTrigger
              value="on_account"
              data-testid="billwise-tab-on-account"
            >
              Keep on account
            </TabsTrigger>
          </TabsList>
        </Tabs>
      </FrameHeader>

      <FramePanel className="flex flex-col gap-3">
        {mode === "against_ref" && (
          <>
            {suggestions.length > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border/60 bg-muted/30 px-3 py-2">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <Badge variant="info-light">Suggested</Badge>
                  <span>
                    {suggestions
                      .map(
                        (s) =>
                          `${s.refNo} (₹${paiseToDecimalString(s.amountPaise)})`,
                      )
                      .join(", ")}
                  </span>
                  <span className="text-muted-foreground">
                    — {suggestions[0]!.reason}
                  </span>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  data-testid="billwise-apply-suggestion"
                  onClick={applySuggestion}
                >
                  Apply suggestion
                </Button>
              </div>
            )}

            <BillBreakupGrid
              bills={bills}
              targetAmountPaise={amountPaise}
              selections={selections}
              onSelectionsChange={setSelections}
              loading={loading}
              onInspectBill={(id) => setDrawerBillId(id)}
            />

            {amountPaise > 0 && unallocated > 0 && (
              <div className="flex items-center gap-2 text-xs">
                <Badge
                  variant="warning-light"
                  data-testid="billwise-unallocated-chip"
                >
                  ₹{paiseToDecimalString(unallocated)} will be kept on account
                </Badge>
              </div>
            )}
          </>
        )}

        {mode === "advance" && (
          <div className="flex flex-col gap-2 max-w-md">
            <Label htmlFor="billwise-advance-ref">
              Advance reference name (e.g. SO or PO number)
            </Label>
            <Input
              id="billwise-advance-ref"
              data-testid="billwise-advance-ref-input"
              value={advanceRef}
              onChange={(e) => setAdvanceRef(e.target.value)}
              placeholder="e.g. SO-0007 or PO-2026-014"
            />
            <p className="text-xs text-muted-foreground">
              ₹{paiseToDecimalString(amountPaise)} will be recorded as an open
              advance reference and can be applied when the final bill is
              posted.
            </p>
          </div>
        )}

        {mode === "on_account" && (
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <Badge variant="outline">On Account</Badge>
            <span>
              ₹{paiseToDecimalString(amountPaise)} will be kept on account for{" "}
              {partyName} and can be settled later from the Settlement
              workspace.
            </span>
          </div>
        )}
      </FramePanel>

      <BillDrawer
        billRefId={drawerBillId}
        open={drawerBillId !== null}
        onOpenChange={(o) => {
          if (!o) setDrawerBillId(null);
        }}
      />
    </Frame>
  );
}
