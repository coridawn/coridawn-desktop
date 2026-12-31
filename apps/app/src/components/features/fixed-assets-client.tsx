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
import { Alert, AlertDescription } from "@coridawn/ui/components/ui/alert";

export function FixedAssetsClient() {
  const [cost, setCost] = React.useState("500000.00");
  const [salvage, setSalvage] = React.useState("25000.00");
  const [lifeYears, setLifeYears] = React.useState("5");
  const [itRatePct, setItRatePct] = React.useState("15");

  const calcs = React.useMemo(() => {
    try {
      const c = new Decimal(cost || "0");
      const s = new Decimal(salvage || "0");
      const life = new Decimal(lifeYears || "1");
      const rate = new Decimal(itRatePct || "0").div(100);
      const slmAnnual = life.gt(0)
        ? c.minus(s).div(life).toDecimalPlaces(2, Decimal.ROUND_HALF_UP)
        : new Decimal(0);
      const itAnnual = c.times(rate).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
      const deferredBase = slmAnnual.minus(itAnnual).abs();
      return {
        slmAnnual: slmAnnual.toString(),
        itAnnual: itAnnual.toString(),
        deferredBase: deferredBase.toString(),
      };
    } catch {
      return { slmAnnual: "0.00", itAnnual: "0.00", deferredBase: "0.00" };
    }
  }, [cost, salvage, lifeYears, itRatePct]);

  return (
    <main className="mx-auto flex w-full max-w-5xl flex-col gap-6 px-4 py-6 sm:px-6">
      <div className="flex flex-col gap-1">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-title font-semibold tracking-tight text-foreground">
            Fixed Assets &amp; Depreciation Register
          </h1>
          <Badge variant="warning-light">CA Sign-Off: UNRESOLVED</Badge>
        </div>
        <p className="text-sm text-muted-foreground">
          Compare Companies Act SLM/WDV depreciation with Income Tax Act
          block-of-assets rates using exact Decimal.js math.
        </p>
      </div>

      <Alert variant="warning">
        <AlertDescription>
          Statutory depreciation rates and half-year put-to-use thresholds
          require human CA/CMA review before final Schedule III filing
          (`docs/ca-signoff.md`).
        </AlertDescription>
      </Alert>

      <Card>
        <CardHeader>
          <CardTitle className="text-sm font-semibold">
            Asset Depreciation Preview
          </CardTitle>
          <CardDescription className="text-xs">
            Enter acquisition cost, salvage value, useful life, and IT block
            rate
          </CardDescription>
        </CardHeader>
        <CardContent className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="flex flex-col gap-1">
            <Label htmlFor="fa-cost" className="text-xs">
              Asset cost (₹)
            </Label>
            <Input
              id="fa-cost"
              value={cost}
              onChange={(e) => setCost(e.target.value)}
            />
          </div>
          <div className="flex flex-col gap-1">
            <Label htmlFor="fa-salvage" className="text-xs">
              Salvage value (₹)
            </Label>
            <Input
              id="fa-salvage"
              value={salvage}
              onChange={(e) => setSalvage(e.target.value)}
            />
          </div>
          <div className="flex flex-col gap-1">
            <Label htmlFor="fa-life" className="text-xs">
              Useful life (years)
            </Label>
            <Input
              id="fa-life"
              value={lifeYears}
              onChange={(e) => setLifeYears(e.target.value)}
            />
          </div>
          <div className="flex flex-col gap-1">
            <Label htmlFor="fa-rate" className="text-xs">
              IT block rate (%)
            </Label>
            <Input
              id="fa-rate"
              value={itRatePct}
              onChange={(e) => setItRatePct(e.target.value)}
            />
          </div>
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Card>
          <CardHeader>
            <CardDescription className="text-xs">
              Companies Act (SLM / yr)
            </CardDescription>
            <CardTitle className="text-lg font-semibold tabular-nums">
              ₹{calcs.slmAnnual}
            </CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader>
            <CardDescription className="text-xs">
              Income Tax Block (yr 1)
            </CardDescription>
            <CardTitle className="text-lg font-semibold tabular-nums">
              ₹{calcs.itAnnual}
            </CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader>
            <CardDescription className="text-xs">
              Timing Difference Base
            </CardDescription>
            <CardTitle className="text-lg font-semibold tabular-nums">
              ₹{calcs.deferredBase}
            </CardTitle>
          </CardHeader>
        </Card>
      </div>
    </main>
  );
}
