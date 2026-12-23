"use client";

import * as React from "react";
import Decimal from "decimal.js";
import { Badge } from "@coridawn/ui/components/reui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@coridawn/ui/components/ui/card";
import { Input } from "@coridawn/ui/components/ui/input";
import { Label } from "@coridawn/ui/components/ui/label";

export function AmortizationClient() {
  const [totalAmount, setTotalAmount] = React.useState("120000.00");
  const [months, setMonths] = React.useState("12");

  const schedule = React.useMemo(() => {
    try {
      const total = new Decimal(totalAmount || "0");
      const n = Math.max(1, Math.min(36, Math.floor(Number(months) || 1)));
      const perMonth = total
        .div(n)
        .toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
      const rows: Array<{ month: number; amount: string; remaining: string }> =
        [];
      let remaining = total;
      for (let i = 1; i <= n; i++) {
        const amt = i === n ? remaining : perMonth;
        remaining = remaining.minus(amt);
        rows.push({
          month: i,
          amount: amt.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toString(),
          remaining: remaining
            .toDecimalPlaces(2, Decimal.ROUND_HALF_UP)
            .toString(),
        });
      }
      return rows;
    } catch {
      return [];
    }
  }, [totalAmount, months]);

  return (
    <main className="mx-auto flex w-full max-w-5xl flex-col gap-6 px-4 py-6 sm:px-6">
      <div className="flex flex-col gap-1">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-title font-semibold tracking-tight text-foreground">
            Prepaid &amp; Deferred Amortization
          </h1>
          <Badge variant="success-light">Residual-safe Decimal.js</Badge>
        </div>
        <p className="text-sm text-muted-foreground">
          Generate balanced monthly amortization drafts where the final period
          absorbs rounding residuals cleanly.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-sm font-semibold">
            Schedule Parameters
          </CardTitle>
        </CardHeader>
        <CardContent className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="flex flex-col gap-1">
            <Label htmlFor="am-total" className="text-xs">
              Total prepaid / deferred amount (₹)
            </Label>
            <Input
              id="am-total"
              value={totalAmount}
              onChange={(e) => setTotalAmount(e.target.value)}
            />
          </div>
          <div className="flex flex-col gap-1">
            <Label htmlFor="am-months" className="text-xs">
              Periods (months)
            </Label>
            <Input
              id="am-months"
              value={months}
              onChange={(e) => setMonths(e.target.value)}
            />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-sm font-semibold">
            Draft Schedule ({schedule.length} periods)
          </CardTitle>
          <CardDescription className="text-xs">
            Stage each period as a draft journal during month-end close
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-1.5">
          {schedule.map((row) => (
            <div
              key={row.month}
              className="flex items-center justify-between rounded-lg bg-muted/40 px-3 py-2 text-sm"
            >
              <span className="font-medium text-foreground">
                Month {row.month}
              </span>
              <div className="flex items-center gap-4 tabular-nums">
                <span className="font-semibold">₹{row.amount}</span>
                <span className="text-xs text-muted-foreground">
                  Bal ₹{row.remaining}
                </span>
              </div>
            </div>
          ))}
        </CardContent>
      </Card>
    </main>
  );
}
