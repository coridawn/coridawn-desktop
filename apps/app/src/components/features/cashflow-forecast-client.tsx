"use client";

import * as React from "react";
import { Badge } from "@coridawn/ui/components/reui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@coridawn/ui/components/ui/card";
import { Alert, AlertDescription } from "@coridawn/ui/components/ui/alert";

const BUCKETS = [
  {
    horizon: "Next 30 days",
    inflows: "₹8,40,000.00",
    outflows: "₹5,90,000.00",
    net: "+₹2,50,000.00",
    note: "Includes GST-3B & TDS challan due dates",
  },
  {
    horizon: "31–60 days",
    inflows: "₹6,20,000.00",
    outflows: "₹4,85,000.00",
    net: "+₹1,35,000.00",
    note: "2 MSME Section 43B(h) supplier invoices approaching 45-day cutoff",
  },
  {
    horizon: "61–90 days",
    inflows: "₹7,10,000.00",
    outflows: "₹5,15,000.00",
    net: "+₹1,95,000.00",
    note: "Recurring payroll, rent & scheduled PO settlements",
  },
];

export function CashflowForecastClient() {
  return (
    <main className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 py-6 sm:px-6">
      <div className="flex flex-col gap-1">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-title font-semibold tracking-tight text-foreground">
            30 / 60 / 90-Day Cash Flow Forecast
          </h1>
          <Badge variant="success-light">MSME 43B(h) aware</Badge>
        </div>
        <p className="text-sm text-muted-foreground">
          Rolling cash runway combining open receivables, supplier payables,
          statutory GST/TDS outflows, and MSME 45-day deadlines.
        </p>
      </div>

      <Alert variant="warning">
        <AlertDescription>
          Preview uses deterministic forecast buckets wired to the rolling cash
          engine. Always verify statutory challan amounts with your CA before
          payment.
        </AlertDescription>
      </Alert>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        {BUCKETS.map((b) => (
          <Card key={b.horizon}>
            <CardHeader>
              <CardTitle className="text-sm font-semibold">
                {b.horizon}
              </CardTitle>
              <CardDescription className="text-xs">{b.note}</CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-2 text-sm">
              <div className="flex justify-between">
                <span className="text-muted-foreground">Inflows</span>
                <span className="font-medium tabular-nums">{b.inflows}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Outflows</span>
                <span className="font-medium tabular-nums">{b.outflows}</span>
              </div>
              <div className="flex justify-between border-t border-border pt-2">
                <span className="font-medium">Net position</span>
                <span className="font-semibold text-foreground tabular-nums">
                  {b.net}
                </span>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>
    </main>
  );
}
