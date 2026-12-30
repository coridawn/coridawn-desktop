"use client";

import * as React from "react";
import { Badge } from "@coridawn/ui/components/reui/badge";
import { Button } from "@coridawn/ui/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@coridawn/ui/components/ui/card";
import { Input } from "@coridawn/ui/components/ui/input";
import { Label } from "@coridawn/ui/components/ui/label";
import { Alert, AlertDescription } from "@coridawn/ui/components/ui/alert";
import { evaluateThreeWayMatch } from "@/features/manufacturing";

export function ThreeWayMatchClient() {
  const [poQty, setPoQty] = React.useState("100");
  const [poRate, setPoRate] = React.useState("450.00");
  const [grnQty, setGrnQty] = React.useState("98");
  const [billQty, setBillQty] = React.useState("100");
  const [billRate, setBillRate] = React.useState("455.00");
  const [drafted, setDrafted] = React.useState(false);

  const matchResult = React.useMemo(() => {
    try {
      return evaluateThreeWayMatch(
        [
          {
            lineKey: "line-1",
            itemName: "CRCA Steel Sheet",
            purchaseOrderLineId: "po-line-1",
            grnLineId: "grn-line-1",
            poQty: poQty || "0",
            grnAcceptedQty: grnQty || "0",
            invoiceQty: billQty || "0",
            poRate: poRate || "0",
            invoiceRate: billRate || "0",
            poGstRate: "18",
            invoiceGstRate: "18",
          },
        ],
        {
          qtyTolerancePct: "0",
          rateTolerancePct: "0",
          requireGrnForMatched: true,
        },
      );
    } catch {
      return null;
    }
  }, [poQty, poRate, grnQty, billQty, billRate]);

  return (
    <main className="mx-auto flex w-full max-w-5xl flex-col gap-6 px-4 py-6 sm:px-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-1">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-title font-semibold tracking-tight text-foreground">
              PO ↔ GRN ↔ Bill 3-Way Match
            </h1>
            <Badge
              variant={
                matchResult?.overallStatus === "matched"
                  ? "success-light"
                  : "warning-light"
              }
            >
              {matchResult?.overallStatus ?? "Enter quantities"}
            </Badge>
          </div>
          <p className="text-sm text-muted-foreground">
            Compare Purchase Order, Goods Receipt Note, and Supplier Invoice to
            catch quantity or rate over-billing before posting.
          </p>
        </div>
        {matchResult && matchResult.overallStatus !== "matched" ? (
          <Button
            type="button"
            size="sm"
            variant="primary"
            onClick={() => setDrafted(true)}
          >
            Stage Draft Debit Note
          </Button>
        ) : null}
      </div>

      {drafted ? (
        <Alert variant="success">
          <AlertDescription>
            Draft debit note staged for review (no ledger entries posted). Open
            Purchases → Debit Notes to verify and post.
          </AlertDescription>
        </Alert>
      ) : null}

      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <Card>
          <CardHeader>
            <CardTitle className="text-sm font-semibold">
              Purchase Order
            </CardTitle>
            <CardDescription className="text-xs">Agreed terms</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            <div className="flex flex-col gap-1">
              <Label htmlFor="twm-po-qty" className="text-xs">
                Ordered qty
              </Label>
              <Input
                id="twm-po-qty"
                value={poQty}
                onChange={(e) => setPoQty(e.target.value)}
              />
            </div>
            <div className="flex flex-col gap-1">
              <Label htmlFor="twm-po-rate" className="text-xs">
                PO rate (₹)
              </Label>
              <Input
                id="twm-po-rate"
                value={poRate}
                onChange={(e) => setPoRate(e.target.value)}
              />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-sm font-semibold">GRN Receipt</CardTitle>
            <CardDescription className="text-xs">
              Accepted stock
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            <div className="flex flex-col gap-1">
              <Label htmlFor="twm-grn-qty" className="text-xs">
                Accepted qty
              </Label>
              <Input
                id="twm-grn-qty"
                value={grnQty}
                onChange={(e) => setGrnQty(e.target.value)}
              />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-sm font-semibold">
              Supplier Invoice
            </CardTitle>
            <CardDescription className="text-xs">Billed amount</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            <div className="flex flex-col gap-1">
              <Label htmlFor="twm-bill-qty" className="text-xs">
                Billed qty
              </Label>
              <Input
                id="twm-bill-qty"
                value={billQty}
                onChange={(e) => setBillQty(e.target.value)}
              />
            </div>
            <div className="flex flex-col gap-1">
              <Label htmlFor="twm-bill-rate" className="text-xs">
                Billed rate (₹)
              </Label>
              <Input
                id="twm-bill-rate"
                value={billRate}
                onChange={(e) => setBillRate(e.target.value)}
              />
            </div>
          </CardContent>
        </Card>
      </div>

      {matchResult ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-sm font-semibold">
              Variance Breakdown
            </CardTitle>
            <CardDescription className="text-xs">
              Deterministic Decimal.js variance summary
            </CardDescription>
          </CardHeader>
          <CardContent className="grid grid-cols-1 gap-4 text-sm sm:grid-cols-3">
            <div className="flex flex-col gap-0.5 rounded-lg bg-muted/50 p-3">
              <span className="text-xs text-muted-foreground">
                PO Value vs Billed
              </span>
              <span className="text-base font-semibold tabular-nums">
                ₹{matchResult.totalPoValue} / ₹{matchResult.totalInvoiceValue}
              </span>
            </div>
            <div className="flex flex-col gap-0.5 rounded-lg bg-muted/50 p-3">
              <span className="text-xs text-muted-foreground">
                GST variance
              </span>
              <span className="text-base font-semibold tabular-nums">
                ₹{matchResult.totalTaxVariance}
              </span>
            </div>
            <div className="flex flex-col gap-0.5 rounded-lg bg-muted/50 p-3">
              <span className="text-xs text-muted-foreground">
                Debit note candidate
              </span>
              <span className="text-base font-semibold tabular-nums">
                ₹
                {matchResult.debitNoteSuggestion?.totalSuggestedAmount ??
                  "0.00"}
              </span>
            </div>
          </CardContent>
        </Card>
      ) : null}
    </main>
  );
}
