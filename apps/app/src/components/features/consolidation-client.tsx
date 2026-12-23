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
import { Alert, AlertDescription } from "@coridawn/ui/components/ui/alert";

const ENTITIES = [
  {
    name: "Apex Precision Distributors Pvt Ltd",
    gstin: "27AABCA1234F1Z5",
    revenue: "₹1,42,80,000.00",
    interCompany: "₹12,50,000.00",
  },
  {
    name: "Kora Precision Components Pvt Ltd",
    gstin: "27AABCK5678G1Z2",
    revenue: "₹96,40,000.00",
    interCompany: "₹12,50,000.00",
  },
  {
    name: "Verma & Co. Advisory LLP",
    gstin: "07AADFV9012H1Z8",
    revenue: "₹38,20,000.00",
    interCompany: "₹0.00",
  },
];

export function ConsolidationClient() {
  const [eliminated, setEliminated] = React.useState(false);

  return (
    <main className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 py-6 sm:px-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-1">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-title font-semibold tracking-tight text-foreground">
              Multi-Entity Consolidation
            </h1>
            <Badge variant="info-light">Draft elimination</Badge>
          </div>
          <p className="text-sm text-muted-foreground">
            Aggregate Trial Balance, P&amp;L, and Balance Sheet across entities
            and stage balanced inter-company elimination journals.
          </p>
        </div>
        <Button
          type="button"
          size="sm"
          variant="primary"
          onClick={() => setEliminated(true)}
        >
          Stage Draft Elimination
        </Button>
      </div>

      {eliminated ? (
        <Alert variant="success">
          <AlertDescription>
            Draft inter-company elimination journal staged (₹12,50,000.00 Dr/Cr
            balanced). Review with your statutory auditor before posting.
          </AlertDescription>
        </Alert>
      ) : null}

      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        {ENTITIES.map((e) => (
          <Card key={e.gstin}>
            <CardHeader>
              <CardTitle className="text-sm font-semibold">{e.name}</CardTitle>
              <CardDescription className="text-xs tabular-nums">
                GSTIN {e.gstin}
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-1 text-sm">
              <div className="flex justify-between">
                <span className="text-muted-foreground">Revenue</span>
                <span className="font-semibold tabular-nums">{e.revenue}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Inter-company</span>
                <span className="tabular-nums">{e.interCompany}</span>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>
    </main>
  );
}
