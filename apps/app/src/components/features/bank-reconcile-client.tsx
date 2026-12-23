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
import { Input } from "@coridawn/ui/components/ui/input";
import { UploadIcon } from "@coridawn/ui/components/ui/icons";

interface ParsedRow {
  date: string;
  description: string;
  amount: string;
  matchHint: string;
}

export function BankReconcileClient() {
  const fileRef = React.useRef<HTMLInputElement | null>(null);
  const [rows, setRows] = React.useState<ParsedRow[]>([
    {
      date: "2026-12-18",
      description: "NEFT/APEX DISTRIBUTORS/INV-1042",
      amount: "45200.00",
      matchHint: "Exact match (Draft Receipt)",
    },
    {
      date: "2026-12-19",
      description: "IMPS/KORA COMPONENTS/TDS NET",
      amount: "29400.00",
      matchHint: "TDS-netted (2% 194C candidate)",
    },
    {
      date: "2026-12-20",
      description: "BANK CHARGES SMS ALERT",
      amount: "-59.00",
      matchHint: "Bank charges draft expense",
    },
  ]);
  const [statusMessage, setStatusMessage] = React.useState<string | null>(null);

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    const text = await file.text();
    const lines = text
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    const parsed: ParsedRow[] = [];
    for (const line of lines.slice(1, 26)) {
      const cols = line.split(",").map((c) => c.trim().replace(/^"|"$/g, ""));
      if (cols.length < 3) continue;
      parsed.push({
        date: cols[0] ?? "",
        description: cols[1] ?? "Statement line",
        amount: cols[2] ?? "0.00",
        matchHint: "Pending draft match",
      });
    }
    if (parsed.length > 0) {
      setRows(parsed);
      setStatusMessage(
        `Parsed ${parsed.length} rows from "${file.name}". All matches remain drafts until approved.`,
      );
    } else {
      setStatusMessage(
        `No CSV rows detected in "${file.name}". Expected columns: Date, Description, Amount.`,
      );
    }
  };

  return (
    <main className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 py-6 sm:px-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-1">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-title font-semibold tracking-tight text-foreground">
              Bank Reconciliation &amp; AA Feeds
            </h1>
            <Badge variant="info-light">Draft-only matcher</Badge>
          </div>
          <p className="text-sm text-muted-foreground">
            Upload CSV/OFX statements or connect a Sahamati Account Aggregator
            consent. Exact, TDS-netted, and bank-charge lines stage as drafts.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Input
            ref={fileRef}
            type="file"
            accept=".csv,.ofx,.qfx"
            className="sr-only"
            aria-label="Upload CSV or OFX bank statement"
            onChange={(e) => {
              void handleFile(e);
            }}
          />
          <Button
            type="button"
            variant="primary"
            size="sm"
            className="gap-1.5"
            onClick={() => fileRef.current?.click()}
          >
            <UploadIcon className="size-4" aria-hidden="true" />
            <span>Upload CSV / OFX</span>
          </Button>
        </div>
      </div>

      {statusMessage ? (
        <Alert variant="info">
          <AlertDescription>{statusMessage}</AlertDescription>
        </Alert>
      ) : null}

      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-2">
          <div className="flex flex-col gap-0.5">
            <CardTitle className="text-sm font-semibold">
              Sahamati Account Aggregator Consent
            </CardTitle>
            <CardDescription className="text-xs">
              Live read-only bank feed adapter (no credentials stored)
            </CardDescription>
          </div>
          <Badge variant="warning-light">CA / Provider setup pending</Badge>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-muted-foreground">
            Consent-based bank feeds are ready for FIP onboarding. Use CSV/OFX
            statement upload today for immediate draft reconciliation.
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-sm font-semibold">
            Statement Match Queue
          </CardTitle>
          <CardDescription className="text-xs">
            {rows.length} lines ready for review
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-2">
          {rows.map((row, idx) => (
            <div
              key={`${row.date}-${idx}`}
              className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-muted/40 px-3 py-2.5 text-sm"
            >
              <div className="flex min-w-0 flex-col">
                <span className="truncate font-medium text-foreground">
                  {row.description}
                </span>
                <span className="text-xs text-muted-foreground">
                  {row.date} · {row.matchHint}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <span className="font-semibold text-foreground tabular-nums">
                  ₹{row.amount}
                </span>
                <Badge variant="success-light">Draft</Badge>
              </div>
            </div>
          ))}
        </CardContent>
      </Card>
    </main>
  );
}
